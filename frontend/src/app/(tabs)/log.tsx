import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { computeBadgesAndCollection, type PersistedBadgeUnlocks } from '@/domain/badges';
import { type Category, categoryName } from '@/domain/categories';
import { isStale, minutesSince, type NewSet, type OpenWorkout } from '@/domain/current-workout';
import { mergeCatalog, recentExercises } from '@/domain/exercises';
import { DEFAULT_IDLE_MINUTES, evaluateIdleWorkout } from '@/domain/idle-workout';
import { findLastTime } from '@/domain/last-time';
import { computePetState, type PetProfile, type PetSpecies } from '@/domain/pet/pet';
import {
  activeSkinForSpecies,
  type PartnerProgressMap,
  type PartnerSkinId,
  partnerXpForSpecies,
} from '@/domain/pet/skins';
import type { CreateTrainingPlanInput, PlannedExercise, TrainingPlan } from '@/domain/training-plans';
import type { WeightUnit } from '@/domain/weight-unit';
import {
  completedExerciseIdsFromWorkout,
  detectActiveCategory,
  suggestNextExercises,
} from '@/domain/workout-suggestions';
import { createDraftOwner } from '@/features/log/draft-owner';
import { clearDrafts, draftStorageKey } from '@/features/log/draft-storage';
import { canFinish, type FinishChoice, needsDiscardConfirm, runFinish } from '@/features/log/finish-drafts';
import { NextExercisesCard } from '@/features/log/NextExercisesCard';
import { syncThenReadSheet } from '@/features/log/open-log';
import { RestTimer } from '@/features/log/RestTimer';
import type { DraftHandle, NoteToSave } from '@/features/log/save-note';
import { ThisWorkout } from '@/features/log/ThisWorkout';
import { TrainingPlansCard } from '@/features/log/TrainingPlansCard';
import { TrainingPlansModal } from '@/features/log/TrainingPlansModal';
import { VoiceInput } from '@/features/log/VoiceInput';
import { WorkoutForm } from '@/features/log/WorkoutForm';
import { BadgesModal } from '@/features/pet/BadgesModal';
import { PetCard } from '@/features/pet/PetCard';
import { PetPickerModal } from '@/features/pet/PetPickerModal';
import type { Exercise, History, WorkoutCard } from '@/infra/api-client';
import { getIdToken, getSession, getSignedInUser, renewSignIn } from '@/infra/auth';
import { copyText } from '@/infra/clipboard';
import { isOnline, onOnline } from '@/infra/connectivity';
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
import { AccountChangedError, type SyncResult, services } from '@/infra/services';
import { isSpeechAvailable, type SpeechLanguage } from '@/infra/speech';
import { cardFromQueued, formatMinutes, waitingText, workoutText } from '@/ui/cards';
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

