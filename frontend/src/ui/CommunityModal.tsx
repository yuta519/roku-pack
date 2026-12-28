import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import {
  type CommunityState,
  computeMutualFriends,
  createGymGroup,
  deleteGymGroup,
  isFollowing,
  type RsvpStatus,
  scheduleGroupSession,
  setSessionRsvp,
  toggleFollow,
} from '@/domain/community';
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
  state: CommunityState;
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
    state,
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
  const { t } = useI18n();
  const tabOptions: { value: TabKey; label: string }[] = [
    { value: 'people', label: t('friendsTabPeople') },
    { value: 'groups', label: t('friendsTabGroups') },
    { value: 'sessions', label: t('friendsTabSessions') },
  ];
  const [tab, setTab] = useState<TabKey>('people');
  const [groupName, setGroupName] = useState('');
  const [selectedMutuals, setSelectedMutuals] = useState<string[]>([]);
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionDate, setSessionDate] = useState('');
  const [sessionTime, setSessionTime] = useState('');
  const [sessionLocation, setSessionLocation] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [creatingGroup, setCreatingGroup] = useState(false);

  const mutuals = computeMutualFriends(state.followingIds, state.followerIds);
  const mutualSet = new Set(mutuals);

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
    setFeedback(`Created group "${res.group.name}".`);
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
    const groupId = state.groups[0]?.id;
    if (!groupId) {
      setFeedback('Create a group first.');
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
    setFeedback(`Scheduled "${res.session.title}".`);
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
                  <Text style={styles.notifMeta}>No other members in the loaded Activity feed yet.</Text>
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
                  <Text style={styles.notifSectionTitle}>Your groups ({state.groups.length})</Text>
                  {state.groups.length === 0 ? (
                    <Text style={styles.notifMeta}>No groups yet.</Text>
                  ) : (
                    state.groups.map((g) => (
                      <View key={g.id} style={styles.notifRow}>
                        <View style={styles.notifBody}>
                          <Text style={styles.notifMessage}>{g.name}</Text>
                          <Text style={styles.notifMeta}>{g.memberIds.join(', ')}</Text>
                        </View>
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
                    ))
                  )}
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={styles.notifSectionTitle}>Create group (mutual friends only)</Text>
                  {mutuals.length === 0 ? (
                    <Text style={styles.notifMeta}>
                      Follow each other to become mutual friends before creating a group.
                    </Text>
                  ) : (
                    <>
                      <TextInput
                        style={inputStyle}
                        value={groupName}
                        onChangeText={setGroupName}
                        placeholder="Group name"
                        placeholderTextColor={theme.placeholder}
                      />
                      <View style={styles.chips}>
                        {mutuals.map((m) => {
                          const picked = selectedMutuals.includes(m);
                          return (
                            <Pressable
                              key={m}
                              style={[styles.chip, picked && styles.chipSelected]}
                              onPress={() =>
                                setSelectedMutuals((prev) => (picked ? prev.filter((x) => x !== m) : [...prev, m]))
                              }
                            >
                              <Text style={[styles.chipText, picked && styles.chipTextSelected]}>{m}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        disabled={creatingGroup}
                        style={[styles.softButton, { alignSelf: 'flex-start', opacity: creatingGroup ? 0.6 : 1 }]}
                        onPress={() => void handleCreateGroup()}
                      >
                        <Text style={styles.softButtonText}>Create group</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </View>
            )}

            {tab === 'sessions' && (
              <View style={{ gap: 12 }}>
                <View style={styles.notifSection}>
                  <Text style={styles.notifSectionTitle}>Upcoming sessions ({state.sessions.length})</Text>
                  {state.sessions.length === 0 ? (
                    <Text style={styles.notifMeta}>No scheduled sessions yet.</Text>
                  ) : (
                    state.sessions.map((s) => {
                      const myRsvp = s.rsvps[viewerHandle];
                      return (
                        <View
                          key={s.id}
                          style={[styles.notifRow, { flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}
                        >
                          <Text style={styles.notifMessage}>{s.title}</Text>
                          <Text style={styles.notifMeta}>
                            {s.date} {s.time}
                            {s.location ? ` · ${s.location}` : ''}
                          </Text>
                          <View style={styles.chips}>
                            {(['going', 'maybe', 'declined'] as RsvpStatus[]).map((status) => (
                              <Pressable
                                key={status}
                                style={[styles.chip, myRsvp === status && styles.chipSelected]}
                                onPress={() => {
                                  if (onRsvpSession) void onRsvpSession(s.id, status);
                                  else onChange(setSessionRsvp(state, s.id, viewerHandle, status));
                                }}
                              >
                                <Text style={[styles.chipText, myRsvp === status && styles.chipTextSelected]}>
                                  {status === 'going' ? 'Going' : status === 'maybe' ? 'Maybe' : 'Declined'}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>

                {state.groups.length > 0 && (
                  <View style={{ gap: 8 }}>
                    <Text style={styles.notifSectionTitle}>Schedule session</Text>
                    <TextInput
                      style={inputStyle}
                      value={sessionTitle}
                      onChangeText={setSessionTitle}
                      placeholder="Session title"
                      placeholderTextColor={theme.placeholder}
                    />
                    <TextInput
                      style={inputStyle}
                      value={sessionDate}
                      onChangeText={setSessionDate}
                      placeholder="Date (YYYY-MM-DD)"
                      placeholderTextColor={theme.placeholder}
                    />
                    <TextInput
                      style={inputStyle}
                      value={sessionTime}
                      onChangeText={setSessionTime}
                      placeholder="Time (HH:mm)"
                      placeholderTextColor={theme.placeholder}
                    />
                    <TextInput
                      style={inputStyle}
                      value={sessionLocation}
                      onChangeText={setSessionLocation}
                      placeholder="Location (optional)"
                      placeholderTextColor={theme.placeholder}
                    />
                    <Pressable style={[styles.softButton, { alignSelf: 'flex-start' }]} onPress={handleScheduleSession}>
                      <Text style={styles.softButtonText}>Schedule</Text>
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
