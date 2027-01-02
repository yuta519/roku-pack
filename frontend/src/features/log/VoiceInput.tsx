import { type ComponentRef, type MutableRefObject, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { createDraftSnapshot } from '@/features/log/draft-snapshot';
import { parseVoiceDraft, serializeVoiceDraft, useDraftAutosave } from '@/features/log/draft-storage';
import { createMicHold } from '@/features/log/mic-hold';
import { type DraftHandle, MAX_NOTE_LENGTH, type SaveNote } from '@/features/log/save-note';
import { TextNoteInput } from '@/features/log/TextNoteInput';
import { duplicateLine, joinLines, newLine, removeSubmittedLines, type VoiceLine } from '@/features/log/voice-lines';
import { attachHoldPress } from '@/infra/platform';
import { services } from '@/infra/services';
import { isIOS27Plus, isSpeechAvailable, type SpeechLanguage, startHoldToTalk } from '@/infra/speech';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

export function VoiceInput(props: {
  language: SpeechLanguage;
  visible: boolean;
  onSave: SaveNote;
  onEdit(): void;
  handle?: MutableRefObject<DraftHandle | null>;
  onDraftChange?(hasDraft: boolean): void;
  // Where the unsaved draft is kept on the phone, so closing the app does not lose it.
  draftKey?: string;
  textDraftKey?: string;
}) {
  const { language, visible, onSave, onEdit, handle, onDraftChange, draftKey, textDraftKey } = props;
  const styles = useStyles();
  const { t } = useI18n();
  const theme = useTheme();
  // The live draft; `lines` is its copy for rendering.
  const draft = useRef(createDraftSnapshot<VoiceLine[]>([], (l) => !!joinLines(l))).current;
  const [lines, setLinesState] = useState<VoiceLine[]>(draft.get);
  const edited = useRef(false);
  const setLines = (change: (current: VoiceLine[]) => VoiceLine[]) => {
    edited.current = true;
    setLinesState(draft.update(change));
  };
  useDraftAutosave(
    draftKey,
    lines,
    serializeVoiceDraft,
    parseVoiceDraft,
    (restored) => setLinesState(draft.update(() => restored)),
    edited,
  );
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const micButton = useRef<ComponentRef<typeof View>>(null);
  // The controller and the press listeners are made once; they read the latest props through this ref.
  const latest = useRef({ language, onEdit });
  latest.current = { language, onEdit };
  const mic = useRef<ReturnType<typeof createMicHold> | null>(null);
  mic.current ??= createMicHold({
    start: (handlers) =>
      startHoldToTalk(latest.current.language, handlers, (input) => services.api.transcribeVoice(input)),
    now: () => Date.now(),
    addLine: (text) => {
      setLines((current) => [...current, newLine(text)]);
      latest.current.onEdit();
    },
    showMessage: setMessage,
    setListening,
  });

  useEffect(() => {
    if (Platform.OS === 'web') {
      const element = micButton.current as unknown as Parameters<typeof attachHoldPress>[0] | null;
      if (!element?.addEventListener) return;
      return attachHoldPress(element, { onStart: () => mic.current!.press(), onEnd: () => mic.current!.letGo() });
    }
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') mic.current?.letGo();
    });
    return () => sub.remove();
  }, []);

  // Drop the hold when the language changes, Form is shown, or the screen closes.
  useEffect(() => () => mic.current!.cancel(), [language, visible]);
  useEffect(
    () => () => {
      if (handle) handle.current = null;
    },
    [handle],
  );
  const hasLines = !!joinLines(lines);
  useEffect(() => {
    if (isSpeechAvailable()) onDraftChange?.(hasLines);
  }, [hasLines, onDraftChange]);

  if (!isSpeechAvailable()) {
    return (
      <>
        <Text style={styles.note}>Voice input isn't available here.</Text>
        <TextNoteInput
          onSave={onSave}
          onEdit={onEdit}
          handle={handle}
          onDraftChange={onDraftChange}
          draftKey={textDraftKey}
        />
      </>
    );
  }

  function changeLines(change: (current: VoiceLine[]) => VoiceLine[]) {
    setLines(change);
    onEdit();
  }

  async function save(): Promise<boolean> {
    // A phrase still arriving goes into a new line, not into this note.
    mic.current!.letGo();
    const submitted = draft.get();
    const rawTexts = submitted.map((line) => line.text.trim()).filter(Boolean);
    if (rawTexts.length === 0) return true;
    const saved = await onSave({ rawTexts });
    if (saved) setLines((current) => removeSubmittedLines(current, submitted));
    return saved;
  }

  if (handle) handle.current = { hasDraft: draft.hasDraft, submit: save, listening: () => mic.current!.isBusy() };

  const filledLines = lines.filter((line) => line.text.trim()).length;
  const micContent = (
    <>
      <Text selectable={false} style={styles.micIcon}>
        🎙️
      </Text>
      <Text selectable={false} style={[styles.micText, listening && styles.micTextListening]}>
        {listening ? t('listeningRelease') : t('holdToTalk')}
      </Text>
    </>
  );

  return (
    <>
      <View style={styles.micArea}>
        <View style={styles.micRing}>
          {Platform.OS === 'web' ? (
            <View
              ref={micButton}
              role="button"
              aria-label={t('holdToTalk')}
              style={[styles.micButton, listening && styles.micButtonListening]}
            >
              {micContent}
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('holdToTalk')}
              style={[styles.micButton, listening && styles.micButtonListening]}
              onPressIn={() => mic.current?.press()}
              onPressOut={() => mic.current?.letGo()}
            >
              {micContent}
            </Pressable>
          )}
        </View>
        <Text selectable={false} style={styles.micHint}>
          {t('micHint')}
        </Text>
        {isIOS27Plus() && (
          <Text selectable={false} style={styles.micHint}>
            {t('iosVoiceHint')}
          </Text>
        )}
      </View>
      {message && <Text style={styles.warning}>{message}</Text>}
      <Pressable style={styles.textLinkButton} onPress={() => changeLines((current) => [...current, newLine('')])}>
        <Text style={styles.textLink}>{t('typeALine')}</Text>
      </Pressable>
      {filledLines > 0 && (
        <Pressable style={styles.button} onPress={save}>
          <Text style={styles.buttonText}>
            {t('addToWorkoutCount', {
              count: filledLines,
              unit: filledLines === 1 ? t('lineSingular') : t('linePlural'),
            })}
          </Text>
        </Pressable>
      )}
      {[...lines].reverse().map((line) => (
        <View key={line.id} style={styles.lineCard}>
          <LineInput
            text={line.text}
            onChangeText={(text) =>
              changeLines((current) => current.map((l) => (l.id === line.id ? { ...l, text } : l)))
            }
          />
          {line.text.trim().length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('repeatLine')}
              style={styles.repeatButton}
              onPress={() => changeLines((current) => duplicateLine(current, line.id))}
            >
              <Text style={styles.repeatText}>🔁</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityLabel={t('removeLine')}
            style={styles.removeButton}
            onPress={() => changeLines((current) => current.filter((l) => l.id !== line.id))}
          >
            <Text style={styles.removeText}>✕</Text>
          </Pressable>
        </View>
      ))}
    </>
  );
}

// One line of the Voice draft: starts one row tall and grows as the text wraps.
function LineInput({ text, onChangeText }: { text: string; onChangeText(text: string): void }) {
  const styles = useStyles();
  const theme = useTheme();
  const [height, setHeight] = useState<number | undefined>(undefined);
  return (
    <TextInput
      style={[styles.lineInput, height !== undefined && { height }]}
      multiline
      numberOfLines={1}
      maxLength={MAX_NOTE_LENGTH}
      value={text}
      placeholder="Type a line"
      placeholderTextColor={theme.placeholder}
      autoFocus={text === ''}
      onContentSizeChange={(event) => setHeight(event.nativeEvent.contentSize.height)}
      onChangeText={onChangeText}
    />
  );
}
