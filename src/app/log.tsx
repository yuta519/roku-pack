import { Link, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, TextInput, View } from 'react-native';

import { getAccessToken, requestAccessToken, signInErrorMessage } from '../auth';
import { isOnline, onOnline } from '../connectivity';
import { DemoPanel } from '../demo/DemoPanel';
import { DEMO_MODE } from '../demo/demo-mode';
import { makeEntry } from '../entry';
import { describeError, getSheetId, outbox, replaceMissingSheet, syncOutbox, type SyncResult } from '../services';
import { styles } from '../styles';

// Well under the Sheets limit of 50,000 characters per cell; a longer note would block the queue.
const MAX_NOTE_LENGTH = 5000;

export default function LogScreen() {
  const [text, setText] = useState('');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [waitingCount, setWaitingCount] = useState(0);
  const [result, setResult] = useState<SyncResult>('done');
  const [signInMessage, setSignInMessage] = useState<string | null>(null);
  const [creatingSheet, setCreatingSheet] = useState(false);
  // Refs, not state, so a second tap in the same moment is already blocked.
  const saving = useRef(false);
  const creating = useRef(false);

  const sync = useCallback(async () => {
    setResult(await syncOutbox());
    setWaitingCount((await outbox.list()).length);
  }, []);

  useEffect(() => {
    getSheetId().then((id) => (id ? sync() : router.replace('/')));
    const appState = AppState.addEventListener('change', (state) => state === 'active' && sync());
    const stopOnline = onOnline(sync);
    return () => {
      appState.remove();
      stopOnline();
    };
  }, [sync]);

  function onSave() {
    // trim() only to skip a blank note; raw_text keeps exactly what was typed.
    if (!text.trim() || saving.current) return;
    saving.current = true;
    setSignInMessage(null);
    // Ask Google now, inside the tap, so the popup is allowed. Offline, the entry just waits.
    const tokenReady =
      getAccessToken() || !isOnline()
        ? Promise.resolve()
        : requestAccessToken().catch((e) => setSignInMessage(signInErrorMessage(e)));
    (async () => {
      try {
        await outbox.add(makeEntry(text));
      } catch {
        setSaveMessage('Could not save on this phone. Please try again.');
        return;
      } finally {
        saving.current = false;
      }
      // Keep anything typed while saving.
      setText((current) => (current === text ? '' : current));
      setSaveMessage('Saved');
      setWaitingCount((await outbox.list()).length);
      await tokenReady;
      await sync();
    })();
  }

  function onSignInAgain() {
    setSignInMessage(null);
    requestAccessToken().then(sync, (e) => {
      setSignInMessage(signInErrorMessage(e));
    });
  }

  function onCreateSheet() {
    if (creating.current) return;
    creating.current = true;
    setCreatingSheet(true);
    replaceMissingSheet()
      .then(sync, (error) => setResult(describeError(error) === 'needsSignIn' ? 'needsSignIn' : 'sheetMissing'))
      .finally(() => {
        creating.current = false;
        setCreatingSheet(false);
      });
  }

  return (
    <View style={styles.screen}>
      <TextInput
        style={styles.textBox}
        multiline
        autoFocus
        maxLength={MAX_NOTE_LENGTH}
        placeholder="e.g. bench 60 kilo 10 reps then 8"
        value={text}
        onChangeText={(value) => {
          setText(value);
          setSaveMessage(null);
        }}
      />
      <Pressable style={styles.button} onPress={onSave}>
        <Text style={styles.buttonText}>Save</Text>
      </Pressable>
      {saveMessage && <Text style={styles.note}>{saveMessage}</Text>}
      {waitingCount > 0 && <Text style={styles.note}>{waitingCount} waiting to sync</Text>}
      {result === 'failed' && <Text style={styles.warning}>Could not sync, will retry.</Text>}
      {result === 'needsSignIn' && (
        <>
          <Pressable style={styles.button} onPress={onSignInAgain}>
            <Text style={styles.buttonText}>Sign in again</Text>
          </Pressable>
          {signInMessage && <Text style={styles.note}>{signInMessage}</Text>}
        </>
      )}
      {result === 'sheetMissing' && (
        <>
          <Text style={styles.warning}>Sheet missing. Create a new one?</Text>
          <Pressable
            style={[styles.button, creatingSheet && styles.buttonDisabled]}
            disabled={creatingSheet}
            onPress={onCreateSheet}
          >
            <Text style={styles.buttonText}>{creatingSheet ? 'Creating…' : 'Create new sheet'}</Text>
          </Pressable>
        </>
      )}
      {DEMO_MODE && <DemoPanel />}
      <Link href="/history" style={styles.link}>
        History
      </Link>
    </View>
  );
}
