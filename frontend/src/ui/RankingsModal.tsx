import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import {
  AGE_BRACKETS,
  type AgeBracket,
} from '@/domain/editable-profile';
import { isPetSpecies, PET_STARTERS } from '@/domain/pet/pet';
import {
  computeRankings,
  resolveVisibleRankingProfile,
  type RankEntry,
  type RankMetric,
  type RankProfileEntry,
  type RankWindow,
} from '@/domain/rankings';
import type { WeightUnit } from '@/domain/weight-unit';
import type { FeedItem } from '@/domain/workout/types';
import { Avatar } from '@/ui/Avatar';
import { useI18n, type I18nKey } from '@/ui/i18n';
import { partnerAvatar } from '@/ui/partner-art';
import { Segmented } from '@/ui/Segmented';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

function formatRankValue(
  entry: RankEntry,
  metric: RankMetric,
  t: (key: I18nKey, params?: Record<string, string | number>) => string,
): string {
  if (metric === 'workouts') {
    return t('rankingsWorkoutCount', { count: entry.value });
  }
  if (metric === 'sets') {
    return t('rankingsSetCount', { count: entry.value });
  }
  if (metric === 'ratio') {
    return t('bwRatioLabel', { ratio: entry.value.toFixed(2) });
  }
  return `${entry.value.toLocaleString('en-US', { maximumFractionDigits: 1 })} ${entry.weightUnit}`;
}

export function RankingsModal(props: {
  visible: boolean;
  items: FeedItem[];
  weightUnit: WeightUnit;
  currentUserPicture?: string;
  profilesByMember?: Record<string, RankProfileEntry>;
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

  const windowOptions: { value: RankWindow; label: string }[] = [
    { value: 'week', label: t('rankingsWindowWeek') },
    { value: 'month', label: t('rankingsWindowMonth') },
    { value: 'all', label: t('rankingsWindowAll') },
  ];

  const metricOptions: { value: RankMetric; label: string }[] = [
    { value: 'workouts', label: t('rankingsMetricWorkouts') },
    { value: 'sets', label: t('rankingsMetricSets') },
    { value: 'volume', label: t('rankingsMetricVolume') },
    { value: 'ratio', label: t('rankingsMetricRatio') },
  ];

  const availableRegions = Array.from(
    new Set(
      Object.values(profilesByMember ?? {})
        .map((p) => resolveVisibleRankingProfile(p, weightUnit)?.region?.trim() ?? '')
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
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{t('rankingsTitle')}</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('close')}</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <Segmented<RankWindow> options={windowOptions} value={window} onChange={setWindow} />
            <Segmented<RankMetric> options={metricOptions} value={metric} onChange={setMetric} />

            {availableRegions.length > 0 && (
              <View style={{ gap: 6 }}>
                <Text style={styles.notifSectionTitle}>{t('rankingsRegion')}</Text>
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
                        {region || t('allCategories')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            <View style={{ gap: 6 }}>
              <Text style={styles.notifSectionTitle}>{t('rankingsAgeBracket')}</Text>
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
                      {bracket || t('allCategories')}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.notifSection}>
              {entries.length === 0 ? (
                <Text style={styles.notifMeta}>
                  {metric === 'ratio' ? t('rankingsEmptyRatio') : t('rankingsEmpty')}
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
                      <Text style={styles.notifMeta}>{formatRankValue(entry, metric, t)}</Text>
                    </View>
                  );
                })
              )}
            </View>

            <Text style={styles.notifMeta}>{t('rankingsOptInTip')}</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
