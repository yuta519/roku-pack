import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { getAccessToken, requestAccessToken, signInErrorMessage } from '../auth';
import type { Entry } from '../entry';
import { buildHistory, type HistoryItem } from '../history';
import { describeError, getSheetId, outbox, sheetsClient } from '../services';
import { styles } from '../styles';

export default function HistoryScreen() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [signInMessage, setSignInMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sheetId = await getSheetId();
    if (!sheetId) {
      router.replace('/');
      return;
    }
    const waiting = await outbox.list();
    let rows: Entry[] = [];
    setNeedsSignIn(!getAccessToken());
    setLoadError(false);
    if (getAccessToken()) {
      try {
        rows = await sheetsClient.readEntries(sheetId);
      } catch (error) {
        if (describeError(error) === 'needsSignIn') setNeedsSignIn(true);
        else setLoadError(true);
      }
    }
    setItems(buildHistory(waiting, rows));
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
      {needsSignIn && (
        <>
          <Pressable style={styles.button} onPress={onSignInAgain}>
            <Text style={styles.buttonText}>Sign in again</Text>
          </Pressable>
          {signInMessage && <Text style={styles.note}>{signInMessage}</Text>}
        </>
      )}
      {loadError && <Text style={styles.warning}>Could not load the sheet.</Text>}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.note}>No entries yet.</Text>}
        renderItem={({ item }) => (
          <View style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: '#eee' }}>
            <Text style={styles.note}>
              {item.date}
              {item.waiting ? ' · waiting to sync' : ''}
            </Text>
            <Text style={{ fontSize: 18 }}>{item.raw_text}</Text>
          </View>
        )}
      />
    </View>
  );
}
