import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { getAccessToken, requestAccessToken, signInErrorMessage } from '../../auth';
import type { Entry } from '../../entry';
import { buildHistoryDays, type HistoryDay } from '../../history';
import { describeError, getSheetId, outbox, sheetsClient } from '../../services';
import type { SheetSetRow } from '../../sheets-client';
import { useStyles, type Styles } from '../../styles';
import { ScreenHeader } from '../../ui/ScreenHeader';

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
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [signInMessage, setSignInMessage] = useState<string | null>(null);
  // The last rows read without an error; a failed read shows them again.
  const lastGood = useRef<{ rows: Entry[]; sets: SheetSetRow[] }>({ rows: [], sets: [] });

  const load = useCallback(async () => {
    const sheetId = await getSheetId();
    if (!sheetId) {
      router.replace('/');
      return;
    }
    const waiting = await outbox.list();
    setNeedsSignIn(!getAccessToken());
    setLoadError(false);
    if (getAccessToken()) {
      try {
        // A sheet with no sets tab (made before version 1.1) gives no sets; any other error lands below.
        const [rows, sets] = await Promise.all([sheetsClient.readEntries(sheetId), sheetsClient.readSetRows(sheetId)]);
        lastGood.current = { rows, sets };
      } catch (error) {
        if (describeError(error) === 'needsSignIn') setNeedsSignIn(true);
        else setLoadError(true);
      }
    }
    setDays(buildHistoryDays(waiting, lastGood.current.rows, lastGood.current.sets, new Date()));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function onSignInAgain() {
    setSignInMessage(null);
    requestAccessToken().then(load, (e) => {
      setSignInMessage(signInErrorMessage(e));
    });
  }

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
            {needsSignIn && (
              <>
                <Pressable style={styles.button} onPress={onSignInAgain}>
                  <Text style={styles.buttonText}>Sign in again</Text>
                </Pressable>
                {signInMessage && <Text style={styles.note}>{signInMessage}</Text>}
              </>
            )}
            {loadError && <Text style={styles.warning}>Could not load the sheet.</Text>}
          </>
        }
        ListEmptyComponent={<Text style={styles.note}>No entries yet.</Text>}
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
