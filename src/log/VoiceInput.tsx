import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { isSpeechAvailable, listenOnce, type SpeechError, type SpeechLanguage } from '../speech';
import { styles } from '../styles';
import type { SaveNote } from './save-note';
import { MAX_NOTE_LENGTH, TextNoteInput } from './TextNoteInput';

const ERROR_MESSAGES: Record<SpeechError, string> = {
  denied: 'Microphone access is blocked. Allow it in the browser settings, or type a line.',
  noSpeech: "Didn't catch that. Tap the mic and try again.",
  failed: 'Voice input stopped. Try again, or type a line.',
};

export function VoiceInput({ language, onSave, onEdit }: { language: SpeechLanguage; onSave: SaveNote; onEdit(): void }) {
  const [lines, setLines] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const stopListening = useRef<(() => void) | null>(null);

  // Stop the mic when the language changes or the screen closes.
  useEffect(() => () => stopListening.current?.(), [language]);

  if (!isSpeechAvailable()) {
    return (
      <>
        <Text style={styles.note}>Voice input isn't available here.</Text>
        <TextNoteInput onSave={onSave} onEdit={onEdit} />
      </>
    );
  }

  function changeLines(next: string[]) {
    setLines(next);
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
      onPhrase: (text) => {
        setLines((current) => [...current, text]);
        onEdit();
      },
      onError: (error) => setMessage(ERROR_MESSAGES[error]),
      onEnd: () => {
        stopListening.current = null;
        setListening(false);
      },
    });
  }

  async function save() {
    const saved = lines;
    const rawText = saved.map((line) => line.trim()).filter(Boolean).join('\n');
    if (!rawText) return;
    // Keep the list if it changed while saving.
    if (await onSave({ rawText })) setLines((current) => (current === saved ? [] : current));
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
      {lines.map((line, index) => (
        <View key={index} style={styles.lineRow}>
          <TextInput
            style={styles.lineInput}
            multiline
            maxLength={MAX_NOTE_LENGTH}
            value={line}
            placeholder="Type a line"
            autoFocus={line === ''}
            onChangeText={(value) => changeLines(lines.map((l, i) => (i === index ? value : l)))}
          />
          <Pressable accessibilityLabel="Remove line" style={styles.removeButton} onPress={() => changeLines(lines.filter((_, i) => i !== index))}>
            <Text style={styles.removeText}>×</Text>
          </Pressable>
        </View>
      ))}
      <Pressable style={styles.smallButton} onPress={() => changeLines([...lines, ''])}>
        <Text style={styles.smallButtonText}>+ Type a line</Text>
      </Pressable>
      <Pressable style={styles.button} onPress={save}>
        <Text style={styles.buttonText}>Save</Text>
      </Pressable>
    </>
  );
}
