import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import {
  type CommunityState,
  computeMutualFriends,
  createGymGroup,
  deleteGymGroup,
  type GroupSession,
  groupNameForSession,
  isFollowing,
  nextUpcomingSessionForGroup,
  type RsvpStatus,
  scheduleGroupSession,
  setSessionRsvp,
  splitSessionsByTime,
  summarizeSessionRsvps,
  toggleFollow,
} from '@/domain/community';
import { getSessionDatePresets, SESSION_TIME_PRESETS, type SessionDatePresetKey } from '@/domain/session-presets';
import { Avatar } from '@/ui/Avatar';
import { useI18n } from '@/ui/i18n';
import { Segmented } from '@/ui/Segmented';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

type TabKey = 'people' | 'groups' | 'sessions';

export function CommunityModal(props: {
  visible: boolean;
  memberHandles: string[];
  viewerHandle: string;
  viewerId?: string | null;
  memberDisplayMap?: Record<string, string>;
  state: CommunityState;
  now?: Date;
  onChange: (next: CommunityState) => void;
  onToggleFollow?: (handle: string) => void;
  onCreateGroup?: (input: { name: string; memberIds: string[] }) => Promise<boolean> | boolean;
  onDeleteGroup?: (groupId: string) => Promise<void> | void;
  onScheduleSession?: (input: {
    groupId: string;
    title: string;
    date: string;
    time: string;
    location?: string;
  }) => Promise<boolean> | boolean;
  onRsvpSession?: (sessionId: string, status: RsvpStatus) => Promise<void> | void;
  onClose: () => void;
}) {
  const {
    visible,
    memberHandles,
    viewerHandle,
    viewerId,
    memberDisplayMap,
    state,
    now,
    onChange,
    onToggleFollow,
    onCreateGroup,
    onDeleteGroup,
    onScheduleSession,
    onRsvpSession,
    onClose,
  } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t, locale } = useI18n();
  const tabOptions: { value: TabKey; label: string }[] = [
    { value: 'people', label: t('friendsTabPeople') },
    { value: 'groups', label: t('friendsTabGroups') },
    { value: 'sessions', label: t('friendsTabSessions') },
  ];
  const [tab, setTab] = useState<TabKey>('people');
  const [groupName, setGroupName] = useState('');
  const [selectedMutuals, setSelectedMutuals] = useState<string[]>([]);
  const [friendsDropdownOpen, setFriendsDropdownOpen] = useState(false);
  const [pastExpanded, setPastExpanded] = useState(false);
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionDate, setSessionDate] = useState('');
  const [sessionTime, setSessionTime] = useState('');
  const [sessionLocation, setSessionLocation] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState('');

  const currentNow = now ?? new Date();
  const datePresets = getSessionDatePresets(currentNow, locale);
  const { upcoming: upcomingSessions, past: pastSessions } = splitSessionsByTime(state.sessions, currentNow);
  const effectiveGroupId = state.groups.some((g) => g.id === selectedGroupId)
    ? selectedGroupId
    : (state.groups[0]?.id ?? '');
  const mutuals = computeMutualFriends(state.followingIds, state.followerIds);
  const mutualSet = new Set(mutuals);
  const friendsSummary =
    selectedMutuals.length === 0
      ? t('selectFriendsPlaceholder')
      : t('selectedFriendsCount', { count: selectedMutuals.length, names: selectedMutuals.join(', ') });

  const inputStyle = {
    backgroundColor: theme.field,
    color: theme.text,
    borderColor: theme.inputBorder,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  };

  function datePresetLabel(key: SessionDatePresetKey): string {
    if (key === 'today') return t('friendsDatePresetToday');
    if (key === 'tomorrow') return t('friendsDatePresetTomorrow');
    if (key === 'thisSat') return t('friendsDatePresetThisSat');
    return t('friendsDatePresetThisSun');
  }

  function rsvpLabel(status?: RsvpStatus): string {
    if (status === 'going') return t('clubsRsvpGoing');
    if (status === 'maybe') return t('clubsRsvpMaybe');
    if (status === 'declined') return t('clubsRsvpDeclined');
    return t('friendsRsvpNone');
  }

  function renderSessionCard(s: GroupSession, isPast: boolean) {
    const myRsvp = viewerId && s.rsvpsByUserId ? s.rsvpsByUserId[viewerId] : s.rsvps[viewerHandle];
    const groupNameLabel = groupNameForSession(s, state.groups);
    const rsvpSummary = summarizeSessionRsvps(s, state.groups, viewerHandle, {
      viewerId,
      memberDisplayMap: { ...(state.memberDisplayMap ?? {}), ...(memberDisplayMap ?? {}) },
    });
    const summaryBuckets: { label: string; names: string[] }[] = [
      { label: t('clubsRsvpGoing'), names: rsvpSummary.going },
      { label: t('clubsRsvpMaybe'), names: rsvpSummary.maybe },
      { label: t('clubsRsvpDeclined'), names: rsvpSummary.declined },
      { label: t('friendsRsvpPending'), names: rsvpSummary.pending },
    ].filter((bucket) => bucket.names.length > 0);
    return (
      <View
        key={s.id}
        style={[
          styles.notifRow,
          { flexDirection: 'column', alignItems: 'stretch', gap: 6 },
          isPast && styles.sessionCardPast,
        ]}
      >
        <View style={styles.sessionCardHeader}>
          <Text style={[styles.notifMessage, { flex: 1 }]} numberOfLines={2}>
            {s.title}
          </Text>
          <View style={[styles.sessionStatusBadge, isPast ? styles.sessionStatusPast : styles.sessionStatusUpcoming]}>
            <Text style={[styles.sessionStatusText, { color: isPast ? theme.muted : theme.accent }]}>
              {isPast ? t('friendsStatusPast') : t('friendsStatusUpcoming')}
            </Text>
          </View>
        </View>
        <View style={styles.sessionMetaRow}>
          {groupNameLabel ? (
            <View style={styles.sessionGroupBadge}>
              <Text style={styles.sessionGroupBadgeText}>{groupNameLabel}</Text>
            </View>
          ) : null}
          <Text style={styles.notifMeta}>
            {s.date} {s.time}
            {s.location ? ` · ${s.location}` : ''}
          </Text>
        </View>
        {isPast ? (
          <View style={styles.sessionMetaRow}>
            <View style={[styles.sessionStatusBadge, styles.sessionStatusPast]}>
              <Text style={[styles.sessionStatusText, { color: theme.muted }]}>{rsvpLabel(myRsvp)}</Text>
            </View>
          </View>
        ) : (
          <View style={styles.chips}>
            {(['going', 'maybe', 'declined'] as RsvpStatus[]).map((status) => (
              <Pressable
                key={status}
                accessibilityRole="button"
                style={[styles.chip, myRsvp === status && styles.chipSelected]}
                onPress={() => {
                  if (onRsvpSession) void onRsvpSession(s.id, status);
                  else onChange(setSessionRsvp(state, s.id, viewerHandle, status));
                }}
              >
                <Text style={[styles.chipText, myRsvp === status && styles.chipTextSelected]}>{rsvpLabel(status)}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {summaryBuckets.length > 0 && (
          <View style={styles.sessionRsvpSummary}>
            {summaryBuckets.map((bucket) => (
              <Text key={bucket.label} style={styles.sessionRsvpSummaryText}>
                {t('friendsRsvpSummaryRow', {
                  label: bucket.label,
                  count: bucket.names.length,
                  names: bucket.names.join(', '),
                })}
              </Text>
            ))}
          </View>
        )}
      </View>
    );
  }

  async function handleCreateGroup() {
    if (creatingGroup) return;
    setFeedback(null);
    const res = createGymGroup(state, groupName, selectedMutuals);
    if (!res.ok) {
      setFeedback(res.error);
      return;
    }
    if (onCreateGroup) {
      setCreatingGroup(true);
      try {
        const ok = await onCreateGroup({ name: res.group.name, memberIds: res.group.memberIds });
        if (!ok) {
          setFeedback('Could not create group.');
          return;
        }
      } finally {
        setCreatingGroup(false);
      }
    } else {
      onChange(res.state);
    }
    setGroupName('');
    setSelectedMutuals([]);
    setFriendsDropdownOpen(false);
    setFeedback(t('friendsGroupCreated', { name: res.group.name }));
  }

  async function handleDeleteGroup(groupId: string) {
    setFeedback(null);
    if (onDeleteGroup) {
      await onDeleteGroup(groupId);
    } else {
      onChange(deleteGymGroup(state, groupId));
    }
  }

  async function handleScheduleSession() {
    setFeedback(null);
    const groupId = effectiveGroupId;
    if (!groupId) {
      setFeedback(t('friendsCreateGroupFirst'));
      return;
    }
    const res = scheduleGroupSession(
      state,
      { groupId, title: sessionTitle, date: sessionDate, time: sessionTime, location: sessionLocation },
      viewerHandle,
    );
    if (!res.ok) {
      setFeedback(res.error);
      return;
    }
    if (onScheduleSession) {
      const ok = await onScheduleSession({
        groupId,
        title: res.session.title,
        date: res.session.date,
        time: res.session.time,
        location: res.session.location,
      });
      if (!ok) {
        setFeedback('Could not schedule session.');
        return;
      }
    } else {
      onChange(res.state);
    }
    setSessionTitle('');
    setSessionDate('');
    setSessionTime('');
    setSessionLocation('');
    setFeedback(t('friendsSessionScheduled', { title: res.session.title }));
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{t('activityFriends')}</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('close')}</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <Segmented<TabKey> options={tabOptions} value={tab} onChange={setTab} />
            {feedback ? <Text style={styles.notifMeta}>{feedback}</Text> : null}

            {tab === 'people' && (
              <View style={styles.notifSection}>
                {memberHandles.length === 0 ? (
                  <Text style={styles.notifMeta}>{t('friendsNoMembers')}</Text>
                ) : (
                  memberHandles.map((handle) => {
                    const following = isFollowing(state, handle);
                    const isMutual = mutualSet.has(handle);
                    return (
                      <View key={handle} style={styles.notifRow}>
                        <Avatar name={handle} size={36} />
                        <View style={styles.notifBody}>
                          <Text style={styles.notifMessage}>{handle}</Text>
                          {isMutual && (
                            <Text style={[styles.notifMeta, { color: theme.accent }]}>{t('mutualFriend')}</Text>
                          )}
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          style={[styles.chip, following && styles.chipSelected]}
                          onPress={() => {
                            if (onToggleFollow) onToggleFollow(handle);
                            else onChange(toggleFollow(state, handle));
                          }}
                        >
                          <Text style={[styles.chipText, following && styles.chipTextSelected]}>
                            {following ? t('following') : t('follow')}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })
                )}
              </View>
            )}

            {tab === 'groups' && (
              <View style={{ gap: 12 }}>
                <View style={styles.notifSection}>
                  <Text style={styles.notifSectionTitle}>{t('friendsYourGroups', { count: state.groups.length })}</Text>
                  {state.groups.length === 0 ? (
                    <Text style={styles.notifMeta}>{t('friendsNoGroups')}</Text>
                  ) : (
                    state.groups.map((g) => {
                      const nextSession = nextUpcomingSessionForGroup(state.sessions, g.id, currentNow);
                      return (
                        <View key={g.id} style={styles.notifRow}>
                          <View style={styles.notifBody}>
                            <Text style={styles.notifMessage}>{g.name}</Text>
                            <Text style={styles.notifMeta}>{g.memberIds.join(', ')}</Text>
                            {nextSession ? (
                              <Text style={styles.sessionPreviewText} numberOfLines={1}>
                                {t('friendsNextSessionPreview', {
                                  title: nextSession.title,
                                  date: nextSession.date,
                                  time: nextSession.time,
                                })}
                              </Text>
                            ) : (
                              <Text style={styles.notifMeta}>{t('friendsNoUpcomingSession')}</Text>
                            )}
                          </View>
                          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={t('friendsQuickSchedule')}
                              style={styles.quickScheduleButton}
                              onPress={() => {
                                setSelectedGroupId(g.id);
                                setTab('sessions');
                              }}
                            >
                              <Text style={styles.quickScheduleButtonText}>{t('friendsQuickSchedule')}</Text>
                            </Pressable>
                            {g.createdByIsYou !== false && (
                              <Pressable
                                accessibilityRole="button"
                                style={styles.chip}
                                onPress={() => void handleDeleteGroup(g.id)}
                              >
                                <Text style={styles.chipText}>{t('delete')}</Text>
                              </Pressable>
                            )}
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={styles.notifSectionTitle}>{t('friendsCreateGroupTitle')}</Text>
                  {mutuals.length === 0 ? (
                    <Text style={styles.notifMeta}>{t('friendsMutualRequiredHint')}</Text>
                  ) : (
                    <>
                      <TextInput
                        style={inputStyle}
                        value={groupName}
                        onChangeText={setGroupName}
                        placeholder={t('friendsGroupNamePlaceholder')}
                        placeholderTextColor={theme.placeholder}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: friendsDropdownOpen }}
                        style={styles.dropdownTrigger}
                        onPress={() => setFriendsDropdownOpen((open) => !open)}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.dropdownTriggerText,
                            selectedMutuals.length > 0 && styles.dropdownTriggerTextSelected,
                          ]}
                        >
                          {friendsSummary}
                        </Text>
                        <Text style={styles.dropdownChevron}>{friendsDropdownOpen ? '▴' : '▾'}</Text>
                      </Pressable>
                      {friendsDropdownOpen && (
                        <View style={styles.dropdownCheckboxMenu}>
                          {mutuals.map((m, idx) => {
                            const checked = selectedMutuals.includes(m);
                            return (
                              <Pressable
                                key={m}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked }}
                                style={[
                                  styles.dropdownCheckboxRow,
                                  idx === 0 && styles.dropdownCheckboxRowFirst,
                                  checked && styles.dropdownCheckboxRowSelected,
                                ]}
                                onPress={() =>
                                  setSelectedMutuals((prev) => (checked ? prev.filter((x) => x !== m) : [...prev, m]))
                                }
                              >
                                <View style={[styles.checkboxBox, checked && styles.checkboxBoxChecked]}>
                                  {checked ? <Text style={styles.checkboxCheckmark}>✓</Text> : null}
                                </View>
                                <Text
                                  style={[
                                    styles.dropdownCheckboxLabel,
                                    checked && styles.dropdownCheckboxLabelSelected,
                                  ]}
                                >
                                  {m}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        disabled={creatingGroup}
                        style={[styles.softButton, { alignSelf: 'flex-start', opacity: creatingGroup ? 0.6 : 1 }]}
                        onPress={() => void handleCreateGroup()}
                      >
                        <Text style={styles.softButtonText}>{t('friendsCreateGroupButton')}</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </View>
            )}

            {tab === 'sessions' && (
              <View style={{ gap: 12 }}>
                <View style={styles.notifSection}>
                  <Text style={styles.notifSectionTitle}>
                    {t('friendsUpcomingSessions', { count: upcomingSessions.length })}
                  </Text>
                  {upcomingSessions.length === 0 ? (
                    <Text style={styles.notifMeta}>{t('friendsNoUpcomingSessions')}</Text>
                  ) : (
                    upcomingSessions.map((s) => renderSessionCard(s, false))
                  )}
                </View>

                {pastSessions.length > 0 && (
                  <View style={styles.notifSection}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: pastExpanded }}
                      style={styles.sessionPastToggle}
                      onPress={() => setPastExpanded((open) => !open)}
                    >
                      <Text style={styles.notifSectionTitle}>
                        {t('friendsPastSessions', { count: pastSessions.length })}
                      </Text>
                      <Text style={styles.dropdownChevron}>{pastExpanded ? '▴' : '▾'}</Text>
                    </Pressable>
                    {pastExpanded && pastSessions.map((s) => renderSessionCard(s, true))}
                  </View>
                )}

                {state.groups.length > 0 && (
                  <View style={{ gap: 8 }}>
                    <Text style={styles.notifSectionTitle}>{t('friendsScheduleSessionTitle')}</Text>
                    <View style={{ gap: 4 }}>
                      <Text style={styles.notifMeta}>{t('friendsSelectGroupLabel')}</Text>
                      <View style={styles.chips}>
                        {state.groups.map((g) => {
                          const selected = effectiveGroupId === g.id;
                          return (
                            <Pressable
                              key={g.id}
                              accessibilityRole="button"
                              style={[styles.chip, selected && styles.chipSelected]}
                              onPress={() => setSelectedGroupId(g.id)}
                            >
                              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{g.name}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                    <TextInput
                      style={inputStyle}
                      value={sessionTitle}
                      onChangeText={setSessionTitle}
                      placeholder={t('friendsSessionTitlePlaceholder')}
                      placeholderTextColor={theme.placeholder}
                    />
                    <View style={styles.presetSection}>
                      <Text style={styles.notifMeta}>{t('friendsQuickDateLabel')}</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {datePresets.map((preset) => {
                          const selected = sessionDate === preset.date;
                          return (
                            <Pressable
                              key={preset.key}
                              accessibilityRole="button"
                              accessibilityState={{ selected }}
                              style={[styles.presetChip, selected && styles.presetChipSelected]}
                              onPress={() => setSessionDate(preset.date)}
                            >
                              <Text style={[styles.presetChipText, selected && styles.presetChipTextSelected]}>
                                {`${datePresetLabel(preset.key)} (${preset.shortDate})`}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                      <TextInput
                        style={inputStyle}
                        value={sessionDate}
                        onChangeText={setSessionDate}
                        placeholder={t('clubsEventDatePlaceholder')}
                        placeholderTextColor={theme.placeholder}
                      />
                    </View>
                    <View style={styles.presetSection}>
                      <Text style={styles.notifMeta}>{t('friendsQuickTimeLabel')}</Text>
                      <View style={styles.presetRow}>
                        {SESSION_TIME_PRESETS.map((time) => {
                          const selected = sessionTime === time;
                          return (
                            <Pressable
                              key={time}
                              accessibilityRole="button"
                              accessibilityState={{ selected }}
                              style={[styles.presetChip, selected && styles.presetChipSelected]}
                              onPress={() => setSessionTime(time)}
                            >
                              <Text style={[styles.presetChipText, selected && styles.presetChipTextSelected]}>
                                {time}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      <TextInput
                        style={inputStyle}
                        value={sessionTime}
                        onChangeText={setSessionTime}
                        placeholder={t('clubsEventTimePlaceholder')}
                        placeholderTextColor={theme.placeholder}
                      />
                    </View>
                    <TextInput
                      style={inputStyle}
                      value={sessionLocation}
                      onChangeText={setSessionLocation}
                      placeholder={t('clubsEventLocationPlaceholder')}
                      placeholderTextColor={theme.placeholder}
                    />
                    <Pressable style={[styles.softButton, { alignSelf: 'flex-start' }]} onPress={handleScheduleSession}>
                      <Text style={styles.softButtonText}>{t('friendsScheduleButton')}</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
