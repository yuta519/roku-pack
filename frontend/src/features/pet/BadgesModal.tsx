import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { type BadgesAndCollectionSummary, formatBadgeRemainingLabel, groupBadges } from '@/domain/badges';
import { PET_STARTERS, type PetProfile } from '@/domain/pet/pet';
import { useI18n } from '@/ui/i18n';
import { partnerAvatar } from '@/ui/partner-art';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

function formatUnlockDate(iso?: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function BadgesModal(props: {
  visible: boolean;
  summary: BadgesAndCollectionSummary;
  pet: PetProfile | null | undefined;
  onClose: () => void;
}) {
  const { visible, summary, pet, onClose } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { language } = useI18n();
  const isJa = language === 'ja-JP';
  const { evolution, badges, unlockedBadgeCount, collection, unlockedCompanionCount } = summary;
  const starter = pet ? PET_STARTERS[pet.species] : PET_STARTERS.shiba;
  const activeAvatar = partnerAvatar(pet?.species ?? 'shiba', pet?.skin);
  const badgeGroups = groupBadges(badges);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel="Close badges" style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>Badges & Collection</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>Close</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 14 }}>
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={styles.petAvatarBadge}>
                  {activeAvatar ? (
                    <Image
                      source={activeAvatar}
                      style={styles.petAvatarImage}
                      resizeMode="cover"
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                    />
                  ) : (
                    <Text style={styles.petEmoji}>{starter.emoji}</Text>
                  )}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.notifMessage}>User Level · Lv.{evolution.level}</Text>
                  <Text style={styles.notifMeta}>
                    {evolution.currentBadge}
                    {evolution.nextLabel && evolution.nextLevel
                      ? ` → ${evolution.nextLabel} at Lv.${evolution.nextLevel}`
                      : ' · Max stage reached'}
                  </Text>
                </View>
              </View>
              <View style={styles.petProgressTrack}>
                <View style={[styles.petProgressFill, { width: `${evolution.progressToNextStagePct}%` }]} />
              </View>
              {evolution.nextLabel && (
                <Text style={styles.notifMeta}>
                  {evolution.xpInStage} / {evolution.xpNeededForNextStage} stage XP ({evolution.progressToNextStagePct}
                  %)
                </Text>
              )}
            </View>

            <View style={styles.notifSection}>
              <Text style={styles.notifSectionTitle}>
                {isJa
                  ? `バッジ (${unlockedBadgeCount} / ${badges.length} 獲得)`
                  : `Badges (${unlockedBadgeCount} / ${badges.length} earned)`}
              </Text>
              {badgeGroups.map((group) => (
                <View key={group.id} style={{ gap: 6, marginTop: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={[styles.notifMeta, { fontWeight: '700', color: theme.text }]}>
                      {isJa ? group.labelJa : group.label}
                    </Text>
                    <Text style={styles.notifMeta}>
                      {isJa
                        ? `${group.unlockedCount} / ${group.totalCount} 獲得`
                        : `${group.unlockedCount} / ${group.totalCount} earned`}
                    </Text>
                  </View>
                  {group.badges.map((badge) => (
                    <View key={badge.id} style={styles.notifRow}>
                      <Text
                        style={{ fontSize: 20, minWidth: 28, textAlign: 'center', opacity: badge.unlocked ? 1 : 0.45 }}
                      >
                        {badge.emoji}
                      </Text>
                      <View style={styles.notifBody}>
                        <Text style={[styles.notifMessage, !badge.unlocked && { color: theme.muted }]}>
                          {isJa ? (badge.titleJa ?? badge.title) : badge.title}
                        </Text>
                        <Text style={styles.notifMeta}>
                          {isJa ? (badge.descriptionJa ?? badge.description) : badge.description}
                        </Text>
                        {!badge.unlocked && (
                          <View style={{ gap: 4, marginTop: 4 }}>
                            <View style={styles.petProgressTrack}>
                              <View style={[styles.petProgressFill, { width: `${badge.progressPct}%` }]} />
                            </View>
                            <Text style={styles.notifMeta}>{formatBadgeRemainingLabel(badge, isJa)}</Text>
                          </View>
                        )}
                      </View>
                      {badge.unlocked && (
                        <Text style={[styles.notifMeta, { color: theme.accent }]}>
                          {badge.unlockedAt
                            ? isJa
                              ? `獲得済 · ${formatUnlockDate(badge.unlockedAt)}`
                              : `Unlocked · ${formatUnlockDate(badge.unlockedAt)}`
                            : isJa
                              ? '獲得済'
                              : 'Unlocked'}
                        </Text>
                      )}
                    </View>
                  ))}
                </View>
              ))}
            </View>

            <View style={styles.notifSection}>
              <Text style={styles.notifSectionTitle}>
                Companions ({unlockedCompanionCount}/{collection.length})
              </Text>
              {collection.map((entry) => {
                const avatar = entry.unlocked ? partnerAvatar(entry.id) : null;
                return (
                  <View key={entry.id} style={styles.notifRow}>
                    {avatar ? (
                      <Image
                        source={avatar}
                        style={styles.petCollectionImage}
                        resizeMode="cover"
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                      />
                    ) : (
                      <Text
                        style={{ fontSize: 20, minWidth: 28, textAlign: 'center', opacity: entry.unlocked ? 1 : 0.5 }}
                      >
                        {entry.unlocked ? entry.emoji : '🔒'}
                      </Text>
                    )}
                    <View style={styles.notifBody}>
                      <Text style={[styles.notifMessage, !entry.unlocked && { color: theme.muted }]}>
                        {entry.unlocked ? `${entry.name} (${entry.speciesLabel})` : entry.speciesLabel}
                      </Text>
                      <Text style={styles.notifMeta}>{entry.unlockHint}</Text>
                    </View>
                    <Text style={[styles.notifMeta, entry.unlocked && { color: theme.accent }]}>
                      {entry.unlocked
                        ? entry.unlockedAt
                          ? `Owned · ${formatUnlockDate(entry.unlockedAt)}`
                          : 'Owned'
                        : 'Locked'}
                    </Text>
                  </View>
                );
              })}
            </View>

            <Text style={styles.notifMeta}>
              Phase 2 syncs unlocked badges and companions to Google Sheets when online, with graceful offline fallback.
              Original illustrations are coming in Phase 3.
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
