import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { styles } from '../styles';
import { addSet, emptyExercise, readForm, type FormExercise, type FormSet } from '../workout-form';
import type { SaveNote } from './save-note';

const MAX_EXERCISE_NAME_LENGTH = 100;

export function WorkoutForm({ onSave, onEdit }: { onSave: SaveNote; onEdit(): void }) {
  const [exercises, setExercises] = useState<FormExercise[]>([emptyExercise()]);
  const [error, setError] = useState<string | null>(null);
  // Inputs are frozen while saving, so the saved form is what gets cleared.
  const [saving, setSaving] = useState(false);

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
      {exercises.map((exercise, exerciseIndex) => (
        <View key={exerciseIndex} style={styles.card}>
          <View style={styles.lineRow}>
            <TextInput
              style={styles.lineInput}
              editable={!saving}
              maxLength={MAX_EXERCISE_NAME_LENGTH}
              placeholder="Exercise, e.g. Bench press"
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
                <Text style={styles.removeText}>×</Text>
              </Pressable>
            )}
          </View>
          {exercise.sets.map((set, setIndex) => (
            <View key={setIndex} style={styles.setRow}>
              <Text style={styles.setLabel}>Set {setIndex + 1}</Text>
              <TextInput
                style={styles.numberInput}
                editable={!saving}
                keyboardType="number-pad"
                placeholder="reps"
                value={set.reps}
                onChangeText={(reps) => changeExercise(exerciseIndex, changeSet(exercise, setIndex, { ...set, reps }))}
              />
              <TextInput
                style={styles.numberInput}
                editable={!saving}
                keyboardType="decimal-pad"
                placeholder="kg"
                value={set.kg}
                onChangeText={(kg) => changeExercise(exerciseIndex, changeSet(exercise, setIndex, { ...set, kg }))}
              />
              {exercise.sets.length > 1 && (
                <Pressable
                  accessibilityLabel="Remove set"
                  disabled={saving}
                  style={styles.removeButton}
                  onPress={() =>
                    changeExercise(exerciseIndex, { ...exercise, sets: exercise.sets.filter((_, i) => i !== setIndex) })
                  }
                >
                  <Text style={styles.removeText}>×</Text>
                </Pressable>
              )}
            </View>
          ))}
          <Pressable
            style={styles.smallButton}
            disabled={saving}
            onPress={() => changeExercise(exerciseIndex, addSet(exercise))}
          >
            <Text style={styles.smallButtonText}>+ Set</Text>
          </Pressable>
        </View>
      ))}
      <Pressable style={styles.smallButton} disabled={saving} onPress={() => change([...exercises, emptyExercise()])}>
        <Text style={styles.smallButtonText}>+ Exercise</Text>
      </Pressable>
      <Pressable style={[styles.button, saving && styles.buttonDisabled]} disabled={saving} onPress={save}>
        <Text style={styles.buttonText}>Save</Text>
      </Pressable>
      {error && <Text style={styles.warning}>{error}</Text>}
    </>
  );
}
