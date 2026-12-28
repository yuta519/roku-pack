import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { exerciseDisplayName, searchAllExercises } from '@/domain/exercises';
import {
  type CreateTrainingPlanInput,
  formatPlannedExerciseTarget,
  formatPlanSummary,
  type PlanExerciseInput,
  type TrainingPlan,
  type UpdateTrainingPlanInput,
} from '@/domain/training-plans';
import { toDisplayWeight, toKg, type WeightUnit } from '@/domain/weight-unit';
import type { Exercise } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

export function TrainingPlansModal(props: {
  visible: boolean;
  plans: TrainingPlan[];
  catalog: Exercise[];
  language: SpeechLanguage;
  weightUnit: WeightUnit;
  busy?: boolean;
  onClose: () => void;
  onStartWithPlan: (planId: string) => void;
  onCreatePlan: (input: CreateTrainingPlanInput) => Promise<boolean>;
  onUpdatePlan: (input: UpdateTrainingPlanInput) => Promise<boolean>;
  onDeletePlan: (planId: string) => Promise<boolean>;
}) {
  const {
    visible,
    plans,
    catalog,
    language,
    weightUnit,
    busy: externalBusy = false,
    onClose,
    onStartWithPlan,
    onCreatePlan,
    onUpdatePlan,
    onDeletePlan,
  } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t, categoryLabel } = useI18n();
  const [creating, setCreating] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [localBusy, setLocalBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newSearch, setNewSearch] = useState('');
  const [draftItems, setDraftItems] = useState<
    Array<{ exercise: Exercise; sets: string; reps: string; weight: string; notes?: string }>
  >([]);

  const busy = externalBusy || localBusy;

  useEffect(() => {
    if (!visible) {
      setCreating(false);
      setEditingPlanId(null);
      setFormError(null);
    }
  }, [visible]);

  const pickerMatches = useMemo(() => {
    if (!catalog.length) return [];
    if (newSearch.trim()) return searchAllExercises(catalog, newSearch);
    return [...catalog].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 20);
  }, [catalog, newSearch]);

  function resetForm() {
    setCreating(false);
    setEditingPlanId(null);
    setFormError(null);
    setNewTitle('');
    setNewNotes('');
    setNewSearch('');
    setDraftItems([]);
  }

  function openCreateForm() {
    setEditingPlanId(null);
    setFormError(null);
    setNewTitle('');
    setNewNotes('');
    setNewSearch('');
    setDraftItems([]);
    setCreating(true);
  }

  function openEditForm(plan: TrainingPlan) {
    setEditingPlanId(plan.id);
    setFormError(null);
    setNewTitle(plan.title);
    setNewNotes(plan.notes);
    setNewSearch('');
    setDraftItems(
      plan.exercises.map((ex) => {
        const matched = catalog.find((c) => c.id === ex.exercise_id);
        const exercise: Exercise = matched ?? {
          id: ex.exercise_id,
          name: ex.exercise,
          name_ja: ex.exercise_ja || undefined,
          category: ex.category,
        };
        return {
          exercise,
          sets: String(ex.target_sets),
          reps: String(ex.target_reps),
          weight: ex.target_weight_kg > 0 ? String(toDisplayWeight(ex.target_weight_kg, weightUnit)) : '',
          ...(ex.notes ? { notes: ex.notes } : {}),
        };
      }),
    );
    setCreating(true);
  }

  async function handleSave() {
    const title = newTitle.trim();
    if (!title) {
      setFormError(t('planTitleRequired'));
      return;
    }
    if (draftItems.length === 0) {
      setFormError(t('planExerciseRequired'));
      return;
    }
    const exercises: PlanExerciseInput[] = [];
    for (const item of draftItems) {
      const targetSets = Math.floor(Number(item.sets));
      const targetReps = Math.floor(Number(item.reps));
      const displayWeight = item.weight.trim() ? Number(item.weight.replace(',', '.')) : 0;
      if (!Number.isFinite(targetSets) || targetSets < 1 || targetSets > 20) {
        setFormError(t('planInvalidTarget'));
        return;
      }
      if (!Number.isFinite(targetReps) || targetReps < 1 || targetReps > 200) {
        setFormError(t('planInvalidTarget'));
        return;
      }
      if (!Number.isFinite(displayWeight) || displayWeight < 0) {
        setFormError(t('planInvalidTarget'));
        return;
      }
      exercises.push({
        exercise_id: item.exercise.id,
        target_sets: targetSets,
        target_reps: targetReps,
        target_weight_kg: displayWeight > 0 ? toKg(displayWeight, weightUnit) : 0,
        ...(item.notes ? { notes: item.notes } : {}),
      });
    }
    setFormError(null);
    setLocalBusy(true);
    try {
      const notes = newNotes.trim();
      const ok = editingPlanId
        ? await onUpdatePlan({
            planId: editingPlanId,
            title,
            notes,
            exercises,
          })
        : await onCreatePlan({
            title,
            ...(notes ? { notes } : {}),
            exercises,
            source: 'manual',
          });
      if (ok) {
        resetForm();
      } else {
        setFormError(t('planSaveError'));
      }
    } finally {
      setLocalBusy(false);
    }
  }

  async function handleDelete(planId: string) {
    setLocalBusy(true);
    try {
      await onDeletePlan(planId);
    } finally {
      setLocalBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, styles.modalCard]}>
          <View style={styles.planModalHeader}>
            <Text style={styles.dayTitle}>{t('managePlans')}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('close')} onPress={onClose}>
              <Text style={styles.useLink}>{t('close')}</Text>
            </Pressable>
          </View>

          {!creating ? (
            <>
              <ScrollView style={styles.planModalScroll} contentContainerStyle={styles.planModalList}>
                {plans.length === 0 ? (
                  <Text style={styles.note}>{t('noTrainingPlansYet')}</Text>
                ) : (
                  plans.map((plan) => (
                    <View key={plan.id} style={styles.planModalItem}>
                      <View style={styles.planModalItemHeader}>
                        <View style={styles.planModalTitleRow}>
                          <Text style={styles.itemText} numberOfLines={1}>
                            {plan.title}
                          </Text>
                          {plan.source === 'ai' && (
                            <View style={styles.planAiBadge}>
                              <Text style={styles.planAiBadgeText}>AI</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.progressMeta}>{formatPlanSummary(plan)}</Text>
                      </View>
                      {plan.notes ? <Text style={styles.note}>{plan.notes}</Text> : null}
                      {plan.exercises.slice(0, 4).map((ex, idx) => (
                        <Text
                          key={`${plan.id}-${ex.exercise_id}-${idx}`}
                          style={styles.planModalPreview}
                          numberOfLines={1}
                        >
                          {exerciseDisplayName({ name: ex.exercise, name_ja: ex.exercise_ja }, language)} ·{' '}
                          {formatPlannedExerciseTarget(ex, weightUnit)}
                        </Text>
                      ))}
                      {plan.exercises.length > 4 && (
                        <Text style={styles.planModalPreview}>+{plan.exercises.length - 4}</Text>
                      )}
                      <View style={styles.planModalActions}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          style={[
                            styles.primarySmallButton,
                            styles.planModalStartButton,
                            busy && styles.buttonDisabled,
                          ]}
                          onPress={() => onStartWithPlan(plan.id)}
                        >
                          <Text style={styles.primarySmallButtonText}>{t('startWithPlan')}</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          style={[styles.softButton, busy && styles.buttonDisabled]}
                          onPress={() => openEditForm(plan)}
                        >
                          <Text style={styles.softButtonText}>{t('edit')}</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          style={[styles.softButton, busy && styles.buttonDisabled]}
                          onPress={() => handleDelete(plan.id)}
                        >
                          <Text style={styles.planDeleteLink}>{t('delete')}</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>

              <Pressable
                accessibilityRole="button"
                disabled={busy}
                style={[styles.softButton, busy && styles.buttonDisabled]}
                onPress={openCreateForm}
              >
                <Text style={styles.softButtonText}>{t('newPlanButton')}</Text>
              </Pressable>
            </>
          ) : (
            <ScrollView
              style={styles.planModalScroll}
              contentContainerStyle={styles.modeContent}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.notifSectionTitle}>{editingPlanId ? t('editPlan') : t('newPlan')}</Text>
              <TextInput
                style={styles.searchInput}
                value={newTitle}
                onChangeText={setNewTitle}
                editable={!busy}
                placeholder={t('planTitlePlaceholder')}
                placeholderTextColor={theme.placeholder}
                accessibilityLabel={t('planTitlePlaceholder')}
              />
              <TextInput
                style={styles.searchInput}
                value={newNotes}
                onChangeText={setNewNotes}
                editable={!busy}
                placeholder={t('planNotesPlaceholder')}
                placeholderTextColor={theme.placeholder}
                accessibilityLabel={t('planNotesPlaceholder')}
              />

              {draftItems.map((item, idx) => (
                <View key={`${item.exercise.id}-${idx}`} style={styles.editSetRow}>
                  <Text style={styles.itemText} numberOfLines={1}>
                    {exerciseDisplayName(item.exercise, language)}
                  </Text>
                  <TextInput
                    style={styles.planMiniInput}
                    value={item.sets}
                    onChangeText={(sets) =>
                      setDraftItems((prev) => prev.map((it, i) => (i === idx ? { ...it, sets } : it)))
                    }
                    keyboardType="number-pad"
                    editable={!busy}
                    placeholder="S"
                    placeholderTextColor={theme.placeholder}
                    accessibilityLabel={`${item.exercise.name} target sets`}
                  />
                  <TextInput
                    style={styles.planMiniInput}
                    value={item.reps}
                    onChangeText={(reps) =>
                      setDraftItems((prev) => prev.map((it, i) => (i === idx ? { ...it, reps } : it)))
                    }
                    keyboardType="number-pad"
                    editable={!busy}
                    placeholder="R"
                    placeholderTextColor={theme.placeholder}
                    accessibilityLabel={`${item.exercise.name} target reps`}
                  />
                  <TextInput
                    style={styles.editSetNumberInput}
                    value={item.weight}
                    onChangeText={(weight) =>
                      setDraftItems((prev) => prev.map((it, i) => (i === idx ? { ...it, weight } : it)))
                    }
                    keyboardType="decimal-pad"
                    editable={!busy}
                    placeholder={weightUnit}
                    placeholderTextColor={theme.placeholder}
                    accessibilityLabel={`${item.exercise.name} target weight`}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('removeExercise')}
                    style={styles.editSetActionButton}
                    onPress={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Text style={styles.editSetDeleteText}>×</Text>
                  </Pressable>
                </View>
              ))}

              <View style={styles.dropdownMenu}>
                <TextInput
                  style={styles.searchInput}
                  value={newSearch}
                  onChangeText={setNewSearch}
                  editable={!busy}
                  placeholder={t('searchAllExercises')}
                  placeholderTextColor={theme.placeholder}
                  accessibilityLabel={t('searchAllExercises')}
                />
                <ScrollView style={styles.planPickerList}>
                  {pickerMatches.map((ex) => (
                    <Pressable
                      key={ex.id}
                      accessibilityRole="button"
                      disabled={busy || draftItems.length >= 20}
                      style={styles.pickRow}
                      onPress={() => {
                        setDraftItems((prev) => [...prev, { exercise: ex, sets: '3', reps: '10', weight: '' }]);
                      }}
                    >
                      <View style={styles.pickRowContent}>
                        <Text style={styles.pickText} numberOfLines={1}>
                          {exerciseDisplayName(ex, language)}
                        </Text>
                        <Text style={styles.categoryLabel}>{categoryLabel(ex.category)}</Text>
                      </View>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>

              {formError && <Text style={styles.warning}>{formError}</Text>}
              <View style={styles.buttonRow}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  style={[styles.softButton, styles.buttonInRow, busy && styles.buttonDisabled]}
                  onPress={resetForm}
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
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}
