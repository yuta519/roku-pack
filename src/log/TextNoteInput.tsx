import { useEffect, useState, type MutableRefObject } from 'react';
import { Pressable, Text, TextInput } from 'react-native';

import { useStyles } from '../styles';
import { useTheme } from '../theme';
import { MAX_NOTE_LENGTH, type DraftHandle, type SaveNote } from './save-note';

// The version 1 text box; Voice falls back to it when the browser has no speech recognition.
export function TextNoteInput(props: { onSave: SaveNote; onEdit(): void; handle?: MutableRefObject<DraftHandle | null>; onDraftChange?(hasDraft: boolean): void }) {
  const { onSave, onEdit, handle, onDraftChange } = props;
  const styles = useStyles();
  const theme = useTheme();
  const [text, setText] = useState('');

  async function save(): Promise<boolean> {
    // trim() only to skip a blank note; the note keeps exactly what was typed.
    if (!text.trim()) return true;
    // Keep anything typed while saving.
    const saved = await onSave({ rawText: text });
    if (saved) setText((current) => (current === text ? '' : current));
    return saved;
  }

  if (handle) handle.current = { hasDraft: () => !!text.trim(), submit: save };
  useEffect(() => () => {
    if (handle) handle.current = null;
  }, [handle]);
  const hasDraft = !!text.trim();
  useEffect(() => onDraftChange?.(hasDraft), [hasDraft, onDraftChange]);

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
