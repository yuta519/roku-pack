import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import type { Exercise } from '../api-client';
import { CATEGORIES, categoryName, type Category } from '../categories';
import { exercisesIn, findSameName } from '../exercises';
import { WORKOUT_LIMITS } from '../limits';
import { useStyles } from '../styles';
import { useTheme } from '../theme';

export type AddExercise = (category: Category, name: string) => Promise<{ ok: true; exercise: Exercise } | { ok: false; error: string }>;

// Category first, then one of the group's exercises in it (searchable), or + Add exercise.
export function ExercisePicker(props: {
  catalog: Exercise[];
  category: Category | null;
  disabled: boolean;
  onCategory(category: Category): void;
  onPick(exercise: Exercise): void;
  onAdd: AddExercise;
}) {
  const { catalog, category, disabled, onCategory, onPick, onAdd } = props;
  const styles = useStyles();
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const matches = category ? exercisesIn(catalog, category, search) : [];
  const canAdd = !!category && !!search.trim() && !findSameName(catalog, category, search);

  async function add() {
    if (!category || adding) return;
    setAdding(true);
    try {
      const result = await onAdd(category, search);
      if (result.ok) onPick(result.exercise);
      else setError(result.error);
    } finally {
      setAdding(false);
    }
  }

  return (
    <View style={styles.modeContent}>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {CATEGORIES.map((c) => (
          <Pressable
            key={c.id}
            accessibilityRole="radio"
            accessibilityState={{ selected: c.id === category }}
            disabled={disabled}
            style={[styles.chip, c.id === category && styles.chipSelected]}
            onPress={() => {
              setError(null);
              onCategory(c.id);
            }}
          >
            <Text style={[styles.chipText, c.id === category && styles.chipTextSelected]}>{c.name}</Text>
          </Pressable>
        ))}
      </View>
      {category ? (
        <>
          <TextInput
            style={styles.searchInput}
            editable={!disabled}
            maxLength={WORKOUT_LIMITS.exerciseNameChars}
            placeholder={`Search or add a ${categoryName(category).toLowerCase()} exercise`}
            placeholderTextColor={theme.placeholder}
            value={search}
            onChangeText={(text) => {
              setSearch(text);
              setError(null);
            }}
          />
          {matches.map((exercise) => (
            <Pressable key={exercise.id} accessibilityRole="button" disabled={disabled} style={styles.pickRow} onPress={() => onPick(exercise)}>
              <Text style={styles.pickText}>{exercise.name}</Text>
            </Pressable>
          ))}
          {matches.length === 0 && !search.trim() && <Text style={styles.note}>No {categoryName(category).toLowerCase()} exercises yet. Type a name to add one.</Text>}
          {canAdd && (
            <Pressable accessibilityRole="button" disabled={disabled || adding} style={styles.softButton} onPress={add}>
              <Text style={styles.softButtonText}>+ Add exercise “{search.trim()}”</Text>
            </Pressable>
          )}
          {error && <Text style={styles.warning}>{error}</Text>}
        </>
      ) : (
        <Text style={styles.note}>Pick a category.</Text>
      )}
    </View>
  );
}
