import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { isSpeechAvailable, listenOnce, type SpeechLanguage } from '../speech';
import { styles } from '../styles';
import { MAX_NOTE_LENGTH, type SaveNote } from './save-note';
import { speechErrorMessage } from './speech-messages';
import { TextNoteInput } from './TextNoteInput';
import { joinLines, newLine, removeSubmittedLines, type VoiceLine } from './voice-lines';

export function VoiceInput(props: { language: SpeechLanguage; visible: boolean; onSave: SaveNote; onEdit(): void }) {
  const { language, visible, onSave, onEdit } = props;
  const [lines, setLines] = useState<VoiceLine[]>([]);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const stopListening = useRef<(() => void) | null>(null);

  // Stop the mic when the language changes, Form is shown, or the screen closes.
  useEffect(() => () => stopListening.current?.(), [language, visible]);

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

  function onMic() {
    if (listening) {
      stopListening.current?.();
      return;
    }
    setMessage(null);
    setListening(true);
    stopListening.current = listenOnce(language, {
      onPhrase: (text) => changeLines((current) => [...current, newLine(text)]),
      onError: (error) => setMessage(speechErrorMessage(error)),
      onEnd: () => {
        stopListening.current = null;
        setListening(false);
      },
    });
  }

  async function save() {
    // A phrase still arriving goes into a new line, not into this note.
    stopListening.current?.();
    const submitted = lines;
    const rawText = joinLines(submitted);
    if (!rawText) return;
    if (await onSave({ rawText })) setLines((current) => removeSubmittedLines(current, submitted));
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        style={[styles.micButton, listening && styles.micButtonListening]}
        onPress={onMic}
      >
        <Text style={styles.micText}>{listening ? 'Listening… tap to stop' : 'Tap to speak'}</Text>
      </Pressable>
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
