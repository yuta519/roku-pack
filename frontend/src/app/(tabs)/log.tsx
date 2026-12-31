import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';

import type { Category } from '@/domain/categories';
import type { RepRangeMap } from '@/domain/coaching';
import { isStale, minutesSince, type NewSet, type OpenWorkout } from '@/domain/current-workout';
import { mergeCatalog, recentExercises } from '@/domain/exercises';
import { DEFAULT_IDLE_MINUTES, evaluateIdleWorkout } from '@/domain/idle-workout';
import { findLastTime } from '@/domain/last-time';
import type { PlannedExercise } from '@/domain/training-plans';
import type { WeightUnit } from '@/domain/weight-unit';
import {
  completedExerciseIdsFromWorkout,
  detectActiveCategory,
  suggestNextExercises,
} from '@/domain/workout-suggestions';
import { ConfirmFinishModal } from '@/features/log/ConfirmFinishModal';
import { createDraftOwner } from '@/features/log/draft-owner';
import { clearDrafts, draftStorageKey } from '@/features/log/draft-storage';
import { FailedItemsCard } from '@/features/log/FailedItemsCard';
import { canFinish, type FinishChoice, needsDiscardConfirm, runFinish } from '@/features/log/finish-drafts';
import { LogIdleView } from '@/features/log/LogIdleView';
import { NextExercisesCard } from '@/features/log/NextExercisesCard';
import { syncThenReadSheet } from '@/features/log/open-log';
import { RestTimer } from '@/features/log/RestTimer';
import { buildRepeatTemplate, consumePendingRepeatWorkout } from '@/features/log/repeat-workout';
import type { DraftHandle, NoteToSave } from '@/features/log/save-note';
import { ThisWorkout } from '@/features/log/ThisWorkout';
import { TrainingPlansCard } from '@/features/log/TrainingPlansCard';
import { TrainingPlansModal } from '@/features/log/TrainingPlansModal';
import { VoiceInput } from '@/features/log/VoiceInput';
import { WorkoutForm } from '@/features/log/WorkoutForm';
import type { FormExercise } from '@/features/log/workout-form';
import { BadgesModal } from '@/features/pet/BadgesModal';
import { PetPickerModal } from '@/features/pet/PetPickerModal';
import { useLogPartner } from '@/hooks/useLogPartner';
import { useLogPlans } from '@/hooks/useLogPlans';
import { useOnOnline } from '@/hooks/useOnOnline';
import type { Exercise, History, WorkoutCard } from '@/infra/api-client';
import { getIdToken, getSession, getSignedInUser, renewSignIn } from '@/infra/auth';
import { isOnline } from '@/infra/connectivity';
import { hapticSetSaved } from '@/infra/haptics';
import {
  type LogMode,
  loadLogPreferences,
  saveLogMode,
  saveSpeechLanguage,
  subscribeIdleMinutes,
  subscribeLanguage,
  subscribeWeightUnit,
} from '@/infra/log-preferences';
import type { FailedItem, OutboxItem } from '@/infra/outbox';
import { loadExerciseRepRanges, saveExerciseRepRange, subscribeExerciseRepRanges } from '@/infra/rep-ranges-storage';
import { AccountChangedError, type SyncResult, services } from '@/infra/services';
import { isSpeechAvailable, type SpeechLanguage } from '@/infra/speech';
import { formatMinutes, waitingText } from '@/ui/cards';
import { ExerciseGuideModal, type ExerciseGuideTarget } from '@/ui/ExerciseGuideModal';
import { useI18n } from '@/ui/i18n';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { Segmented } from '@/ui/Segmented';
import { SyncProblem } from '@/ui/SyncProblem';
import { useStyles } from '@/ui/styles';
import { useSessionChange } from '@/ui/use-session';

const LANGUAGES: { value: SpeechLanguage; label: string }[] = [
  { value: 'en-US', label: 'EN' },
  { value: 'ja-JP', label: '日本語' },
];

