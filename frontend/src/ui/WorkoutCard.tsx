import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { WorkoutCard as Card } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';
import { cardStats, formatCardTime, setLines, workoutDuration } from '@/domain/cards';
import { useStyles, type Styles } from '@/ui/styles';
import { Avatar } from '@/ui/Avatar';

// One Workout, in History and Activity. Everything from other members is shown as plain text.
// avatarName: the name the initial comes from, when it differs from the shown name ("You").
export function WorkoutCard(props: {
  card: Card;
  name: string;
  avatarName?: string;
  picture?: string;
  waiting?: boolean;
  language?: SpeechLanguage;
  converting?: boolean;
  onConvertVoiceNotes?: () => void;
}) {
  const { card, name, avatarName, picture, waiting, language, converting, onConvertVoiceNotes } = props;
  const styles = useStyles();
  const stats = cardStats(card.sets);
  const duration = workoutDuration(card.started_at, card.finished_at);
  const collapsibleNotes = card.sets.length > 0 && card.voice_notes.length > 0;
  const [notesOpen, setNotesOpen] = useState(false);
  const showNotes = !collapsibleNotes || notesOpen;
  return (
    <View style={styles.card}>
      <View style={styles.feedHeader}>
        <Avatar name={avatarName ?? name} picture={picture} />
        <View>
          <Text style={styles.author}>{name}</Text>
          <Text style={styles.feedTime}>
            {formatCardTime(card.started_at, new Date())}
            {duration && ` · ${duration}`}
            {waiting && <Text style={styles.waitingText}> · waiting to sync</Text>}
          </Text>
        </View>
      </View>
      {stats && (
        <View style={styles.statsRow}>
          <Stat value={String(stats.exercises)} label={stats.exercises === 1 ? 'exercise' : 'exercises'} styles={styles} />
          <Stat value={String(stats.sets)} label={stats.sets === 1 ? 'set' : 'sets'} styles={styles} />
          <Stat value={stats.kg} label="kg" styles={styles} />
        </View>
      )}
      {setLines(card.sets, language).map((line) => (
        <Text key={line.exercise_id} style={styles.setLine}>
          <Text style={styles.setLineExercise}>{line.exercise}</Text> {line.detail}
        </Text>
      ))}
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
