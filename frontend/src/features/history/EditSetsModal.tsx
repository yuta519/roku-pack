import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import type { WorkoutCard as Card, WorkoutSet } from '@/infra/api-client';
import { buildUpdatedSets, toEditableSets, type EditableSet } from '@/domain/edit-sets';
import { exerciseDisplayName } from '@/domain/exercises';
import type { WeightUnit } from '@/domain/weight-unit';
import type { SpeechLanguage } from '@/infra/speech';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

export function EditSetsModal(props: {
  card: Card | null;
  language: SpeechLanguage;
  weightUnit?: WeightUnit;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (sets: WorkoutSet[]) => void;
}) {
  const { card, language, weightUnit = 'kg', busy, error, onCancel, onSave } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<EditableSet[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (card) {
      setDrafts(toEditableSets(card.sets, weightUnit));
      setValidationError(null);
    }
  }, [card, weightUnit]);

  function updateField(index: number, field: 'reps' | 'kg', value: string) {
    setValidationError(null);
    setDrafts((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  }

  function handleSave() {
    const parsed = buildUpdatedSets(drafts, language, weightUnit);
    if (!parsed.ok) {
      setValidationError(parsed.error);
      return;
    }
    onSave(parsed.sets);
  }

  const shownError = validationError ?? error;

  return (
    <Modal visible={!!card} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={busy ? undefined : onCancel} />
        <View style={[styles.card, styles.modalCard]}>
          <Text style={styles.dayTitle}>{t('editSets')}</Text>
          <View style={styles.setRow}>
            <Text style={[styles.setHeader, styles.itemText]}>{t('setHeader')}</Text>
            <Text style={[styles.setHeader, styles.numberHeader]}>{weightUnit.toUpperCase()}</Text>
            <Text style={[styles.setHeader, styles.numberHeader]}>{t('repsHeader')}</Text>
          </View>
          <ScrollView style={styles.dropdownList} contentContainerStyle={styles.modeContent}>
            {drafts.map((draft, index) => {
              const label = exerciseDisplayName({ name: draft.exercise, name_ja: draft.exercise_ja }, language);
              return (
                <View key={`${draft.exercise_id}-${index}`} style={styles.setRow}>
                  <Text style={styles.itemText} numberOfLines={1}>
                    {index + 1}. {label}
                  </Text>
                  <TextInput
                    style={styles.numberInput}
                    value={draft.kg}
                    onChangeText={(text) => updateField(index, 'kg', text)}
                    keyboardType="decimal-pad"
                    editable={!busy}
                    placeholder="0"
                    placeholderTextColor={theme.placeholder}
                    accessibilityLabel={`Set ${index + 1} weight in ${weightUnit}`}
                  />
                  <TextInput
                    style={styles.numberInput}
                    value={draft.reps}
                    onChangeText={(text) => updateField(index, 'reps', text)}
                    keyboardType="number-pad"
                    editable={!busy}
                    placeholder="0"
                    placeholderTextColor={theme.placeholder}
                    accessibilityLabel={`Set ${index + 1} reps`}
                  />
                </View>
              );
            })}
          </ScrollView>
          {shownError && <Text style={styles.warning}>{shownError}</Text>}
          <View style={styles.buttonRow}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={[styles.softButton, styles.buttonInRow, busy && styles.buttonDisabled]}
              onPress={onCancel}
            >
              <Text style={styles.softButtonText}>{t('cancel')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={[styles.primarySmallButton, styles.buttonInRow, busy && styles.buttonDisabled]}
              onPress={handleSave}
            >
              <Text style={styles.primarySmallButtonText}>{busy ? t('saving') : t('save')}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