export default function LogScreen() {
  const styles = useStyles();
  const { t } = useI18n();
  const modes: { value: LogMode; label: string }[] = [
    { value: 'voice', label: t('modeVoice') },
    { value: 'form', label: t('modeForm') },
  ];
  const [preferences, setPreferences] = useState<{
    mode: LogMode;
    language: SpeechLanguage;
    idleMinutes: number;
    weightUnit: WeightUnit;
  } | null>(null);

  useEffect(() => subscribeWeightUnit((weightUnit) => setPreferences((c) => (c ? { ...c, weightUnit } : c))), []);
  useEffect(() => subscribeIdleMinutes((idleMinutes) => setPreferences((c) => (c ? { ...c, idleMinutes } : c))), []);
  useEffect(() => subscribeLanguage((language) => setPreferences((c) => (c ? { ...c, language } : c))), []);

  const [message, setMessage] = useState<string | null>(null);
  // The open Workout; undefined while it is being read.
  const [workout, setWorkout] = useState<OpenWorkout | null | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());
  const [lastEditMs, setLastEditMs] = useState<number | null>(null);
  const [promptedAtMs, setPromptedAtMs] = useState<number | null>(null);
  const autoFinishing = useRef(false);
  const [waiting, setWaiting] = useState<OutboxItem[]>([]);
  // The account's own Workouts and the ones still waiting, for last time (cleared when the session changes).
  const [history, setHistory] = useState<{ rows: History | null; waiting: WorkoutCard[] }>({ rows: null, waiting: [] });
  const [catalog, setCatalog] = useState<{ exercises: Exercise[]; aliases: Record<string, string> }>({
    exercises: [],
    aliases: {},
  });
  const [guideExercise, setGuideExercise] = useState<ExerciseGuideTarget | null>(null);
  const [focusCategory, setFocusCategory] = useState<Category | null>(null);
  const [skippedExerciseIds, setSkippedExerciseIds] = useState<string[]>([]);
  const [repRanges, setRepRanges] = useState<RepRangeMap>({});

  useEffect(() => {
    let active = true;
    loadExerciseRepRanges().then((loaded) => {
      if (active) setRepRanges(loaded);
    });
    const unsub = subscribeExerciseRepRanges(setRepRanges);
    return () => {
      active = false;
      unsub();
    };
  }, []);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const [formPrefill, setFormPrefill] = useState<{
    exercise: Exercise;
    token: number;
    overrideWeightKg?: number;
    overrideReps?: number;
  } | null>(null);
  const [repeatTemplate, setRepeatTemplate] = useState<{ token: number; exercises: FormExercise[] } | null>(null);
  const [result, setResult] = useState<SyncResult>('done');
  // Items the script refused for good ("Couldn't save"), with Copy and Remove.
  const [failed, setFailed] = useState<FailedItem[]>([]);
  // A ref, not state, so a second tap in the same moment is already blocked.
  const busy = useRef(false);
  const [busyShown, setBusyShown] = useState(false);
  // Unsaved drafts belong to one account: the editors start empty for another account, after sign-out,
  // or after a denial, so A's text can never be added for B. A token renewal keeps them.
  const draftOwner = useRef(createDraftOwner(getSession()?.sub ?? null));
  const [draftKey, setDraftKey] = useState(() => draftOwner.current.key());
  // The Voice and Form editors, so Finish can ask about anything typed but not added.
  const voiceDraft = useRef<DraftHandle | null>(null);
  const formDraft = useRef<DraftHandle | null>(null);
  const [askDrafts, setAskDrafts] = useState(false);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  // Which editors hold unsaved input, as they report it; enables Finish on an empty Workout.
  const [drafts, setDrafts] = useState({ voice: false, form: false });
  const voiceDraftChanged = useCallback(
    (voice: boolean) => setDrafts((d) => (d.voice === voice ? d : { ...d, voice })),
    [],
  );
  const formDraftChanged = useCallback((form: boolean) => setDrafts((d) => (d.form === form ? d : { ...d, form })), []);
  const draftsDenied = useCallback(() => {
    draftOwner.current.denied();
    setDraftKey(draftOwner.current.key());
  }, []);

  // Runs an answer only if the session is still the one it was asked for.
  const forThisSession = useCallback(async <T,>(work: () => Promise<T>, apply: (value: T) => void) => {
    const generation = getSession()?.generation;
    try {
      const value = await work();
      if (getSession()?.generation === generation) apply(value);
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    }
  }, []);

  const allWorkouts = useMemo(() => [...(history.rows?.workouts ?? []), ...history.waiting], [history]);
  const partner = useLogPartner(allWorkouts);
  const plans = useLogPlans(forThisSession);

  // Workouts for last time. A failed read keeps the last good rows; a denial shows the message.
  const refreshHistory = useCallback(
    () =>
      forThisSession(services.loadHistory, (loaded) => {
        setHistory({ rows: loaded.rows, waiting: loaded.waiting });
        if (loaded.result === 'notMember') {
          setResult('notMember');
          draftsDenied();
        }
      }),
    [forThisSession, draftsDenied],
  );

  const refreshCatalog = useCallback(
    () =>
      forThisSession(services.loadExercises, (loaded) =>
        setCatalog({ exercises: loaded.exercises, aliases: loaded.aliases }),
      ),
    [forThisSession],
  );

  const handlePickPlannedExercise = useCallback(
    (planned: PlannedExercise) => {
      const ex: Exercise = catalog.exercises.find((e) => e.id === planned.exercise_id) ?? {
        id: planned.exercise_id,
        name: planned.exercise,
        name_ja: planned.exercise_ja || undefined,
        category: planned.category,
      };
      changeMode('form');
      setFormPrefill({
        exercise: ex,
        token: Date.now(),
        overrideWeightKg: planned.target_weight_kg,
        overrideReps: planned.target_reps,
      });
    },
    [catalog.exercises],
  );

  // Returns the result, so opening Log can still read when the sync did not succeed.
  const sync = useCallback(async (): Promise<SyncResult> => {
    const generation = getSession()?.generation;
    const synced = await services.syncOutbox();
    // A sync for a session that has changed is ignored.
    if (synced === 'stale' || getSession()?.generation !== generation) return 'stale';
    setResult(synced);
    const [nowWaiting, nowFailed] = [await services.waitingItems(), await services.failedItems()];
    if (getSession()?.generation !== generation) return 'stale';
    setWaiting(nowWaiting);
    setFailed(nowFailed);
    if (synced === 'notMember') {
      setHistory({ rows: null, waiting: [] });
      setCatalog({ exercises: [], aliases: {} });
      draftsDenied();
    }
    // Fresh Workouts, catalog (with any canonical ids), and training plans after each successful sync.
    if (synced === 'done') await Promise.all([refreshHistory(), refreshCatalog(), plans.refreshTrainingPlans()]);
    return synced;
  }, [refreshHistory, refreshCatalog, plans.refreshTrainingPlans, draftsDenied]);

  const lastTime = useMemo(() => findLastTime(allWorkouts, catalog.aliases), [allWorkouts, catalog.aliases]);
  const recent = useMemo(
    () => recentExercises(allWorkouts, catalog.exercises, catalog.aliases),
    [allWorkouts, catalog.exercises, catalog.aliases],
  );
  const activeCategory = focusCategory ?? (workout ? detectActiveCategory(workout.items) : null);
  const completedIds = useMemo(
    () => (workout ? completedExerciseIdsFromWorkout(workout.items, catalog.aliases) : new Set<string>()),
    [workout, catalog.aliases],
  );
  const nextExercises = useMemo(() => {
    if (!workout || !activeCategory) return [];
    return suggestNextExercises({
      category: activeCategory,
      catalog: catalog.exercises,
      history: allWorkouts,
      completedIds,
      skippedIds: new Set(skippedExerciseIds),
      aliases: catalog.aliases,
      limit: 3,
    });
  }, [workout, activeCategory, catalog.exercises, catalog.aliases, allWorkouts, completedIds, skippedExerciseIds]);

  // Opening Log (and after any session change): the last answer "not a member" goes to Sign in.
  const open = useCallback(async () => {
    if (!getSignedInUser() || (await services.isMarkedNotMember())) {
      router.replace('/');
      return;
    }
    partner.hydratePartnerCache();
    void partner.refreshPet();
    await forThisSession(services.openWorkout, setWorkout);
    await syncThenReadSheet(sync, async () => {
      await Promise.all([refreshHistory(), refreshCatalog(), plans.refreshTrainingPlans()]);
    });
  }, [
    forThisSession,
    sync,
    refreshHistory,
    refreshCatalog,
    plans.refreshTrainingPlans,
    partner.hydratePartnerCache,
    partner.refreshPet,
  ]);

  useOnOnline(sync);

  useEffect(() => {
    loadLogPreferences().then(setPreferences);
    open();
    const appState = AppState.addEventListener('change', (state) => state === 'active' && sync());
    return () => {
      appState.remove();
    };
  }, [open, sync]);

  // The minutes shown while a Workout is open.
  useEffect(() => {
    if (!workout) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [workout]);

  // Another account, a sign-out or a denial: clear this account's views at once, then open again.
  useSessionChange(() => {
    draftOwner.current.sessionChanged(getSession()?.sub ?? null);
    setDraftKey(draftOwner.current.key());
    setWorkout(undefined);
    partner.resetPartner();
    setHistory({ rows: null, waiting: [] });
    setCatalog({ exercises: [], aliases: {} });
    setWaiting([]);
    setFailed([]);
    setResult('done');
    setMessage(null);
    setAskDrafts(false);
    setConfirmFinishOpen(false);
    setDrafts({ voice: false, form: false });
    setFocusCategory(null);
    setSkippedExerciseIds([]);
    setSuggestionsDismissed(false);
    plans.resetPlans();
    setFormPrefill(null);
    setRepeatTemplate(null);
    open();
  });

  // One change at a time, only for the session it started in. Resolves true once done on the phone.
  async function change(
    work: () => Promise<{ ok: true; workout: OpenWorkout } | { ok: false; error: string } | null>,
    done?: string,
  ): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setBusyShown(true);
    const generation = getSession()?.generation;
    try {
      const outcome = await work();
      if (getSession()?.generation !== generation || !outcome) return false;
      if (!outcome.ok) {
        setMessage(outcome.error);
        return false;
      }
      setWorkout(outcome.workout);
      setMessage(done ?? null);
      return true;
    } catch {
      setMessage(t('savePhoneError'));
      return false;
    } finally {
      busy.current = false;
      setBusyShown(false);
    }
  }

  const start = () =>
    change(async () => {
      const started = await services.startWorkout();
      return started && { ok: true, workout: started };
    });
  const handleStartWithPlan = (planId: string) => {
    plans.selectPlanToStart(planId);
    void start();
  };
  const addVoice = async (note: NoteToSave) => {
    const ok = await change(() => services.addVoiceNotes(note.rawTexts), t('addedToWorkout'));
    if (ok) void hapticSetSaved();
    return ok;
  };
  const addSets = async (sets: NewSet[]) => {
    const ok = await change(() => services.addSets(sets), t('addedToWorkout'));
    if (ok) void hapticSetSaved();
    return ok;
  };
  const remove = (itemId: string) =>
    change(async () => {
      const left = await services.removeWorkoutItem(itemId);
      return left && { ok: true, workout: left };
    });
  const repeat = (itemId: string) => {
    noteActivity();
    return change(() => services.repeatWorkoutItem(itemId), t('addedToWorkout'));
  };

  useFocusEffect(
    useCallback(() => {
      if (workout === undefined) return;
      const pending = consumePendingRepeatWorkout();
      if (!pending) return;
      const exercises = buildRepeatTemplate(pending, catalog.exercises, preferences?.weightUnit ?? 'kg');
      if (exercises.length === 0) return;
      changeMode('form');
      setRepeatTemplate({ token: Date.now(), exercises });
      if (workout === null) {
        void start();
      }
    }, [catalog.exercises, preferences?.weightUnit, workout]),
  );

  async function finish() {
    if (busy.current) return;
    busy.current = true;
    setBusyShown(true);
    const generation = getSession()?.generation;
    const tokenReady = getIdToken() || !isOnline() ? Promise.resolve() : renewSignIn().catch(() => {});
    try {
      const finished = await services.finishWorkout();
      if (getSession()?.generation !== generation) return;
      if (!finished.ok) {
        setMessage(finished.error);
        return;
      }
      if (workout && getSession()) clearDrafts(getSession()!.sub, workout.id).catch(() => {});
      setWorkout(null);
      setMessage('Workout saved');
      setWaiting(await services.waitingItems());
      tokenReady.then(sync);
    } catch {
      setMessage('Could not save on this phone. Please try again.');
    } finally {
      busy.current = false;
      setBusyShown(false);
    }
  }

  const requestFinish = (choice?: FinishChoice) => {
    if (
      !choice &&
      !voiceDraft.current?.hasDraft() &&
      !formDraft.current?.hasDraft() &&
      !voiceDraft.current?.listening?.()
    ) {
      setConfirmFinishOpen(true);
      return Promise.resolve();
    }
    return runFinish(
      {
        drafts: () => ({
          voice: !!voiceDraft.current?.hasDraft(),
          form: !!formDraft.current?.hasDraft(),
          listening: !!voiceDraft.current?.listening?.(),
        }),
        submit: async (kind) => !!(await (kind === 'voice' ? voiceDraft : formDraft).current?.submit()),
        finish,
        ask: setAskDrafts,
        say: setMessage,
      },
      choice,
    );
  };

  async function discard() {
    const generation = getSession()?.generation;
    if (workout && getSession()) clearDrafts(getSession()!.sub, workout.id).catch(() => {});
    await services.discardWorkout();
    if (getSession()?.generation !== generation) return;
    setWorkout(null);
    setMessage('Workout discarded');
  }

  async function addExercise(category: Category, name: string, nameJa?: string) {
    const generation = getSession()?.generation;
    const added = await services.addExercise(category, name, nameJa);
    if (added.ok && getSession()?.generation === generation) {
      setCatalog((current) => ({ ...current, exercises: mergeCatalog(current.exercises, [added.exercise]) }));
      setWaiting(await services.waitingItems());
      if (getIdToken() && isOnline()) sync();
    }
    return added;
  }

  function changeMode(mode: LogMode) {
    setPreferences((current) => current && { ...current, mode });
    setMessage(null);
    saveLogMode(mode);
  }

  function changeLanguage(language: SpeechLanguage) {
    setPreferences((current) => current && { ...current, language });
    saveSpeechLanguage(language);
  }

  const noteActivity = useCallback(() => {
    setMessage(null);
    setLastEditMs(Date.now());
    setPromptedAtMs(null);
    if (workout) AsyncStorage.removeItem(`roku-pack.idlePrompt.${workout.id}`).catch(() => {});
  }, [workout]);

  const idleStatus = evaluateIdleWorkout({
    workout: workout ?? null,
    lastEditMs,
    promptedAtMs,
    idleMinutes: preferences?.idleMinutes ?? DEFAULT_IDLE_MINUTES,
    nowMs: now,
  });

  useEffect(() => {
    setConfirmFinishOpen(false);
    setFocusCategory(null);
    setSkippedExerciseIds([]);
    setSuggestionsDismissed(false);
    setFormPrefill(null);
    if (!workout) {
      plans.resetActivePlan();
      setPromptedAtMs(null);
      setLastEditMs(null);
      autoFinishing.current = false;
      return;
    }
    AsyncStorage.getItem(`roku-pack.idlePrompt.${workout.id}`)
      .then((raw) => {
        const parsed = raw ? Number(raw) : NaN;
        if (Number.isFinite(parsed)) setPromptedAtMs(parsed);
      })
      .catch(() => {});
  }, [workout?.id]);

  useEffect(() => {
    if (!workout || !preferences) return;
    if (idleStatus.state === 'ask' && promptedAtMs === null) {
      setPromptedAtMs(now);
      AsyncStorage.setItem(`roku-pack.idlePrompt.${workout.id}`, String(now)).catch(() => {});
    } else if (idleStatus.state === 'autoFinish' && !autoFinishing.current) {
      autoFinishing.current = true;
      AsyncStorage.removeItem(`roku-pack.idlePrompt.${workout.id}`).catch(() => {});
      if (workout.items.length > 0) {
        void finish().then(() => {
          setMessage('Workout auto-finished after inactivity.');
          autoFinishing.current = false;
        });
      } else {
        void discard().then(() => {
          setMessage(t('emptyAutoDiscarded'));
          autoFinishing.current = false;
        });
      }
    }
  }, [idleStatus.state, workout, preferences, promptedAtMs, now]);

  const stale = !!workout && isStale(workout, now);
  const showLanguage = !!workout && !!preferences && (preferences.mode === 'voice' ? isSpeechAvailable() : true);
  const sessionSub = getSession()?.sub;

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title={t('tabLog')}
        account
        right={
          showLanguage && (
            <Segmented variant="pill" options={LANGUAGES} value={preferences.language} onChange={changeLanguage} />
          )
        }
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, workout === null && styles.scrollContentIdle]}
        keyboardShouldPersistTaps="handled"
      >
        {workout === null && (
          <LogIdleView
            busy={busyShown}
            pet={partner.pet}
            petState={partner.petState}
            partnerXp={partner.activePartnerXp}
            skin={partner.activePartnerSkin}
            petLoading={partner.petLoading}
            badgeCount={partner.badgesSummary.unlockedBadgeCount}
            planCount={plans.trainingPlans.length}
            onStart={start}
            onPressBadges={partner.openBadges}
            onPressPickPet={partner.openPetPicker}
            onPressPlans={plans.openPlansModal}
          />
        )}
        {workout && (idleStatus.state === 'ask' || idleStatus.state === 'waiting') && !stale && (
          <View style={styles.card}>
            <Text style={styles.dayTitle}>{t('stillWorkingOut')}</Text>
            <Text style={styles.note}>
              {t('idlePromptBody', {
                minutes: preferences?.idleMinutes ?? DEFAULT_IDLE_MINUTES,
                remaining: idleStatus.state === 'waiting' ? idleStatus.remainingMinutes : 30,
              })}
            </Text>
            <View style={styles.buttonRow}>
              <Pressable
                accessibilityRole="button"
                disabled={busyShown}
                style={[styles.softButton, styles.buttonInRow]}
                onPress={() => (workout.items.length > 0 ? finish() : discard())}
              >
                <Text style={styles.softButtonText}>{t('finishWorkout')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busyShown}
                style={[styles.softButton, styles.buttonInRow]}
                onPress={noteActivity}
              >
                <Text style={styles.softButtonText}>{t('keepGoing')}</Text>
              </Pressable>
            </View>
          </View>
        )}
        {workout && stale && (
          <View style={styles.card}>
            <Text style={styles.dayTitle}>{t('staleTitle')}</Text>
            <Text style={styles.note}>{t('staleBody', { duration: formatMinutes(minutesSince(workout, now)) })}</Text>
          </View>
        )}
        {workout && preferences && (
          <>
            {!stale && (
              <View style={styles.inProgressWrap}>
                <Text style={styles.inProgressLabel}>{t('workoutInProgressLabel')}</Text>
                <Text style={styles.inProgressDuration}>{formatMinutes(minutesSince(workout, now))}</Text>
              </View>
            )}
            <Segmented options={modes} value={preferences.mode} onChange={changeMode} />
            <RestTimer key={workout.id} />
            {!suggestionsDismissed ? (
              <NextExercisesCard
                category={activeCategory}
                onSelectCategory={(cat) => setFocusCategory(cat)}
                suggestions={nextExercises}
                lastTime={lastTime}
                aliases={catalog.aliases}
                language={preferences.language}
                weightUnit={preferences.weightUnit}
                skippedCount={skippedExerciseIds.length}
                onPickExercise={(ex) => {
                  changeMode('form');
                  setFormPrefill({ exercise: ex, token: Date.now() });
                }}
                onSkipExercise={(ex) => {
                  const cid = catalog.aliases[ex.id] ?? ex.id;
                  setSkippedExerciseIds((prev) => (prev.includes(cid) ? prev : [...prev, cid]));
                }}
                onOpenGuide={setGuideExercise}
                onResetSkipped={() => setSkippedExerciseIds([])}
                onSkipToday={() => setSuggestionsDismissed(true)}
                historyCards={allWorkouts}
                repRanges={repRanges}
              />
            ) : (
              <Pressable
                accessibilityRole="button"
                style={styles.textLinkButton}
                onPress={() => setSuggestionsDismissed(false)}
              >
                <Text style={styles.textLink}>{t('showSuggestions')}</Text>
              </Pressable>
            )}
            <TrainingPlansCard
              plans={plans.trainingPlans}
              completedIds={completedIds}
              aliases={catalog.aliases}
              language={preferences.language}
              weightUnit={preferences.weightUnit}
              initialPlanId={plans.activePlanId}
              onPickPlannedExercise={handlePickPlannedExercise}
              onOpenGuide={setGuideExercise}
            />
            <View key={`voice-${draftKey}`} style={[styles.modeContent, preferences.mode !== 'voice' && styles.hidden]}>
              <VoiceInput
                language={preferences.language}
                visible={preferences.mode === 'voice'}
                onSave={addVoice}
                onEdit={noteActivity}
                handle={voiceDraft}
                onDraftChange={voiceDraftChanged}
                draftKey={sessionSub ? draftStorageKey(sessionSub, workout.id, 'voice') : undefined}
                textDraftKey={sessionSub ? draftStorageKey(sessionSub, workout.id, 'text') : undefined}
              />
            </View>
            <View key={`form-${draftKey}`} style={[styles.modeContent, preferences.mode !== 'form' && styles.hidden]}>
              <WorkoutForm
                catalog={catalog.exercises}
                recent={recent}
                language={preferences.language}
                weightUnit={preferences.weightUnit}
                aliases={catalog.aliases}
                lastTime={lastTime}
                onSave={addSets}
                onAddExercise={addExercise}
                onOpenGuide={setGuideExercise}
                onEdit={noteActivity}
                handle={formDraft}
                onDraftChange={formDraftChanged}
                draftKey={sessionSub ? draftStorageKey(sessionSub, workout.id, 'form') : undefined}
                prefillRequest={formPrefill}
                repeatTemplate={repeatTemplate}
                historyCards={allWorkouts}
                partner={partner.pet}
                partnerSkin={partner.activePartnerSkin}
                repRanges={repRanges}
                onChangeRepRange={(exerciseId, range) => {
                  void saveExerciseRepRange(exerciseId, range);
                }}
              />
            </View>
            {message && <Text style={styles.status}>{message}</Text>}
            {askDrafts && (
              <View style={styles.card}>
                <Text style={styles.entryText}>{t('unsavedPrompt')}</Text>
                <Pressable accessibilityRole="button" style={styles.button} onPress={() => requestFinish('add')}>
                  <Text style={styles.buttonText}>{t('addAndFinish')}</Text>
                </Pressable>
                <View style={styles.buttonRow}>
                  <Pressable
                    accessibilityRole="button"
                    style={[styles.softButton, styles.buttonInRow]}
                    onPress={() => requestFinish('without')}
                  >
                    <Text style={styles.softButtonText}>{t('finishWithoutThem')}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={[styles.softButton, styles.buttonInRow]}
                    onPress={() => requestFinish('cancel')}
                  >
                    <Text style={styles.softButtonText}>{t('cancel')}</Text>
                  </Pressable>
                </View>
              </View>
            )}
            <ThisWorkout
              workout={workout}
              language={preferences.language}
              weightUnit={preferences.weightUnit}
              busy={busyShown}
              canFinish={canFinish(workout.items.length, drafts)}
              confirmDiscard={needsDiscardConfirm(workout.items.length, drafts)}
              onRemove={remove}
              onRepeat={repeat}
              onFinish={() => requestFinish()}
              onDiscard={discard}
            />
          </>
        )}
        {!workout && message && <Text style={styles.status}>{message}</Text>}
        {waitingText(waiting) && <Text style={styles.status}>{waitingText(waiting)}</Text>}
        <SyncProblem result={result} onSignedIn={sync} />
        <FailedItemsCard
          items={failed}
          onRemove={async (id) => {
            await services.removeFailed(id);
            setFailed(await services.failedItems());
          }}
        />
      </ScrollView>
      <BadgesModal
        visible={partner.badgesOpen}
        summary={partner.badgesSummary}
        pet={partner.pet}
        onClose={partner.closeBadges}
      />
      <TrainingPlansModal
        visible={plans.plansModalOpen}
        plans={plans.trainingPlans}
        catalog={catalog.exercises}
        language={preferences?.language ?? 'en-US'}
        weightUnit={preferences?.weightUnit ?? 'kg'}
        busy={busyShown}
        onClose={plans.closePlansModal}
        onStartWithPlan={handleStartWithPlan}
        onCreatePlan={plans.handleCreatePlan}
        onUpdatePlan={plans.handleUpdatePlan}
        onDeletePlan={plans.handleDeletePlan}
      />
      <PetPickerModal
        visible={partner.petPickerOpen}
        initialPet={partner.pet ?? null}
        progress={partner.partnerProgress}
        personalXp={partner.petState.xp}
        unlockedSpecies={partner.unlockedSpecies}
        unlockHints={partner.unlockHints}
        saving={partner.petSaving}
        skinSaving={partner.skinSaving}
        error={partner.petError}
        onSave={partner.handleSavePet}
        onSelectSkin={partner.handleSelectSkin}
        onClose={partner.closePetPicker}
      />
      <ExerciseGuideModal
        visible={!!guideExercise}
        exercise={guideExercise}
        language={preferences?.language ?? 'en-US'}
        weightUnit={preferences?.weightUnit ?? 'kg'}
        partner={partner.guidePartner}
        onClose={() => setGuideExercise(null)}
      />
      <ConfirmFinishModal
        visible={confirmFinishOpen}
        workout={workout}
        now={now}
        busy={busyShown}
        onConfirm={() => {
          setConfirmFinishOpen(false);
          void finish();
        }}
        onClose={() => setConfirmFinishOpen(false)}
      />
    </View>
  );
}
