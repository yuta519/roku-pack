import { Pressable, Text, View } from 'react-native';

import type { PetProfile, PetState } from '@/domain/pet/pet';
import type { PartnerSkinId } from '@/domain/pet/skins';
import { PetCard } from '@/features/pet/PetCard';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

export function LogIdleView(props: {
  busy: boolean;
  pet: PetProfile | null | undefined;
  petState: PetState;
  partnerXp?: number;
  skin?: PartnerSkinId;
  petLoading: boolean;
  badgeCount: number;
  planCount: number;
  onStart: () => void;
  onPressBadges: () => void;
  onPressPickPet: () => void;
  onPressPlans: () => void;
}) {
  const {
    busy,
    pet,
    petState,
    partnerXp,
    skin,
    petLoading,
    badgeCount,
    planCount,
    onStart,
    onPressBadges,
    onPressPickPet,
    onPressPlans,
  } = props;
  const styles = useStyles();
  const { t } = useI18n();
  const plansLabel = planCount > 0 ? `${t('managePlans')} (${planCount})` : t('managePlans');

  return (
    <>
      <Pressable
        accessibilityRole="button"
        style={[styles.startButton, busy && styles.buttonDisabled]}
        disabled={busy}
        onPress={onStart}
      >
        <Text style={styles.startButtonText}>{t('startWorkout')}</Text>
        <Text style={styles.startButtonHint}>{t('startWorkoutHint')}</Text>
      </Pressable>
      <PetCard
        pet={pet}
        state={petState}
        partnerXp={partnerXp}
        skin={skin}
        loading={petLoading}
        badgeCount={badgeCount}
        onPressBadges={onPressBadges}
        onPressPick={onPressPickPet}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={plansLabel}
        style={[styles.planEntryCard, busy && styles.buttonDisabled]}
        disabled={busy}
        onPress={onPressPlans}
      >
        <View style={styles.planEntryTextWrap}>
          <Text style={styles.planEntryTitle}>{plansLabel}</Text>
          <Text style={styles.planEntryHint}>{t('managePlansHint')}</Text>
        </View>
        <Text style={styles.restTimerChevron}>›</Text>
      </Pressable>
    </>
  );
}
