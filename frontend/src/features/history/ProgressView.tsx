import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';

import { exerciseDisplayName } from '@/domain/exercises';
import { formatShortDate } from '@/domain/last-time';
import { computeExerciseProgress, listHistoryExercises } from '@/domain/progress';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import type { WorkoutCard as Card } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';
import { exerciseIcon } from '@/ui/exercise-icons';
import { useStyles } from '@/ui/styles';

export function ProgressView(props: {
  cards: Card[];
  aliases: Record<string, string>;
  language: SpeechLanguage;
  weightUnit: WeightUnit;
}) {
  const { cards, aliases, language, weightUnit } = props;
  const styles = useStyles();

  const exercises = useMemo(() => listHistoryExercises(cards, language, aliases), [cards, language, aliases]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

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

  if (exercises.length === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.note}>No exercise sets logged yet.</Text>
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
              <Text style={styles.unitNote}>Weights in {weightUnit}</Text>
            </View>

            <View style={styles.progressStatsGrid}>
              <View style={styles.progressStatCell}>
                <Text style={styles.statNumber}>
                  {progress.prs.maxWeightKg > 0 ? displayWeight(progress.prs.maxWeightKg) : 'BW'}
                </Text>
                <Text style={styles.statLabel}>Best PR</Text>
              </View>
              <View style={styles.progressStatCell}>
                <Text style={styles.statNumber}>
                  {progress.prs.bestEst1rmKg > 0
                    ? `${Math.round(toDisplayWeight(progress.prs.bestEst1rmKg, weightUnit))} ${weightUnit}`
                    : '—'}
                </Text>
                <Text style={styles.statLabel}>Est. 1RM</Text>
              </View>
              <View style={styles.progressStatCell}>
                <Text style={styles.statNumber}>
                  {progress.prs.bestSessionVolumeKg > 0
                    ? `${Math.round(toDisplayWeight(progress.prs.bestSessionVolumeKg, weightUnit)).toLocaleString('en-US')} ${weightUnit}`
                    : '—'}
                </Text>
                <Text style={styles.statLabel}>Best Volume</Text>
              </View>
              <View style={styles.progressStatCell}>
                <Text style={styles.statNumber}>{progress.sessions.length}</Text>
                <Text style={styles.statLabel}>{progress.sessions.length === 1 ? 'Session' : 'Sessions'}</Text>
              </View>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.dayTitle}>Progression</Text>
            {progress.sessions.map((session) => {
              const ratio =
                progress.prs.maxWeightKg > 0
                  ? session.maxWeightKg / progress.prs.maxWeightKg
                  : progress.prs.bestSessionVolumeKg > 0
                    ? session.sessionVolumeKg / progress.prs.bestSessionVolumeKg
                    : 1;
              const widthPct = `${Math.max(8, Math.round(ratio * 100))}%` as `${number}%`;
              const volumeDisplay = Math.round(toDisplayWeight(session.sessionVolumeKg, weightUnit)).toLocaleString('en-US');
              const est1rmDisplay = Math.round(toDisplayWeight(session.est1rmKg, weightUnit));

              return (
                <View key={session.workoutId} style={styles.progressRow}>
                  <View style={styles.progressRowHeader}>
                    <View style={styles.exerciseTitleRow}>
                      <Text style={styles.progressDate}>{formatShortDate(session.date)}</Text>
                      {session.isWeightPr && (
                        <View style={styles.prBadge}>
                          <Text style={styles.prBadgeText}>PR</Text>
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
                    {session.setCount} {session.setCount === 1 ? 'set' : 'sets'}
                    {session.est1rmKg > 0 ? ` · Est. 1RM ${est1rmDisplay} ${weightUnit}` : ''}
                    {session.sessionVolumeKg > 0 ? ` · Vol ${volumeDisplay} ${weightUnit}` : ''}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      )}
    </View>
  );
}
