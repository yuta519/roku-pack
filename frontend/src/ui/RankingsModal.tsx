import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import {
  AGE_BRACKETS,
  filterVisibleProfileFields,
  type AgeBracket,
  type EditableMemberProfile,
} from '@/domain/editable-profile';
import { isPetSpecies, PET_STARTERS } from '@/domain/pet/pet';
import { computeRankings, type RankEntry, type RankMetric, type RankWindow } from '@/domain/rankings';
import type { WeightUnit } from '@/domain/weight-unit';
import type { FeedItem } from '@/domain/workout/types';
import { Avatar } from '@/ui/Avatar';
import { useI18n } from '@/ui/i18n';
import { partnerAvatar } from '@/ui/partner-art';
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
  { value: 'ratio', label: 'BW Ratio' },
];

function formatRankValue(entry: RankEntry, metric: RankMetric): string {
  if (metric === 'workouts') {
    return `${entry.value} ${entry.value === 1 ? 'workout' : 'workouts'}`;
  }
  if (metric === 'sets') {
    return `${entry.value} ${entry.value === 1 ? 'set' : 'sets'}`;
  }
  if (metric === 'ratio') {
    return `${entry.value.toFixed(2)}× BW`;
  }
  return `${entry.value.toLocaleString('en-US', { maximumFractionDigits: 1 })} ${entry.weightUnit}`;
}

export function RankingsModal(props: {
  visible: boolean;
  items: FeedItem[];
  weightUnit: WeightUnit;
  currentUserPicture?: string;
  profilesByMember?: Record<string, EditableMemberProfile>;
  onClose: () => void;
}) {
  const { visible, items, weightUnit, currentUserPicture, profilesByMember, onClose } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  const [window, setWindow] = useState<RankWindow>('week');
  const [metric, setMetric] = useState<RankMetric>('workouts');
  const [regionFilter, setRegionFilter] = useState('');
  const [ageBracketFilter, setAgeBracketFilter] = useState<AgeBracket | ''>('');

  const availableRegions = Array.from(
    new Set(
      Object.values(profilesByMember ?? {})
        .map((p) => filterVisibleProfileFields(p, 'friends', weightUnit).region?.trim() ?? '')
        .filter(Boolean),
    ),
  ).sort((a, b) => a.localeCompare(b));

  const entries = computeRankings(items, window, metric, weightUnit, new Date(), {
    region: regionFilter || undefined,
    ageBracket: ageBracketFilter || undefined,
    profilesByMember,
  });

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

            {availableRegions.length > 0 && (
              <View style={{ gap: 6 }}>
                <Text style={styles.notifSectionTitle}>Region (opt-in)</Text>
                <View style={styles.chips} accessibilityRole="radiogroup">
                  {['', ...availableRegions].map((region) => (
                    <Pressable
                      key={region || 'all-regions'}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: regionFilter === region }}
                      style={[styles.chip, regionFilter === region && styles.chipSelected]}
                      onPress={() => setRegionFilter(region)}
                    >
                      <Text style={[styles.chipText, regionFilter === region && styles.chipTextSelected]}>
                        {region || 'All'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            <View style={{ gap: 6 }}>
              <Text style={styles.notifSectionTitle}>Age bracket (opt-in)</Text>
              <View style={styles.chips} accessibilityRole="radiogroup">
                {AGE_BRACKETS.map((bracket) => (
                  <Pressable
                    key={bracket || 'all-brackets'}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: ageBracketFilter === bracket }}
                    style={[styles.chip, ageBracketFilter === bracket && styles.chipSelected]}
                    onPress={() => setAgeBracketFilter(bracket)}
                  >
                    <Text style={[styles.chipText, ageBracketFilter === bracket && styles.chipTextSelected]}>
                      {bracket || 'All'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.notifSection}>
              {entries.length === 0 ? (
                <Text style={styles.notifMeta}>
                  {metric === 'ratio'
                    ? 'No opted-in members with visible bodyweight in this filter yet.'
                    : 'No loaded workouts in this filter yet.'}
                </Text>
              ) : (
                entries.map((entry) => {
                  const displayName = entry.isYou ? t('you') : entry.author;
                  const petStarter =
                    entry.authorPet && isPetSpecies(entry.authorPet.species)
                      ? PET_STARTERS[entry.authorPet.species]
                      : undefined;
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
                        {entry.authorPet && (() => {
                          const avatar = partnerAvatar(entry.authorPet.species, entry.authorPet.skin);
                          return (
                            <View style={[styles.petMiniBadge, { alignSelf: 'flex-start', marginTop: 2 }]}>
                              {avatar && (
                                <Image
                                  source={avatar}
                                  style={styles.petMiniAvatar}
                                  resizeMode="cover"
                                  accessibilityElementsHidden
                                  importantForAccessibility="no"
                                />
                              )}
                              <Text style={styles.petMiniBadgeText}>
                                {!avatar && petStarter ? `${petStarter.emoji} ` : ''}
                                {entry.authorPet.name} · Lv.{entry.authorPet.level}
                              </Text>
                            </View>
                          );
                        })()}
                      </View>
                      <Text style={styles.notifMeta}>{formatRankValue(entry, metric)}</Text>
                    </View>
                  );
                })
              )}
            </View>

            <Text style={styles.notifMeta}>
              Phase 2 supports opt-in region, age bracket, and bodyweight-ratio rankings using friend-visible profile fields only.
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
