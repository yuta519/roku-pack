import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import type { WorkoutCard as Card } from '@/infra/api-client';
import { getSession, getSignedInUser } from '@/infra/auth';
import { loadLogPreferences } from '@/infra/log-preferences';
import type { WeightUnit } from '@/domain/weight-unit';
import { AccountChangedError, services, type SyncResult } from '@/infra/services';
import type { SpeechLanguage } from '@/infra/speech';
import { useStyles } from '@/ui/styles';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { SyncProblem } from '@/ui/SyncProblem';
import { useSessionChange } from '@/ui/use-session';
import { MonthCalendar } from '@/features/history/MonthCalendar';
import { WorkoutCard } from '@/ui/WorkoutCard';

type Row = { card: Card; waiting: boolean };

const startedMs = (card: Card) => Date.parse(card.started_at) || 0;

// The user's own Workouts, newest first; one still waiting to be sent shows once, as waiting.
function historyRows(waiting: Card[], saved: Card[]): Row[] {
  const waitingIds = new Set(waiting.map((c) => c.id));
  return [...waiting.map((card) => ({ card, waiting: true })), ...saved.filter((c) => !waitingIds.has(c.id)).map((card) => ({ card, waiting: false }))].sort(
    (a, b) => startedMs(b.card) - startedMs(a.card),
  );
}

export default function HistoryScreen() {
  const styles = useStyles();
  const [rows, setRows] = useState<Row[]>([]);
  const [result, setResult] = useState<SyncResult>('done');
  // The calendar is the default view; tapping a day filters the list below to that day.
  const now = new Date();
  const [calendar, setCalendar] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState<string | null>(null);
  // Exercise names follow the EN/日本語 switch on Log.
  const [language, setLanguage] = useState<SpeechLanguage>('en-US');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');
  const [convertingIds, setConvertingIds] = useState<Record<string, boolean>>({});
  const [convertNotice, setConvertNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    loadLogPreferences().then((p) => {
      setLanguage(p.language);
      setWeightUnit(p.weightUnit);
    });
    if (!getSignedInUser()) {
      router.replace('/');
      return;
    }
    // Answers are shown only if the session is the same when they arrive.
    const generation = getSession()?.generation;
    try {
      const loaded = await services.loadHistory();
      if (getSession()?.generation !== generation) return;
      setResult(loaded.result);
      // Not on the friends list: show only the message.
      setRows(loaded.result === 'notMember' ? [] : historyRows(loaded.waiting, loaded.rows?.workouts ?? []));
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    }
  }, []);

  // Another account, a sign-out or a denial: clear at once, then load for the new session.
  useSessionChange(() => {
    setRows([]);
    setResult('done');
    setConvertingIds({});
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
            setConvertNotice('No sets could be matched from those voice notes. Check Apps Script Executions logs for details.');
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

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const user = getSignedInUser();
  const activeDates = new Set(rows.map((row) => row.card.date));
  const shown = selected ? rows.filter((row) => row.card.date === selected) : rows;
  return (
    <View style={styles.screen}>
      <ScreenHeader title="History" account />
      <FlatList
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        data={shown}
        keyExtractor={(row) => row.card.id}
        ListHeaderComponent={
          <>
            {result === 'failed' ? <Text style={styles.warning}>Could not load your workouts.</Text> : <SyncProblem result={result} onSignedIn={load} />}
            {convertNotice && <Text style={styles.warning}>{convertNotice}</Text>}
            {result !== 'notMember' && (
              <MonthCalendar
                year={calendar.year}
                month={calendar.month}
                activeDates={activeDates}
                selected={selected}
                onMonthChange={(year, month) => setCalendar({ year, month })}
                onSelect={setSelected}
              />
            )}
            {selected && (
              <Pressable style={styles.textLinkButton} onPress={() => setSelected(null)}>
                <Text style={styles.textLink}>{selected} — show all workouts</Text>
              </Pressable>
            )}
          </>
        }
        ListEmptyComponent={
          result === 'notMember' ? undefined : <Text style={styles.note}>{selected ? 'No workout on this day.' : 'No workouts yet.'}</Text>
        }
        renderItem={({ item }) => (
          <WorkoutCard
            card={item.card}
            name="You"
            avatarName={user?.name || user?.email}
            picture={user?.picture}
            waiting={item.waiting}
            language={language}
            weightUnit={weightUnit}
            converting={!!convertingIds[item.card.id]}
            onConvertVoiceNotes={
              !item.waiting && item.card.voice_notes.length > 0 && item.card.sets.length === 0
                ? () => convertVoiceNotes(item.card.id)
                : undefined
            }
          />
        )}
      />
    </View>
  );
}
