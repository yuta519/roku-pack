import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { isSpeechAvailable, startHoldToTalk, type SpeechLanguage } from '../speech';
import { styles } from '../styles';
import { attachHoldPress } from './hold-press';
import { createMicHold } from './mic-hold';
import { MAX_NOTE_LENGTH, type SaveNote } from './save-note';
import { TextNoteInput } from './TextNoteInput';
import { joinLines, newLine, removeSubmittedLines, type VoiceLine } from './voice-lines';

export function VoiceInput(props: { language: SpeechLanguage; visible: boolean; onSave: SaveNote; onEdit(): void }) {
  const { language, visible, onSave, onEdit } = props;
  const [lines, setLines] = useState<VoiceLine[]>([]);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const micButton = useRef<ComponentRef<typeof View>>(null);
  // The controller and the press listeners are made once; they read the latest props through this ref.
  const latest = useRef({ language, onEdit });
  latest.current = { language, onEdit };
  const mic = useRef<ReturnType<typeof createMicHold> | null>(null);
  mic.current ??= createMicHold({
    start: (handlers) => startHoldToTalk(latest.current.language, handlers),
    now: () => Date.now(),
    addLine: (text) => {
      setLines((current) => [...current, newLine(text)]);
      latest.current.onEdit();
    },
    showMessage: setMessage,
    setListening,
  });

  useEffect(() => {
    const element = micButton.current as unknown as Parameters<typeof attachHoldPress>[0] | null;
    if (!element?.addEventListener) return;
    return attachHoldPress(element, { onStart: () => mic.current!.press(), onEnd: () => mic.current!.letGo() });
  }, []);

  // Drop the hold when the language changes, Form is shown, or the screen closes.
  useEffect(() => () => mic.current!.cancel(), [language, visible]);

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

  async function save() {
    // A phrase still arriving goes into a new line, not into this note.
    mic.current!.letGo();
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
