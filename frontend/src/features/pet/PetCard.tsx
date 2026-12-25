import { Pressable, Text, View } from 'react-native';

import { PET_STAGE_META, PET_STARTERS, type PetProfile, type PetState } from '@/domain/pet/pet';
import { useStyles } from '@/ui/styles';

export function PetCard(props: {
  pet: PetProfile | null | undefined;
  state: PetState;
  loading?: boolean;
  onPressPick: () => void;
}) {
  const { pet, state, loading, onPressPick } = props;
  const styles = useStyles();

  if (pet === undefined) return null;

  if (pet === null) {
    return (
      <View style={styles.card}>
        <View style={styles.petHeaderRow}>
          <View style={styles.petAvatarBadge}>
            <Text style={styles.petEmoji}>🐕</Text>
          </View>
          <View style={styles.petHeaderMain}>
            <Text style={styles.dayTitle}>Choose your training partner</Text>
            <Text style={styles.note}>Pick a Shiba, Bear, or Cat to earn XP and level up with every workout.</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={loading}
          style={[styles.softButton, loading && styles.buttonDisabled]}
          onPress={onPressPick}
        >
          <Text style={styles.softButtonText}>{loading ? 'Loading…' : 'Choose partner'}</Text>
        </Pressable>
      </View>
    );
  }

  const starter = PET_STARTERS[pet.species];
  const stageMeta = PET_STAGE_META[state.stage];
  const pct = state.xpToNext > 0 ? Math.min(100, Math.round((state.xpInLevel / state.xpToNext) * 100)) : 0;

  return (
    <View style={styles.card}>
      <View style={styles.petHeaderRow}>
        <View style={styles.petAvatarBadge}>
          <Text style={styles.petEmoji}>{starter.emoji}</Text>
        </View>
        <View style={styles.petHeaderMain}>
          <View style={styles.petNameRow}>
            <Text style={styles.petName}>{pet.name}</Text>
            <View style={styles.petLevelBadge}>
              <Text style={styles.petLevelText}>
                Lv.{state.level} · {stageMeta.badge}
              </Text>
            </View>
          </View>
          <Text style={styles.petMetaText}>
            🔥 {state.weeklyStreak}w streak · {state.xpInLevel}/{state.xpToNext} XP
          </Text>
        </View>
        <Pressable accessibilityRole="button" style={styles.softButton} onPress={onPressPick}>
          <Text style={styles.softButtonText}>Edit</Text>
        </Pressable>
      </View>
      <View style={styles.petProgressTrack}>
        <View style={[styles.petProgressFill, { width: `${pct}%` }]} />
      </View>
      <View style={styles.petFooterRow}>
        <Text style={styles.petMessage}>{state.message}</Text>
      </View>
    </View>
  );
}
