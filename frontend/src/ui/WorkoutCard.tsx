import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import type { WorkoutCard as Card } from '@/infra/api-client';
import type { WeightUnit } from '@/domain/weight-unit';
import type { SpeechLanguage } from '@/infra/speech';
import { cardStats, exerciseGroups, formatCardTime, workoutDuration } from '@/ui/cards';
import { useStyles, type Styles } from '@/ui/styles';
import { Avatar } from '@/ui/Avatar';
import { categoryIcon } from '@/ui/category-icons';

const MAX_VISIBLE_SETS = 4;

// One Workout, in History and Activity. Everything from other members is shown as plain text.
// avatarName: the name the initial comes from, when it differs from the shown name ("You").
export function WorkoutCard(props: {
  card: Card;
  name: string;
  avatarName?: string;
  picture?: string;
  waiting?: boolean;
  language?: SpeechLanguage;
  weightUnit?: WeightUnit;
  converting?: boolean;
  onConvertVoiceNotes?: () => void;
  busy?: boolean;
  onEditSets?: () => void;
  onDelete?: () => void;
  prExerciseIds?: Set<string>;
  aliases?: Record<string, string>;
}) {
  const { card, name, avatarName, picture, waiting, language, weightUnit = 'kg', converting, onConvertVoiceNotes, busy, onEditSets, onDelete, prExerciseIds, aliases } = props;
  const styles = useStyles();
  const stats = cardStats(card.sets, weightUnit);
  const duration = workoutDuration(card.started_at, card.finished_at);
  const collapsibleNotes = card.sets.length > 0 && card.voice_notes.length > 0;
  const [notesOpen, setNotesOpen] = useState(false);
  const [expandedExercises, setExpandedExercises] = useState<Record<string, boolean>>({});
  const [allExercisesOpen, setAllExercisesOpen] = useState(false);
  const showNotes = !collapsibleNotes || notesOpen;
  const groups = exerciseGroups(card.sets, language, weightUnit);
  const hasMoreExercises = groups.length > 1;
  const visibleGroups = hasMoreExercises && !allExercisesOpen ? groups.slice(0, 1) : groups;
  const remainingExercises = groups.length - 1;
  return (
    <View style={styles.card}>
      <View style={styles.feedHeader}>
        <Avatar name={avatarName ?? name} picture={picture} />
        <View style={styles.feedHeaderMain}>
          <Text style={styles.author}>{name}</Text>
          <Text style={styles.feedTime}>
            {formatCardTime(card.started_at, new Date())}
            {duration && ` · ${duration}`}
            {waiting && <Text style={styles.waitingText}> · waiting to sync</Text>}
          </Text>
        </View>
        {card.sets.length > 0 && <Text style={styles.unitNote}>Weights in {weightUnit}</Text>}
      </View>
      {stats && (
        <View style={styles.statsRow}>
          <Stat value={String(stats.exercises)} label={stats.exercises === 1 ? 'exercise' : 'exercises'} styles={styles} />
          <Stat value={String(stats.sets)} label={stats.sets === 1 ? 'set' : 'sets'} styles={styles} />
          <Stat value={stats.kg} label={weightUnit} styles={styles} />
        </View>
      )}
      {visibleGroups.map((group) => {
        const hasMore = group.sets.length > MAX_VISIBLE_SETS;
        const expanded = !!expandedExercises[group.exercise_id];
        const visibleSets = hasMore && !expanded ? group.sets.slice(0, MAX_VISIBLE_SETS) : group.sets;
        const hiddenCount = group.sets.length - MAX_VISIBLE_SETS;
        const canonicalExerciseId = aliases?.[group.exercise_id] ?? group.exercise_id;
        const isPr = prExerciseIds?.has(canonicalExerciseId) ?? false;
        return (
          <View key={group.exercise_id} style={styles.exerciseSection}>
            <View style={styles.exerciseHeader}>
                  <View style={styles.exerciseTitleRow}>
                    <View style={styles.categoryBadge}>
                      <Image
                        source={categoryIcon(group.category)}
                        style={styles.categoryIcon}
                        resizeMode="contain"
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                      />
                    </View>
                    <Text style={[styles.setLine, styles.setLineExercise]}>{group.exercise}</Text>
                    {isPr && (
                      <View style={styles.prBadge}>
                        <Text style={styles.prBadgeText}>PR</Text>
                      </View>
                    )}
                </View>
              <Text style={styles.exerciseCount}>
                {group.sets.length} {group.sets.length === 1 ? 'set' : 'sets'}
              </Text>
            </View>
            {visibleSets.map((set) => (
              <View key={set.setNumber} style={styles.cardSetRow}>
                <Text style={styles.setRowLabel}>Set {set.setNumber}</Text>
                <Text style={styles.setRowValue}>{set.value}</Text>
              </View>
            ))}
            {hasMore && (
              <Pressable
                style={styles.setToggleButton}
                onPress={() =>
                  setExpandedExercises((prev) => ({
                    ...prev,
                    [group.exercise_id]: !prev[group.exercise_id],
                  }))
                }
                accessibilityRole="button"
                accessibilityState={{ expanded }}
              >
                <Text style={styles.setToggleText}>
                  {expanded ? 'Show fewer sets ▴' : `Show ${hiddenCount} more ${hiddenCount === 1 ? 'set' : 'sets'} ▾`}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
      {hasMoreExercises && (
        <Pressable
          style={styles.textLinkButton}
          onPress={() => setAllExercisesOpen((prev) => !prev)}
          accessibilityRole="button"
          accessibilityState={{ expanded: allExercisesOpen }}
        >
          <Text style={styles.textLink}>
            {allExercisesOpen
              ? 'Show less ▲'
              : `Show ${remainingExercises} more ${remainingExercises === 1 ? 'exercise' : 'exercises'} ▼`}
          </Text>
        </Pressable>
      )}
      {collapsibleNotes && (
        <Pressable
          style={styles.textLinkButton}
          onPress={() => setNotesOpen((prev) => !prev)}
          accessibilityRole="button"
          accessibilityState={{ expanded: notesOpen }}
        >
          <Text style={styles.textLink}>
            {notesOpen ? 'Hide voice notes ▲' : `Voice notes (${card.voice_notes.length}) ▼`}
          </Text>
        </Pressable>
      )}
      {showNotes &&
        card.voice_notes.map((note, index) => (
          <View key={index} style={styles.voiceBox}>
            <Text style={styles.voiceText}>🎙 {note.text}</Text>
          </View>
        ))}
      {onConvertVoiceNotes && !waiting && card.voice_notes.length > 0 && card.sets.length === 0 && (
        <Pressable
          style={[styles.softButton, converting && styles.buttonDisabled]}
          onPress={onConvertVoiceNotes}
          disabled={converting}
          accessibilityRole="button"
          accessibilityLabel="Convert to sets"
        >
          <Text style={styles.softButtonText}>{converting ? 'Converting…' : 'Convert to sets'}</Text>
        </Pressable>
      )}
      {!waiting && ((onEditSets && card.sets.length > 0) || onDelete) && (
        <View style={styles.actionButtons}>
          {onEditSets && card.sets.length > 0 && (
            <Pressable
              style={[styles.softButton, styles.buttonInRow, busy && styles.buttonDisabled]}
              onPress={onEditSets}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Edit sets"
            >
              <Text style={styles.softButtonText}>Edit sets</Text>
            </Pressable>
          )}
          {onDelete && (
            <Pressable
              style={[styles.dangerButton, styles.buttonInRow, busy && styles.buttonDisabled]}
              onPress={onDelete}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Delete workout"
            >
              <Text style={styles.dangerButtonText}>Delete</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

function Stat({ value, label, styles }: { value: string; label: string; styles: Styles }) {
  return (
    <View>
      <Text style={styles.statNumber}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}
