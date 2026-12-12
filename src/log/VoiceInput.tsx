import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { isSpeechAvailable, startHoldToTalk, type HoldSession, type SpeechLanguage } from '../speech';
import { styles } from '../styles';
import { attachHoldPress } from './hold-press';
import { whatLettingGoMeans } from './mic-hold';
import { MAX_NOTE_LENGTH, type SaveNote } from './save-note';
import { speechErrorMessage } from './speech-messages';
import { TextNoteInput } from './TextNoteInput';
import { joinLines, newLine, removeSubmittedLines, type VoiceLine } from './voice-lines';

export function VoiceInput(props: { language: SpeechLanguage; visible: boolean; onSave: SaveNote; onEdit(): void }) {
  const { language, visible, onSave, onEdit } = props;
  const [lines, setLines] = useState<VoiceLine[]>([]);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const session = useRef<HoldSession | null>(null);
  const pressedAt = useRef(0);
  const micButton = useRef<ComponentRef<typeof View>>(null);
  // The press listeners are attached once; they call the latest handlers through this ref.
  const holdHandlers = useRef({ onStart: () => {}, onEnd: () => {} });

  useEffect(() => {
    const element = micButton.current as unknown as Parameters<typeof attachHoldPress>[0] | null;
    if (!element?.addEventListener) return;
    return attachHoldPress(element, {
      onStart: () => holdHandlers.current.onStart(),
      onEnd: () => holdHandlers.current.onEnd(),
    });
  }, []);

  // Drop the hold when the language changes, Form is shown, or the screen closes.
  useEffect(
    () => () => {
      session.current?.cancel();
      session.current = null;
      setListening(false);
    },
    [language, visible],
  );

  if (!isSpeechAvailable()) {
    return (
      <>
        <Text style={styles.note}>Voice input isn't available here.</Text>
        <TextNoteInput onSave={onSave} onEdit={onEdit} />
      </>
    );
  }

  function changeLines(change: (current: VoiceLine[]) => VoiceLine[]) {
    setLines(change);
    onEdit();
  }

  function startHold() {
    if (session.current) return;
    setMessage(null);
    setListening(true);
    pressedAt.current = Date.now();
    let started: HoldSession | null = null;
    let failedAtStart = false;
    started = startHoldToTalk(language, {
      onDone: (text) => {
        if (text) changeLines((current) => [...current, newLine(text)]);
        else setMessage(speechErrorMessage('noSpeech'));
      },
      onError: (error) => {
        setMessage(speechErrorMessage(error));
        if (started === null) failedAtStart = true;
        if (started === null || session.current === started) {
          session.current = null;
          setListening(false);
        }
      },
    });
    if (!failedAtStart) session.current = started;
  }

  function endHold() {
    const current = session.current;
    if (!current) return;
    session.current = null;
    setListening(false);
    if (whatLettingGoMeans(Date.now() - pressedAt.current) === 'quickTap') {
      current.cancel();
      setMessage('Hold to talk');
    } else {
      current.release();
    }
  }

  holdHandlers.current = { onStart: startHold, onEnd: endHold };

  async function save() {
    // A phrase still arriving goes into a new line, not into this note.
    endHold();
    const submitted = lines;
    const rawText = joinLines(submitted);
    if (!rawText) return;
    if (await onSave({ rawText })) setLines((current) => removeSubmittedLines(current, submitted));
  }

  return (
    <>
      <View
        ref={micButton}
        role="button"
        aria-label="Hold to talk"
        style={[styles.micButton, listening && styles.micButtonListening]}
      >
        <Text selectable={false} style={styles.micText}>
          {listening ? 'Listening… release to stop' : 'Hold to talk'}
        </Text>
      </View>
      {message && <Text style={styles.warning}>{message}</Text>}
      {lines.map((line) => (
        <View key={line.id} style={styles.lineRow}>
          <TextInput
            style={styles.lineInput}
            multiline
            maxLength={MAX_NOTE_LENGTH}
            value={line.text}
            placeholder="Type a line"
            autoFocus={line.text === ''}
            onChangeText={(text) => changeLines((current) => current.map((l) => (l.id === line.id ? { ...l, text } : l)))}
          />
          <Pressable
            accessibilityLabel="Remove line"
            style={styles.removeButton}
            onPress={() => changeLines((current) => current.filter((l) => l.id !== line.id))}
          >
            <Text style={styles.removeText}>×</Text>
          </Pressable>
        </View>
      ))}
      <Pressable style={styles.smallButton} onPress={() => changeLines((current) => [...current, newLine('')])}>
        <Text style={styles.smallButtonText}>+ Type a line</Text>
      </Pressable>
      <Pressable style={styles.button} onPress={save}>
        <Text style={styles.buttonText}>Save</Text>
      </Pressable>
    </>
  );
}
