import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { formatLastSets, formatPastSet, formatShortDate, lastSetNumbered, lastTimeKey, type LastTime } from '../last-time';
import { useStyles } from '../styles';
import { useTheme } from '../theme';
import {
  addSet,
  emptyExercise,
  hasTypedSets,
  readForm,
  withLastSets,
  type FormExercise,
  type FormSet,
} from '../workout-form';
import type { SaveNote } from './save-note';

const MAX_EXERCISE_NAME_LENGTH = 100;
// How long "Replaced · Undo" stays after Use replaced typed sets.
const UNDO_MS = 6000;

export function WorkoutForm(props: { lastTime: Map<string, LastTime>; onSave: SaveNote; onEdit(): void }) {
  const { lastTime, onSave, onEdit } = props;
  const styles = useStyles();
  const theme = useTheme();
  const [exercises, setExercises] = useState<FormExercise[]>([emptyExercise()]);
  const [error, setError] = useState<string | null>(null);
  // Inputs are frozen while saving, so the saved form is what gets cleared.
  const [saving, setSaving] = useState(false);
  // The typed sets that Use replaced, for Undo.
  const [replaced, setReplaced] = useState<{ card: number; sets: FormSet[] } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(undoTimer.current ?? undefined), []);

  function applyLastTime(card: number, exercise: FormExercise, last: LastTime) {
    if (saving) return;
    clearTimeout(undoTimer.current ?? undefined);
    if (hasTypedSets(exercise)) {
      setReplaced({ card, sets: exercise.sets });
      undoTimer.current = setTimeout(() => setReplaced(null), UNDO_MS);
    } else {
      setReplaced(null);
    }
    changeExercise(card, withLastSets(exercise, last.sets));
  }

  function undo() {
    if (!replaced) return;
    const exercise = exercises[replaced.card];
    if (exercise) changeExercise(replaced.card, { ...exercise, sets: replaced.sets });
    clearTimeout(undoTimer.current ?? undefined);
    setReplaced(null);
  }

  function change(next: FormExercise[]) {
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
          <View key={exerciseIndex} style={styles.card}>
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
                {replaced?.card === exerciseIndex ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Undo, put my typed sets back"
                    style={styles.useButton}
                    onPress={undo}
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
                    onPress={() => applyLastTime(exerciseIndex, exercise, last)}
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
