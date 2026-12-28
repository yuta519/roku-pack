import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import type { PetProfile } from '@/domain/pet/pet';
import { detectWeightPrs } from '@/domain/progress';
import type { WeightUnit } from '@/domain/weight-unit';
import { AnalyticsView } from '@/features/history/AnalyticsView';
import { EditSetsModal } from '@/features/history/EditSetsModal';
import { MonthCalendar } from '@/features/history/MonthCalendar';
import { ProgressView } from '@/features/history/ProgressView';
import { setPendingRepeatWorkout } from '@/features/log/repeat-workout';
import type { WorkoutCard as Card, Exercise, WorkoutComment, WorkoutSet } from '@/infra/api-client';
import { getSession, getSignedInUser } from '@/infra/auth';
import { loadEditableProfile, subscribeEditableProfile } from '@/infra/editable-profile-storage';
import { loadLogPreferences, subscribeLanguage, subscribeWeightUnit } from '@/infra/log-preferences';
import { AccountChangedError, type SyncResult, services } from '@/infra/services';
import type { SpeechLanguage } from '@/infra/speech';
import { useI18n } from '@/ui/i18n';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { SyncProblem } from '@/ui/SyncProblem';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';
import { useSessionChange } from '@/ui/use-session';
import { WorkoutCard } from '@/ui/WorkoutCard';

type Row = { card: Card; waiting: boolean };

const HISTORY_PAGE_SIZE = 10;

const startedMs = (card: Card) => Date.parse(card.started_at) || 0;

// The user's own Workouts, newest first; one still waiting to be sent shows once, as waiting.
function historyRows(waiting: Card[], saved: Card[]): Row[] {
  const waitingIds = new Set(waiting.map((c) => c.id));
  return [
    ...waiting.map((card) => ({ card, waiting: true })),
    ...saved.filter((c) => !waitingIds.has(c.id)).map((card) => ({ card, waiting: false })),
  ].sort((a, b) => startedMs(b.card) - startedMs(a.card));
}

