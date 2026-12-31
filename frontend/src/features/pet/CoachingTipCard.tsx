import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { type ExerciseCoachingResult, REP_RANGE_PRESETS, type RepRange } from '@/domain/coaching';
import type { PetProfile } from '@/domain/pet/pet';
import type { PartnerSkinId } from '@/domain/pet/skins';
import { type I18nKey, useI18n } from '@/ui/i18n';
import { partnerAvatar } from '@/ui/partner-art';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

const BADGE_KEYS: Record<ExerciseCoachingResult['status'], I18nKey> = {
  ready_to_bump: 'coachingBadgeBump',
  keep_building: 'coachingBadgeBuild',
  hold_or_ease: 'coachingBadgeHold',
};

// Compact partner coaching tip card with a 3-session rep climb visual (issue 215, issue 216).
export function CoachingTipCard(props: {
  coaching: ExerciseCoachingResult | null | undefined;
  partner?: PetProfile | null;
  skin?: PartnerSkinId;
  onChangeRepRange?: (range: RepRange) => void;
}) {
  const { coaching, partner, skin, onChangeRepRange } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  const [editingRange, setEditingRange] = useState(false);

  if (!coaching) return null;

  const avatar = partnerAvatar(partner?.species, skin);
  const status = coaching.status;
  const isHold = status === 'hold_or_ease';
  const isBump = status === 'ready_to_bump';

  const title = isBump
    ? t('coachingBumpTitle', {
        weight: coaching.suggestedWeightDisplay,
        unit: coaching.unit,
        reps: coaching.suggestedReps,
      })
    : isHold
      ? t('coachingHoldTitle', {
          weight: coaching.suggestedWeightDisplay,
          unit: coaching.unit,
          ease: coaching.easeWeightDisplay ?? coaching.suggestedWeightDisplay,
        })
      : t('coachingBuildTitle', {
          weight: coaching.suggestedWeightDisplay,
          unit: coaching.unit,
          reps: coaching.suggestedReps,
        });

  const hint = isBump
    ? t('coachingBumpHint')
    : isHold
      ? t('coachingHoldHint')
      : t('coachingBuildHint', { delta: coaching.repsToBeat });

  const sessions = coaching.recentSessions;
  const maxReps = Math.max(coaching.targetMaxReps, ...sessions.map((s) => s.topReps), 1);
  const targetBottomPct =
    `${Math.min(100, Math.max(10, Math.round((coaching.targetMaxReps / maxReps) * 100)))}%` as `${number}%`;

  const badgeStyle = isHold ? styles.coachingBadgeHold : isBump ? styles.coachingBadgeBump : styles.coachingBadgeBuild;
  const badgeTextStyle = isHold
    ? styles.coachingBadgeTextHold
    : isBump
      ? styles.coachingBadgeTextBump
      : styles.coachingBadgeTextBuild;

  return (
    <View style={styles.coachingCard} accessibilityRole="summary">
      <View style={styles.coachingRow}>
        {avatar ? (
          <Image
            source={avatar}
            style={styles.coachingAvatar}
            resizeMode="cover"
            accessibilityLabel={partner?.name ?? t('coachingPartnerFallback')}
          />
        ) : null}

        <View style={styles.coachingBody}>
          <View style={styles.coachingHeader}>
            <View style={[styles.coachingBadge, badgeStyle]}>
              <Text style={[styles.coachingBadgeText, badgeTextStyle]}>{t(BADGE_KEYS[status])}</Text>
            </View>
            {onChangeRepRange ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('coachingEditRepRange')}
                onPress={() => setEditingRange((prev) => !prev)}
              >
                <Text style={styles.coachingRangeLabel}>
                  {coaching.targetMinReps}–{coaching.targetMaxReps} {t('repsShort')} ▾
                </Text>
              </Pressable>
            ) : (
              <Text style={styles.coachingRangeLabel}>
                {coaching.targetMinReps}–{coaching.targetMaxReps} {t('repsShort')}
              </Text>
            )}
          </View>
          <Text style={styles.coachingTitle}>{title}</Text>
          <Text style={styles.coachingHint}>{hint}</Text>
        </View>

        {sessions.length > 0 && (
          <View style={styles.coachingChartWrap} accessibilityLabel={t('coachingChartLabel')}>
            <View style={styles.coachingChartTrack}>
              <View style={[styles.coachingTargetLine, { bottom: targetBottomPct }]} />
              {sessions.map((session, idx) => {
                const isLatest = idx === sessions.length - 1;
                const heightPct = `${Math.max(16, Math.round((session.topReps / maxReps) * 100))}%` as `${number}%`;
                const barColor = isLatest ? (isHold ? theme.danger : theme.accent) : theme.muted;
                return (
                  <View key={session.workoutId} style={styles.coachingBarSlot}>
                    <View
                      style={[
                        styles.coachingBar,
                        {
                          height: heightPct,
                          backgroundColor: barColor,
                        },
                      ]}
                    />
                  </View>
                );
              })}
            </View>
            <View style={styles.coachingBarLabels}>
              {sessions.map((session) => (
                <Text key={session.workoutId} style={styles.coachingBarLabel}>
                  {session.topReps}
                </Text>
              ))}
            </View>
          </View>
        )}
      </View>

      {editingRange && onChangeRepRange && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {REP_RANGE_PRESETS.map((preset) => {
            const selected = preset.minReps === coaching.targetMinReps && preset.maxReps === coaching.targetMaxReps;
            return (
              <Pressable
                key={`${preset.minReps}-${preset.maxReps}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() => {
                  onChangeRepRange(preset);
                  setEditingRange(false);
                }}
              >
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                  {preset.minReps}–{preset.maxReps}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}
