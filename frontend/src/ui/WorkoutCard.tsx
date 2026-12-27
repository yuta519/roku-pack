import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { PET_STARTERS } from '@/domain/pet/pet';
import { canReactToWorkout, DEFAULT_REACTION, REACTION_EMOJIS, summarizeKudos } from '@/domain/workout/kudos';
import { Avatar } from '@/ui/Avatar';
import { cardStats, exerciseGroups, formatCardTime, workoutDuration } from '@/ui/cards';
import { exerciseIcon } from '@/ui/exercise-icons';
import { useI18n } from '@/ui/i18n';
import { partnerAvatar } from '@/ui/partner-art';
import { type Styles, useStyles } from '@/ui/styles';
import { type WorkoutCardProps, WorkoutDetailModal } from '@/ui/WorkoutDetailModal';

const MAX_VISIBLE_SETS = 4;

// One Workout, in History and Activity. Everything from other members is shown as plain text.
// avatarName: the name the initial comes from, when it differs from the shown name ("You").
export function WorkoutCard(props: WorkoutCardProps) {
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
    socialDisabled,
    authorPet,
    onPressAuthor,
    userLevel,
  } = props;

  const styles = useStyles();
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [detailState, setDetailState] = useState<{ visible: boolean; focusComment: boolean }>({
    visible: false,
    focusComment: false,
  });

  const stats = cardStats(card.sets, weightUnit);
  const duration = workoutDuration(card.started_at, card.finished_at);
  const groups = exerciseGroups(card.sets, language, weightUnit);
  const firstGroup = groups[0];
  const hasOverflowActions = !waiting && ((!!onEditSets && card.sets.length > 0) || !!onDelete);

  const kudosSummary = summarizeKudos(card.kudos ?? []);
  const comments = card.comments ?? [];
  const interactiveReactions = canReactToWorkout(isOwnWorkout) && !!onToggleReaction;
  const showFooterBar =
    !waiting && (interactiveReactions || kudosSummary.entries.length > 0 || !!onAddComment || comments.length > 0);

  const extraSets = firstGroup ? Math.max(0, firstGroup.sets.length - MAX_VISIBLE_SETS) : 0;
  const hintParts: string[] = [];
  if (groups.length > 1) {
    hintParts.push(t('viewAllExercises', { count: groups.length }));
  } else if (extraSets > 0) {
    hintParts.push(t('moreSetsHint', { count: extraSets, unit: extraSets === 1 ? t('setSingular') : t('setPlural') }));
  }
  if (card.sets.length > 0 && card.voice_notes.length > 0) {
    hintParts.push(
      t('voiceNotesHint', {
        count: card.voice_notes.length,
        unit: card.voice_notes.length === 1 ? t('voiceNoteSingular') : t('voiceNotePlural'),
      }),
    );
  } else if (card.sets.length === 0 && card.voice_notes.length > 1) {
    hintParts.push(
      t('voiceNotesHint', {
        count: card.voice_notes.length,
        unit: t('voiceNotePlural'),
      }),
    );
  }

  function openDetail(focusComment: boolean) {
    setMenuOpen(false);
    setDetailState({ visible: true, focusComment });
  }

  const authorHeader = (
    <>
      <Avatar name={avatarName ?? name} picture={picture} />
      <View style={styles.feedHeaderMain}>
        <View style={styles.authorRow}>
          <Text style={styles.author}>{name}</Text>
          {userLevel !== undefined && (
            <View style={styles.petMiniBadge}>
              <Text style={styles.petMiniBadgeText}>User Lv.{userLevel}</Text>
            </View>
          )}
          {authorPet &&
            (() => {
              const avatar = partnerAvatar(authorPet.species, authorPet.skin);
              return (
                <View style={styles.petMiniBadge}>
                  {avatar && (
                    <Image
                      source={avatar}
                      style={styles.petMiniAvatar}
                      resizeMode="cover"
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                    />
                  )}
                  <Text style={styles.petMiniBadgeText}>
                    {avatar ? '' : `${PET_STARTERS[authorPet.species].emoji} `}
                    {userLevel !== undefined ? authorPet.name : `${authorPet.name} · Lv.${authorPet.level}`}
                  </Text>
                </View>
              );
            })()}
        </View>
        <Text style={styles.feedTime}>
          {formatCardTime(card.started_at, new Date())}
          {duration && ` · ${duration}`}
          {waiting && <Text style={styles.waitingText}> · {t('waitingToSync')}</Text>}
        </Text>
      </View>
    </>
  );

  return (
    <View style={styles.card}>
      <View style={[styles.feedHeader, { zIndex: 10 }]}>
        {onPressAuthor ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${name}'s profile`}
            onPress={onPressAuthor}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
          >
            {authorHeader}
          </Pressable>
        ) : (
          authorHeader
        )}
        {card.sets.length > 0 && <Text style={styles.unitNote}>{t('weightsInUnit', { unit: weightUnit })}</Text>}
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
        {hasOverflowActions && menuOpen && (
          <View style={styles.overflowMenu}>
            {onEditSets && card.sets.length > 0 && (
              <Pressable
                style={styles.overflowMenuItem}
                onPress={() => {
                  setMenuOpen(false);
                  onEditSets();
                }}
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
                onPress={() => {
                  setMenuOpen(false);
                  onDelete();
                }}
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

      <Pressable
        onPress={() => openDetail(false)}
        accessibilityRole="button"
        accessibilityLabel={`View workout details for ${name}`}
        style={{ gap: 8 }}
      >
        {stats && (
          <View style={styles.statsRow}>
            <Stat
              value={String(stats.exercises)}
              label={stats.exercises === 1 ? t('exerciseSingular') : t('exercisePlural')}
              styles={styles}
            />
            <Stat
              value={String(stats.sets)}
              label={stats.sets === 1 ? t('setSingular') : t('setPlural')}
              styles={styles}
            />
            <Stat value={stats.kg} label={weightUnit} styles={styles} />
          </View>
        )}

        {firstGroup ? (
          <View style={styles.exerciseSection}>
            <View style={styles.exerciseHeader}>
              <View style={styles.exerciseTitleRow}>
                <View style={styles.categoryBadge}>
                  <Image
                    source={exerciseIcon(firstGroup.exerciseName, firstGroup.category)}
                    style={styles.categoryIcon}
                    resizeMode="contain"
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                </View>
                <Text style={[styles.setLine, styles.setLineExercise]}>{firstGroup.exercise}</Text>
                {(prExerciseIds?.has(aliases?.[firstGroup.exercise_id] ?? firstGroup.exercise_id) ?? false) && (
                  <View style={styles.prBadge}>
                    <Text style={styles.prBadgeText}>{t('prBadge')}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.exerciseCount}>
                {t('setCountLabel', {
                  count: firstGroup.sets.length,
                  unit: firstGroup.sets.length === 1 ? t('setSingular') : t('setPlural'),
                })}
              </Text>
            </View>
            {firstGroup.sets.slice(0, MAX_VISIBLE_SETS).map((set) => (
              <View key={set.setNumber} style={styles.cardSetRow}>
                <Text style={styles.setRowLabel}>{t('setLabel', { n: set.setNumber })}</Text>
                <Text style={styles.setRowValue}>{set.value}</Text>
              </View>
            ))}
          </View>
        ) : (
          card.voice_notes.length > 0 && (
            <View style={styles.voiceBox}>
              <Text style={styles.voiceText}>🎙 {card.voice_notes[0].text}</Text>
            </View>
          )
        )}

        {hintParts.length > 0 && <Text style={styles.cardPreviewHint}>{hintParts.join(' · ')}</Text>}
      </Pressable>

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

      {showFooterBar && (
        <>
          <View style={styles.footerActionBar}>
            <View style={[styles.reactionRow, { flex: 1 }]}>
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

            <Pressable
              style={styles.commentButton}
              onPress={() => openDetail(true)}
              accessibilityRole="button"
              accessibilityLabel={`Comments (${comments.length})`}
            >
              <Text style={styles.commentButtonText}>{comments.length > 0 ? `💬 ${comments.length}` : '💬'}</Text>
            </Pressable>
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

      {detailState.visible && (
        <WorkoutDetailModal
          {...props}
          visible={detailState.visible}
          focusComment={detailState.focusComment}
          onClose={() => setDetailState({ visible: false, focusComment: false })}
        />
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
