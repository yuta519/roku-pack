import { Image, Pressable, Text, View } from 'react-native';

import { PET_STARTERS, type PetMood, type PetProfile, type PetStage, type PetState } from '@/domain/pet/pet';
import { useI18n, type I18nKey } from '@/ui/i18n';
import { partnerAvatar } from '@/ui/partner-art';
import { useStyles } from '@/ui/styles';

const STAGE_KEYS: Record<PetStage, I18nKey> = {
  baby: 'petStageBaby',
  rookie: 'petStageRookie',
  lifter: 'petStageLifter',
  beast: 'petStageBeast',
  legend: 'petStageLegend',
};

const MOOD_KEYS: Record<PetMood, I18nKey> = {
  hyped: 'petMoodHyped',
  happy: 'petMoodHappy',
  ready: 'petMoodReady',
  sleepy: 'petMoodSleepy',
};

export function PetCard(props: {
  pet: PetProfile | null | undefined;
  state: PetState;
  loading?: boolean;
  onPressPick: () => void;
  badgeCount?: number;
  onPressBadges?: () => void;
}) {
  const { pet, state, loading, onPressPick, badgeCount, onPressBadges } = props;
  const styles = useStyles();
  const { t } = useI18n();

  if (pet === undefined) return null;

  if (pet === null) {
    const defaultAvatar = partnerAvatar('shiba');
    return (
      <View style={styles.card}>
        <View style={styles.petHeaderRow}>
          <View style={styles.petAvatarBadge}>
            {defaultAvatar ? (
              <Image
                source={defaultAvatar}
                style={styles.petAvatarImage}
                resizeMode="cover"
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
            ) : (
              <Text style={styles.petEmoji}>🐕</Text>
            )}
          </View>
          <View style={styles.petHeaderMain}>
            <Text style={styles.dayTitle}>{t('choosePartnerTitle')}</Text>
            <Text style={styles.note}>{t('choosePartnerDesc')}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={loading}
          style={[styles.softButton, loading && styles.buttonDisabled]}
          onPress={onPressPick}
        >
          <Text style={styles.softButtonText}>{loading ? t('loading') : t('choosePartnerButton')}</Text>
        </Pressable>
      </View>
    );
  }

  const starter = PET_STARTERS[pet.species];
  const avatar = partnerAvatar(pet.species);
  const pct = state.xpToNext > 0 ? Math.min(100, Math.round((state.xpInLevel / state.xpToNext) * 100)) : 0;

  return (
    <View style={styles.card}>
      <View style={styles.petHeaderRow}>
        <View style={styles.petAvatarBadge}>
          {avatar ? (
            <Image
              source={avatar}
              style={styles.petAvatarImage}
              resizeMode="cover"
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
          ) : (
            <Text style={styles.petEmoji}>{starter.emoji}</Text>
          )}
        </View>
        <View style={styles.petHeaderMain}>
          <View style={styles.petNameRow}>
            <Text style={styles.petName}>{pet.name}</Text>
            <View style={styles.petLevelBadge}>
              <Text style={styles.petLevelText}>
                Lv.{state.level} · {t(STAGE_KEYS[state.stage])}
              </Text>
            </View>
          </View>
          <Text style={styles.petMetaText}>
            {t('petStreakXp', { streak: state.weeklyStreak, xp: state.xpInLevel, xpToNext: state.xpToNext })}
          </Text>
        </View>
        <Pressable accessibilityRole="button" style={styles.softButton} onPress={onPressPick}>
          <Text style={styles.softButtonText}>{t('edit')}</Text>
        </Pressable>
      </View>
      <View style={styles.petProgressTrack}>
        <View style={[styles.petProgressFill, { width: `${pct}%` }]} />
      </View>
      <View style={styles.petFooterRow}>
        <Text style={styles.petMessage}>{t(MOOD_KEYS[state.mood])}</Text>
        {onPressBadges && (
          <Pressable accessibilityRole="button" style={styles.softButton} onPress={onPressBadges}>
            <Text style={styles.softButtonText}>
              {badgeCount !== undefined && badgeCount > 0 ? `Badges (${badgeCount})` : 'Badges'}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
