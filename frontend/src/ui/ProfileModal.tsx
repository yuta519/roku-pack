import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { DEFAULT_WEIGHT_UNIT, type WeightUnit } from '@/domain/user-preferences';
import { loadUserPreferences, subscribeWeightUnit } from '@/infra/log-preferences';
import { EditableProfileSection } from '@/ui/EditableProfileSection';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

export function ProfileModal(props: { visible: boolean; onClose: () => void }) {
  const { visible, onClose } = props;
  const styles = useStyles();
  const { t } = useI18n();
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(DEFAULT_WEIGHT_UNIT);

  useEffect(() => subscribeWeightUnit(setWeightUnit), []);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    loadUserPreferences()
      .then((prefs) => {
        if (active) setWeightUnit(prefs.weightUnit);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{t('profile')}</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('close')}</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <EditableProfileSection visible={visible} weightUnit={weightUnit} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
