import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { getExerciseGuide, partnerCoachLine } from '@/content/exercise-guides';
import { exerciseDisplayName } from '@/domain/exercises';
import { PET_STARTERS, type PetSpecies } from '@/domain/pet/pet';
import type { PartnerSkinId } from '@/domain/pet/skins';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import type { SpeechLanguage } from '@/infra/speech';
import { exerciseIcon } from '@/ui/exercise-icons';
import { useI18n } from '@/ui/i18n';
import { partnerAvatar } from '@/ui/partner-art';
import { useStyles } from '@/ui/styles';

export type ExerciseGuideTarget = {
  id?: string;
  name: string;
  name_ja?: string;
  category: string;
};

export type ExerciseGuideStats = {
  maxWeightKg: number;
  bestEst1rmKg: number;
  sessionCount: number;
};

export function ExerciseGuideModal(props: {
  visible: boolean;
  exercise: ExerciseGuideTarget | null;
  language: SpeechLanguage;
  weightUnit: WeightUnit;
  partner?: { species: PetSpecies; name: string; skin?: PartnerSkinId } | null;
  stats?: ExerciseGuideStats | null;
  onClose: () => void;
}) {
  const { visible, exercise, language, weightUnit, partner, stats, onClose } = props;
  const styles = useStyles();
  const { t, categoryLabel } = useI18n();

  if (!exercise) return null;

  const activeSpecies: PetSpecies = partner?.species ?? 'shiba';
  const activeName = partner?.name?.trim() || PET_STARTERS[activeSpecies].defaultName;
  const activeSkin = partner?.skin;
  const displayName = exerciseDisplayName(exercise, language);
  const guide = getExerciseGuide(exercise.name, exercise.category, language);
  const coachText = partnerCoachLine({
    partnerName: activeName,
    species: activeSpecies,
    exerciseName: displayName,
    language,
  });
  const avatar = partnerAvatar(activeSpecies, activeSkin);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, styles.guideModalCard]}>
          <View style={styles.guideHeader}>
            <View style={styles.guideHeaderLeft}>
              <View style={styles.guideIconBadge}>
                <Image
                  source={exerciseIcon(exercise.name, exercise.category)}
                  style={styles.guideIcon}
                  resizeMode="contain"
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
              </View>
              <View style={styles.guideHeaderText}>
                <Text style={styles.menuName} numberOfLines={2}>
                  {displayName}
                </Text>
                <View style={styles.guideCategoryBadge}>
                  <Text style={styles.guideCategoryBadgeText}>{categoryLabel(exercise.category)}</Text>
                </View>
              </View>
            </View>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('close')}</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.guideScrollContent}>
            <View style={styles.guideCoachCard}>
              <View style={styles.guideCoachAvatarWrap}>
                {avatar ? (
                  <Image
                    source={avatar}
                    style={styles.guideCoachAvatar}
                    resizeMode="cover"
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                ) : (
                  <Text style={styles.petEmoji}>{PET_STARTERS[activeSpecies].emoji}</Text>
                )}
              </View>
              <View style={styles.guideCoachBubble}>
                <Text style={styles.guideCoachTitle}>
                  {t('guidePartnerTitle', { name: activeName })}
                </Text>
                <Text style={styles.guideCoachText}>{coachText}</Text>
              </View>
            </View>

            <View style={styles.guideSection}>
              <Text style={styles.notifSectionTitle}>{t('guideTargetMuscles')}</Text>
              <View style={styles.chips}>
                {guide.primaryMuscles.map((muscle) => (
                  <View key={`p-${muscle}`} style={[styles.chip, styles.chipSelected]}>
                    <Text style={[styles.chipText, styles.chipTextSelected]}>{muscle}</Text>
                  </View>
                ))}
                {guide.secondaryMuscles.map((muscle) => (
                  <View key={`s-${muscle}`} style={styles.chip}>
                    <Text style={styles.chipText}>{muscle}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.guideSection}>
              <Text style={styles.notifSectionTitle}>{t('guideFormSteps')}</Text>
              <View style={styles.guideStepList}>
                {guide.steps.map((step, index) => (
                  <View key={index} style={styles.guideStepRow}>
                    <View style={styles.guideStepNumberBadge}>
                      <Text style={styles.guideStepNumberText}>{index + 1}</Text>
                    </View>
                    <Text style={styles.guideStepText}>{step}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.guideSection}>
              <Text style={styles.notifSectionTitle}>{t('guidePartnerTips')}</Text>
              <View style={styles.guideTipList}>
                {guide.tips.map((tip, index) => (
                  <Text key={index} style={styles.guideTipText}>
                    • {tip}
                  </Text>
                ))}
              </View>
            </View>

            {stats && stats.sessionCount > 0 ? (
              <View style={styles.guideSection}>
                <Text style={styles.notifSectionTitle}>{t('guideYourStats')}</Text>
                <View style={styles.progressStatsGrid}>
                  <View style={styles.progressStatCell}>
                    <Text style={styles.statNumber}>
                      {stats.maxWeightKg > 0
                        ? `${toDisplayWeight(stats.maxWeightKg, weightUnit)} ${weightUnit}`
                        : 'BW'}
                    </Text>
                    <Text style={styles.statLabel}>{t('bestPr')}</Text>
                  </View>
                  <View style={styles.progressStatCell}>
                    <Text style={styles.statNumber}>
                      {stats.bestEst1rmKg > 0
                        ? `${Math.round(toDisplayWeight(stats.bestEst1rmKg, weightUnit))} ${weightUnit}`
                        : '—'}
                    </Text>
                    <Text style={styles.statLabel}>{t('est1rm')}</Text>
                  </View>
                  <View style={styles.progressStatCell}>
                    <Text style={styles.statNumber}>{stats.sessionCount}</Text>
                    <Text style={styles.statLabel}>
                      {stats.sessionCount === 1 ? t('sessionSingular') : t('sessionPlural')}
                    </Text>
                  </View>
                </View>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
