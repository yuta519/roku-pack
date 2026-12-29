import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import {
  appendExerciseSet,
  buildUpdatedSets,
  duplicateSetAt,
  type EditableSet,
  removeSetAt,
  replaceSetExerciseAt,
  toEditableSets,
} from '@/domain/edit-sets';
import { exerciseDisplayName, searchAllExercises } from '@/domain/exercises';
import { WORKOUT_LIMITS } from '@/domain/limits';
import type { WeightUnit } from '@/domain/weight-unit';
import type { WorkoutCard as Card, Exercise, WorkoutSet } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

export function EditSetsModal(props: {
  card: Card | null;
  catalog?: Exercise[];
  language: SpeechLanguage;
  weightUnit?: WeightUnit;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (sets: WorkoutSet[]) => void;
}) {
  const { card, catalog, language, weightUnit = 'kg', busy, error, onCancel, onSave } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t, categoryLabel } = useI18n();
  const [drafts, setDrafts] = useState<EditableSet[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<'append' | number | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (card) {
      setDrafts(toEditableSets(card.sets, weightUnit));
      setValidationError(null);
      setPickerTarget(null);
      setSearch('');
    }
  }, [card, weightUnit]);

  const pickerMatches = useMemo(() => {
    if (!catalog || catalog.length === 0) return [];
    if (search.trim()) return searchAllExercises(catalog, search);
    return [...catalog].sort((a, b) => a.name.localeCompare(b.name));
  }, [catalog, search]);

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
  const atLimit = drafts.length >= WORKOUT_LIMITS.sets;
  const hasCatalog = Boolean(catalog && catalog.length > 0);
  const pickerOpen = pickerTarget !== null;

  return (
    <Modal visible={!!card} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={busy ? undefined : onCancel} />
        <View style={[styles.card, styles.modalCard]}>
          <Text style={styles.dayTitle}>{t('editSets')}</Text>
          <View style={styles.editSetRow}>
            <Text style={[styles.setHeader, styles.itemText]}>{t('setHeader')}</Text>
            <Text style={[styles.setHeader, styles.editSetNumberHeader]}>{weightUnit.toUpperCase()}</Text>
            <Text style={[styles.setHeader, styles.editSetNumberHeader]}>{t('repsHeader')}</Text>
            <View style={styles.editSetActions} />
          </View>
          <ScrollView style={styles.dropdownList} contentContainerStyle={styles.modeContent}>
            {drafts.length === 0 ? (
              <Text style={styles.note}>{t('noSetsInWorkout')}</Text>
            ) : (
              drafts.map((draft, index) => {
                const label = exerciseDisplayName({ name: draft.exercise, name_ja: draft.exercise_ja }, language);
                return (
                  <View key={`${draft.exercise_id}-${index}`} style={styles.editSetRow}>
                    {hasCatalog ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${index + 1}. ${label} — ${t('changeExercise')}`}
                        disabled={busy}
                        style={[
                          styles.editSetExerciseButton,
                          pickerTarget === index && styles.editSetExerciseButtonActive,
                        ]}
                        onPress={() => {
                          setValidationError(null);
                          setSearch('');
                          setPickerTarget((current) => (current === index ? null : index));
                        }}
                      >
                        <Text style={styles.editSetExerciseText} numberOfLines={1}>
                          {index + 1}. {label}
                        </Text>
                        <Text style={styles.editSetExerciseChevron}>▾</Text>
                      </Pressable>
                    ) : (
                      <Text style={styles.itemText} numberOfLines={1}>
                        {index + 1}. {label}
                      </Text>
                    )}
                    <TextInput
                      style={styles.editSetNumberInput}
                      value={draft.kg}
                      onChangeText={(text) => updateField(index, 'kg', text)}
                      keyboardType="decimal-pad"
                      editable={!busy}
                      placeholder="0"
                      placeholderTextColor={theme.placeholder}
                      accessibilityLabel={`Set ${index + 1} weight in ${weightUnit}`}
                    />
                    <TextInput
                      style={styles.editSetNumberInput}
                      value={draft.reps}
                      onChangeText={(text) => updateField(index, 'reps', text)}
                      keyboardType="number-pad"
                      editable={!busy}
                      placeholder="0"
                      placeholderTextColor={theme.placeholder}
                      accessibilityLabel={`Set ${index + 1} reps`}
                    />
                    <View style={styles.editSetActions}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('addSet')}
                        disabled={busy || atLimit}
                        style={[styles.editSetActionButton, (busy || atLimit) && styles.buttonDisabled]}
                        onPress={() => {
                          setValidationError(null);
                          setDrafts((prev) => duplicateSetAt(prev, index));
                        }}
                      >
                        <Text style={styles.editSetAddText}>↻</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('removeSet')}
                        disabled={busy}
                        style={[styles.editSetActionButton, busy && styles.buttonDisabled]}
                        onPress={() => {
                          setValidationError(null);
                          setPickerTarget(null);
                          setSearch('');
                          setDrafts((prev) => removeSetAt(prev, index));
                        }}
                      >
                        <Text style={styles.editSetDeleteText}>×</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
          {catalog && catalog.length > 0 && (
            <>
              <Pressable
                accessibilityRole="button"
                disabled={busy || atLimit}
                style={[styles.softButton, (busy || atLimit) && styles.buttonDisabled]}
                onPress={() => {
                  setSearch('');
                  setPickerTarget((current) => (current === 'append' ? null : 'append'));
                }}
              >
                <Text style={styles.softButtonText}>{t('addExercisePicker')}</Text>
              </Pressable>
              {pickerOpen && (
                <View style={styles.dropdownMenu}>
                  <TextInput
                    style={styles.searchInput}
                    value={search}
                    onChangeText={setSearch}
                    editable={!busy}
                    placeholder={t('searchAllExercises')}
                    placeholderTextColor={theme.placeholder}
                    accessibilityLabel={t('searchAllExercises')}
                  />
                  <ScrollView style={styles.editSetPickerList}>
                    {pickerMatches.length === 0 ? (
                      <Text style={styles.note}>{t('noExercisesMatch')}</Text>
                    ) : (
                      pickerMatches.map((ex) => (
                        <Pressable
                          key={ex.id}
                          accessibilityRole="button"
                          disabled={busy}
                          style={styles.pickRow}
                          onPress={() => {
                            setValidationError(null);
                            setDrafts((prev) =>
                              typeof pickerTarget === 'number'
                                ? replaceSetExerciseAt(prev, pickerTarget, ex)
                                : appendExerciseSet(prev, ex),
                            );
                            setPickerTarget(null);
                            setSearch('');
                          }}
                        >
                          <View style={styles.pickRowContent}>
                            <Text style={styles.pickText} numberOfLines={1}>
                              {exerciseDisplayName(ex, language)}
                            </Text>
                            <Text style={styles.categoryLabel}>{categoryLabel(ex.category)}</Text>
                          </View>
                        </Pressable>
                      ))
                    )}
                  </ScrollView>
                </View>
              )}
            </>
          )}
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
