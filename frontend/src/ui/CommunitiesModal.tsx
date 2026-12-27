import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import {
  type CommunitiesState,
  type CommunityEventRsvp,
  type CommunityVisibility,
  canJoinCommunityEvent,
  createCommunity,
  createCommunityEvent,
  joinCommunity,
  leaveCommunity,
  rsvpCommunityEvent,
} from '@/domain/communities';
import { Segmented } from '@/ui/Segmented';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

type TabKey = 'communities' | 'events';

const TAB_OPTIONS: { value: TabKey; label: string }[] = [
  { value: 'communities', label: 'Communities' },
  { value: 'events', label: 'Events' },
];

const VISIBILITY_OPTIONS: { value: CommunityVisibility; label: string }[] = [
  { value: 'public', label: 'Public' },
  { value: 'closed', label: 'Closed' },
];

export function CommunitiesModal(props: {
  visible: boolean;
  viewerHandle: string;
  state: CommunitiesState;
  onChange: (next: CommunitiesState) => void;
  onClose: () => void;
}) {
  const { visible, viewerHandle, state, onChange, onClose } = props;
  const styles = useStyles();
  const theme = useTheme();
  const [tab, setTab] = useState<TabKey>('communities');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventVisibility, setEventVisibility] = useState<CommunityVisibility>('public');
  const [feedback, setFeedback] = useState<string | null>(null);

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

  function handleCreateCommunity() {
    setFeedback(null);
    const res = createCommunity(state, { name, description, hostId: viewerHandle });
    if (!res.ok) {
      setFeedback(res.error);
      return;
    }
    onChange(res.state);
    setName('');
    setDescription('');
    setFeedback(`Created "${res.community.name}".`);
  }

  function handleCreateEvent() {
    setFeedback(null);
    const communityId = state.communities[0]?.id;
    if (!communityId) {
      setFeedback('Create a community first.');
      return;
    }
    const res = createCommunityEvent(state, {
      communityId,
      title: eventTitle,
      date: eventDate,
      time: eventTime,
      location: eventLocation,
      visibility: eventVisibility,
      hostId: viewerHandle,
    });
    if (!res.ok) {
      setFeedback(res.error);
      return;
    }
    onChange(res.state);
    setEventTitle('');
    setEventDate('');
    setEventTime('');
    setEventLocation('');
    setFeedback(`Posted "${res.event.title}".`);
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel="Close communities" style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>Communities</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>Close</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <Segmented<TabKey> options={TAB_OPTIONS} value={tab} onChange={setTab} />
            {feedback ? <Text style={styles.notifMeta}>{feedback}</Text> : null}

            {tab === 'communities' && (
              <View style={{ gap: 12 }}>
                <View style={styles.notifSection}>
                  <Text style={styles.notifSectionTitle}>Communities ({state.communities.length})</Text>
                  {state.communities.length === 0 ? (
                    <Text style={styles.notifMeta}>No communities yet.</Text>
                  ) : (
                    state.communities.map((c) => {
                      const isMember = c.memberIds.includes(viewerHandle);
                      const isHost = c.hostId === viewerHandle;
                      return (
                        <View key={c.id} style={styles.notifRow}>
                          <View style={styles.notifBody}>
                            <Text style={styles.notifMessage}>{c.name}</Text>
                            <Text style={styles.notifMeta}>
                              {c.memberIds.length} {c.memberIds.length === 1 ? 'member' : 'members'}
                              {c.description ? ` · ${c.description}` : ''}
                            </Text>
                          </View>
                          {!isHost && (
                            <Pressable
                              accessibilityRole="button"
                              style={[styles.chip, isMember && styles.chipSelected]}
                              onPress={() =>
                                onChange(
                                  isMember
                                    ? leaveCommunity(state, c.id, viewerHandle)
                                    : joinCommunity(state, c.id, viewerHandle),
                                )
                              }
                            >
                              <Text style={[styles.chipText, isMember && styles.chipTextSelected]}>
                                {isMember ? 'Leave' : 'Join'}
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      );
                    })
                  )}
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={styles.notifSectionTitle}>Create community (open — no mutual friends required)</Text>
                  <TextInput
                    style={inputStyle}
                    value={name}
                    onChangeText={setName}
                    placeholder="Community name"
                    placeholderTextColor={theme.placeholder}
                  />
                  <TextInput
                    style={inputStyle}
                    value={description}
                    onChangeText={setDescription}
                    placeholder="Short description (optional)"
                    placeholderTextColor={theme.placeholder}
                  />
                  <Pressable style={[styles.softButton, { alignSelf: 'flex-start' }]} onPress={handleCreateCommunity}>
                    <Text style={styles.softButtonText}>Create</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {tab === 'events' && (
              <View style={{ gap: 12 }}>
                <View style={styles.notifSection}>
                  <Text style={styles.notifSectionTitle}>Events ({state.events.length})</Text>
                  {state.events.length === 0 ? (
                    <Text style={styles.notifMeta}>No events posted yet.</Text>
                  ) : (
                    state.events.map((e) => {
                      const canJoin = canJoinCommunityEvent(e, viewerHandle);
                      const myRsvp = e.rsvps[viewerHandle];
                      return (
                        <View
                          key={e.id}
                          style={[styles.notifRow, { flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Text style={styles.notifMessage}>{e.title}</Text>
                            <Text style={[styles.notifMeta, e.visibility === 'public' && { color: theme.accent }]}>
                              {e.visibility === 'public' ? 'Public' : 'Closed'}
                            </Text>
                          </View>
                          <Text style={styles.notifMeta}>
                            {e.date} {e.time}
                            {e.location ? ` · ${e.location}` : ''}
                          </Text>
                          {canJoin ? (
                            <View style={styles.chips}>
                              {(['going', 'maybe', 'declined'] as CommunityEventRsvp[]).map((status) => (
                                <Pressable
                                  key={status}
                                  style={[styles.chip, myRsvp === status && styles.chipSelected]}
                                  onPress={() => {
                                    const res = rsvpCommunityEvent(state, e.id, viewerHandle, status);
                                    if (res.ok) onChange(res.state);
                                    else setFeedback(res.error);
                                  }}
                                >
                                  <Text style={[styles.chipText, myRsvp === status && styles.chipTextSelected]}>
                                    {status === 'going' ? 'Going' : status === 'maybe' ? 'Maybe' : 'Declined'}
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          ) : (
                            <Text style={styles.notifMeta}>Closed event — invite only.</Text>
                          )}
                        </View>
                      );
                    })
                  )}
                </View>

                {state.communities.length > 0 && (
                  <View style={{ gap: 8 }}>
                    <Text style={styles.notifSectionTitle}>Post event</Text>
                    <Segmented<CommunityVisibility>
                      options={VISIBILITY_OPTIONS}
                      value={eventVisibility}
                      onChange={setEventVisibility}
                    />
                    <TextInput
                      style={inputStyle}
                      value={eventTitle}
                      onChangeText={setEventTitle}
                      placeholder="Event title"
                      placeholderTextColor={theme.placeholder}
                    />
                    <TextInput
                      style={inputStyle}
                      value={eventDate}
                      onChangeText={setEventDate}
                      placeholder="Date (YYYY-MM-DD)"
                      placeholderTextColor={theme.placeholder}
                    />
                    <TextInput
                      style={inputStyle}
                      value={eventTime}
                      onChangeText={setEventTime}
                      placeholder="Time (HH:mm)"
                      placeholderTextColor={theme.placeholder}
                    />
                    <TextInput
                      style={inputStyle}
                      value={eventLocation}
                      onChangeText={setEventLocation}
                      placeholder="Location (optional)"
                      placeholderTextColor={theme.placeholder}
                    />
                    <Pressable style={[styles.softButton, { alignSelf: 'flex-start' }]} onPress={handleCreateEvent}>
                      <Text style={styles.softButtonText}>Post event</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}

            <Text style={styles.notifMeta}>
              Communities & events are separate from mutual-only Gym Groups (issue 102). Phase 2 syncs to Google Sheets
              when online with graceful offline fallback.
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
