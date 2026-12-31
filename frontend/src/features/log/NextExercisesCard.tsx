import { useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';

import type { Category } from '@/domain/categories';
import type { RepRangeMap } from '@/domain/coaching';
import { exerciseDisplayName } from '@/domain/exercises';
import type { LastTime } from '@/domain/last-time';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import { coachingCueForExercise, SUGGESTION_CATEGORIES } from '@/domain/workout-suggestions';
import type { Exercise, WorkoutCard } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';
import { exerciseIcon } from '@/ui/exercise-icons';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

export function NextExercisesCard(props: {
  category: Category | null;
  onSelectCategory: (cat: Category) => void;
  suggestions: Exercise[];
  lastTime: Map<string, LastTime>;
  aliases: Record<string, string>;
  language: SpeechLanguage;
  weightUnit: WeightUnit;
  skippedCount: number;
  historyCards?: WorkoutCard[];
  repRanges?: RepRangeMap;
  onPickExercise: (ex: Exercise) => void;
  onSkipExercise: (ex: Exercise) => void;
  onOpenGuide?: (ex: { id?: string; name: string; name_ja?: string; category: string }) => void;
  onResetSkipped: () => void;
  onSkipToday: () => void;
}) {
  const {
    category,
    onSelectCategory,
    suggestions,
    lastTime,
    aliases,
    language,
    weightUnit,
    skippedCount,
    historyCards = [],
    repRanges,
    onPickExercise,
    onSkipExercise,
    onOpenGuide,
    onResetSkipped,
    onSkipToday,
  } = props;
  const styles = useStyles();
  const { t, categoryLabel } = useI18n();
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={styles.restTimerCard}>
      <Pressable
        style={styles.restTimerHeader}
        onPress={() => setExpanded((prev) => !prev)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={t('nextExercisesTitle')}
      >
        <Text style={styles.restTimerLabel}>{t('nextExercisesTitle')}</Text>
        <View style={styles.restTimerHeaderRight}>
          {category !== null && <Text style={styles.progressMeta}>{categoryLabel(category)}</Text>}
          <Text style={styles.restTimerChevron}>{expanded ? '▲' : '▼'}</Text>
        </View>
      </Pressable>

      {expanded && (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.nextExCategoryRow}
          >
            {SUGGESTION_CATEGORIES.map((cat) => {
              const selected = category === cat;
              return (
                <Pressable
                  key={cat}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[styles.chip, selected && styles.chipSelected]}
                  onPress={() => onSelectCategory(cat)}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{categoryLabel(cat)}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {category === null ? (
            <Text style={styles.note}>{t('pickCategoryHint')}</Text>
          ) : suggestions.length > 0 ? (
            <View style={{ gap: 8 }}>
              {suggestions.map((ex) => {
                const canonicalId = aliases[ex.id] ?? ex.id;
                const last = lastTime.get(canonicalId);
                const firstSet = last?.sets[0];
                const cue = coachingCueForExercise({
                  exerciseId: ex.id,
                  history: historyCards,
                  unit: weightUnit,
                  aliases,
                  repRanges,
                });
                const subtitle = cue
                  ? cue.status === 'ready_to_bump'
                    ? t('nextExCueBump', {
                        weight: cue.suggestedWeightDisplay,
                        unit: cue.unit,
                        reps: cue.suggestedReps,
                      })
                    : cue.status === 'hold_or_ease'
                      ? t('nextExCueHold', {
                          weight: cue.suggestedWeightDisplay,
                          unit: cue.unit,
                          ease: cue.easeWeightDisplay ?? cue.suggestedWeightDisplay,
                        })
                      : t('nextExCueBuild', {
                          weight: cue.suggestedWeightDisplay,
                          unit: cue.unit,
                          reps: cue.suggestedReps,
                          delta: cue.repsToBeat,
                        })
                  : firstSet
                    ? firstSet.weight_kg > 0
                      ? t('lastWeightHint', {
                          weight: toDisplayWeight(firstSet.weight_kg, weightUnit),
                          unit: weightUnit,
                          reps: firstSet.reps,
                        })
                      : t('lastBodyweightHint', { reps: firstSet.reps })
                    : t('newExerciseHint');

                return (
                  <View key={ex.id} style={styles.nextExRow}>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.nextExPickArea}
                      onPress={() => {
                        onPickExercise(ex);
                        setExpanded(false);
                      }}
                    >
                      <View style={styles.categoryBadge}>
                        <Image
                          source={exerciseIcon(ex.name, ex.category)}
                          style={styles.categoryIcon}
                          resizeMode="contain"
                        />
                      </View>
                      <View style={styles.nextExTextWrap}>
                        <Text style={styles.nextExName}>{exerciseDisplayName(ex, language)}</Text>
                        <Text style={styles.nextExSub}>{subtitle}</Text>
                      </View>
                    </Pressable>
                    {onOpenGuide && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('guideButton')}
                        style={styles.guideButton}
                        onPress={() => onOpenGuide(ex)}
                      >
                        <Text style={styles.guideButtonText}>i</Text>
                      </Pressable>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('skipExercise')}
                      style={styles.nextExSkipButton}
                      onPress={() => onSkipExercise(ex)}
                    >
                      <Text style={styles.nextExSkipText}>×</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ) : (
            <View style={styles.nextExEmptyRow}>
              <Text style={styles.note}>{t('noMoreSuggestions')}</Text>
              {skippedCount > 0 ? (
                <Pressable accessibilityRole="button" style={styles.softButton} onPress={onResetSkipped}>
                  <Text style={styles.softButtonText}>{t('resetSkipped')}</Text>
                </Pressable>
              ) : null}
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            style={{ alignSelf: 'flex-end', paddingVertical: 4 }}
            onPress={onSkipToday}
          >
            <Text style={styles.useLink}>{t('skipToday')}</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}
