import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Text, View } from 'react-native';

import { getSession, getSignedInUser } from '../../auth';
import { buildHistoryDays, type HistoryDay } from '../../history';
import { AccountChangedError, services, type SyncResult } from '../../services';
import { useStyles, type Styles } from '../../styles';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { SyncProblem } from '../../ui/SyncProblem';
import { useSessionChange } from '../../ui/use-session';

// "2 exercises · 5 sets · 2,915 kg" with the numbers in bold.
function DayStats({ stats, styles }: { stats: string; styles: Styles }) {
  return (
    <Text style={styles.statsText}>
      {stats.split(' · ').map((part, index) => {
        const [, number, words] = /^([\d,.]+) (.*)$/.exec(part) ?? [, '', part];
        return (
          <Text key={index}>
            {index > 0 && ' · '}
            <Text style={styles.statsNumber}>{number}</Text> {words}
          </Text>
        );
      })}
    </Text>
  );
}

export default function HistoryScreen() {
  const styles = useStyles();
  const [days, setDays] = useState<HistoryDay[]>([]);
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
      const rows = loaded.rows ?? { workouts: [], sets: [] };
      // Not on the friends list: show only the message.
      setDays(loaded.result === 'notMember' ? [] : buildHistoryDays(loaded.waiting, rows.workouts, rows.sets, new Date()));
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    }
  }, []);

  // Another account, a sign-out or a denial: clear at once, then load for the new session.
  useSessionChange(() => {
    setDays([]);
    setResult('done');
    load();
  });

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={styles.screen}>
      <ScreenHeader title="History" />
      <FlatList
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        data={days}
        keyExtractor={(day) => day.date || 'no-date'}
        ListHeaderComponent={
          <>
            {result === 'failed' ? (
              <Text style={styles.warning}>Could not load your workouts.</Text>
            ) : (
              <SyncProblem result={result} onSignedIn={load} />
            )}
          </>
        }
        ListEmptyComponent={result === 'notMember' ? undefined : <Text style={styles.note}>No entries yet.</Text>}
        renderItem={({ item: day }) => (
          <View style={styles.card}>
            <Text style={styles.dayTitle}>{day.title}</Text>
            {day.stats && <DayStats stats={day.stats} styles={styles} />}
            {day.items.map((item) => (
              <View key={item.id} style={styles.entry}>
                <Text style={styles.entryText}>
                  {item.raw_text}
                  {item.waiting && <Text style={styles.waitingText}> · waiting to sync</Text>}
                </Text>
              </View>
            ))}
          </View>
        )}
      />
    </View>
  );
}
