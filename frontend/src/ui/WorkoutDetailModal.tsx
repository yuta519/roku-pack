import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import type { WeightUnit } from '@/domain/weight-unit';
import { canDeleteComment, MAX_COMMENT_CHARS, validateCommentBody } from '@/domain/workout/comments';
import { canReactToWorkout, DEFAULT_REACTION, REACTION_EMOJIS, summarizeKudos } from '@/domain/workout/kudos';
import type { AuthorPet, WorkoutCard as Card, ReactionEmoji } from '@/domain/workout/types';
import type { SpeechLanguage } from '@/infra/speech';
import { Avatar } from '@/ui/Avatar';
import { cardStats, exerciseGroups, formatCardTime, workoutDuration } from '@/ui/cards';
import { exerciseIcon } from '@/ui/exercise-icons';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

export type WorkoutCardProps = {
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
  onRepeat?: (card: Card) => void;
  prExerciseIds?: Set<string>;
  aliases?: Record<string, string>;
  isOwnWorkout?: boolean;
  onToggleReaction?: (emoji: ReactionEmoji) => void;
  onAddComment?: (body: string) => Promise<boolean> | boolean | void;
  onDeleteComment?: (commentId: string) => void;
  socialDisabled?: boolean;
  authorPet?: AuthorPet;
  onPressAuthor?: () => void;
  userLevel?: number;
};

export type WorkoutDetailModalProps = WorkoutCardProps & {
  visible: boolean;
  onClose: () => void;
  focusComment?: boolean;
};

