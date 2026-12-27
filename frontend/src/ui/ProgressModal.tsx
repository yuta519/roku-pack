import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import {
  PET_STARTERS,
  computePetState,
  levelFromXp,
  type PetProfile,
  type PetSpecies,
} from '@/domain/pet/pet';
import {
  PARTNER_SKIN_CATALOG,
  activeSkinForSpecies,
  hasSkinArt,
  partnerXpForSpecies,
  type PartnerProgressMap,
  type PartnerSkinId,
} from '@/domain/pet/skins';
import { services } from '@/infra/services';
import { useI18n } from '@/ui/i18n';
import { partnerAvatar } from '@/ui/partner-art';
import { useStyles } from '@/ui/styles';

const ALL_SPECIES = ['shiba', 'bear', 'cat', 'fox', 'otter', 'owl'] as const;

export function ProgressModal(props: { visible: boolean; onClose: () => void }) {
  const { visible, onClose } = props;
  const styles = useStyles();
  const { language, t } = useI18n();
  const isJa = language === 'ja-JP';

  const [pet, setPet] = useState<PetProfile | null>(null);
  const [progress, setProgress] = useState<PartnerProgressMap>({});
  const [totalXp, setTotalXp] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);

    Promise.all([
      services.getCachedPet().catch(() => null),
      services.getCachedPartnerProgress().catch(() => ({} as PartnerProgressMap)),
    ]).then(([cachedPet, cachedProgress]) => {
      if (!active) return;
      if (cachedPet) setPet(cachedPet);
      setProgress(cachedProgress);
    });

    Promise.all([
      services.loadPet().catch(() => null),
      services.loadPartnerProgress().catch(() => null),
      services.loadHistory().catch(() => null),
    ])
      .then(([petRes, progressRes, historyRes]) => {
        if (!active) return;
        if (petRes && petRes.pet) setPet(petRes.pet);
        if (progressRes && progressRes.progress) setProgress(progressRes.progress);
        const workouts = historyRes?.rows?.workouts ?? [];
        const computed = computePetState([...workouts]);
        setTotalXp(computed.xp);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [visible]);

  const levelInfo = levelFromXp(totalXp);
  const progressPct = Math.max(
    0,
    Math.min(100, levelInfo.xpToNext > 0 ? Math.round((levelInfo.xpInLevel / levelInfo.xpToNext) * 100) : 0),
  );

  function skinLabel(skinId: PartnerSkinId): string {
    if (skinId === 'suit') return isJa ? 'スーツ' : 'Suit';
    return isJa ? 'クラシック' : 'Classic';
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{isJa ? 'レベル・パートナー' : 'Levels & Partners'}</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('close')}</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 16 }}>
            <View style={styles.notifSection}>
              <Text style={styles.notifSectionTitle}>
                {isJa ? 'ユーザーレベル・XP' : 'User Level & XP'}
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={styles.menuName}>{`Lv.${levelInfo.level}`}</Text>
                <Text style={styles.notifMeta}>
                  {`${levelInfo.xpInLevel} / ${levelInfo.xpToNext} XP (${totalXp} XP total)`}
                </Text>
              </View>
              <View style={styles.petProgressTrack}>
                <View style={[styles.petProgressFill, { width: `${progressPct}%` as `${number}%` }]} />
              </View>
              <Text style={styles.notifMeta}>
                {isJa
                  ? 'ユーザーレベルを上げると、新しいトレーニングパートナーが解放されます。'
                  : 'User Level grows with your total training XP and unlocks new workout partners.'}
              </Text>
              {loading ? <Text style={styles.notifMeta}>{t('loading')}</Text> : null}
            </View>

            <View style={styles.notifSection}>
              <Text style={styles.notifSectionTitle}>
                {isJa ? 'パートナー・スキン' : 'Partners & Skins'}
              </Text>
              <View style={{ gap: 10 }}>
                {ALL_SPECIES.map((species: PetSpecies) => {
                  const starter = PET_STARTERS[species];
                  const activeSkin = activeSkinForSpecies(progress, species);
                  const avatarSource = partnerAvatar(species, activeSkin);
                  const partnerXp = partnerXpForSpecies(progress, species, 0);
                  const partnerLevel = levelFromXp(partnerXp).level;
                  const isActive = pet?.species === species;
                  const availableSkins = PARTNER_SKIN_CATALOG.filter((skin) =>
                    hasSkinArt(species, skin.id),
                  );

                  return (
                    <View key={species} style={[styles.card, { gap: 8, padding: 12 }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        {avatarSource ? (
                          <Image
                            source={avatarSource}
                            accessibilityLabel={starter.label}
                            style={[styles.avatarImage, { width: 44, height: 44, borderRadius: 22 }]}
                          />
                        ) : (
                          <View style={[styles.avatar, { width: 44, height: 44, borderRadius: 22 }]}>
                            <Text style={styles.avatarText}>{starter.emoji}</Text>
                          </View>
                        )}
                        <View style={{ flex: 1, gap: 2 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <Text style={styles.notifMessage}>{starter.label}</Text>
                            {isActive ? (
                              <View style={[styles.chip, styles.chipSelected]}>
                                <Text style={[styles.chipText, styles.chipTextSelected]}>
                                  {isJa ? '選択中' : 'Active'}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <Text style={styles.notifMeta}>
                            {`Lv.${partnerLevel} · ${partnerXp} XP`}
                          </Text>
                          <Text style={styles.notifMeta}>
                            {`${isJa ? '現在のスキン' : 'Skin'}: ${skinLabel(activeSkin)}`}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.chips}>
                        {availableSkins.map((skin) => {
                          const selected = skin.id === activeSkin;
                          return (
                            <View
                              key={skin.id}
                              style={[styles.chip, selected && styles.chipSelected]}
                            >
                              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                                {skinLabel(skin.id)}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