export default function HistoryScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  const [rows, setRows] = useState<Row[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const [result, setResult] = useState<SyncResult>('done');
  const [refreshing, setRefreshing] = useState(false);
  const loadingRef = useRef(false);
  const [tab, setTab] = useState<'workouts' | 'progress' | 'analytics'>('workouts');
  const [selectedProgressExerciseId, setSelectedProgressExerciseId] = useState<string | null>(null);
  const [bodyWeightKg, setBodyWeightKg] = useState<number | null>(null);
  const [pet, setPet] = useState<PetProfile | null>(null);
  // The calendar is the default view; tapping a day filters the list below to that day.
  const now = new Date();
  const [calendar, setCalendar] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE);
  // Exercise names follow the EN/日本語 switch on Log.
  const [language, setLanguage] = useState<SpeechLanguage>('en-US');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');

  useEffect(() => subscribeWeightUnit(setWeightUnit), []);
  useEffect(() => subscribeLanguage(setLanguage), []);
  useEffect(() => subscribeEditableProfile((p) => setBodyWeightKg(p.weightKg)), []);
  const [convertingIds, setConvertingIds] = useState<Record<string, boolean>>({});
  const [convertNotice, setConvertNotice] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [deletingCard, setDeletingCard] = useState<Card | null>(null);
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const load = useCallback(async () => {
    loadLogPreferences().then((p) => {
      setLanguage(p.language);
      setWeightUnit(p.weightUnit);
    });
    if (!getSignedInUser()) {
      router.replace('/');
      return;
    }
    if (loadingRef.current) return;
    loadingRef.current = true;
    setRefreshing(true);
    // Answers are shown only if the session is the same when they arrive.
    const generation = getSession()?.generation;
    services.getCachedPet().then((cached) => {
      if (getSession()?.generation === generation) setPet(cached);
    });
    loadEditableProfile().then((p) => {
      if (getSession()?.generation === generation) setBodyWeightKg(p.weightKg);
    });
    services
      .loadMyProfile()
      .then((res) => {
        if (getSession()?.generation !== generation) return;
        if (res.result === 'done') setBodyWeightKg(res.profile.weightKg);
      })
      .catch(() => {});
    try {
      const [loaded, exLoaded] = await Promise.all([services.loadHistory(), services.loadExercises()]);
      if (getSession()?.generation !== generation) return;
      setResult(loaded.result);
      setExercises(exLoaded.exercises);
      setAliases(exLoaded.aliases);
      // Not on the friends list: show only the message.
      setRows(loaded.result === 'notMember' ? [] : historyRows(loaded.waiting, loaded.rows?.workouts ?? []));
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    } finally {
      loadingRef.current = false;
      setRefreshing(false);
    }
  }, []);

  const handleRefresh = useCallback(() => {
    load();
  }, [load]);

  // Another account, a sign-out or a denial: clear at once, then load for the new session.
  useSessionChange(() => {
    setRows([]);
    setExercises([]);
    setAliases({});
    setResult('done');
    setBodyWeightKg(null);
    setSelectedProgressExerciseId(null);
    setConvertingIds({});
    setEditingCard(null);
    setDeletingCard(null);
    setMutatingId(null);
    setMutationError(null);
    setVisibleCount(HISTORY_PAGE_SIZE);
    load();
  });

  const convertVoiceNotes = useCallback(
    async (workoutId: string) => {
      const generation = getSession()?.generation;
      setConvertNotice(null);
      setConvertingIds((prev) => ({ ...prev, [workoutId]: true }));
      try {
        const res = await services.convertWorkoutVoiceNotes(workoutId);
        if (getSession()?.generation !== generation) return;
        if (res.result === 'done') {
          if (res.converted === 0) {
            setConvertNotice(
              'No sets could be matched from those voice notes. Check Apps Script Executions logs for details.',
            );
          }
          await load();
        } else if (res.result === 'failed') {
          setConvertNotice('Could not convert voice notes right now.');
        } else {
          setResult(res.result);
        }
      } catch (error) {
        if (!(error instanceof AccountChangedError)) throw error;
      } finally {
        setConvertingIds((prev) => {
          const next = { ...prev };
          delete next[workoutId];
          return next;
        });
      }
    },
    [load],
  );

  const handleSaveSets = useCallback(
    async (sets: WorkoutSet[]) => {
      if (!editingCard) return;
      const workoutId = editingCard.id;
      const generation = getSession()?.generation;
      setMutationError(null);
      setMutatingId(workoutId);
      try {
        const res = await services.updateWorkoutSets(workoutId, sets);
        if (getSession()?.generation !== generation) return;
        if (res === 'done') {
          setEditingCard(null);
          await load();
        } else if (res === 'offline') {
          setMutationError('You are offline. Connect to save changes.');
        } else if (res === 'failed') {
          setMutationError('Could not save changes right now.');
        } else {
          setEditingCard(null);
          setResult(res);
        }
      } catch (error) {
        if (!(error instanceof AccountChangedError)) throw error;
      } finally {
        setMutatingId((current) => (current === workoutId ? null : current));
      }
    },
    [editingCard, load],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!deletingCard) return;
    const workoutId = deletingCard.id;
    const generation = getSession()?.generation;
    setMutationError(null);
    setMutatingId(workoutId);
    try {
      const res = await services.deleteWorkout(workoutId);
      if (getSession()?.generation !== generation) return;
      if (res === 'done') {
        setDeletingCard(null);
        await load();
      } else if (res === 'offline') {
        setMutationError('You are offline. Connect to delete this workout.');
      } else if (res === 'failed') {
        setMutationError('Could not delete this workout right now.');
      } else {
        setDeletingCard(null);
        setResult(res);
      }
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    } finally {
      setMutatingId((current) => (current === workoutId ? null : current));
    }
  }, [deletingCard, load]);

  const handleAddComment = useCallback(async (card: Card, body: string): Promise<boolean> => {
    const generation = getSession()?.generation;
    const previousComments = card.comments ?? [];
    const tempId = `temp-${Date.now()}`;
    const optimistic: WorkoutComment = {
      id: tempId,
      workout_id: card.id,
      author: getSignedInUser()?.name ?? 'You',
      isYou: true,
      body,
      created_at: new Date().toISOString(),
    };
    setRows((current) =>
      current.map((r) =>
        r.card.id === card.id ? { ...r, card: { ...r.card, comments: [...(r.card.comments ?? []), optimistic] } } : r,
      ),
    );
    try {
      const res = await services.addComment(card.id, body);
      if (getSession()?.generation !== generation) return false;
      if (res.result === 'done' && res.comment) {
        const saved = res.comment;
        setRows((current) =>
          current.map((r) =>
            r.card.id === card.id
              ? {
                  ...r,
                  card: { ...r.card, comments: (r.card.comments ?? []).map((c) => (c.id === tempId ? saved : c)) },
                }
              : r,
          ),
        );
        return true;
      }
      setRows((current) =>
        current.map((r) => (r.card.id === card.id ? { ...r, card: { ...r.card, comments: previousComments } } : r)),
      );
      setResult(res.result);
      return false;
    } catch (error) {
      if (error instanceof AccountChangedError) return false;
      setRows((current) =>
        current.map((r) => (r.card.id === card.id ? { ...r, card: { ...r.card, comments: previousComments } } : r)),
      );
      return false;
    }
  }, []);

  const handleDeleteComment = useCallback(async (card: Card, commentId: string) => {
    const generation = getSession()?.generation;
    const previousComments = card.comments ?? [];
    setRows((current) =>
      current.map((r) =>
        r.card.id === card.id
          ? { ...r, card: { ...r.card, comments: (r.card.comments ?? []).filter((c) => c.id !== commentId) } }
          : r,
      ),
    );
    try {
      const res = await services.deleteComment(commentId);
      if (getSession()?.generation !== generation) return;
      if (res !== 'done') {
        setRows((current) =>
          current.map((r) => (r.card.id === card.id ? { ...r, card: { ...r.card, comments: previousComments } } : r)),
        );
        setResult(res);
      }
    } catch (error) {
      if (error instanceof AccountChangedError) return;
      setRows((current) =>
        current.map((r) => (r.card.id === card.id ? { ...r, card: { ...r.card, comments: previousComments } } : r)),
      );
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const user = getSignedInUser();
  const cards = useMemo(() => rows.map((row) => row.card), [rows]);
  const prsByWorkout = useMemo(() => detectWeightPrs(cards, aliases), [cards, aliases]);
  const activeDates = new Set(rows.map((row) => row.card.date));
  const shown = useMemo(() => (selected ? rows.filter((row) => row.card.date === selected) : rows), [rows, selected]);
  const visibleRows = useMemo(() => shown.slice(0, visibleCount), [shown, visibleCount]);
  const headerControls = (
    <>
      {result === 'failed' ? (
        <Text style={styles.warning}>{t('historyLoadError')}</Text>
      ) : (
        <SyncProblem result={result} onSignedIn={load} />
      )}
      {convertNotice && <Text style={styles.warning}>{convertNotice}</Text>}
      {result !== 'notMember' && (
        <View style={styles.segmented}>
          <Pressable
            style={[styles.segment, tab === 'workouts' && styles.segmentSelected]}
            onPress={() => setTab('workouts')}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'workouts' }}
          >
            <Text style={[styles.segmentText, tab === 'workouts' && styles.segmentTextSelected]}>
              {t('segmentWorkouts')}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segment, tab === 'progress' && styles.segmentSelected]}
            onPress={() => setTab('progress')}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'progress' }}
          >
            <Text style={[styles.segmentText, tab === 'progress' && styles.segmentTextSelected]}>
              {t('segmentProgress')}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.segment, tab === 'analytics' && styles.segmentSelected]}
            onPress={() => setTab('analytics')}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'analytics' }}
          >
            <Text style={[styles.segmentText, tab === 'analytics' && styles.segmentTextSelected]}>
              {t('segmentAnalytics')}
            </Text>
          </Pressable>
        </View>
      )}
    </>
  );
  return (
    <View style={styles.screen}>
      <ScreenHeader
        title={t('tabHistory')}
        account
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('refresh')}
            disabled={refreshing}
            style={[
              styles.headerButton,
              refreshing && styles.buttonDisabled,
              { flexDirection: 'row', alignItems: 'center', gap: 6 },
            ]}
            onPress={handleRefresh}
          >
            {refreshing ? (
              <>
                <ActivityIndicator size="small" color={theme.accent} />
                <Text style={styles.headerButtonText}>{t('refreshing')}</Text>
              </>
            ) : (
              <Text style={styles.headerButtonText}>{t('refresh')}</Text>
            )}
          </Pressable>
        }
      />
      {tab === 'analytics' && result !== 'notMember' ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.accent}
              colors={[theme.accent]}
            />
          }
        >
          {headerControls}
          <AnalyticsView
            cards={cards}
            catalog={exercises}
            aliases={aliases}
            language={language}
            weightUnit={weightUnit}
            bodyWeightKg={bodyWeightKg}
            onSelectExercise={(exerciseId) => {
              setSelectedProgressExerciseId(exerciseId);
              setTab('progress');
            }}
          />
        </ScrollView>
      ) : tab === 'progress' && result !== 'notMember' ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.accent}
              colors={[theme.accent]}
            />
          }
        >
          {headerControls}
          <ProgressView
            cards={cards}
            aliases={aliases}
            language={language}
            weightUnit={weightUnit}
            initialExerciseId={selectedProgressExerciseId}
            partner={pet}
          />
        </ScrollView>
      ) : (
        <FlatList
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          data={visibleRows}
          keyExtractor={(row) => row.card.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.accent}
              colors={[theme.accent]}
            />
          }
          ListHeaderComponent={
            <>
              {headerControls}
              {result !== 'notMember' && (
                <MonthCalendar
                  year={calendar.year}
                  month={calendar.month}
                  activeDates={activeDates}
                  selected={selected}
                  onMonthChange={(year, month) => setCalendar({ year, month })}
                  onSelect={(day) => {
                    setSelected(day);
                    setVisibleCount(HISTORY_PAGE_SIZE);
                  }}
                />
              )}
              {selected && (
                <Pressable
                  style={styles.textLinkButton}
                  onPress={() => {
                    setSelected(null);
                    setVisibleCount(HISTORY_PAGE_SIZE);
                  }}
                >
                  <Text style={styles.textLink}>{t('showAllWorkouts', { date: selected })}</Text>
                </Pressable>
              )}
            </>
          }
          ListEmptyComponent={
            result === 'notMember' ? undefined : (
              <Text style={styles.note}>
                {refreshing ? t('loading') : selected ? t('noWorkoutOnDay') : t('noWorkoutsYet')}
              </Text>
            )
          }
          renderItem={({ item }) => (
            <WorkoutCard
              card={item.card}
              name={t('you')}
              avatarName={user?.name || user?.email}
              picture={user?.picture}
              waiting={item.waiting}
              language={language}
              weightUnit={weightUnit}
              converting={!!convertingIds[item.card.id]}
              busy={mutatingId === item.card.id}
              prExerciseIds={prsByWorkout.get(item.card.id)}
              aliases={aliases}
              isOwnWorkout={true}
              onAddComment={!item.waiting ? (body) => handleAddComment(item.card, body) : undefined}
              onDeleteComment={!item.waiting ? (commentId) => handleDeleteComment(item.card, commentId) : undefined}
              onConvertVoiceNotes={
                !item.waiting && item.card.voice_notes.length > 0 && item.card.sets.length === 0
                  ? () => convertVoiceNotes(item.card.id)
                  : undefined
              }
              onEditSets={
                !item.waiting && item.card.sets.length > 0
                  ? () => {
                      setMutationError(null);
                      setEditingCard(item.card);
                    }
                  : undefined
              }
              onDelete={
                !item.waiting
                  ? () => {
                      setMutationError(null);
                      setDeletingCard(item.card);
                    }
                  : undefined
              }
              onRepeat={
                item.card.sets.length > 0
                  ? (card) => {
                      setPendingRepeatWorkout(card);
                      router.push('/log');
                    }
                  : undefined
              }
            />
          )}
          ListFooterComponent={
            shown.length > visibleCount ? (
              <Pressable
                accessibilityRole="button"
                style={styles.softButton}
                onPress={() => setVisibleCount((c) => c + HISTORY_PAGE_SIZE)}
              >
                <Text style={styles.softButtonText}>{t('loadMore')}</Text>
              </Pressable>
            ) : undefined
          }
        />
      )}
      <EditSetsModal
        card={editingCard}
        catalog={exercises}
        language={language}
        weightUnit={weightUnit}
        busy={!!editingCard && mutatingId === editingCard.id}
        error={mutationError}
        onCancel={() => {
          if (mutatingId) return;
          setEditingCard(null);
          setMutationError(null);
        }}
        onSave={handleSaveSets}
      />
      <Modal
        visible={!!deletingCard}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!mutatingId) setDeletingCard(null);
        }}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            accessibilityLabel={t('close')}
            style={styles.backdrop}
            onPress={() => {
              if (!mutatingId) setDeletingCard(null);
            }}
          />
          <View style={[styles.card, styles.modalCard]}>
            <Text style={styles.dayTitle}>{t('deleteWorkoutTitle')}</Text>
            <Text style={styles.note}>{t('deleteWorkoutBody')}</Text>
            {mutationError && <Text style={styles.warning}>{mutationError}</Text>}
            <View style={styles.buttonRow}>
              <Pressable
                accessibilityRole="button"
                disabled={!!mutatingId}
                style={[styles.softButton, styles.buttonInRow, !!mutatingId && styles.buttonDisabled]}
                onPress={() => {
                  setDeletingCard(null);
                  setMutationError(null);
                }}
              >
                <Text style={styles.softButtonText}>{t('cancel')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={!!mutatingId}
                style={[styles.dangerButton, styles.buttonInRow, !!mutatingId && styles.buttonDisabled]}
                onPress={handleConfirmDelete}
              >
                <Text style={styles.dangerButtonText}>{mutatingId ? t('deleting') : t('delete')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
