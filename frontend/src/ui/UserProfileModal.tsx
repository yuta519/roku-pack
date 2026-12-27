import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { summarizeMemberProfile } from '@/domain/member-profile';
import { isPetSpecies, PET_STARTERS } from '@/domain/pet/pet';
import type { WeightUnit } from '@/domain/weight-unit';
import type { FeedItem } from '@/domain/workout/types';
import { Avatar } from '@/ui/Avatar';
import { formatCardTime, workoutDuration } from '@/ui/cards';
import { partnerAvatar } from '@/ui/partner-art';
import { useStyles } from '@/ui/styles';

export function UserProfileModal(props: {
  visible: boolean;
  author: string;
  displayName: string;
  isYou: boolean;
  picture?: string;
  items: FeedItem[];
  weightUnit: WeightUnit;
  isFollowing?: boolean;
  onToggleFollow?: () => void;
  onClose: () => void;
}) {
  const { visible, author, displayName, isYou, picture, items, weightUnit, isFollowing, onToggleFollow, onClose } =
    props;
  const styles = useStyles();
  const profile = summarizeMemberProfile(items, author, isYou, weightUnit);
  const petStarter =
    profile.authorPet && isPetSpecies(profile.authorPet.species) ? PET_STARTERS[profile.authorPet.species] : undefined;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel="Close profile" style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>Profile</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>Close</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={author} picture={picture} size={56} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.author}>{displayName}</Text>
                {!isYou && onToggleFollow && (
                  <Pressable
                    accessibilityRole="button"
                    style={[styles.chip, isFollowing && styles.chipSelected, { alignSelf: 'flex-start' }]}
                    onPress={onToggleFollow}
                  >
                    <Text style={[styles.chipText, isFollowing && styles.chipTextSelected]}>
                      {isFollowing ? 'Following' : 'Follow'}
                    </Text>
                  </Pressable>
                )}
                {profile.authorPet &&
                  (() => {
                    const avatar = partnerAvatar(profile.authorPet.species, profile.authorPet.skin);
                    return (
                      <View style={[styles.petMiniBadge, { alignSelf: 'flex-start' }]}>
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
                          {profile.authorPet.name} · Lv.{profile.authorPet.level}
                        </Text>
                      </View>
                    );
                  })()}
                {profile.lastActive && (
                  <Text style={styles.feedTime}>Last active: {formatCardTime(profile.lastActive, new Date())}</Text>
                )}
              </View>
            </View>

            <View style={styles.statsRow}>
              <View>
                <Text style={styles.statNumber}>{profile.workoutCount}</Text>
                <Text style={styles.statLabel}>{profile.workoutCount === 1 ? 'workout' : 'workouts'}</Text>
              </View>
              <View>
                <Text style={styles.statNumber}>{profile.totalSets}</Text>
                <Text style={styles.statLabel}>{profile.totalSets === 1 ? 'set' : 'sets'}</Text>
              </View>
              <View>
                <Text style={styles.statNumber}>
                  {profile.totalVolume.toLocaleString('en-US', { maximumFractionDigits: 1 })}
                </Text>
                <Text style={styles.statLabel}>{weightUnit} total</Text>
              </View>
            </View>

            <View style={styles.notifSection}>
              <Text style={styles.notifSectionTitle}>Recent workouts</Text>
              {profile.recentWorkouts.length === 0 ? (
                <Text style={styles.notifMeta}>No loaded workouts yet.</Text>
              ) : (
                profile.recentWorkouts.map((w) => {
                  const duration = workoutDuration(w.started_at, w.finished_at);
                  return (
                    <View key={w.id} style={styles.notifRow}>
                      <View style={styles.notifBody}>
                        <Text style={styles.notifMessage}>
                          {formatCardTime(w.started_at, new Date())}
                          {duration ? ` · ${duration}` : ''}
                        </Text>
                        <Text style={styles.notifMeta}>
                          {w.exerciseCount} {w.exerciseCount === 1 ? 'exercise' : 'exercises'} · {w.setCount}{' '}
                          {w.setCount === 1 ? 'set' : 'sets'}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>

            <Text style={styles.notifMeta}>Stats reflect currently loaded Activity feed workouts.</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
