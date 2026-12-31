import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';

import { evaluateExerciseProgression, type RepRangeMap, resolveRepRange } from '@/domain/coaching';
import { exerciseDisplayName } from '@/domain/exercises';
import { formatShortDate } from '@/domain/last-time';
import type { PetProfile } from '@/domain/pet/pet';
import { computeExerciseProgress, listHistoryExercises } from '@/domain/progress';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import { CoachingTipCard } from '@/features/pet/CoachingTipCard';
import type { WorkoutCard as Card } from '@/infra/api-client';
import { loadExerciseRepRanges, saveExerciseRepRange, subscribeExerciseRepRanges } from '@/infra/rep-ranges-storage';
import type { SpeechLanguage } from '@/infra/speech';
import { ExerciseGuideModal } from '@/ui/ExerciseGuideModal';
import { exerciseIcon } from '@/ui/exercise-icons';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';

export function ProgressView(props: {
  cards: Card[];
  aliases: Record<string, string>;
  language: SpeechLanguage;
  weightUnit: WeightUnit;
  initialExerciseId?: string | null;
  partner?: PetProfile | null;
}) {
  const { cards, aliases, language, weightUnit, initialExerciseId, partner } = props;
  const styles = useStyles();
  const { t } = useI18n();
  const [guideOpen, setGuideOpen] = useState(false);
  const [repRanges, setRepRanges] = useState<RepRangeMap>({});

  useEffect(() => {
    let active = true;
    loadExerciseRepRanges().then((loaded) => {
      if (active) setRepRanges(loaded);
    });
    const unsub = subscribeExerciseRepRanges(setRepRanges);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const exercises = useMemo(() => listHistoryExercises(cards, language, aliases), [cards, language, aliases]);
  const [selectedId, setSelectedId] = useState<string | null>(initialExerciseId ?? null);

  useEffect(() => {
    if (initialExerciseId && exercises.some((e) => e.exerciseId === initialExerciseId)) {
      setSelectedId(initialExerciseId);
    }
  }, [initialExerciseId, exercises]);

  useEffect(() => {
    if (exercises.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !exercises.some((e) => e.exerciseId === selectedId)) {
      setSelectedId(exercises[0].exerciseId);
    }
  }, [exercises, selectedId]);

  const progress = useMemo(
    () => (selectedId ? computeExerciseProgress(cards, selectedId, aliases) : null),
    [cards, selectedId, aliases],
  );
  const coaching = useMemo(() => {
    if (!selectedId) return null;
    const range = resolveRepRange(selectedId, repRanges, aliases);
    return evaluateExerciseProgression(cards, selectedId, {
      unit: weightUnit,
      aliases,
      targetMinReps: range.minReps,
      targetMaxReps: range.maxReps,
    });
  }, [cards, selectedId, weightUnit, aliases, repRanges]);

  if (exercises.length === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.note}>{t('noExerciseSetsYet')}</Text>
      </View>
    );
  }

  const displayWeight = (kg: number) => `${toDisplayWeight(kg, weightUnit)} ${weightUnit}`;

  return (
    <View style={styles.modeContent}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recentChips}>
        {exercises.map((ex) => {
          const selected = ex.exerciseId === selectedId;
          return (
            <Pressable
              key={ex.exerciseId}
              style={[styles.chip, selected && styles.chipSelected]}
              onPress={() => setSelectedId(ex.exerciseId)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                {ex.displayName} ({ex.sessionCount})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {progress && (
        <>
          <View style={styles.card}>
            <View style={styles.exerciseHeader}>
              <View style={styles.exerciseTitleRow}>
                <View style={styles.categoryBadge}>
                  <Image
                    source={exerciseIcon(progress.name, progress.category)}
                    style={styles.categoryIcon}
                    resizeMode="contain"
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                </View>
                <Text style={styles.dayTitle}>
                  {exerciseDisplayName({ name: progress.name, name_ja: progress.nameJa }, language)}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('guideButton')}
                  style={styles.guideButton}
                  onPress={() => setGuideOpen(true)}
                >
                  <Text style={styles.guideButtonText}>i {t('guideButton')}</Text>
                </Pressable>
                <Text style={styles.unitNote}>{t('weightsInUnit', { unit: weightUnit })}</Text>
              </View>
            </View>

            <View style={styles.progressStatsGrid}>
              <View style={styles.progressStatCell}>
                <Text style={styles.statNumber}>
                  {progress.prs.maxWeightKg > 0 ? displayWeight(progress.prs.maxWeightKg) : 'BW'}
                </Text>
                <Text style={styles.statLabel}>{t('bestPr')}</Text>
              </View>
              <View style={styles.progressStatCell}>
                <Text style={styles.statNumber}>
                  {progress.prs.bestEst1rmKg > 0
                    ? `${Math.round(toDisplayWeight(progress.prs.bestEst1rmKg, weightUnit))} ${weightUnit}`
                    : '—'}
                </Text>
                <Text style={styles.statLabel}>{t('est1rm')}</Text>
              </View>
              <View style={styles.progressStatCell}>
                <Text style={styles.statNumber}>
                  {progress.prs.bestSessionVolumeKg > 0
                    ? `${Math.round(toDisplayWeight(progress.prs.bestSessionVolumeKg, weightUnit)).toLocaleString('en-US')} ${weightUnit}`
                    : '—'}
                </Text>
                <Text style={styles.statLabel}>{t('bestVolume')}</Text>
              </View>
              <View style={styles.progressStatCell}>
                <Text style={styles.statNumber}>{progress.sessions.length}</Text>
                <Text style={styles.statLabel}>
                  {progress.sessions.length === 1 ? t('sessionSingular') : t('sessionPlural')}
                </Text>
              </View>
            </View>
          </View>

          <CoachingTipCard
            coaching={coaching}
            partner={partner}
            skin={partner?.skin}
            onChangeRepRange={
              selectedId
                ? (range) => {
                    const cid = aliases[selectedId] ?? selectedId;
                    void saveExerciseRepRange(cid, range);
                  }
                : undefined
            }
          />

          <View style={styles.card}>
            <Text style={styles.dayTitle}>{t('progression')}</Text>
            {progress.sessions.map((session) => {
              const ratio =
                progress.prs.maxWeightKg > 0
                  ? session.maxWeightKg / progress.prs.maxWeightKg
                  : progress.prs.bestSessionVolumeKg > 0
                    ? session.sessionVolumeKg / progress.prs.bestSessionVolumeKg
                    : 1;
              const widthPct = `${Math.max(8, Math.round(ratio * 100))}%` as `${number}%`;
              const volumeDisplay = Math.round(toDisplayWeight(session.sessionVolumeKg, weightUnit)).toLocaleString(
                'en-US',
              );
              const est1rmDisplay = Math.round(toDisplayWeight(session.est1rmKg, weightUnit));

              return (
                <View key={session.workoutId} style={styles.progressRow}>
                  <View style={styles.progressRowHeader}>
                    <View style={styles.exerciseTitleRow}>
                      <Text style={styles.progressDate}>{formatShortDate(session.date)}</Text>
                      {session.isWeightPr && (
                        <View style={styles.prBadge}>
                          <Text style={styles.prBadgeText}>{t('prBadge')}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.progressValue}>
                      {session.maxWeightKg > 0 ? displayWeight(session.maxWeightKg) : 'BW'}
                    </Text>
                  </View>
                  <View style={styles.progressBarTrack}>
                    <View style={[styles.progressBarFill, { width: widthPct }]} />
                  </View>
                  <Text style={styles.progressMeta}>
                    {t('setCountLabel', {
                      count: session.setCount,
                      unit: session.setCount === 1 ? t('setSingular') : t('setPlural'),
                    })}
                    {session.est1rmKg > 0 ? ` · ${t('est1rm')} ${est1rmDisplay} ${weightUnit}` : ''}
                    {session.sessionVolumeKg > 0 ? ` · ${volumeDisplay} ${weightUnit}` : ''}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      )}
      <ExerciseGuideModal
        visible={guideOpen && !!progress}
        exercise={
          progress
            ? {
                id: progress.exerciseId,
                name: progress.name,
                name_ja: progress.nameJa,
                category: progress.category,
              }
            : null
        }
        language={language}
        weightUnit={weightUnit}
        partner={partner}
        stats={
          progress
            ? {
                maxWeightKg: progress.prs.maxWeightKg,
                bestEst1rmKg: progress.prs.bestEst1rmKg,
                sessionCount: progress.sessions.length,
              }
            : null
        }
        onClose={() => setGuideOpen(false)}
      />
    </View>
  );
}
