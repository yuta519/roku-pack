import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import {
  levelFromXp,
  MAX_PET_NAME_CHARS,
  PET_SPECIES_LIST,
  PET_STARTERS,
  type PetProfile,
  type PetSpecies,
  validatePetName,
} from '@/domain/pet/pet';
import {
  activeSkinForSpecies,
  hasSkinArt,
  isSkinUnlocked,
  PARTNER_SKIN_CATALOG,
  type PartnerProgressMap,
  type PartnerSkinId,
  partnerXpForSpecies,
} from '@/domain/pet/skins';
import { type I18nKey, useI18n } from '@/ui/i18n';
import { partnerAvatar } from '@/ui/partner-art';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

const SPECIES_KEYS: Record<PetSpecies, I18nKey> = {
  shiba: 'petShiba',
  bear: 'petBear',
  cat: 'petCat',
  fox: 'speciesFox',
  otter: 'speciesOtter',
  owl: 'speciesOwl',
  capybara: 'speciesCapybara',
  red_panda: 'speciesRedPanda',
  tanuki: 'speciesTanuki',
  shima_enaga: 'speciesShimaEnaga',
  snow_monkey: 'speciesSnowMonkey',
};

const DEFAULT_UNLOCKED = new Set<PetSpecies>(['shiba', 'bear', 'cat']);

