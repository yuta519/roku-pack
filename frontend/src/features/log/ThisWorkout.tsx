import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import type { OpenWorkout, WorkoutItem } from '@/domain/current-workout';
import type { WeightUnit } from '@/domain/weight-unit';
import type { SpeechLanguage } from '@/infra/speech';
import { setLines } from '@/ui/cards';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

// What one Save added, in one line per exercise.
function itemText(item: WorkoutItem, language: SpeechLanguage, weightUnit: WeightUnit): string {
  if (item.kind === 'voice') return `🎙 ${item.text}`;
  const sets = item.sets.map((s, i) => ({ ...s, position: i + 1 }));
  return setLines(sets, language, weightUnit)
    .map((line) => `${line.exercise} ${line.detail}`)
    .join('\n');
}

// "This workout": what has been added (each removable), Finish, and Discard (with a confirmation dialog when needed).
// canFinish: something added, or an unsaved draft Finish can offer to add (the services still refuse an empty one).
export function ThisWorkout(props: {
  workout: OpenWorkout;
  language: SpeechLanguage;
  weightUnit?: WeightUnit;
  busy: boolean;
  canFinish: boolean;
  confirmDiscard: boolean;
  onRemove(itemId: string): void;
  onRepeat?(itemId: string): void;
  onFinish(): void;
  onDiscard(): void;
}) {
  const {
    workout,
    language,
    weightUnit = 'kg',
    busy,
    canFinish,
    confirmDiscard,
    onRemove,
    onRepeat,
    onFinish,
    onDiscard,
  } = props;
  const styles = useStyles();
  const { t } = useI18n();
  const [confirming, setConfirming] = useState(false);
  const empty = workout.items.length === 0;

  return (
    <View style={styles.card}>
      <Text style={styles.dayTitle}>{t('thisWorkout')}</Text>
      {empty && <Text style={styles.note}>{t('nothingAddedYet')}</Text>}
      {workout.items.map((item) => (
        <View key={item.id} style={styles.itemRow}>
          <Text style={styles.itemText}>{itemText(item, language, weightUnit)}</Text>
          {onRepeat && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('repeatEntry')}
              disabled={busy}
              style={styles.repeatButton}
              onPress={() => onRepeat(item.id)}
            >
              <Text style={styles.repeatText}>🔁</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityLabel={t('removeFromWorkout')}
            disabled={busy}
            style={styles.removeButton}
            onPress={() => onRemove(item.id)}
          >
            <Text style={styles.removeText}>✕</Text>
          </Pressable>
        </View>
      ))}
      <Pressable
        style={[styles.button, (!canFinish || busy) && styles.buttonDisabled]}
        disabled={!canFinish || busy}
        onPress={onFinish}
      >
        <Text style={styles.buttonText}>{t('finish')}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        style={styles.textLinkButton}
        onPress={() => (confirmDiscard ? setConfirming(true) : onDiscard())}
      >
        <Text style={styles.textLink}>{t('discardWorkout')}</Text>
      </Pressable>
      <Modal visible={confirming} transparent animationType="fade" onRequestClose={() => setConfirming(false)}>
        <View style={styles.modalOverlay}>
          <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={() => setConfirming(false)} />
          <View style={[styles.card, styles.modalCard]}>
            <Text style={styles.dayTitle}>{t('discardTitle')}</Text>
            <Text style={styles.note}>{t('discardBody')}</Text>
            <View style={styles.buttonRow}>
              <Pressable
                accessibilityRole="button"
                style={[styles.softButton, styles.buttonInRow]}
                onPress={() => setConfirming(false)}
              >
                <Text style={styles.softButtonText}>{t('cancel')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                style={[styles.dangerButton, styles.buttonInRow, busy && styles.buttonDisabled]}
                onPress={() => {
                  setConfirming(false);
                  onDiscard();
                }}
              >
                <Text style={styles.dangerButtonText}>{t('yesDiscard')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
