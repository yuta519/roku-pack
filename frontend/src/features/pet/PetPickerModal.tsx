import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, Text, TextInput, View } from 'react-native';

import {
  MAX_PET_NAME_CHARS,
  PET_SPECIES_LIST,
  PET_STARTERS,
  validatePetName,
  type PetProfile,
  type PetSpecies,
} from '@/domain/pet/pet';
import { useI18n, type I18nKey } from '@/ui/i18n';
import { partnerAvatar } from '@/ui/partner-art';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

const SPECIES_KEYS: Record<PetSpecies, I18nKey> = {
  shiba: 'petShiba',
  bear: 'petBear',
  cat: 'petCat',
};

export function PetPickerModal(props: {
  visible: boolean;
  initialPet: PetProfile | null;
  saving?: boolean;
  error?: string | null;
  onSave: (pet: PetProfile) => void;
  onClose: () => void;
}) {
  const { visible, initialPet, saving, error: externalError, onSave, onClose } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  const [species, setSpecies] = useState<PetSpecies>(initialPet?.species ?? 'shiba');
  const [name, setName] = useState(initialPet?.name ?? PET_STARTERS.shiba.defaultName);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const nextSpecies = initialPet?.species ?? 'shiba';
    setSpecies(nextSpecies);
    setName(initialPet?.name ?? PET_STARTERS[nextSpecies].defaultName);
    setLocalError(null);
  }, [visible, initialPet]);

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
    onSave({ species, name: validation.name });
  }

  const errorMessage = localError ?? externalError ?? null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 420 }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{initialPet ? t('editPartnerTitle') : t('choosePartnerButton')}</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('close')}</Text>
            </Pressable>
          </View>

          <Text style={styles.notifSectionTitle}>{t('petSpecies')}</Text>
          <View style={styles.petStarterRow} accessibilityRole="radiogroup">
            {PET_SPECIES_LIST.map((sp) => {
              const starter = PET_STARTERS[sp];
              const selected = species === sp;
              return (
                <Pressable
                  key={sp}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  disabled={saving}
                  style={[styles.petStarterOption, selected && styles.petStarterOptionSelected]}
                  onPress={() => selectSpecies(sp)}
                >
                  {(() => {
                    const avatar = partnerAvatar(sp);
                    return avatar ? (
                      <Image
                        source={avatar}
                        style={styles.petStarterImage}
                        resizeMode="cover"
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                      />
                    ) : (
                      <Text style={styles.petStarterEmoji}>{starter.emoji}</Text>
                    );
                  })()}
                  <Text style={[styles.petStarterLabel, selected && styles.petStarterLabelSelected]}>
                    {t(SPECIES_KEYS[sp])}
                  </Text>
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
        </View>
      </View>
    </Modal>
  );
}
