import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { formatLastSets, formatPastSet, formatShortDate, lastSetNumbered, lastTimeKey, type LastTime } from '../last-time';
import { useStyles } from '../styles';
import { useTheme } from '../theme';
import {
  addSet,
  applyLastTime,
  emptyExercise,
  isUndoActive,
  readForm,
  undoAfterChange,
  undoLastTime,
  type FormExercise,
  type FormSet,
  type Undo,
} from '../workout-form';
import type { SaveNote } from './save-note';

const MAX_EXERCISE_NAME_LENGTH = 100;

export function WorkoutForm(props: { lastTime: Map<string, LastTime>; onSave: SaveNote; onEdit(): void }) {
  const { lastTime, onSave, onEdit } = props;
  const styles = useStyles();
  const theme = useTheme();
  const [exercises, setExercises] = useState<FormExercise[]>([emptyExercise()]);
  const [error, setError] = useState<string | null>(null);
  // Inputs are frozen while saving, so the saved form is what gets cleared.
  const [saving, setSaving] = useState(false);
  // The typed sets Use replaced, for Undo (tied to the card's id).
  const [undo, setUndo] = useState<Undo>(null);

  // Hide "Replaced · Undo" when it expires.
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), Math.max(0, undo.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [undo]);

  function applyLast(cardId: number, last: LastTime) {
    if (saving) return;
    const result = applyLastTime(exercises, cardId, last.sets, Date.now());
    setExercises(result.exercises);
    setUndo(result.undo);
    setError(null);
    onEdit();
  }

  function undoLast() {
    if (saving) return;
    setExercises(undoLastTime(exercises, undo, Date.now()));
    setUndo(null);
    onEdit();
  }

  function change(next: FormExercise[]) {
    // Removing that card or editing its sets ends Undo.
    setUndo((current) => undoAfterChange(current, exercises, next));
    setExercises(next);
    setError(null);
    onEdit();
  }

  const changeExercise = (index: number, exercise: FormExercise) =>
    change(exercises.map((e, i) => (i === index ? exercise : e)));

  const changeSet = (exercise: FormExercise, index: number, set: FormSet) => ({
    ...exercise,
    sets: exercise.sets.map((s, i) => (i === index ? set : s)),
  });

  async function save() {
    const saved = exercises;
    const result = readForm(saved);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSaving(true);
    try {
      if (await onSave({ rawText: result.rawText, sets: result.sets })) {
        setExercises((current) => (current === saved ? [emptyExercise()] : current));
        setUndo(null);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {exercises.map((exercise, exerciseIndex) => {
        const last = exercise.name.trim() ? lastTime.get(lastTimeKey(exercise.name)) : undefined;
        return (
          <View key={exercise.id} style={styles.card}>
            <View style={styles.exerciseRow}>
              <TextInput
                style={styles.exerciseName}
                editable={!saving}
                maxLength={MAX_EXERCISE_NAME_LENGTH}
                placeholder="Exercise, e.g. Bench press"
                placeholderTextColor={theme.placeholder}
                value={exercise.name}
                onChangeText={(name) => changeExercise(exerciseIndex, { ...exercise, name })}
              />
              {exercises.length > 1 && (
                <Pressable
                  accessibilityLabel="Remove exercise"
                  disabled={saving}
                  style={styles.removeButton}
                  onPress={() => change(exercises.filter((_, i) => i !== exerciseIndex))}
                >
                  <Text style={styles.removeText}>✕</Text>
                </Pressable>
              )}
            </View>
            {last && (
              <View style={styles.lastTimeRow}>
                <Text style={[styles.lastTime, styles.lastTimeText]}>
                  Last time, {formatShortDate(last.date)}: <Text style={styles.lastTimeSets}>{formatLastSets(last.sets)}</Text>
                </Text>
                {isUndoActive(undo, Date.now()) && undo.cardId === exercise.id ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Undo, put my typed sets back"
                    disabled={saving}
                    style={styles.useButton}
                    onPress={undoLast}
                  >
                    <Text style={styles.lastTime}>
                      Replaced · <Text style={styles.useLink}>Undo</Text>
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Use last time's sets"
                    disabled={saving}
                    style={styles.useButton}
                    onPress={() => applyLast(exercise.id, last)}
                  >
                    <Text style={styles.useLink}>Use</Text>
                  </Pressable>
                )}
              </View>
            )}
            <View style={styles.setRow}>
              <Text style={[styles.setNumber, styles.setHeader]}>SET</Text>
              <Text style={[styles.lastCell, styles.setHeader]}>LAST</Text>
              <Text style={[styles.numberHeader, styles.setHeader]}>KG</Text>
              <Text style={[styles.numberHeader, styles.setHeader]}>REPS</Text>
              <View style={styles.removeSlot} />
            </View>
            {exercise.sets.map((set, setIndex) => (
              <View key={setIndex} style={styles.setRow}>
                <Text style={styles.setNumber}>{setIndex + 1}</Text>
                <Text style={styles.lastCell}>{(() => {
                    const past = last && lastSetNumbered(last, setIndex + 1);
                    return past ? formatPastSet(past) : '';
                  })()}</Text>
                <TextInput
                  style={styles.numberInput}
                  editable={!saving}
                  keyboardType="decimal-pad"
                  placeholder="kg"
                  placeholderTextColor={theme.placeholder}
                  value={set.kg}
                  onChangeText={(kg) => changeExercise(exerciseIndex, changeSet(exercise, setIndex, { ...set, kg }))}
                />
                <TextInput
                  style={styles.numberInput}
                  editable={!saving}
                  keyboardType="number-pad"
                  placeholder="reps"
                  placeholderTextColor={theme.placeholder}
                  value={set.reps}
                  onChangeText={(reps) => changeExercise(exerciseIndex, changeSet(exercise, setIndex, { ...set, reps }))}
                />
                <View style={styles.removeSlot}>
                  {exercise.sets.length > 1 && (
                    <Pressable
                      accessibilityLabel="Remove set"
                      disabled={saving}
                      style={styles.removeButton}
                      onPress={() =>
                        changeExercise(exerciseIndex, { ...exercise, sets: exercise.sets.filter((_, i) => i !== setIndex) })
                      }
                    >
                      <Text style={styles.removeText}>✕</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ))}
            <Pressable
              style={styles.softButton}
              disabled={saving}
              onPress={() => changeExercise(exerciseIndex, addSet(exercise))}
            >
              <Text style={styles.softButtonText}>+ Set</Text>
            </Pressable>
          </View>
        );
      })}
      <Pressable style={styles.softButton} disabled={saving} onPress={() => change([...exercises, emptyExercise()])}>
        <Text style={styles.softButtonText}>+ Exercise</Text>
      </Pressable>
      <Pressable style={[styles.button, saving && styles.buttonDisabled]} disabled={saving} onPress={save}>
        <Text style={styles.buttonText}>Save</Text>
      </Pressable>
      {error && <Text style={styles.warning}>{error}</Text>}
    </>
  );
}
