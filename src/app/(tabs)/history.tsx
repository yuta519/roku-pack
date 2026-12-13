import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { FlatList, Text, View } from 'react-native';

import type { History } from '../../api-client';
import { getIdToken, getSignedInUser } from '../../auth';
import { isOnline } from '../../connectivity';
import { buildHistoryDays, type HistoryDay } from '../../history';
import { AccountChangedError, services, type SyncResult } from '../../services';
import { useStyles, type Styles } from '../../styles';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { SyncProblem } from '../../ui/SyncProblem';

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
  const [problem, setProblem] = useState<SyncResult>('done');
  const [loadError, setLoadError] = useState(false);
  // The last rows read without an error, for the signed-in account only; a failed read shows them again.
  const lastGood = useRef<{ sub: string; rows: History } | null>(null);

  const load = useCallback(async () => {
    const user = getSignedInUser();
    if (!user) {
      router.replace('/');
      return;
    }
    if (lastGood.current?.sub !== user.sub) lastGood.current = null;
    setLoadError(false);
    setProblem(getIdToken() ? 'done' : 'needsSignIn');
    if (getIdToken() && isOnline()) {
      try {
        lastGood.current = await services.fetchHistory();
      } catch (error) {
        // A late answer for another account is dropped.
        if (error instanceof AccountChangedError) return;
        const result = await services.handleError(error);
        if (result === 'notMember') {
          // Not on the friends list: forget their rows and show only the message.
          lastGood.current = null;
          setDays([]);
          setProblem('notMember');
          return;
        }
        if (result === 'failed') setLoadError(true);
        else setProblem(result);
      }
    }
    if (getSignedInUser()?.sub !== user.sub) return;
    const rows = lastGood.current?.rows ?? { workouts: [], sets: [] };
    setDays(buildHistoryDays(await services.waitingEntries(), rows.workouts, rows.sets, new Date()));
  }, []);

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
            <SyncProblem result={problem} onSignedIn={load} />
            {loadError && <Text style={styles.warning}>Could not load your workouts.</Text>}
          </>
        }
        ListEmptyComponent={problem === 'notMember' ? undefined : <Text style={styles.note}>No entries yet.</Text>}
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
