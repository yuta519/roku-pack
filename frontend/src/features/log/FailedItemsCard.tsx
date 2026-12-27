import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { categoryName } from '@/domain/categories';
import { copyText } from '@/infra/clipboard';
import type { FailedItem, OutboxItem } from '@/infra/outbox';
import { cardFromQueued, workoutText } from '@/ui/cards';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

// "Couldn't save": a refused Workout as its text, a refused exercise by name.
const failedText = (item: OutboxItem) =>
  item.kind === 'workout'
    ? workoutText(cardFromQueued(item))
    : `Exercise: ${item.exercise.name} (${categoryName(item.exercise.category)})`;

export function FailedItemsCard(props: { items: FailedItem[]; onRemove: (id: string) => void }) {
  const { items, onRemove } = props;
  const styles = useStyles();
  const { t } = useI18n();
  const [copied, setCopied] = useState<string | null>(null);

  if (items.length === 0) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.dayTitle}>{t('couldNotSaveTitle')}</Text>
      <Text style={styles.note}>{t('couldNotSaveDesc')}</Text>
      {items.map((item) => (
        <View key={item.id} style={styles.entry}>
          <Text style={styles.entryText}>{failedText(item)}</Text>
          {item.reason && <Text style={styles.warning}>{item.reason}</Text>}
          <View style={styles.actionButtons}>
            <Pressable
              accessibilityRole="button"
              style={styles.useButton}
              onPress={async () => setCopied((await copyText(failedText(item))) ? item.id : null)}
            >
              <Text style={styles.useLink}>{copied === item.id ? t('copied') : t('copy')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.useButton} onPress={() => onRemove(item.id)}>
              <Text style={styles.useLink}>{t('delete')}</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}