// "Couldn't save": a refused Workout as its text, a refused exercise by name.
const failedText = (item: OutboxItem) =>
  item.kind === 'workout'
    ? workoutText(cardFromQueued(item))
    : `Exercise: ${item.exercise.name} (${categoryName(item.exercise.category)})`;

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

  useEffect(
    () =>
      subscribeWeightUnit((weightUnit) => {
        setPreferences((current) => (current ? { ...current, weightUnit } : current));
      }),
    [],
  );

  useEffect(
    () =>
      subscribeIdleMinutes((idleMinutes) => {
        setPreferences((current) => (current ? { ...current, idleMinutes } : current));
      }),
    [],
  );

  useEffect(
    () =>
      subscribeLanguage((language) => {
        setPreferences((current) => (current ? { ...current, language } : current));
      }),
    [],
  );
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
  const [pet, setPet] = useState<PetProfile | null | undefined>(undefined);
  const [partnerProgress, setPartnerProgress] = useState<PartnerProgressMap>({});
  const [skinSaving, setSkinSaving] = useState(false);
  const [petLoading, setPetLoading] = useState(false);
  const [petPickerOpen, setPetPickerOpen] = useState(false);
  const [badgesOpen, setBadgesOpen] = useState(false);
  const [badgeUnlocks, setBadgeUnlocks] = useState<PersistedBadgeUnlocks>({ badges: {}, companions: {} });
  const [petSaving, setPetSaving] = useState(false);
  const [petError, setPetError] = useState<string | null>(null);
  const [guideExercise, setGuideExercise] = useState<ExerciseGuideTarget | null>(null);
  const [focusCategory, setFocusCategory] = useState<Category | null>(null);
  const [skippedExerciseIds, setSkippedExerciseIds] = useState<string[]>([]);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const [trainingPlans, setTrainingPlans] = useState<TrainingPlan[]>([]);
  const [plansModalOpen, setPlansModalOpen] = useState(false);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [formPrefill, setFormPrefill] = useState<{
    exercise: Exercise;
    token: number;
    overrideWeightKg?: number;
    overrideReps?: number;
  } | null>(null);
  const [result, setResult] = useState<SyncResult>('done');
  // Items the script refused for good ("Couldn't save"), with Copy and Remove.
  const [failed, setFailed] = useState<FailedItem[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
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

  const refreshTrainingPlans = useCallback(
    () => forThisSession(services.loadTrainingPlans, (loaded) => setTrainingPlans(loaded.plans)),
    [forThisSession],
  );

  const handleCreatePlan = useCallback(async (input: CreateTrainingPlanInput): Promise<boolean> => {
    const generation = getSession()?.generation;
    const res = await services.createTrainingPlan(input);
    if (getSession()?.generation !== generation) return false;
    if (res.result === 'done' && res.plan) {
      setTrainingPlans((prev) => [res.plan!, ...prev.filter((p) => p.id !== res.plan!.id)]);
      return true;
    }
    return false;
  }, []);

  const handleDeletePlan = useCallback(async (planId: string): Promise<boolean> => {
    const generation = getSession()?.generation;
    const res = await services.deleteTrainingPlan(planId);
    if (getSession()?.generation !== generation) return false;
    if (res === 'done') {
      setTrainingPlans((prev) => prev.filter((p) => p.id !== planId));
      return true;
    }
    return false;
  }, []);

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
    // Fresh Workouts and catalog (with any canonical ids) after each successful sync.
    if (synced === 'done') await Promise.all([refreshHistory(), refreshCatalog()]);
    return synced;
  }, [refreshHistory, refreshCatalog, draftsDenied]);

  const lastTime = useMemo(
    () => findLastTime([...(history.rows?.workouts ?? []), ...history.waiting], catalog.aliases),
    [history, catalog.aliases],
  );

  const recent = useMemo(
    () => recentExercises([...(history.rows?.workouts ?? []), ...history.waiting], catalog.exercises, catalog.aliases),
    [history, catalog.exercises, catalog.aliases],
  );

  const petState = useMemo(() => computePetState([...(history.rows?.workouts ?? []), ...history.waiting]), [history]);

  const badgesSummary = useMemo(
    () => computeBadgesAndCollection([...(history.rows?.workouts ?? []), ...history.waiting], new Date(), badgeUnlocks),
    [history, badgeUnlocks],
  );

  useEffect(() => {
    services.getCachedBadgeUnlocks().then(setBadgeUnlocks);
  }, []);

  useEffect(() => {
    if (!badgesOpen) return;
    const unlockedBadges = badgesSummary.badges.filter((b) => b.unlocked).map((b) => b.id);
    const unlockedCompanions = badgesSummary.collection.filter((c) => c.unlocked).map((c) => c.id);
    services
      .syncBadgeUnlocks({ badges: unlockedBadges, companions: unlockedCompanions })
      .then((res) => {
        setBadgeUnlocks(res.unlocks);
      })
      .catch(() => {});
  }, [badgesOpen]);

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
      history: [...(history.rows?.workouts ?? []), ...history.waiting],
      completedIds,
      skippedIds: new Set(skippedExerciseIds),
      aliases: catalog.aliases,
      limit: 3,
    });
  }, [workout, activeCategory, catalog.exercises, catalog.aliases, history, completedIds, skippedExerciseIds]);

  const refreshPet = useCallback(async () => {
    const generation = getSession()?.generation;
    setPetLoading(true);
    try {
      const [loaded, progLoaded] = await Promise.all([services.loadPet(), services.loadPartnerProgress()]);
      if (getSession()?.generation !== generation) return;
      if (loaded.result === 'done' || loaded.pet !== null) {
        setPet(loaded.pet);
      }
      if (progLoaded.result === 'done' || Object.keys(progLoaded.progress).length > 0) {
        setPartnerProgress(progLoaded.progress);
      }
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    } finally {
      setPetLoading(false);
    }
  }, []);

  async function handleSavePet(nextPet: PetProfile) {
    setPetSaving(true);
    setPetError(null);
    try {
      const res = await services.savePet(nextPet);
      if (res.pet) {
        setPet(res.pet);
        setPetPickerOpen(false);
      } else {
        setPetError(t('couldNotSavePartner'));
      }
    } catch {
      setPetError(t('couldNotSavePartner'));
    } finally {
      setPetSaving(false);
    }
  }

  async function handleSelectSkin(species: PetSpecies, skin: PartnerSkinId) {
    setSkinSaving(true);
    setPetError(null);
    try {
      const res = await services.setPartnerSkin(species, skin);
      if (res.result === 'done' && res.progress) {
        setPartnerProgress(res.progress);
        setPet((prev) => (prev && prev.species === species ? { ...prev, skin } : prev));
      } else {
        setPetError(t('skinSaveError'));
      }
    } catch {
      setPetError(t('skinSaveError'));
    } finally {
      setSkinSaving(false);
    }
  }

  // Opening Log (and after any session change): the last answer "not a member" goes to Sign in.
  const open = useCallback(async () => {
    if (!getSignedInUser() || (await services.isMarkedNotMember())) {
      router.replace('/');
      return;
    }
    const generation = getSession()?.generation;
    services.getCachedPet().then((cached) => {
      if (getSession()?.generation === generation && cached !== null) {
        setPet(cached);
      }
    });
    services.getCachedPartnerProgress().then((cached) => {
      if (getSession()?.generation === generation && Object.keys(cached).length > 0) {
        setPartnerProgress(cached);
      }
    });
    void refreshPet();
    await forThisSession(services.openWorkout, setWorkout);
    await syncThenReadSheet(sync, async () => {
      await Promise.all([refreshHistory(), refreshCatalog(), refreshTrainingPlans()]);
    });
  }, [forThisSession, sync, refreshHistory, refreshCatalog, refreshTrainingPlans, refreshPet]);

  useEffect(() => {
    loadLogPreferences().then(setPreferences);
    open();
    const appState = AppState.addEventListener('change', (state) => state === 'active' && sync());
    const stopOnline = onOnline(sync);
    return () => {
      appState.remove();
      stopOnline();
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
    setPet(undefined);
    setPartnerProgress({});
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
    setTrainingPlans([]);
    setPlansModalOpen(false);
    setActivePlanId(null);
    setFormPrefill(null);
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
    setPlansModalOpen(false);
    setActivePlanId(planId);
    void start();
  };
  const addVoice = (note: NoteToSave) => change(() => services.addVoiceNotes(note.rawTexts), t('addedToWorkout'));
  const addSets = (sets: NewSet[]) => change(() => services.addSets(sets), t('addedToWorkout'));
  const remove = (itemId: string) =>
    change(async () => {
      const left = await services.removeWorkoutItem(itemId);
      return left && { ok: true, workout: left };
    });
  const repeat = (itemId: string) => {
    noteActivity();
    return change(() => services.repeatWorkoutItem(itemId), t('addedToWorkout'));
  };

  // Called straight from the Finish tap: queued on the phone, then sent.
  async function finish() {
    if (busy.current) return;
    busy.current = true;
    setBusyShown(true);
    const generation = getSession()?.generation;
    // An expired sign-in is renewed quietly if Google allows; otherwise the sync shows "Sign in again".
    // Offline, the Workout just waits.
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

  // The Finish tap: with unsaved Voice lines or Form input, first ask whether to add them.
  // While speech is still being finalised, it waits ("Still listening — one moment").
  // The editors' handles read their live drafts, not the last render.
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

  // "+ Add exercise": shown at once (offline too), sent before the Workout that uses it.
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

  const clearMessage = noteActivity;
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
      setActivePlanId(null);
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
          <>
            <Pressable
              accessibilityRole="button"
              style={[styles.startButton, busyShown && styles.buttonDisabled]}
              disabled={busyShown}
              onPress={start}
            >
              <Text style={styles.startButtonText}>{t('startWorkout')}</Text>
              <Text style={styles.startButtonHint}>{t('startWorkoutHint')}</Text>
            </Pressable>
            <PetCard
              pet={pet}
              state={petState}
              partnerXp={pet ? partnerXpForSpecies(partnerProgress, pet.species, petState.xp) : undefined}
              skin={
                pet
                  ? partnerProgress[pet.species]
                    ? activeSkinForSpecies(partnerProgress, pet.species)
                    : pet.skin
                  : undefined
              }
              loading={petLoading}
              badgeCount={badgesSummary.unlockedBadgeCount}
              onPressBadges={() => setBadgesOpen(true)}
              onPressPick={() => {
                setPetError(null);
                setPetPickerOpen(true);
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                trainingPlans.length > 0 ? `${t('managePlans')} (${trainingPlans.length})` : t('managePlans')
              }
              style={[styles.planEntryCard, busyShown && styles.buttonDisabled]}
              disabled={busyShown}
              onPress={() => setPlansModalOpen(true)}
            >
              <View style={styles.planEntryTextWrap}>
                <Text style={styles.planEntryTitle}>
                  {trainingPlans.length > 0 ? `${t('managePlans')} (${trainingPlans.length})` : t('managePlans')}
                </Text>
                <Text style={styles.planEntryHint}>{t('managePlansHint')}</Text>
              </View>
              <Text style={styles.restTimerChevron}>›</Text>
            </Pressable>
          </>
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
          <>
            <View style={styles.card}>
              <Text style={styles.dayTitle}>{t('staleTitle')}</Text>
              <Text style={styles.note}>{t('staleBody', { duration: formatMinutes(minutesSince(workout, now)) })}</Text>
            </View>
          </>
        )}
        {workout && preferences && (
          <>
            {!stale && (
              <Text style={styles.inProgress}>
                {t('workoutInProgress', { duration: formatMinutes(minutesSince(workout, now)) })}
              </Text>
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
              plans={trainingPlans}
              completedIds={completedIds}
              aliases={catalog.aliases}
              language={preferences.language}
              weightUnit={preferences.weightUnit}
              initialPlanId={activePlanId}
              onPickPlannedExercise={handlePickPlannedExercise}
              onOpenGuide={setGuideExercise}
            />
            {/* Both stay mounted so switching modes keeps each unsaved draft. */}
            <View key={`voice-${draftKey}`} style={[styles.modeContent, preferences.mode !== 'voice' && styles.hidden]}>
              <VoiceInput
                language={preferences.language}
                visible={preferences.mode === 'voice'}
                onSave={addVoice}
                onEdit={clearMessage}
                handle={voiceDraft}
                onDraftChange={voiceDraftChanged}
                draftKey={getSession() ? draftStorageKey(getSession()!.sub, workout.id, 'voice') : undefined}
                textDraftKey={getSession() ? draftStorageKey(getSession()!.sub, workout.id, 'text') : undefined}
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
                onEdit={clearMessage}
                handle={formDraft}
                onDraftChange={formDraftChanged}
                draftKey={getSession() ? draftStorageKey(getSession()!.sub, workout.id, 'form') : undefined}
                prefillRequest={formPrefill}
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
        {failed.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.dayTitle}>{t('couldNotSaveTitle')}</Text>
            <Text style={styles.note}>{t('couldNotSaveDesc')}</Text>
            {failed.map((item) => (
              <View key={item.id} style={styles.entry}>
                <Text style={styles.entryText}>{failedText(item)}</Text>
                {item.reason && <Text style={styles.warning}>{item.reason}</Text>}
                <View style={styles.actionButtons}>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.useButton}
                    onPress={async () => setCopied((await copyText(failedText(item))) ? item.id : null)}
                  >
                    <Text style={styles.useLink}>{copied === item.id ? t('copied') : t('copy')}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.useButton}
                    onPress={async () => {
                      await services.removeFailed(item.id);
                      setFailed(await services.failedItems());
                    }}
                  >
                    <Text style={styles.useLink}>{t('delete')}</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
      <BadgesModal visible={badgesOpen} summary={badgesSummary} pet={pet} onClose={() => setBadgesOpen(false)} />
      <TrainingPlansModal
        visible={plansModalOpen}
        plans={trainingPlans}
        catalog={catalog.exercises}
        language={preferences?.language ?? 'en-US'}
        weightUnit={preferences?.weightUnit ?? 'kg'}
        busy={busyShown}
        onClose={() => setPlansModalOpen(false)}
        onStartWithPlan={handleStartWithPlan}
        onCreatePlan={handleCreatePlan}
        onDeletePlan={handleDeletePlan}
      />
      <PetPickerModal
        visible={petPickerOpen}
        initialPet={pet ?? null}
        progress={partnerProgress}
        personalXp={petState.xp}
        unlockedSpecies={
          new Set<PetSpecies>([
            'shiba',
            'bear',
            'cat',
            ...badgesSummary.collection
              .filter((c) => c.unlocked && (c.id === 'fox' || c.id === 'otter' || c.id === 'owl'))
              .map((c) => c.id as PetSpecies),
          ])
        }
        unlockHints={
          Object.fromEntries(badgesSummary.collection.map((c) => [c.id, c.unlockHint])) as Partial<
            Record<PetSpecies, string>
          >
        }
        saving={petSaving}
        skinSaving={skinSaving}
        error={petError}
        onSave={handleSavePet}
        onSelectSkin={handleSelectSkin}
        onClose={() => setPetPickerOpen(false)}
      />
      <ExerciseGuideModal
        visible={!!guideExercise}
        exercise={guideExercise}
        language={preferences?.language ?? 'en-US'}
        weightUnit={preferences?.weightUnit ?? 'kg'}
        partner={
          pet
            ? {
                ...pet,
                skin: partnerProgress[pet.species] ? activeSkinForSpecies(partnerProgress, pet.species) : pet.skin,
              }
            : null
        }
        onClose={() => setGuideExercise(null)}
      />
      <Modal
        visible={confirmFinishOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmFinishOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            accessibilityLabel={t('keepTraining')}
            style={styles.backdrop}
            onPress={() => setConfirmFinishOpen(false)}
          />
          <View style={[styles.card, styles.modalCard]}>
            <Text style={styles.dayTitle}>{t('confirmFinishTitle')}</Text>
            <Text style={styles.note}>
              {(() => {
                if (!workout) return '';
                let sets = 0;
                let notes = 0;
                for (const item of workout.items) {
                  if (item.kind === 'sets') sets += item.sets.length;
                  else if (item.kind === 'voice') notes += 1;
                }
                if (sets + notes === 0) return t('confirmFinishEmptyBody');
                const duration = formatMinutes(minutesSince(workout, now));
                return notes > 0
                  ? t('confirmFinishBodyWithNotes', { duration, sets, notes })
                  : t('confirmFinishBody', { duration, sets });
              })()}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={busyShown}
              style={[styles.button, busyShown && styles.buttonDisabled]}
              onPress={() => {
                setConfirmFinishOpen(false);
                void finish();
              }}
            >
              <Text style={styles.buttonText}>{t('confirmFinishAction')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busyShown}
              style={[styles.softButton, busyShown && styles.buttonDisabled]}
              onPress={() => setConfirmFinishOpen(false)}
            >
              <Text style={styles.softButtonText}>{t('keepTraining')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}
