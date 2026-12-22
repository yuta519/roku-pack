import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { setLines } from '@/domain/cards';
import type { SpeechLanguage } from '@/infra/speech';
import type { OpenWorkout, WorkoutItem } from '@/domain/current-workout';
import { useStyles } from '@/ui/styles';

// What one Save added, in one line per exercise.
function itemText(item: WorkoutItem, language: SpeechLanguage): string {
  if (item.kind === 'voice') return `🎙 ${item.text}`;
  const sets = item.sets.map((s, i) => ({ ...s, position: i + 1 }));
  return setLines(sets, language)
    .map((line) => `${line.exercise} ${line.detail}`)
    .join('\n');
}

// "This workout": what has been added (each removable), Finish, and Discard with a confirm.
// canFinish: something added, or an unsaved draft Finish can offer to add (the services still refuse an empty one).
export function ThisWorkout(props: {
  workout: OpenWorkout;
  language: SpeechLanguage;
  busy: boolean;
  canFinish: boolean;
  onRemove(itemId: string): void;
  onFinish(): void;
  onDiscard(): void;
}) {
  const { workout, language, busy, canFinish, onRemove, onFinish, onDiscard } = props;
  const styles = useStyles();
  const [confirming, setConfirming] = useState(false);
  const empty = workout.items.length === 0;

  return (
    <View style={styles.card}>
      <Text style={styles.dayTitle}>This workout</Text>
      {empty && <Text style={styles.note}>Nothing added yet. Each Add to workout shows here.</Text>}
      {workout.items.map((item) => (
        <View key={item.id} style={styles.itemRow}>
          <Text style={styles.itemText}>{itemText(item, language)}</Text>
          <Pressable accessibilityLabel="Remove from this workout" disabled={busy} style={styles.removeButton} onPress={() => onRemove(item.id)}>
            <Text style={styles.removeText}>✕</Text>
          </Pressable>
        </View>
      ))}
      <Pressable style={[styles.button, (!canFinish || busy) && styles.buttonDisabled]} disabled={!canFinish || busy} onPress={onFinish}>
        <Text style={styles.buttonText}>Finish</Text>
      </Pressable>
      {confirming ? (
        <View style={styles.modeContent}>
          <Text style={styles.warning}>Discard this workout? Everything in it is deleted from this phone.</Text>
          <View style={styles.buttonRow}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={[styles.softButton, styles.buttonInRow]}
              onPress={() => {
                setConfirming(false);
                onDiscard();
              }}
            >
              <Text style={styles.softButtonText}>Discard</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={[styles.softButton, styles.buttonInRow]} onPress={() => setConfirming(false)}>
              <Text style={styles.softButtonText}>Keep it</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable accessibilityRole="button" disabled={busy} style={styles.textLinkButton} onPress={() => setConfirming(true)}>
          <Text style={styles.textLink}>Discard workout</Text>
        </Pressable>
      )}
    </View>
  );
}
