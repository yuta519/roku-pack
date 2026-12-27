import { type MutableRefObject, useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput } from 'react-native';
import { createDraftSnapshot } from '@/features/log/draft-snapshot';
import { parseTextDraft, serializeTextDraft, useDraftAutosave } from '@/features/log/draft-storage';
import { type DraftHandle, MAX_NOTE_LENGTH, type SaveNote } from '@/features/log/save-note';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

// The version 1 text box; Voice falls back to it when the browser has no speech recognition.
export function TextNoteInput(props: {
  onSave: SaveNote;
  onEdit(): void;
  handle?: MutableRefObject<DraftHandle | null>;
  onDraftChange?(hasDraft: boolean): void;
  draftKey?: string;
}) {
  const { onSave, onEdit, handle, onDraftChange, draftKey } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  // The live draft; `text` is its copy for rendering.
  const draft = useRef(createDraftSnapshot('', (t) => !!t.trim())).current;
  const [text, setTextState] = useState(draft.get);
  const edited = useRef(false);
  const setText = (change: (current: string) => string) => {
    edited.current = true;
    setTextState(draft.update(change));
  };
  useDraftAutosave(
    draftKey,
    text,
    serializeTextDraft,
    parseTextDraft,
    (restored) => setTextState(draft.update(() => restored)),
    edited,
  );

  async function save(): Promise<boolean> {
    // trim() only to skip a blank note; the note keeps exactly what was typed.
    const submitted = draft.get();
    if (!submitted.trim()) return true;
    // Keep anything typed while saving.
    const saved = await onSave({
      rawTexts: submitted
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    });
    if (saved) setText((current) => (current === submitted ? '' : current));
    return saved;
  }

  if (handle) handle.current = { hasDraft: draft.hasDraft, submit: save };
  useEffect(
    () => () => {
      if (handle) handle.current = null;
    },
    [handle],
  );
  const hasDraft = !!text.trim();
  useEffect(() => onDraftChange?.(hasDraft), [hasDraft, onDraftChange]);

  return (
    <>
      <TextInput
        style={styles.textBox}
        multiline
        autoFocus
        maxLength={MAX_NOTE_LENGTH}
        placeholder={t('textNotePlaceholder')}
        placeholderTextColor={theme.placeholder}
        value={text}
        onChangeText={(value) => {
          setText(() => value);
          onEdit();
        }}
      />
      <Pressable style={[styles.button, !text.trim() && styles.buttonDisabled]} disabled={!text.trim()} onPress={save}>
        <Text style={styles.buttonText}>{t('addToWorkout')}</Text>
      </Pressable>
    </>
  );
}