export function PetPickerModal(props: {
  visible: boolean;
  initialPet: PetProfile | null;
  progress: PartnerProgressMap;
  personalXp: number;
  unlockedSpecies?: Set<PetSpecies>;
  unlockHints?: Partial<Record<PetSpecies, string>>;
  saving?: boolean;
  skinSaving?: boolean;
  error?: string | null;
  onSave: (pet: PetProfile) => void;
  onSelectSkin: (species: PetSpecies, skin: PartnerSkinId) => Promise<void>;
  onClose: () => void;
}) {
  const {
    visible,
    initialPet,
    progress,
    personalXp,
    unlockedSpecies = DEFAULT_UNLOCKED,
    unlockHints,
    saving,
    skinSaving,
    error: externalError,
    onSave,
    onSelectSkin,
    onClose,
  } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  const [species, setSpecies] = useState<PetSpecies>(initialPet?.species ?? 'shiba');
  const [name, setName] = useState(initialPet?.name ?? PET_STARTERS.shiba.defaultName);
  const [localError, setLocalError] = useState<string | null>(null);
  const [pendingSkin, setPendingSkin] = useState<PartnerSkinId | null>(null);

  useEffect(() => {
    if (!visible) return;
    const nextSpecies = initialPet?.species ?? 'shiba';
    setSpecies(nextSpecies);
    setName(initialPet?.name ?? PET_STARTERS[nextSpecies].defaultName);
    setLocalError(null);
  }, [visible, initialPet]);
  useEffect(() => {
    if (!skinSaving) setPendingSkin(null);
  }, [skinSaving]);

  function selectSpecies(next: PetSpecies) {
    const prevDefault = PET_STARTERS[species].defaultName;
    setSpecies(next);
    if (!name.trim() || name.trim() === prevDefault) {
      setName(PET_STARTERS[next].defaultName);
    }
    setLocalError(null);
  }

  function handleSave() {
    const validation = validatePetName(name);
    if (!validation.ok) {
      setLocalError(validation.error);
      return;
    }
    setLocalError(null);
    onSave({ species, name: validation.name, skin: activeSkinForSpecies(progress, species) });
  }

  const selectedXp = partnerXpForSpecies(progress, species, 0);
  const selectedSkin = activeSkinForSpecies(progress, species);
  const errorMessage = localError ?? externalError ?? null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 420, maxHeight: '88%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{initialPet ? t('editPartnerTitle') : t('choosePartnerButton')}</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('close')}</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <View style={styles.petPersonalXpBadge}>
              <Text style={styles.petPersonalXpText}>{t('personalXpLabel', { xp: personalXp })}</Text>
            </View>

            <Text style={styles.notifSectionTitle}>{t('petSpecies')}</Text>
            <View style={styles.petStarterRow} accessibilityRole="radiogroup">
              {PET_SPECIES_LIST.map((sp) => {
                const starter = PET_STARTERS[sp];
                const unlocked = unlockedSpecies.has(sp);
                const selected = species === sp;
                const spXp = partnerXpForSpecies(progress, sp, 0);
                const spLevel = levelFromXp(spXp).level;
                const spSkin = activeSkinForSpecies(progress, sp);
                const avatar = partnerAvatar(sp, spSkin);
                const hint = unlockHints?.[sp];
                return (
                  <Pressable
                    key={sp}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, disabled: saving || !unlocked }}
                    disabled={saving || !unlocked}
                    style={[
                      styles.petStarterOption,
                      selected && styles.petStarterOptionSelected,
                      !unlocked && styles.petStarterOptionLocked,
                    ]}
                    onPress={() => {
                      if (!unlocked) return;
                      selectSpecies(sp);
                    }}
                  >
                    {avatar ? (
                      <Image
                        source={avatar}
                        style={styles.petStarterImage}
                        resizeMode="cover"
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                      />
                    ) : (
                      <Text style={styles.petStarterEmoji}>{starter.emoji}</Text>
                    )}
                    <Text style={[styles.petStarterLabel, selected && styles.petStarterLabelSelected]}>
                      {!unlocked ? '🔒 ' : ''}
                      {t(SPECIES_KEYS[sp])}
                    </Text>
                    <Text style={styles.petStarterSub} numberOfLines={2}>
                      {unlocked ? t('partnerLvXp', { level: spLevel, xp: spXp }) : (hint ?? t('lockedPartner'))}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={styles.notifSectionTitle}>{t('partnerSkins')}</Text>
              {skinSaving ? <ActivityIndicator size="small" /> : null}
            </View>
            <View style={styles.petSkinRow} accessibilityRole="radiogroup">
              {PARTNER_SKIN_CATALOG.filter((skinMeta) => hasSkinArt(species, skinMeta.id)).map((skinMeta) => {
                const unlocked = isSkinUnlocked(skinMeta.id, selectedXp);
                const equipped = selectedSkin === skinMeta.id;
                const isPending = Boolean(skinSaving && pendingSkin === skinMeta.id);
                const thumb = partnerAvatar(species, skinMeta.id);
                return (
                  <Pressable
                    key={skinMeta.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: equipped, disabled: !unlocked || skinSaving }}
                    disabled={!unlocked || skinSaving || equipped}
                    style={[
                      styles.petSkinOption,
                      equipped && styles.petSkinOptionSelected,
                      skinSaving && !isPending && { opacity: 0.6 },
                      !unlocked && styles.petSkinOptionLocked,
                    ]}
                    onPress={() => {
                      if (!unlocked || equipped || skinSaving) return;
                      setPendingSkin(skinMeta.id);
                      void onSelectSkin(species, skinMeta.id);
                    }}
                  >
                    {isPending ? <ActivityIndicator size="small" /> : null}
                    {thumb ? (
                      <Image
                        source={thumb}
                        style={styles.petSkinImage}
                        resizeMode="cover"
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                      />
                    ) : null}
                    <View style={styles.petSkinInfo}>
                      <Text style={styles.petSkinLabel} numberOfLines={1}>
                        {t(skinMeta.nameKey)}
                      </Text>
                      <Text style={[styles.petSkinStatus, equipped && styles.petSkinStatusActive]} numberOfLines={1}>
                        {equipped
                          ? t('skinEquipped')
                          : unlocked
                            ? t('skinEquip')
                            : t('skinLockedXp', { xp: skinMeta.minXp })}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.notifSectionTitle}>{t('petName')}</Text>
            <TextInput
              style={styles.searchInput}
              value={name}
              onChangeText={(text) => {
                setName(text);
                if (localError) setLocalError(null);
              }}
              placeholder={PET_STARTERS[species].defaultName}
              placeholderTextColor={theme.placeholder}
              maxLength={MAX_PET_NAME_CHARS}
              editable={!saving}
              accessibilityLabel={t('petName')}
            />

            {errorMessage ? <Text style={styles.commentError}>{errorMessage}</Text> : null}

            <Pressable
              accessibilityRole="button"
              disabled={saving}
              style={[styles.button, saving && styles.buttonDisabled]}
              onPress={handleSave}
            >
              <Text style={styles.buttonText}>{saving ? t('saving') : t('savePartner')}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
