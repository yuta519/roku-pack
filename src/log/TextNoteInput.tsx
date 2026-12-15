import { useState } from 'react';
import { Pressable, Text, TextInput } from 'react-native';

import { useStyles } from '../styles';
import { useTheme } from '../theme';
import { MAX_NOTE_LENGTH, type SaveNote } from './save-note';

// The version 1 text box; Voice falls back to it when the browser has no speech recognition.
export function TextNoteInput({ onSave, onEdit }: { onSave: SaveNote; onEdit(): void }) {
  const styles = useStyles();
  const theme = useTheme();
  const [text, setText] = useState('');

  async function save() {
    // trim() only to skip a blank note; raw_text keeps exactly what was typed.
    if (!text.trim()) return;
    // Keep anything typed while saving.
    if (await onSave({ rawText: text })) setText((current) => (current === text ? '' : current));
  }

  return (
    <>
      <TextInput
        style={styles.textBox}
        multiline
        autoFocus
        maxLength={MAX_NOTE_LENGTH}
        placeholder="e.g. bench 60 kilo 10 reps then 8"
        placeholderTextColor={theme.placeholder}
        value={text}
        onChangeText={(value) => {
          setText(value);
          onEdit();
        }}
      />
      <Pressable style={[styles.button, !text.trim() && styles.buttonDisabled]} disabled={!text.trim()} onPress={save}>
        <Text style={styles.buttonText}>Add to workout</Text>
      </Pressable>
    </>
  );
}
