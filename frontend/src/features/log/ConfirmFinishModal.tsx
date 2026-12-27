import { Modal, Pressable, Text, View } from 'react-native';

import { minutesSince, type OpenWorkout } from '@/domain/current-workout';
import { formatMinutes } from '@/ui/cards';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

export function ConfirmFinishModal(props: {
  visible: boolean;
  workout: OpenWorkout | null | undefined;
  now: number;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { visible, workout, now, busy, onConfirm, onClose } = props;
  const styles = useStyles();
  const { t } = useI18n();

  const body = (() => {
    if (!workout) return '';
    let sets = 0;
    let notes = 0;
    for (const item of workout.items) {
      if (item.kind === 'sets') sets += item.sets.length;
      else if (item.kind === 'voice') notes += 1;
    }
    if (sets + notes === 0) return t('confirmFinishEmptyBody');
    const duration = formatMinutes(minutesSince(workout, now));
    return notes > 0
      ? t('confirmFinishBodyWithNotes', { duration, sets, notes })
      : t('confirmFinishBody', { duration, sets });
  })();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('keepTraining')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, styles.modalCard]}>
          <Text style={styles.dayTitle}>{t('confirmFinishTitle')}</Text>
          <Text style={styles.note}>{body}</Text>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            style={[styles.button, busy && styles.buttonDisabled]}
            onPress={onConfirm}
          >
            <Text style={styles.buttonText}>{t('confirmFinishAction')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            style={[styles.softButton, busy && styles.buttonDisabled]}
            onPress={onClose}
          >
            <Text style={styles.softButtonText}>{t('keepTraining')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
