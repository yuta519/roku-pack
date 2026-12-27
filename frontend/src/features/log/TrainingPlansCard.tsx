import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';

import { exerciseDisplayName } from '@/domain/exercises';
import {
  formatPlannedExerciseTarget,
  formatPlanSummary,
  type PlannedExercise,
  type TrainingPlan,
} from '@/domain/training-plans';
import type { WeightUnit } from '@/domain/weight-unit';
import type { SpeechLanguage } from '@/infra/speech';
import { exerciseIcon } from '@/ui/exercise-icons';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

export function TrainingPlansCard(props: {
  plans: TrainingPlan[];
  completedIds: Set<string>;
  aliases: Record<string, string>;
  language: SpeechLanguage;
  weightUnit: WeightUnit;
  initialPlanId?: string | null;
  onPickPlannedExercise: (ex: PlannedExercise) => void;
  onOpenGuide?: (ex: { id?: string; name: string; name_ja?: string; category: string }) => void;
}) {
  const { plans, completedIds, aliases, language, weightUnit, initialPlanId, onPickPlannedExercise, onOpenGuide } =
    props;
  const styles = useStyles();
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(Boolean(initialPlanId));
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(initialPlanId ?? null);

  useEffect(() => {
    if (initialPlanId && plans.some((p) => p.id === initialPlanId)) {
      setSelectedPlanId(initialPlanId);
      setExpanded(true);
    }
  }, [initialPlanId, plans]);

  const activePlan = useMemo(() => {
    if (plans.length === 0) return null;
    return plans.find((p) => p.id === selectedPlanId) ?? plans[0];
  }, [plans, selectedPlanId]);

  if (plans.length === 0) return null;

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
          <Text style={styles.progressMeta}>{plans.length}</Text>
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
                      <Text style={[styles.planAiBadgeText, selected && styles.planAiBadgeTextSelected]}>AI</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          {activePlan && (
            <View style={styles.modeContent}>
              <Text style={styles.progressMeta}>{formatPlanSummary(activePlan)}</Text>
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
    </View>
  );
}
