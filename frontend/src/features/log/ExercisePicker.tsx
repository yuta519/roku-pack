import { useState } from 'react';
import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import type { Exercise } from '@/infra/api-client';
import { CATEGORIES, categoryName, type Category } from '@/domain/categories';
import { addExerciseOffer, closeMatch, exerciseDisplayName, exercisesIn } from '@/domain/exercises';
import type { SpeechLanguage } from '@/infra/speech';
import { WORKOUT_LIMITS } from '@/domain/limits';
import { categoryIcon } from '@/ui/category-icons';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

export type AddExercise = (category: Category, name: string, nameJa?: string) => Promise<{ ok: true; exercise: Exercise } | { ok: false; error: string }>;

// Category first, then one of the group's exercises in it (searchable), or + Add exercise.
export function ExercisePicker(props: {
  catalog: Exercise[];
  language: SpeechLanguage;
  category: Category | null;
  disabled: boolean;
  onCategory(category: Category): void;
  onPick(exercise: Exercise): void;
  onAdd: AddExercise;
}) {
  const { catalog, language, category, disabled, onCategory, onPick, onAdd } = props;
  const styles = useStyles();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // "Add 'X' to Legs for everyone?" is showing.
  const [confirming, setConfirming] = useState(false);
  // Optional Japanese name for a new exercise.
  const [nameJa, setNameJa] = useState('');

  const matches = category ? exercisesIn(catalog, category, search) : [];
  const offer = category ? addExerciseOffer(catalog, category, search) : 'none';
  const close = category && confirming ? closeMatch(catalog, category, search) : undefined;
  const typed = search.trim().replace(/\s+/g, ' ');

  async function add() {
    if (!category || adding) return;
    setConfirming(false);
    setAdding(true);
    try {
      const result = await onAdd(category, search, nameJa);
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
              setSearch('');
              setConfirming(false);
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
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            disabled={disabled}
            style={styles.dropdownTrigger}
            onPress={() => setOpen((prev) => !prev)}
          >
            <Text style={styles.dropdownTriggerText}>Select a {categoryName(category).toLowerCase()} exercise</Text>
            <Text style={styles.dropdownChevron}>{open ? '▲' : '▼'}</Text>
          </Pressable>
          {open && (
            <View style={styles.dropdownMenu}>
              <TextInput
                autoFocus
                style={styles.searchInput}
                editable={!disabled}
                maxLength={WORKOUT_LIMITS.exerciseNameChars}
                placeholder={`Search or add a ${categoryName(category).toLowerCase()} exercise`}
                placeholderTextColor={theme.placeholder}
                value={search}
                onChangeText={(text) => {
                  setSearch(text);
                  setError(null);
                  setConfirming(false);
                }}
              />
              {matches.length > 0 && (
                <ScrollView style={styles.dropdownList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {matches.map((exercise) => (
                    <Pressable
                      key={exercise.id}
                      accessibilityRole="button"
                      disabled={disabled}
                      style={styles.pickRow}
                      onPress={() => {
                        setOpen(false);
                        onPick(exercise);
                      }}
                    >
                            <View style={styles.exerciseTitleRow}>
                              <View style={styles.categoryBadge}>
                                <Image
                                  source={categoryIcon(exercise.category)}
                                  style={styles.categoryIcon}
                                  resizeMode="contain"
                                  accessibilityElementsHidden
                                  importantForAccessibility="no"
                                />
                              </View>
                      <Text style={styles.pickText}>{exerciseDisplayName(exercise, language)}</Text>
                  </View>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              {matches.length === 0 && !search.trim() && (
                <Text style={styles.note}>No {categoryName(category).toLowerCase()} exercises yet. Type a name to add one.</Text>
              )}
              {offer === 'button' && !confirming && (
                <Pressable accessibilityRole="button" disabled={disabled || adding} style={styles.softButton} onPress={() => setConfirming(true)}>
                  <Text style={styles.softButtonText}>+ Add exercise “{typed}”</Text>
                </Pressable>
              )}
              {offer === 'link' && !confirming && (
                <Pressable accessibilityRole="button" disabled={disabled || adding} style={styles.textLinkButton} onPress={() => setConfirming(true)}>
                  <Text style={styles.textLink}>Not listed? Add “{typed}”</Text>
                </Pressable>
              )}
              {offer !== 'none' && confirming && (
                <View style={styles.modeContent}>
                  <Text style={styles.entryText}>
                    Add “{typed}” to {categoryName(category)} for everyone?
                  </Text>
                  <TextInput
                    style={styles.searchInput}
                    editable={!disabled && !adding}
                    maxLength={WORKOUT_LIMITS.exerciseNameChars}
                    placeholder="Japanese name (optional) 例：ベンチプレス"
                    placeholderTextColor={theme.placeholder}
                    value={nameJa}
                    onChangeText={setNameJa}
                  />
                  {close && (
                    <Pressable
                      accessibilityRole="button"
                      style={styles.textLinkButton}
                      onPress={() => {
                        setOpen(false);
                        onPick(close);
                      }}
                    >
                      <Text style={styles.textLink}>Did you mean {exerciseDisplayName(close, language)}?</Text>
                    </Pressable>
                  )}
                  <View style={styles.buttonRow}>
                    <Pressable accessibilityRole="button" disabled={disabled || adding} style={[styles.softButton, styles.buttonInRow]} onPress={add}>
                      <Text style={styles.softButtonText}>Add</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" style={[styles.softButton, styles.buttonInRow]} onPress={() => setConfirming(false)}>
                      <Text style={styles.softButtonText}>Cancel</Text>
                    </Pressable>
                  </View>
                </View>
              )}
              {error && <Text style={styles.warning}>{error}</Text>}
            </View>
          )}
        </>
      ) : (
        <Text style={styles.note}>Pick a category.</Text>
      )}
    </View>
  );
}
