import { type MutableRefObject, useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { categoryName } from '@/domain/categories';
import { evaluateExerciseProgression, type RepRange, type RepRangeMap, resolveRepRange } from '@/domain/coaching';
import type { NewSet } from '@/domain/current-workout';
import { exerciseDisplayName } from '@/domain/exercises';
import { formatPastSet, formatShortDate, type LastTime, lastSetNumbered } from '@/domain/last-time';
import type { PetProfile } from '@/domain/pet/pet';
import type { PartnerSkinId } from '@/domain/pet/skins';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import { createDraftSnapshot } from '@/features/log/draft-snapshot';
import { parseFormDraft, serializeFormDraft, useDraftAutosave } from '@/features/log/draft-storage';
import { type AddExercise, ExercisePicker } from '@/features/log/ExercisePicker';
import type { DraftHandle } from '@/features/log/save-note';
import {
  addSet,
  applyLastTime,
  emptyExercise,
  type FormExercise,
  type FormSet,
  formHasDraft,
  hasTypedSets,
  isUndoActive,
  readForm,
  type Undo,
  undoAfterChange,
  undoLastTime,
} from '@/features/log/workout-form';
import { CoachingTipCard } from '@/features/pet/CoachingTipCard';
import type { Exercise, WorkoutCard } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

// The form: one card per exercise, each Save adds its sets to the open Workout. lastTime is keyed by canonical
// exercise id; aliases maps ids made on the phone to canonical ones.
export function WorkoutForm(props: {
  catalog: Exercise[];
  recent?: Exercise[];
  language: SpeechLanguage;
  weightUnit?: WeightUnit;
  aliases: Record<string, string>;
  lastTime: Map<string, LastTime>;
  onSave(sets: NewSet[]): Promise<boolean>;
  onAddExercise: AddExercise;
  onOpenGuide?: (ex: { id?: string; name: string; name_ja?: string; category: string }) => void;
  onEdit(): void;
  handle?: MutableRefObject<DraftHandle | null>;
  onDraftChange?(hasDraft: boolean): void;
  draftKey?: string;
  prefillRequest?: { exercise: Exercise; token: number; overrideWeightKg?: number; overrideReps?: number } | null;
  repeatTemplate?: { token: number; exercises: FormExercise[] } | null;
  historyCards?: WorkoutCard[];
  partner?: PetProfile | null;
  partnerSkin?: PartnerSkinId;
  repRanges?: RepRangeMap;
  onChangeRepRange?: (exerciseId: string, range: RepRange) => void;
}) {
  const {
    catalog,
    recent,
    language,
    weightUnit = 'kg',
    aliases,
    lastTime,
    onSave,
    onAddExercise,
    onOpenGuide,
    onEdit,
    handle,
    onDraftChange,
    draftKey,
    prefillRequest,
    repeatTemplate,
    historyCards = [],
    partner,
    partnerSkin,
    repRanges,
    onChangeRepRange,
  } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t, categoryLabel } = useI18n();
  // The live draft; `exercises` is its copy for rendering.
  const draft = useRef(createDraftSnapshot<FormExercise[]>([emptyExercise()], formHasDraft)).current;
  const [exercises, setExercisesState] = useState<FormExercise[]>(draft.get);
  const edited = useRef(false);
  const setExercises = (change: (current: FormExercise[]) => FormExercise[]) => {
    edited.current = true;
    setExercisesState(draft.update(change));
  };
  useDraftAutosave(
    draftKey,
    exercises,
    serializeFormDraft,
    parseFormDraft,
    (restored) => setExercisesState(draft.update(() => restored)),
    edited,
  );
  const [error, setError] = useState<string | null>(null);
  // Inputs are frozen while saving, so the saved form is what gets cleared.
  const [saving, setSaving] = useState(false);
  // The typed sets Use replaced, for Undo (tied to the card's id).
  const [undo, setUndo] = useState<Undo>(null);
  const lastAppliedToken = useRef<number | null>(null);
  const lastRepeatToken = useRef<number | null>(null);

  useEffect(() => {
    if (!repeatTemplate || repeatTemplate.token === lastRepeatToken.current) return;
    if (repeatTemplate.exercises.length === 0) return;
    lastRepeatToken.current = repeatTemplate.token;
    change(repeatTemplate.exercises);
  }, [repeatTemplate]);

  useEffect(() => {
    if (!prefillRequest || prefillRequest.token === lastAppliedToken.current) return;
    lastAppliedToken.current = prefillRequest.token;
    const ex = prefillRequest.exercise;
    const canonicalId = aliases[ex.id] ?? ex.id;
    const last = lastTime.get(canonicalId);
    const hasOverride = prefillRequest.overrideWeightKg !== undefined || prefillRequest.overrideReps !== undefined;
    const prefilledSet: FormSet = hasOverride
      ? {
          kg:
            prefillRequest.overrideWeightKg !== undefined && prefillRequest.overrideWeightKg > 0
              ? String(toDisplayWeight(prefillRequest.overrideWeightKg, weightUnit))
              : '',
          reps: prefillRequest.overrideReps !== undefined ? String(prefillRequest.overrideReps) : '',
        }
      : last && last.sets.length > 0
        ? {
            kg: last.sets[0].weight_kg > 0 ? String(toDisplayWeight(last.sets[0].weight_kg, weightUnit)) : '',
            reps: String(last.sets[0].reps),
          }
        : { kg: '', reps: '' };

    setExercises((current) => {
      if (current.some((card) => card.exercise && (aliases[card.exercise.id] ?? card.exercise.id) === canonicalId)) {
        return current;
      }
      const emptyIdx = current.findIndex((card) => card.exercise === null && !hasTypedSets(card));
      if (emptyIdx !== -1) {
        return current.map((card, idx) =>
          idx === emptyIdx ? { ...card, category: ex.category, exercise: ex, sets: [prefilledSet] } : card,
        );
      }
      return [...current, { ...emptyExercise(), category: ex.category, exercise: ex, sets: [prefilledSet] }];
    });
    setError(null);
    onEdit();
  }, [prefillRequest]);

  // Hide "Replaced · Undo" when it expires.
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), Math.max(0, undo.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [undo]);

  function applyLast(cardId: number, last: LastTime) {
    if (saving) return;
    const result = applyLastTime(exercises, cardId, last.sets, Date.now(), weightUnit);
    setExercises(() => result.exercises);
    setUndo(result.undo);
    setError(null);
    onEdit();
  }

  function undoLast() {
    if (saving) return;
    setExercises((current) => undoLastTime(current, undo, Date.now()));
    setUndo(null);
    onEdit();
  }

  function change(next: FormExercise[]) {
    // Removing that card or editing its sets ends Undo.
    setUndo((current) => undoAfterChange(current, exercises, next));
    setExercises(() => next);
    setError(null);
    onEdit();
  }

  const changeExercise = (index: number, exercise: FormExercise) =>
    change(exercises.map((e, i) => (i === index ? exercise : e)));

  const changeSet = (exercise: FormExercise, index: number, set: FormSet) => ({
    ...exercise,
    sets: exercise.sets.map((s, i) => (i === index ? set : s)),
  });

  async function save(): Promise<boolean> {
    const saved = draft.get();
    const result = readForm(saved, language, weightUnit);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setSaving(true);
    try {
      const added = await onSave(result.sets);
      if (added) {
        setExercises((current) => (current === saved ? [emptyExercise()] : current));
        setUndo(null);
      }
      return added;
    } finally {
      setSaving(false);
    }
  }

  if (handle) handle.current = { hasDraft: draft.hasDraft, submit: save };
  const hasDraft = formHasDraft(exercises);
  const canAdd = readForm(exercises, language, weightUnit).ok;
  useEffect(() => onDraftChange?.(hasDraft), [hasDraft, onDraftChange]);
  useEffect(
    () => () => {
      if (handle) handle.current = null;
    },
    [handle],
  );

  return (
    <>
      {exercises.map((exercise, exerciseIndex) => {
        const picked = exercise.exercise;
        const last = picked ? lastTime.get(aliases[picked.id] ?? picked.id) : undefined;
        const coaching =
          picked && historyCards.length > 0
            ? (() => {
                const range = resolveRepRange(picked.id, repRanges, aliases);
                return evaluateExerciseProgression(historyCards, picked.id, {
                  unit: weightUnit,
                  aliases,
                  targetMinReps: range.minReps,
                  targetMaxReps: range.maxReps,
                });
              })()
            : null;
        return (
          <View key={exercise.id} style={styles.card}>
            <View style={styles.exerciseRow}>
              {picked ? (
                <View style={styles.lastTimeText}>
                  <Text style={styles.categoryLabel}>{categoryLabel(picked.category).toUpperCase()}</Text>
                  <Text style={styles.exerciseName}>{exerciseDisplayName(picked, language)}</Text>
                </View>
              ) : (
                <Text style={[styles.exerciseName, styles.lastTimeText]}>
                  {t('exerciseN', { n: exerciseIndex + 1 })}
                </Text>
              )}
              {picked && onOpenGuide && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('guideButton')}
                  style={styles.guideButton}
                  onPress={() => onOpenGuide(picked)}
                >
                  <Text style={styles.guideButtonText}>i</Text>
                </Pressable>
              )}
              {picked && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('changeExercise')}
                  disabled={saving}
                  style={styles.useButton}
                  onPress={() => changeExercise(exerciseIndex, { ...exercise, exercise: null })}
                >
                  <Text style={styles.useLink}>{t('change')}</Text>
                </Pressable>
              )}
              {(exercises.length > 1 || picked !== null) && (
                <Pressable
                  accessibilityLabel={t('removeExercise')}
                  disabled={saving}
                  style={styles.removeButton}
                  onPress={() =>
                    exercises.length > 1
                      ? change(exercises.filter((_, i) => i !== exerciseIndex))
                      : change([emptyExercise()])
                  }
                >
                  <Text style={styles.removeText}>✕</Text>
                </Pressable>
              )}
            </View>
            {!picked && (
              <ExercisePicker
                catalog={catalog}
                recent={recent}
                language={language}
                category={exercise.category}
                disabled={saving}
                onCategory={(category) => changeExercise(exerciseIndex, { ...exercise, category })}
                onPick={(chosen) =>
                  changeExercise(exerciseIndex, { ...exercise, category: chosen.category, exercise: chosen })
                }
                onAdd={onAddExercise}
              />
            )}
            {coaching && (
              <CoachingTipCard
                coaching={coaching}
                partner={partner}
                skin={partnerSkin}
                onChangeRepRange={
                  picked && onChangeRepRange
                    ? (range) => onChangeRepRange(aliases[picked.id] ?? picked.id, range)
                    : undefined
                }
              />
            )}
            {last && (
              <View style={styles.lastTimeBox}>
                <View style={styles.lastTimeHeader}>
                  <Text style={styles.lastTime} numberOfLines={1}>
                    {t('lastTimeLabel', { date: formatShortDate(last.date) }).replace(/[:：]\s*$/, '')}
                  </Text>
                  {isUndoActive(undo, Date.now()) && undo.cardId === exercise.id ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('undo')}
                      disabled={saving}
                      style={styles.useButton}
                      onPress={undoLast}
                    >
                      <Text style={styles.lastTime}>
                        {t('replaced')} · <Text style={styles.useLink}>{t('undo')}</Text>
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('use')}
                      disabled={saving}
                      style={styles.useButton}
                      onPress={() => applyLast(exercise.id, last)}
                    >
                      <Text style={styles.useLink}>{t('use')}</Text>
                    </Pressable>
                  )}
                </View>
                <View style={styles.lastTimeChips}>
                  {last.sets.map((s) => (
                    <View key={s.set} style={styles.lastTimeChip}>
                      <Text style={styles.lastTimeChipText} numberOfLines={1}>
                        {formatPastSet(s, weightUnit)}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
            <View style={styles.setRow}>
              <Text style={[styles.setNumber, styles.setHeader]} numberOfLines={1}>
                {t('setHeader')}
              </Text>
              <Text style={[styles.lastCell, styles.setHeader]}>{t('lastHeader')}</Text>
              <Text style={[styles.numberHeader, styles.setHeader]}>{weightUnit.toUpperCase()}</Text>
              <Text style={[styles.numberHeader, styles.setHeader]}>{t('repsHeader')}</Text>
              <View style={styles.removeSlot} />
            </View>
            {exercise.sets.map((set, setIndex) => (
              <View key={setIndex} style={styles.setRow}>
                <Text style={styles.setNumber}>{setIndex + 1}</Text>
                <Text style={styles.lastCell}>
                  {(() => {
                    const past = last && lastSetNumbered(last, setIndex + 1);
                    return past ? formatPastSet(past, weightUnit) : '';
                  })()}
                </Text>
                <TextInput
                  style={styles.numberInput}
                  editable={!saving}
                  keyboardType="decimal-pad"
                  placeholder={weightUnit}
                  placeholderTextColor={theme.placeholder}
                  value={set.kg}
                  onChangeText={(kg) => changeExercise(exerciseIndex, changeSet(exercise, setIndex, { ...set, kg }))}
                />
                <TextInput
                  style={styles.numberInput}
                  editable={!saving}
                  keyboardType="number-pad"
                  placeholder={t('repsPlaceholder')}
                  placeholderTextColor={theme.placeholder}
                  value={set.reps}
                  onChangeText={(reps) =>
                    changeExercise(exerciseIndex, changeSet(exercise, setIndex, { ...set, reps }))
                  }
                />
                <View style={styles.removeSlot}>
                  <Pressable
                    accessibilityLabel={t('removeSet')}
                    disabled={saving}
                    style={styles.removeButton}
                    onPress={() => {
                      if (exercise.sets.length > 1) {
                        changeExercise(exerciseIndex, {
                          ...exercise,
                          sets: exercise.sets.filter((_, i) => i !== setIndex),
                        });
                      } else if (exercises.length > 1) {
                        change(exercises.filter((_, i) => i !== exerciseIndex));
                      } else {
                        change([emptyExercise()]);
                      }
                    }}
                  >
                    <Text style={styles.removeText}>✕</Text>
                  </Pressable>
                </View>
              </View>
            ))}
            <Pressable
              style={styles.softButton}
              disabled={saving}
              onPress={() => changeExercise(exerciseIndex, addSet(exercise))}
            >
              <Text style={styles.softButtonText}>{t('addSet')}</Text>
            </Pressable>
          </View>
        );
      })}
      <Pressable style={styles.softButton} disabled={saving} onPress={() => change([...exercises, emptyExercise()])}>
        <Text style={styles.softButtonText}>{t('addExercise')}</Text>
      </Pressable>
      {canAdd && (
        <Pressable style={[styles.button, saving && styles.buttonDisabled]} disabled={saving} onPress={save}>
          <Text style={styles.buttonText}>{t('addToWorkout')}</Text>
        </Pressable>
      )}
      {error && <Text style={styles.warning}>{error}</Text>}
    </>
  );
}
