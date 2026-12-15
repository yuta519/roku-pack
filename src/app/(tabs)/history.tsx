import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Text, View } from 'react-native';

import type { WorkoutCard as Card } from '../../api-client';
import { getSession, getSignedInUser } from '../../auth';
import { AccountChangedError, services, type SyncResult } from '../../services';
import { useStyles } from '../../styles';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { SyncProblem } from '../../ui/SyncProblem';
import { useSessionChange } from '../../ui/use-session';
import { WorkoutCard } from '../../ui/WorkoutCard';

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

  const load = useCallback(async () => {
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
    load();
  });

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const user = getSignedInUser();
  return (
    <View style={styles.screen}>
      <ScreenHeader title="History" account />
      <FlatList
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        data={rows}
        keyExtractor={(row) => row.card.id}
        ListHeaderComponent={
          result === 'failed' ? <Text style={styles.warning}>Could not load your workouts.</Text> : <SyncProblem result={result} onSignedIn={load} />
        }
        ListEmptyComponent={result === 'notMember' ? undefined : <Text style={styles.note}>No workouts yet.</Text>}
        renderItem={({ item }) => <WorkoutCard card={item.card} name="You" avatarName={user?.name || user?.email} picture={user?.picture} waiting={item.waiting} />}
      />
    </View>
  );
}
