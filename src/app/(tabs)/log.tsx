import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';

import type { History } from '../../api-client';
import { getIdToken, getSignedInUser, renewSignIn } from '../../auth';
import { copyText } from '../../clipboard';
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
import { services, type SyncResult } from '../../services';
import { isSpeechAvailable, type SpeechLanguage } from '../../speech';
import { useStyles } from '../../styles';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { SyncProblem } from '../../ui/SyncProblem';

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
  // The account's own rows for last time's numbers, kept in memory between reads, for that account only.
  const [history, setHistory] = useState<{ sub: string; rows: History } | null>(null);
  const [result, setResult] = useState<SyncResult>('done');
  // Entries the script refused for good ("Couldn't save"), with Copy and Remove.
  const [failed, setFailed] = useState<Entry[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  // A ref, not state, so a second tap in the same moment is already blocked.
  const saving = useRef(false);

  // A failed read keeps the last good rows.
  const refreshHistory = useCallback(async () => {
    const read = await services.readHistory();
    if (read) setHistory(read);
  }, []);

  // Returns the result, so opening Log can still read when the sync did not succeed.
  const sync = useCallback(async () => {
    const synced = await services.syncOutbox();
    setResult(synced);
    setWaiting(await services.waitingEntries());
    setFailed(await services.failedEntries());
    // Not on the friends list: forget their rows for last time.
    if (synced === 'notMember') setHistory(null);
    // Fresh rows after each successful sync.
    if (synced === 'done') await refreshHistory();
    return synced;
  }, [refreshHistory]);

  const lastTime = useMemo(() => {
    const rows = history && history.sub === getSignedInUser()?.sub ? history.rows : { workouts: [], sets: [] };
    return findLastTime(rows.workouts, rows.sets, waiting);
  }, [history, waiting]);

  useEffect(() => {
    loadLogPreferences().then(setPreferences);
    if (!getSignedInUser()) {
      router.replace('/');
      return;
    }
    // The last answer was "not a member": Sign in shows the message and another-account choice.
    services.isMarkedNotMember().then((notMember) => {
      if (notMember) router.replace('/');
      else syncThenReadSheet(sync, refreshHistory);
    });
    const appState = AppState.addEventListener('change', (state) => state === 'active' && sync());
    const stopOnline = onOnline(sync);
    return () => {
      appState.remove();
      stopOnline();
    };
  }, [sync, refreshHistory]);

  // Called straight from a Save tap. Resolves true once the note is stored on the phone.
  function saveNote(note: NoteToSave): Promise<boolean> {
    if (saving.current) return Promise.resolve(false);
    const tooLong = noteLengthError(note.rawText);
    if (tooLong) {
      setSaveMessage(tooLong);
      return Promise.resolve(false);
    }
    const outbox = services.currentOutbox();
    if (!outbox) return Promise.resolve(false);
    saving.current = true;
    // An expired sign-in is renewed quietly if Google allows; otherwise the sync shows "Sign in again".
    // Offline, the entry just waits.
    const tokenReady = getIdToken() || !isOnline() ? Promise.resolve() : renewSignIn().catch(() => {});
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
      setWaiting(await services.waitingEntries());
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
        <SyncProblem result={result} onSignedIn={sync} />
        {failed.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.dayTitle}>Couldn't save</Text>
            <Text style={styles.note}>These were refused and will not be sent. Copy the text to save it again.</Text>
            {failed.map((entry) => (
              <View key={entry.id} style={styles.entry}>
                <Text style={styles.entryText}>{entry.raw_text}</Text>
                <View style={styles.demoButtons}>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.useButton}
                    onPress={async () => setCopied((await copyText(entry.raw_text)) ? entry.id : null)}
                  >
                    <Text style={styles.useLink}>{copied === entry.id ? 'Copied' : 'Copy'}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.useButton}
                    onPress={async () => {
                      await services.removeFailed(entry.id);
                      setFailed(await services.failedEntries());
                    }}
                  >
                    <Text style={styles.useLink}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}
        {DEMO_MODE && <DemoPanel />}
      </ScrollView>
    </View>
  );
}
