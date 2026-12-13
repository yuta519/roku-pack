import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';

import { getAccessToken, requestAccessToken, signInErrorMessage } from '../../auth';
import { isOnline, onOnline } from '../../connectivity';
import { DemoPanel } from '../../demo/DemoPanel';
import { DEMO_MODE } from '../../demo/demo-mode';
import { makeEntry, type Entry } from '../../entry';
import { findLastTime } from '../../last-time';
import { loadLogPreferences, saveLogMode, saveSpeechLanguage, type LogMode } from '../../log-preferences';
import { syncThenReadSheet } from '../../log/open-log';
import { noteLengthError, type NoteToSave } from '../../log/save-note';
import { Segmented } from '../../log/Segmented';
import { VoiceInput } from '../../log/VoiceInput';
import { WorkoutForm } from '../../log/WorkoutForm';
import {
  describeError,
  getSheetId,
  outbox,
  readSheetRows,
  replaceMissingSheet,
  syncOutbox,
  type SyncResult,
} from '../../services';
import type { SheetSetRow } from '../../sheets-client';
import { isSpeechAvailable, type SpeechLanguage } from '../../speech';
import { useStyles } from '../../styles';
import { ScreenHeader } from '../../ui/ScreenHeader';

const MODES: { value: LogMode; label: string }[] = [
  { value: 'voice', label: '🎙️ Voice' },
  { value: 'form', label: 'Form' },
];
const LANGUAGES: { value: SpeechLanguage; label: string }[] = [
  { value: 'en-US', label: 'EN' },
  { value: 'ja-JP', label: '日本語' },
];

export default function LogScreen() {
  const styles = useStyles();
  const [preferences, setPreferences] = useState<{ mode: LogMode; language: SpeechLanguage } | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<Entry[]>([]);
  // The sheet's rows for last time's numbers, kept in memory between reads.
  const [sheetRows, setSheetRows] = useState<{ workouts: Entry[]; sets: SheetSetRow[] }>({ workouts: [], sets: [] });
  const [result, setResult] = useState<SyncResult>('done');
  const [signInMessage, setSignInMessage] = useState<string | null>(null);
  const [creatingSheet, setCreatingSheet] = useState(false);
  // Refs, not state, so a second tap in the same moment is already blocked.
  const saving = useRef(false);
  const creating = useRef(false);

  // A failed read keeps the last good rows.
  const refreshSheetRows = useCallback(async () => {
    const rows = await readSheetRows();
    if (rows) setSheetRows(rows);
  }, []);

  // Returns the result, so opening Log can still read the sheet when the sync did not succeed.
  const sync = useCallback(async () => {
    const synced = await syncOutbox();
    setResult(synced);
    setWaiting(await outbox.list());
    // Fresh rows after each successful sync.
    if (synced === 'done') await refreshSheetRows();
    return synced;
  }, [refreshSheetRows]);

  const lastTime = useMemo(() => findLastTime(sheetRows.workouts, sheetRows.sets, waiting), [sheetRows, waiting]);

  useEffect(() => {
    loadLogPreferences().then(setPreferences);
    getSheetId().then(async (id) => {
      if (!id) {
        router.replace('/');
        return;
      }
      await syncThenReadSheet(sync, refreshSheetRows);
    });
    const appState = AppState.addEventListener('change', (state) => state === 'active' && sync());
    const stopOnline = onOnline(sync);
    return () => {
      appState.remove();
      stopOnline();
    };
  }, [sync, refreshSheetRows]);

  // Called straight from a Save tap. Resolves true once the note is stored on the phone.
  function saveNote(note: NoteToSave): Promise<boolean> {
    if (saving.current) return Promise.resolve(false);
    const tooLong = noteLengthError(note.rawText);
    if (tooLong) {
      setSaveMessage(tooLong);
      return Promise.resolve(false);
    }
    saving.current = true;
    setSignInMessage(null);
    // Ask Google now, inside the tap, so the popup is allowed. Offline, the entry just waits.
    const tokenReady =
      getAccessToken() || !isOnline()
        ? Promise.resolve()
        : requestAccessToken().catch((e) => setSignInMessage(signInErrorMessage(e)));
    return (async () => {
      try {
        await outbox.add({ ...makeEntry(note.rawText), ...(note.sets && { sets: note.sets }) });
      } catch {
        setSaveMessage('Could not save on this phone. Please try again.');
        return false;
      } finally {
        saving.current = false;
      }
      setSaveMessage('Saved');
      setWaiting(await outbox.list());
      tokenReady.then(sync);
      return true;
    })();
  }

  function changeMode(mode: LogMode) {
    setPreferences((current) => current && { ...current, mode });
    setSaveMessage(null);
    saveLogMode(mode);
  }

  function changeLanguage(language: SpeechLanguage) {
    setPreferences((current) => current && { ...current, language });
    saveSpeechLanguage(language);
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

  const clearSaveMessage = () => setSaveMessage(null);

  const showLanguage = preferences?.mode === 'voice' && isSpeechAvailable();

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title="Log"
        right={
          showLanguage && (
            <Segmented variant="pill" options={LANGUAGES} value={preferences.language} onChange={changeLanguage} />
          )
        }
      />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {preferences && (
          <>
            <Segmented options={MODES} value={preferences.mode} onChange={changeMode} />
            {/* Both stay mounted so switching modes keeps each unsaved draft. */}
            <View style={[styles.modeContent, preferences.mode !== 'voice' && styles.hidden]}>
              <VoiceInput
                language={preferences.language}
                visible={preferences.mode === 'voice'}
                onSave={saveNote}
                onEdit={clearSaveMessage}
              />
            </View>
            <View style={[styles.modeContent, preferences.mode !== 'form' && styles.hidden]}>
              <WorkoutForm lastTime={lastTime} onSave={saveNote} onEdit={clearSaveMessage} />
            </View>
          </>
        )}
        {saveMessage && <Text style={styles.status}>{saveMessage}</Text>}
        {waiting.length > 0 && <Text style={styles.status}>{waiting.length} waiting to sync</Text>}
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
      </ScrollView>
    </View>
  );
}
