import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import {
  type CommunitiesState,
  type CommunityEventRsvp,
  type CommunityVisibility,
  canCreateCommunityEvent,
  canJoinCommunityEvent,
  createCommunity,
  createCommunityEvent,
  deleteCommunity,
  joinCommunity,
  leaveCommunity,
  rsvpCommunityEvent,
  setCommunityOperator,
} from '@/domain/communities';
import { useI18n } from '@/ui/i18n';
import { Segmented } from '@/ui/Segmented';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

type TabKey = 'communities' | 'events';

export function CommunitiesModal(props: {
  visible: boolean;
  viewerHandle: string;
  memberDisplayMap?: Record<string, string>;
  state: CommunitiesState;
  onChange: (next: CommunitiesState) => void;
  onCreateCommunity?: (input: { name: string; description: string }) => Promise<boolean>;
  onToggleCommunityMembership?: (communityId: string, isMember: boolean) => Promise<boolean>;
  onDeleteCommunity?: (communityId: string) => Promise<void> | void;
  onSetCommunityOperator?: (communityId: string, memberId: string, isOperator: boolean) => Promise<boolean>;
  onCreateCommunityEvent?: (input: {
    communityId: string;
    title: string;
    date: string;
    time: string;
    location: string;
    visibility: CommunityVisibility;
  }) => Promise<boolean>;
  onRsvpCommunityEvent?: (eventId: string, status: CommunityEventRsvp) => Promise<boolean>;
  onClose: () => void;
}) {
  const {
    visible,
    viewerHandle,
    memberDisplayMap,
    state,
    onChange,
    onCreateCommunity,
    onToggleCommunityMembership,
    onDeleteCommunity,
    onSetCommunityOperator,
    onCreateCommunityEvent,
    onRsvpCommunityEvent,
    onClose,
  } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  const [tab, setTab] = useState<TabKey>('communities');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string>('');
  const [clubDropdownOpen, setClubDropdownOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventVisibility, setEventVisibility] = useState<CommunityVisibility>('public');
  const [feedback, setFeedback] = useState<string | null>(null);

  const manageableCommunities = state.communities.filter((c) => canCreateCommunityEvent(c, viewerHandle));
  const selectedClub = manageableCommunities.find((c) => c.id === selectedCommunityId) ?? manageableCommunities[0];

  useEffect(() => {
    if (manageableCommunities.length === 0) {
      if (selectedCommunityId) setSelectedCommunityId('');
      setClubDropdownOpen(false);
      return;
    }
    if (!manageableCommunities.some((c) => c.id === selectedCommunityId)) {
      setSelectedCommunityId(manageableCommunities[0].id);
    }
  }, [manageableCommunities, selectedCommunityId]);

  const tabOptions: { value: TabKey; label: string }[] = [
    { value: 'communities', label: t('clubsTabClubs') },
    { value: 'events', label: t('clubsTabEvents') },
  ];

  const visibilityOptions: { value: CommunityVisibility; label: string }[] = [
    { value: 'public', label: t('clubsPublic') },
    { value: 'closed', label: t('clubsClosed') },
  ];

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

  async function handleCreateCommunity() {
    if (creating) return;
    setFeedback(null);
    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    const res = createCommunity(state, { name: trimmedName, description: trimmedDesc, hostId: viewerHandle });
    if (!res.ok) {
      setFeedback(res.error);
      return;
    }
    setCreating(true);
    try {
      if (onCreateCommunity) {
        const ok = await onCreateCommunity({ name: trimmedName, description: trimmedDesc });
        if (!ok) {
          setFeedback(t('clubsSaveError'));
          return;
        }
      } else {
        onChange(res.state);
      }
      setName('');
      setDescription('');
      setFeedback(t('clubsCreated', { name: res.community.name }));
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(communityId: string) {
    setFeedback(null);
    if (onDeleteCommunity) {
      await onDeleteCommunity(communityId);
      return;
    }
    onChange(deleteCommunity(state, communityId, viewerHandle));
  }

  async function handleToggleMembership(communityId: string, isMember: boolean) {
    setFeedback(null);
    if (onToggleCommunityMembership) {
      const ok = await onToggleCommunityMembership(communityId, isMember);
      if (!ok) setFeedback(t('clubsSaveError'));
      return;
    }
    onChange(
      isMember ? leaveCommunity(state, communityId, viewerHandle) : joinCommunity(state, communityId, viewerHandle),
    );
  }

  async function handleToggleOperator(communityId: string, memberId: string, isOperator: boolean) {
    setFeedback(null);
    if (onSetCommunityOperator) {
      const ok = await onSetCommunityOperator(communityId, memberId, isOperator);
      if (!ok) setFeedback(t('clubsSaveError'));
      return;
    }
    onChange(setCommunityOperator(state, communityId, memberId, isOperator, viewerHandle));
  }

  async function handleCreateEvent() {
    setFeedback(null);
    const communityId = selectedClub?.id;
    if (!communityId) {
      setFeedback(t('clubsEventPermissionHint'));
      return;
    }
    const payload = {
      communityId,
      title: eventTitle.trim(),
      date: eventDate.trim(),
      time: eventTime.trim(),
      location: eventLocation.trim(),
      visibility: eventVisibility,
    };
    const res = createCommunityEvent(state, { ...payload, hostId: viewerHandle });
    if (!res.ok) {
      setFeedback(res.error);
      return;
    }
    if (onCreateCommunityEvent) {
      const ok = await onCreateCommunityEvent(payload);
      if (!ok) {
        setFeedback(t('clubsSaveError'));
        return;
      }
    } else {
      onChange(res.state);
    }
    setEventTitle('');
    setEventDate('');
    setEventTime('');
    setEventLocation('');
    setFeedback(t('clubsEventPosted', { title: res.event.title }));
  }

  async function handleRsvp(eventId: string, status: CommunityEventRsvp) {
    setFeedback(null);
    const res = rsvpCommunityEvent(state, eventId, viewerHandle, status);
    if (!res.ok) {
      setFeedback(res.error);
      return;
    }
    if (onRsvpCommunityEvent) {
      const ok = await onRsvpCommunityEvent(eventId, status);
      if (!ok) setFeedback(t('clubsSaveError'));
      return;
    }
    onChange(res.state);
  }

  function rsvpLabel(status: CommunityEventRsvp): string {
    if (status === 'going') return t('clubsRsvpGoing');
    if (status === 'maybe') return t('clubsRsvpMaybe');
    return t('clubsRsvpDeclined');
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('clubsCloseLabel')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{t('clubsTitle')}</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('clubsClose')}</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <Segmented<TabKey> options={tabOptions} value={tab} onChange={setTab} />
            {feedback ? <Text style={styles.notifMeta}>{feedback}</Text> : null}

            {tab === 'communities' && (
              <View style={{ gap: 12 }}>
                <View style={styles.notifSection}>
                  <Text style={styles.notifSectionTitle}>
                    {t('clubsSectionCount', { count: state.communities.length })}
                  </Text>
                  {state.communities.length === 0 ? (
                    <Text style={styles.notifMeta}>{t('clubsEmpty')}</Text>
                  ) : (
                    state.communities.map((c) => {
                      const isMember = c.memberIds.includes(viewerHandle);
                      const isHost = c.hostId === viewerHandle;
                      const otherMembers = isHost ? c.memberIds.filter((uid) => uid !== c.hostId) : [];
                      const admins = new Set(c.adminIds ?? []);
                      const memberUnit = c.memberIds.length === 1 ? t('clubsMemberSingular') : t('clubsMemberPlural');
                      return (
                        <View
                          key={c.id}
                          style={[styles.notifRow, { flexDirection: 'column', alignItems: 'stretch', gap: 0 }]}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <View style={styles.notifBody}>
                              <Text style={styles.notifMessage}>{c.name}</Text>
                              <Text style={styles.notifMeta}>
                                {c.memberIds.length} {memberUnit}
                                {c.description ? ` · ${c.description}` : ''}
                              </Text>
                            </View>
                            {isHost ? (
                              <Pressable
                                accessibilityRole="button"
                                style={styles.chip}
                                onPress={() => void handleDelete(c.id)}
                              >
                                <Text style={[styles.chipText, { color: theme.danger }]}>{t('delete')}</Text>
                              </Pressable>
                            ) : (
                              <Pressable
                                accessibilityRole="button"
                                style={[styles.chip, isMember && styles.chipSelected]}
                                onPress={() => void handleToggleMembership(c.id, isMember)}
                              >
                                <Text style={[styles.chipText, isMember && styles.chipTextSelected]}>
                                  {isMember ? t('clubsLeave') : t('clubsJoin')}
                                </Text>
                              </Pressable>
                            )}
                          </View>
                          {isHost && otherMembers.length > 0 && (
                            <View style={styles.operatorMemberList}>
                              {otherMembers.map((uid) => {
                                const isOp = admins.has(uid);
                                const displayName = memberDisplayMap?.[uid] ?? uid;
                                return (
                                  <View key={uid} style={styles.operatorMemberRow}>
                                    <View style={styles.operatorMemberInfo}>
                                      <Text numberOfLines={1} style={styles.operatorMemberName}>
                                        {displayName}
                                      </Text>
                                      {isOp && <Text style={styles.operatorBadge}>{t('operatorBadge')}</Text>}
                                    </View>
                                    <Pressable
                                      accessibilityRole="button"
                                      style={[styles.chip, isOp && styles.chipSelected]}
                                      onPress={() => void handleToggleOperator(c.id, uid, !isOp)}
                                    >
                                      <Text style={[styles.chipText, isOp && styles.chipTextSelected]}>
                                        {isOp ? t('removeOperator') : t('makeOperator')}
                                      </Text>
                                    </Pressable>
                                  </View>
                                );
                              })}
                            </View>
                          )}
                        </View>
                      );
                    })
                  )}
                </View>

                <View style={{ gap: 8 }}>
                  <Text style={styles.notifSectionTitle}>{t('clubsCreateTitle')}</Text>
                  <TextInput
                    style={inputStyle}
                    value={name}
                    onChangeText={setName}
                    placeholder={t('clubsNamePlaceholder')}
                    placeholderTextColor={theme.placeholder}
                  />
                  <TextInput
                    style={inputStyle}
                    value={description}
                    onChangeText={setDescription}
                    placeholder={t('clubsDescPlaceholder')}
                    placeholderTextColor={theme.placeholder}
                  />
                  <Pressable
                    disabled={creating}
                    style={[styles.softButton, creating && styles.buttonDisabled, { alignSelf: 'flex-start' }]}
                    onPress={() => void handleCreateCommunity()}
                  >
                    <Text style={styles.softButtonText}>{t('clubsCreate')}</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {tab === 'events' && (
              <View style={{ gap: 12 }}>
                <View style={styles.notifSection}>
                  <Text style={styles.notifSectionTitle}>
                    {t('clubsEventsSectionCount', { count: state.events.length })}
                  </Text>
                  {state.events.length === 0 ? (
                    <Text style={styles.notifMeta}>{t('clubsEventsEmpty')}</Text>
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
                              {e.visibility === 'public' ? t('clubsPublic') : t('clubsClosed')}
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
                                  onPress={() => void handleRsvp(e.id, status)}
                                >
                                  <Text style={[styles.chipText, myRsvp === status && styles.chipTextSelected]}>
                                    {rsvpLabel(status)}
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          ) : (
                            <Text style={styles.notifMeta}>{t('clubsClosedInviteOnly')}</Text>
                          )}
                        </View>
                      );
                    })
                  )}
                </View>

                {state.communities.length > 0 && manageableCommunities.length === 0 ? (
                  <Text style={styles.notifMeta}>{t('clubsEventPermissionHint')}</Text>
                ) : null}

                {manageableCommunities.length > 0 && (
                  <View style={{ gap: 8 }}>
                    <Text style={styles.notifSectionTitle}>{t('clubsPostEventTitle')}</Text>
                    <Text style={styles.notifMeta}>{t('clubsSelectClub')}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: clubDropdownOpen }}
                      style={styles.dropdownTrigger}
                      onPress={() => setClubDropdownOpen((open) => !open)}
                    >
                      <Text numberOfLines={1} style={[styles.dropdownTriggerText, styles.dropdownTriggerTextSelected]}>
                        {selectedClub?.name ?? t('clubsSelectClub')}
                      </Text>
                      <Text style={styles.dropdownChevron}>{clubDropdownOpen ? '▴' : '▾'}</Text>
                    </Pressable>
                    {clubDropdownOpen && (
                      <View style={styles.dropdownCheckboxMenu}>
                        {manageableCommunities.map((c, idx) => {
                          const selected = c.id === selectedClub?.id;
                          return (
                            <Pressable
                              key={c.id}
                              accessibilityRole="button"
                              accessibilityState={{ selected }}
                              style={[
                                styles.dropdownCheckboxRow,
                                idx === 0 && styles.dropdownCheckboxRowFirst,
                                selected && styles.dropdownCheckboxRowSelected,
                              ]}
                              onPress={() => {
                                setSelectedCommunityId(c.id);
                                setClubDropdownOpen(false);
                              }}
                            >
                              <Text
                                style={[styles.dropdownCheckboxLabel, selected && styles.dropdownCheckboxLabelSelected]}
                              >
                                {c.name}
                              </Text>
                              {selected ? <Text style={[styles.notifMeta, { color: theme.accent }]}>✓</Text> : null}
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                    <Segmented<CommunityVisibility>
                      options={visibilityOptions}
                      value={eventVisibility}
                      onChange={setEventVisibility}
                    />
                    <TextInput
                      style={inputStyle}
                      value={eventTitle}
                      onChangeText={setEventTitle}
                      placeholder={t('clubsEventTitlePlaceholder')}
                      placeholderTextColor={theme.placeholder}
                    />
                    <TextInput
                      style={inputStyle}
                      value={eventDate}
                      onChangeText={setEventDate}
                      placeholder={t('clubsEventDatePlaceholder')}
                      placeholderTextColor={theme.placeholder}
                    />
                    <TextInput
                      style={inputStyle}
                      value={eventTime}
                      onChangeText={setEventTime}
                      placeholder={t('clubsEventTimePlaceholder')}
                      placeholderTextColor={theme.placeholder}
                    />
                    <TextInput
                      style={inputStyle}
                      value={eventLocation}
                      onChangeText={setEventLocation}
                      placeholder={t('clubsEventLocationPlaceholder')}
                      placeholderTextColor={theme.placeholder}
                    />
                    <Pressable
                      style={[styles.softButton, { alignSelf: 'flex-start' }]}
                      onPress={() => void handleCreateEvent()}
                    >
                      <Text style={styles.softButtonText}>{t('clubsPostEventButton')}</Text>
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
