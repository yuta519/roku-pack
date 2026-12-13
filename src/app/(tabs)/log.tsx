import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';

import type { History } from '../../api-client';
import { getIdToken, getSession, getSignedInUser, renewSignIn } from '../../auth';
import { copyText } from '../../clipboard';
import { isOnline, onOnline } from '../../connectivity';
import { DemoPanel } from '../../demo/DemoPanel';
import { DEMO_MODE } from '../../demo/demo-mode';
import { makeEntry, type Entry } from '../../entry';
import { findLastTime } from '../../last-time';
import { loadLogPreferences, saveLogMode, saveSpeechLanguage, type LogMode } from '../../log-preferences';
import { createDraftOwner } from '../../log/draft-owner';
import { syncThenReadSheet } from '../../log/open-log';
import { noteLengthError, type NoteToSave } from '../../log/save-note';
import { Segmented } from '../../log/Segmented';
import { VoiceInput } from '../../log/VoiceInput';
import { WorkoutForm } from '../../log/WorkoutForm';
import { AccountChangedError, services, type SyncResult } from '../../services';
import { isSpeechAvailable, type SpeechLanguage } from '../../speech';
import { useStyles } from '../../styles';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { SyncProblem } from '../../ui/SyncProblem';
import { useSessionChange } from '../../ui/use-session';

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
  // The account's own rows for last time's numbers (cleared when the session changes).
  const [history, setHistory] = useState<History | null>(null);
  const [result, setResult] = useState<SyncResult>('done');
  // Entries the script refused for good ("Couldn't save"), with Copy and Remove.
  const [failed, setFailed] = useState<Entry[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  // A ref, not state, so a second tap in the same moment is already blocked.
  const saving = useRef(false);
  // Unsaved drafts belong to one account: the editors start empty for another account, after sign-out,
  // or after a denial, so A's text can never be saved under B. A token renewal keeps them.
  const draftOwner = useRef(createDraftOwner(getSession()?.sub ?? null));
  const [draftKey, setDraftKey] = useState(() => draftOwner.current.key());
  const draftsDenied = useCallback(() => {
    draftOwner.current.denied();
    setDraftKey(draftOwner.current.key());
  }, []);

  // Rows for last time. A failed read keeps the last good rows; a denial shows the message.
  const refreshHistory = useCallback(async () => {
    const generation = getSession()?.generation;
    try {
      const loaded = await services.loadHistory();
      if (getSession()?.generation !== generation) return;
      setHistory(loaded.rows);
      if (loaded.result === 'notMember') {
        setResult('notMember');
        draftsDenied();
      }
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    }
  }, [draftsDenied]);

  // Returns the result, so opening Log can still read when the sync did not succeed.
  const sync = useCallback(async (): Promise<SyncResult> => {
    const generation = getSession()?.generation;
    const synced = await services.syncOutbox();
    // A sync for a session that has changed is ignored.
    if (synced === 'stale' || getSession()?.generation !== generation) return 'stale';
    setResult(synced);
    const [nowWaiting, nowFailed] = [await services.waitingEntries(), await services.failedEntries()];
    if (getSession()?.generation !== generation) return 'stale';
    setWaiting(nowWaiting);
    setFailed(nowFailed);
    if (synced === 'notMember') {
      setHistory(null);
      draftsDenied();
    }
    // Fresh rows after each successful sync.
    if (synced === 'done') await refreshHistory();
    return synced;
  }, [refreshHistory, draftsDenied]);

  const lastTime = useMemo(() => {
    const rows = history ?? { workouts: [], sets: [] };
    return findLastTime(rows.workouts, rows.sets, waiting);
  }, [history, waiting]);

  // Opening Log (and after any session change): the last answer "not a member" goes to Sign in.
  const open = useCallback(async () => {
    if (!getSignedInUser()) {
      router.replace('/');
      return;
    }
    if (await services.isMarkedNotMember()) {
      router.replace('/');
      return;
    }
    await syncThenReadSheet(sync, refreshHistory);
  }, [sync, refreshHistory]);

  useEffect(() => {
    loadLogPreferences().then(setPreferences);
    open();
    const appState = AppState.addEventListener('change', (state) => state === 'active' && sync());
    const stopOnline = onOnline(sync);
    return () => {
      appState.remove();
      stopOnline();
    };
  }, [open, sync]);

  // Another account, a sign-out or a denial: clear this account's views at once, then open again.
  useSessionChange(() => {
    draftOwner.current.sessionChanged(getSession()?.sub ?? null);
    setDraftKey(draftOwner.current.key());
    setHistory(null);
    setWaiting([]);
    setFailed([]);
    setResult('done');
    setSaveMessage(null);
    open();
  });

  // Called straight from a Save tap. Resolves true once the note is stored on the phone.
  function saveNote(note: NoteToSave): Promise<boolean> {
    if (saving.current) return Promise.resolve(false);
    const tooLong = noteLengthError(note.rawText);
    if (tooLong) {
      setSaveMessage(tooLong);
      return Promise.resolve(false);
    }
    // The entry belongs to the account signed in at the tap.
    const session = getSession();
    if (!session) return Promise.resolve(false);
    const outbox = services.outboxFor(session.sub);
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
      if (getSession()?.generation !== session.generation) return true;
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
            <View key={`voice-${draftKey}`} style={[styles.modeContent, preferences.mode !== 'voice' && styles.hidden]}>
              <VoiceInput
                language={preferences.language}
                visible={preferences.mode === 'voice'}
                onSave={saveNote}
                onEdit={clearSaveMessage}
              />
            </View>
            <View key={`form-${draftKey}`} style={[styles.modeContent, preferences.mode !== 'form' && styles.hidden]}>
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
