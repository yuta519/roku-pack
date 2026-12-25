import { useState } from 'react';
import { Image, Pressable, Text, TextInput, View } from 'react-native';

import type { ReactionEmoji, WorkoutCard as Card } from '@/domain/workout/types';
import { canDeleteComment, MAX_COMMENT_CHARS, validateCommentBody } from '@/domain/workout/comments';
import { canReactToWorkout, DEFAULT_REACTION, REACTION_EMOJIS, summarizeKudos } from '@/domain/workout/kudos';
import type { WeightUnit } from '@/domain/weight-unit';
import type { SpeechLanguage } from '@/infra/speech';
import { cardStats, exerciseGroups, formatCardTime, workoutDuration } from '@/ui/cards';
import { useStyles, type Styles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';
import { Avatar } from '@/ui/Avatar';
import { exerciseIcon } from '@/ui/exercise-icons';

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
  isOwnWorkout?: boolean;
  onToggleReaction?: (emoji: ReactionEmoji) => void;
  onAddComment?: (body: string) => Promise<boolean> | boolean | void;
  onDeleteComment?: (commentId: string) => void;
  socialDisabled?: boolean;
}) {
  const {
    card,
    name,
    avatarName,
    picture,
    waiting,
    language,
    weightUnit = 'kg',
    converting,
    onConvertVoiceNotes,
    busy,
    onEditSets,
    onDelete,
    prExerciseIds,
    aliases,
    isOwnWorkout = true,
    onToggleReaction,
    onAddComment,
    onDeleteComment,
    socialDisabled,
  } = props;
  const styles = useStyles();
  const theme = useTheme();
  const stats = cardStats(card.sets, weightUnit);
  const duration = workoutDuration(card.started_at, card.finished_at);
  const collapsibleNotes = card.sets.length > 0 && card.voice_notes.length > 0;
  const [notesOpen, setNotesOpen] = useState(false);
  const [expandedExercises, setExpandedExercises] = useState<Record<string, boolean>>({});
  const [allExercisesOpen, setAllExercisesOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const kudosSummary = summarizeKudos(card.kudos ?? []);
  const comments = card.comments ?? [];
  const interactiveReactions = canReactToWorkout(isOwnWorkout) && !!onToggleReaction;
  const showSocial =
    !waiting &&
    (interactiveReactions || !!onAddComment || kudosSummary.entries.length > 0 || comments.length > 0);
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
                        source={exerciseIcon(group.exerciseName, group.category)}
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
      {showSocial && (
        <View style={styles.socialSection}>
          {(interactiveReactions || kudosSummary.entries.length > 0) && (
            <>
              <View style={styles.reactionRow}>
                {interactiveReactions ? (
                  <>
                    <Pressable
                      style={[
                        styles.reactionChip,
                        kudosSummary.myReaction === DEFAULT_REACTION && styles.reactionChipActive,
                        socialDisabled && styles.buttonDisabled,
                      ]}
                      onPress={() => onToggleReaction(DEFAULT_REACTION)}
                      disabled={socialDisabled}
                      accessibilityRole="button"
                      accessibilityLabel={`React with ${DEFAULT_REACTION}`}
                      accessibilityState={{ selected: kudosSummary.myReaction === DEFAULT_REACTION }}
                    >
                      <Text
                        style={[
                          styles.reactionChipText,
                          kudosSummary.myReaction === DEFAULT_REACTION && styles.reactionChipTextActive,
                        ]}
                      >
                        {DEFAULT_REACTION}
                        {(kudosSummary.counts[DEFAULT_REACTION] ?? 0) > 0 ? ` ${kudosSummary.counts[DEFAULT_REACTION]}` : ''}
                      </Text>
                    </Pressable>
                    {kudosSummary.entries
                      .filter((entry) => entry.emoji !== DEFAULT_REACTION)
                      .map((entry) => (
                        <Pressable
                          key={entry.emoji}
                          style={[
                            styles.reactionChip,
                            entry.isMine && styles.reactionChipActive,
                            socialDisabled && styles.buttonDisabled,
                          ]}
                          onPress={() => onToggleReaction(entry.emoji)}
                          disabled={socialDisabled}
                          accessibilityRole="button"
                          accessibilityLabel={`React with ${entry.emoji}`}
                          accessibilityState={{ selected: entry.isMine }}
                        >
                          <Text style={[styles.reactionChipText, entry.isMine && styles.reactionChipTextActive]}>
                            {entry.emoji} {entry.count}
                          </Text>
                        </Pressable>
                      ))}
                    <Pressable
                      style={[styles.reactionPickerTrigger, socialDisabled && styles.buttonDisabled]}
                      onPress={() => setPickerOpen((prev) => !prev)}
                      disabled={socialDisabled}
                      accessibilityRole="button"
                      accessibilityLabel="More reactions"
                      accessibilityState={{ expanded: pickerOpen }}
                    >
                      <Text style={styles.reactionPickerTriggerText}>{pickerOpen ? '×' : '+'}</Text>
                    </Pressable>
                  </>
                ) : (
                  kudosSummary.entries.map((entry) => (
                    <View key={entry.emoji} style={styles.reactionChip}>
                      <Text style={styles.reactionChipText}>
                        {entry.emoji} {entry.count}
                      </Text>
                    </View>
                  ))
                )}
              </View>
              {interactiveReactions && pickerOpen && (
                <View style={styles.reactionPickerRow}>
                  {REACTION_EMOJIS.map((emoji) => {
                    const active = kudosSummary.myReaction === emoji;
                    return (
                      <Pressable
                        key={emoji}
                        style={[styles.reactionPickerOption, active && styles.reactionPickerOptionActive]}
                        onPress={() => {
                          setPickerOpen(false);
                          onToggleReaction(emoji);
                        }}
                        disabled={socialDisabled}
                        accessibilityRole="button"
                        accessibilityLabel={`Choose ${emoji}`}
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={styles.reactionChipText}>{emoji}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </>
          )}
          {comments.length > 0 && (
            <View style={styles.commentsList}>
              {comments.map((comment) => (
                <View key={comment.id} style={styles.commentRow}>
                  <View style={styles.commentBodyWrap}>
                    <Text style={styles.commentAuthor}>{comment.isYou ? 'You' : comment.author}</Text>
                    <Text style={styles.commentText}>{comment.body}</Text>
                  </View>
                  {onDeleteComment && canDeleteComment(comment, isOwnWorkout) && (
                    <Pressable
                      style={styles.commentDeleteButton}
                      onPress={() => onDeleteComment(comment.id)}
                      disabled={socialDisabled}
                      accessibilityRole="button"
                      accessibilityLabel="Delete comment"
                    >
                      <Text style={styles.commentDeleteText}>×</Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          )}
          {onAddComment && (
            <>
              <View style={styles.commentComposer}>
                <TextInput
                  style={styles.commentInput}
                  value={commentDraft}
                  onChangeText={(text) => {
                    setCommentDraft(text);
                    if (commentError) setCommentError(null);
                  }}
                  placeholder="Add a comment…"
                  placeholderTextColor={theme.placeholder}
                  maxLength={MAX_COMMENT_CHARS}
                  editable={!socialDisabled && !submittingComment}
                  accessibilityLabel="Add a comment"
                />
                <Pressable
                  style={[styles.commentSendButton, (socialDisabled || submittingComment) && styles.buttonDisabled]}
                  disabled={socialDisabled || submittingComment}
                  accessibilityRole="button"
                  accessibilityLabel="Post comment"
                  onPress={async () => {
                    const validation = validateCommentBody(commentDraft);
                    if (!validation.ok) {
                      setCommentError(validation.error);
                      return;
                    }
                    setCommentError(null);
                    setSubmittingComment(true);
                    try {
                      const ok = await onAddComment(validation.body);
                      if (ok !== false) setCommentDraft('');
                    } finally {
                      setSubmittingComment(false);
                    }
                  }}
                >
                  <Text style={styles.commentSendText}>{submittingComment ? '…' : 'Post'}</Text>
                </Pressable>
              </View>
              {commentError && <Text style={styles.commentError}>{commentError}</Text>}
            </>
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