export function WorkoutDetailModal(props: WorkoutDetailModalProps) {
  const {
    visible,
    onClose,
    focusComment = false,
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
    onRepeat,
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
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);

  useEffect(() => {
    if (!visible) {
      setMenuOpen(false);
      setPickerOpen(false);
      setCommentError(null);
    }
  }, [visible]);

  const stats = cardStats(card.sets, weightUnit);
  const duration = workoutDuration(card.started_at, card.finished_at);
  const groups = exerciseGroups(card.sets, language, weightUnit);
  const collapsibleNotes = card.sets.length > 0 && card.voice_notes.length > 0;
  const showNotes = !collapsibleNotes || notesOpen;
  const kudosSummary = summarizeKudos(card.kudos ?? []);
  const comments = card.comments ?? [];
  const interactiveReactions = canReactToWorkout(isOwnWorkout) && !!onToggleReaction;
  const hasOverflowActions = !waiting && ((!!onEditSets && card.sets.length > 0) || !!onDelete);

  function handleMenuAction(action?: () => void) {
    setMenuOpen(false);
    onClose();
    action?.();
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel="Close workout details" style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, styles.detailModalCard]}>
          <View style={styles.detailModalHeader}>
            <View style={[styles.feedHeader, { flex: 1 }]}>
              <Avatar name={avatarName ?? name} picture={picture} />
              <View style={styles.feedHeaderMain}>
                <Text style={styles.author}>{name}</Text>
                <Text style={styles.feedTime}>
                  {formatCardTime(card.started_at, new Date())}
                  {duration && ` · ${duration}`}
                  {waiting && <Text style={styles.waitingText}> · {t('waitingToSync')}</Text>}
                </Text>
              </View>
            </View>
            <View style={styles.detailModalHeaderActions}>
              {hasOverflowActions && (
                <Pressable
                  style={styles.iconButton}
                  onPress={() => setMenuOpen((prev) => !prev)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={t('workoutOptions')}
                  accessibilityState={{ expanded: menuOpen }}
                >
                  <Text style={styles.iconButtonText}>⋯</Text>
                </Pressable>
              )}
              <Pressable
                style={styles.iconButton}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t('close')}
              >
                <Text style={styles.iconButtonText}>✕</Text>
              </Pressable>
            </View>
            {hasOverflowActions && menuOpen && (
              <View style={styles.overflowMenu}>
                {onEditSets && card.sets.length > 0 && (
                  <Pressable
                    style={styles.overflowMenuItem}
                    onPress={() => handleMenuAction(onEditSets)}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={t('editSets')}
                  >
                    <Text style={styles.overflowMenuText}>{t('editSets')}</Text>
                  </Pressable>
                )}
                {onDelete && (
                  <Pressable
                    style={styles.overflowMenuItem}
                    onPress={() => handleMenuAction(onDelete)}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={t('delete')}
                  >
                    <Text style={styles.overflowMenuDangerText}>{t('delete')}</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>

          <ScrollView style={styles.detailModalScroll} contentContainerStyle={styles.detailModalBody}>
            {card.sets.length > 0 && <Text style={styles.unitNote}>{t('weightsInUnit', { unit: weightUnit })}</Text>}
            {stats && (
              <View style={styles.statsRow}>
                <View>
                  <Text style={styles.statNumber}>{String(stats.exercises)}</Text>
                  <Text style={styles.statLabel}>
                    {stats.exercises === 1 ? t('exerciseSingular') : t('exercisePlural')}
                  </Text>
                </View>
                <View>
                  <Text style={styles.statNumber}>{String(stats.sets)}</Text>
                  <Text style={styles.statLabel}>{stats.sets === 1 ? t('setSingular') : t('setPlural')}</Text>
                </View>
                <View>
                  <Text style={styles.statNumber}>{stats.kg}</Text>
                  <Text style={styles.statLabel}>{weightUnit}</Text>
                </View>
              </View>
            )}

            {groups.map((group) => {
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
                          <Text style={styles.prBadgeText}>{t('prBadge')}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.exerciseCount}>
                      {t('setCountLabel', {
                        count: group.sets.length,
                        unit: group.sets.length === 1 ? t('setSingular') : t('setPlural'),
                      })}
                    </Text>
                  </View>
                  {group.sets.map((set) => (
                    <View key={set.setNumber} style={styles.cardSetRow}>
                      <Text style={styles.setRowLabel}>{t('setLabel', { n: set.setNumber })}</Text>
                      <Text style={styles.setRowValue}>{set.value}</Text>
                    </View>
                  ))}
                </View>
              );
            })}

            {collapsibleNotes && (
              <Pressable
                style={styles.textLinkButton}
                onPress={() => setNotesOpen((prev) => !prev)}
                accessibilityRole="button"
                accessibilityState={{ expanded: notesOpen }}
              >
                <Text style={styles.textLink}>
                  {notesOpen ? t('hideVoiceNotes') : t('voiceNotesToggle', { count: card.voice_notes.length })}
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
                accessibilityLabel={t('convertToSets')}
              >
                <Text style={styles.softButtonText}>{converting ? t('converting') : t('convertToSets')}</Text>
              </Pressable>
            )}
            {onRepeat && card.sets.length > 0 && (
              <Pressable
                style={styles.softButton}
                onPress={() => {
                  onClose();
                  onRepeat(card);
                }}
                accessibilityRole="button"
                accessibilityLabel={t('repeatWorkout')}
              >
                <Text style={styles.softButtonText}>{t('repeatWorkout')}</Text>
              </Pressable>
            )}

            {!waiting && (interactiveReactions || kudosSummary.entries.length > 0) && (
              <View style={styles.socialSection}>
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
                          {(kudosSummary.counts[DEFAULT_REACTION] ?? 0) > 0
                            ? ` ${kudosSummary.counts[DEFAULT_REACTION]}`
                            : ''}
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
              </View>
            )}

            {!waiting && comments.length > 0 && (
              <View style={styles.commentsList}>
                {comments.map((comment) => (
                  <View key={comment.id} style={styles.commentRow}>
                    <View style={styles.commentBodyWrap}>
                      <Text style={styles.commentAuthor}>{comment.isYou ? t('you') : comment.author}</Text>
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
          </ScrollView>

          {onAddComment && !waiting && (
            <View style={styles.detailModalFooter}>
              <View style={styles.commentComposer}>
                <TextInput
                  style={styles.commentInput}
                  value={commentDraft}
                  onChangeText={(text) => {
                    setCommentDraft(text);
                    if (commentError) setCommentError(null);
                  }}
                  placeholder={t('addCommentPlaceholder')}
                  placeholderTextColor={theme.placeholder}
                  maxLength={MAX_COMMENT_CHARS}
                  autoFocus={focusComment}
                  editable={!socialDisabled && !submittingComment}
                  accessibilityLabel={t('addCommentPlaceholder')}
                />
                <Pressable
                  style={[styles.commentSendButton, (socialDisabled || submittingComment) && styles.buttonDisabled]}
                  disabled={socialDisabled || submittingComment}
                  accessibilityRole="button"
                  accessibilityLabel={t('post')}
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
                  <Text style={styles.commentSendText}>{submittingComment ? '…' : t('post')}</Text>
                </Pressable>
              </View>
              {commentError && <Text style={styles.commentError}>{commentError}</Text>}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}
