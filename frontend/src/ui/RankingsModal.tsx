import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { computeRankings, type RankEntry, type RankMetric, type RankWindow } from '@/domain/rankings';
import type { WeightUnit } from '@/domain/weight-unit';
import type { FeedItem } from '@/domain/workout/types';
import { PET_STARTERS } from '@/domain/pet/pet';
import { Avatar } from '@/ui/Avatar';
import { useI18n } from '@/ui/i18n';
import { Segmented } from '@/ui/Segmented';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

const WINDOW_OPTIONS: { value: RankWindow; label: string }[] = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'all', label: 'All' },
];

const METRIC_OPTIONS: { value: RankMetric; label: string }[] = [
  { value: 'workouts', label: 'Workouts' },
  { value: 'sets', label: 'Sets' },
  { value: 'volume', label: 'Volume' },
];

function formatRankValue(entry: RankEntry, metric: RankMetric): string {
  if (metric === 'workouts') {
    return `${entry.value} ${entry.value === 1 ? 'workout' : 'workouts'}`;
  }
  if (metric === 'sets') {
    return `${entry.value} ${entry.value === 1 ? 'set' : 'sets'}`;
  }
  return `${entry.value.toLocaleString('en-US', { maximumFractionDigits: 1 })} ${entry.weightUnit}`;
}

export function RankingsModal(props: {
  visible: boolean;
  items: FeedItem[];
  weightUnit: WeightUnit;
  currentUserPicture?: string;
  onClose: () => void;
}) {
  const { visible, items, weightUnit, currentUserPicture, onClose } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  const [window, setWindow] = useState<RankWindow>('week');
  const [metric, setMetric] = useState<RankMetric>('workouts');

  const entries = computeRankings(items, window, metric, weightUnit);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel="Close rankings" style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>Rankings</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>Close</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <Segmented<RankWindow> options={WINDOW_OPTIONS} value={window} onChange={setWindow} />
            <Segmented<RankMetric> options={METRIC_OPTIONS} value={metric} onChange={setMetric} />

            <View style={styles.notifSection}>
              {entries.length === 0 ? (
                <Text style={styles.notifMeta}>No loaded workouts in this window yet.</Text>
              ) : (
                entries.map((entry) => {
                  const displayName = entry.isYou ? t('you') : entry.author;
                  return (
                    <View key={`${entry.isYou ? '1' : '0'}:${entry.author}`} style={styles.notifRow}>
                      <Text
                        style={[
                          styles.statNumber,
                          {
                            minWidth: 28,
                            fontSize: 18,
                            textAlign: 'center',
                            color: entry.rank === 1 ? theme.accent : theme.muted,
                          },
                        ]}
                      >
                        {entry.rank}
                      </Text>
                      <Avatar
                        name={entry.author}
                        picture={entry.isYou ? currentUserPicture : undefined}
                        size={36}
                      />
                      <View style={styles.notifBody}>
                        <Text style={styles.notifMessage}>{displayName}</Text>
                        {entry.authorPet && (
                          <View style={[styles.petMiniBadge, { alignSelf: 'flex-start', marginTop: 2 }]}>
                            <Text style={styles.petMiniBadgeText}>
                              {PET_STARTERS[entry.authorPet.species].emoji} {entry.authorPet.name} · Lv.{entry.authorPet.level}
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.notifMeta}>{formatRankValue(entry, metric)}</Text>
                    </View>
                  );
                })
              )}
            </View>

            <Text style={styles.notifMeta}>
              Phase 1 reflects currently loaded Activity feed workouts. Region, brackets, and hourly modes are coming later.
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
