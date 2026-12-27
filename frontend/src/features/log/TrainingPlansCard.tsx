import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { exerciseDisplayName, searchAllExercises } from '@/domain/exercises';
import {
  type CreateTrainingPlanInput,
  formatPlannedExerciseTarget,
  formatPlanSummary,
  type PlanExerciseInput,
  type PlannedExercise,
  type TrainingPlan,
} from '@/domain/training-plans';
import { toKg, type WeightUnit } from '@/domain/weight-unit';
import type { Exercise } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';
import { exerciseIcon } from '@/ui/exercise-icons';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

export function TrainingPlansCard(props: {
  plans: TrainingPlan[];
  catalog: Exercise[];
  completedIds: Set<string>;
  aliases: Record<string, string>;
  language: SpeechLanguage;
  weightUnit: WeightUnit;
  onPickPlannedExercise: (ex: PlannedExercise) => void;
  onOpenGuide?: (ex: { id?: string; name: string; name_ja?: string; category: string }) => void;
  onCreatePlan: (input: CreateTrainingPlanInput) => Promise<boolean>;
  onDeletePlan: (planId: string) => Promise<boolean>;
}) {
  const {
    plans,
    catalog,
    completedIds,
    aliases,
    language,
    weightUnit,
    onPickPlannedExercise,
    onOpenGuide,
    onCreatePlan,
    onDeletePlan,
  } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t, categoryLabel } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newSearch, setNewSearch] = useState('');
  const [draftItems, setDraftItems] = useState<
    Array<{ exercise: Exercise; sets: string; reps: string; weight: string }>
  >([]);

  const activePlan = useMemo(() => {
    if (plans.length === 0) return null;
    return plans.find((p) => p.id === selectedPlanId) ?? plans[0];
  }, [plans, selectedPlanId]);

  const pickerMatches = useMemo(() => {
    if (!catalog.length) return [];
    if (newSearch.trim()) return searchAllExercises(catalog, newSearch);
    return [...catalog].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 20);
  }, [catalog, newSearch]);

  async function handleCreate() {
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
      });
    }
    setFormError(null);
    setBusy(true);
    try {
      const ok = await onCreatePlan({ title, exercises, source: 'manual' });
      if (ok) {
        setCreating(false);
        setNewTitle('');
        setNewSearch('');
        setDraftItems([]);
      } else {
        setFormError(t('planSaveError'));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(planId: string) {
    setBusy(true);
    try {
      await onDeletePlan(planId);
      if (selectedPlanId === planId) setSelectedPlanId(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.restTimerCard}>
      <Pressable
        style={styles.restTimerHeader}
        onPress={() => setExpanded((prev) => !prev)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={t('trainingPlansTitle')}
      >
        <Text style={styles.restTimerLabel}>{t('trainingPlansTitle')}</Text>
        <View style={styles.restTimerHeaderRight}>
          {plans.length > 0 && <Text style={styles.progressMeta}>{plans.length}</Text>}
          <Text style={styles.restTimerChevron}>{expanded ? '▲' : '▼'}</Text>
        </View>
      </Pressable>

      {expanded && (
        <>
          {!creating ? (
            <>
              {plans.length === 0 ? (
                <Text style={styles.note}>{t('noTrainingPlansYet')}</Text>
              ) : (
                <>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.nextExCategoryRow}
                  >
                    {plans.map((plan) => {
                      const selected = activePlan?.id === plan.id;
                      return (
                        <Pressable
                          key={plan.id}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          style={[styles.planChip, selected && styles.chipSelected]}
                          onPress={() => setSelectedPlanId(plan.id)}
                        >
                          <Text style={[styles.chipText, selected && styles.chipTextSelected]} numberOfLines={1}>
                            {plan.title}
                          </Text>
                          {plan.source === 'ai' && (
                            <View style={[styles.planAiBadge, selected && styles.planAiBadgeSelected]}>
                              <Text style={[styles.planAiBadgeText, selected && styles.planAiBadgeTextSelected]}>
                                AI
                              </Text>
                            </View>
                          )}
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  {activePlan && (
                    <View style={styles.modeContent}>
                      <View style={styles.nextExHeader}>
                        <Text style={styles.progressMeta}>{formatPlanSummary(activePlan)}</Text>
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy}
                          style={busy && styles.buttonDisabled}
                          onPress={() => handleDelete(activePlan.id)}
                        >
                          <Text style={styles.planDeleteLink}>{t('delete')}</Text>
                        </Pressable>
                      </View>
                      {activePlan.notes ? <Text style={styles.note}>{activePlan.notes}</Text> : null}
                      <View style={styles.modeContent}>
                        {activePlan.exercises.map((ex, idx) => {
                          const canonicalId = aliases[ex.exercise_id] ?? ex.exercise_id;
                          const done = completedIds.has(canonicalId);
                          return (
                            <Pressable
                              key={`${activePlan.id}-${ex.exercise_id}-${idx}`}
                              accessibilityRole="button"
                              style={[styles.nextExRow, done && styles.planExerciseDone]}
                              onPress={() => {
                                onPickPlannedExercise(ex);
                                setExpanded(false);
                              }}
                            >
                              <View style={styles.nextExPickArea}>
                                <View style={styles.categoryBadge}>
                                  <Image
                                    source={exerciseIcon(ex.exercise, ex.category)}
                                    style={styles.categoryIcon}
                                    resizeMode="contain"
                                  />
                                </View>
                                <View style={styles.nextExTextWrap}>
                                  <Text style={styles.nextExName}>
                                    {exerciseDisplayName({ name: ex.exercise, name_ja: ex.exercise_ja }, language)}
                                  </Text>
                                  <Text style={styles.nextExSub}>
                                    {formatPlannedExerciseTarget(ex, weightUnit)}
                                    {ex.notes ? ` · ${ex.notes}` : ''}
                                  </Text>
                                </View>
                              </View>
                              {onOpenGuide && (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={t('guideButton')}
                                  style={styles.guideButton}
                                  onPress={() =>
                                    onOpenGuide({
                                      id: ex.exercise_id,
                                      name: ex.exercise,
                                      name_ja: ex.exercise_ja,
                                      category: ex.category,
                                    })
                                  }
                                >
                                  <Text style={styles.guideButtonText}>i</Text>
                                </Pressable>
                              )}
                              {done && <Text style={styles.planDoneCheck}>✓</Text>}
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}
                </>
              )}

              <Pressable
                accessibilityRole="button"
                disabled={busy}
                style={[styles.softButton, busy && styles.buttonDisabled]}
                onPress={() => {
                  setFormError(null);
                  setCreating(true);
                }}
              >
                <Text style={styles.softButtonText}>{t('managePlansCreate')}</Text>
              </Pressable>
            </>
          ) : (
            <View style={styles.modeContent}>
              <TextInput
                style={styles.searchInput}
                value={newTitle}
                onChangeText={setNewTitle}
                editable={!busy}
                placeholder={t('planTitlePlaceholder')}
                placeholderTextColor={theme.placeholder}
                accessibilityLabel={t('planTitlePlaceholder')}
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
                  onPress={() => {
                    setCreating(false);
                    setFormError(null);
                  }}
                >
                  <Text style={styles.softButtonText}>{t('cancel')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  style={[styles.primarySmallButton, styles.buttonInRow, busy && styles.buttonDisabled]}
                  onPress={handleCreate}
                >
                  <Text style={styles.primarySmallButtonText}>{busy ? t('saving') : t('save')}</Text>
                </Pressable>
              </View>
            </View>
          )}
        </>
      )}
    </View>
  );
}
