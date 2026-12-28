import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import {
  type CommunitiesState,
  type CommunityEventRsvp,
  type CommunityVisibility,
  createCommunity as createLocalCommunity,
  createCommunityEvent as createLocalCommunityEvent,
  DEFAULT_COMMUNITIES_STATE,
  deleteCommunity as deleteLocalCommunity,
  joinCommunity as joinLocalCommunity,
  leaveCommunity as leaveLocalCommunity,
  rsvpCommunityEvent as rsvpLocalCommunityEvent,
  setCommunityOperator as setLocalCommunityOperator,
} from '@/domain/communities';
import {
  type CommunityState,
  createGymGroup as createLocalGymGroup,
  DEFAULT_COMMUNITY_STATE,
  deleteGymGroup as deleteLocalGymGroup,
  isFollowing,
  type RsvpStatus,
  scheduleGroupSession as scheduleLocalGroupSession,
  setSessionRsvp as setLocalSessionRsvp,
  toggleFollow,
} from '@/domain/community';
import type { VisibleProfileSnapshot } from '@/domain/editable-profile';
import type { WeightUnit } from '@/domain/weight-unit';
import { applyReactionToggle, canReactToWorkout } from '@/domain/workout/kudos';
import type { FeedItem, ReactionEmoji, WorkoutComment } from '@/infra/api-client';
import { getSession, getSignedInUser } from '@/infra/auth';
import { loadCommunitiesState, saveCommunitiesState } from '@/infra/communities-storage';
import { loadCommunityState, saveCommunityState } from '@/infra/community-storage';
import { loadLogPreferences, subscribeLanguage, subscribeWeightUnit } from '@/infra/log-preferences';
import { AccountChangedError, type SyncResult, services } from '@/infra/services';
import type { SpeechLanguage } from '@/infra/speech';
import { CommunitiesModal } from '@/ui/CommunitiesModal';
import { CommunityModal } from '@/ui/CommunityModal';
import { useI18n } from '@/ui/i18n';
import { RankingsModal } from '@/ui/RankingsModal';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { SyncProblem } from '@/ui/SyncProblem';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';
import { UserProfileModal } from '@/ui/UserProfileModal';
import { useSessionChange } from '@/ui/use-session';
import { WorkoutCard } from '@/ui/WorkoutCard';

const ACTIVITY_PAGE_SIZE = 10;

// Everyone's Workouts, one card each (style "A. Cards").
export default function ActivityScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();
  const [feed, setFeed] = useState<{ items: FeedItem[]; nextCursor: string | null }>({ items: [], nextCursor: null });
  const [memberProfiles, setMemberProfiles] = useState<Record<string, VisibleProfileSnapshot>>({});
  const [result, setResult] = useState<SyncResult>('done');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [visibleCount, setVisibleCount] = useState(ACTIVITY_PAGE_SIZE);
  const refreshingRef = useRef(false);
  // Exercise names follow the EN/日本語 switch on Log.
  const [language, setLanguage] = useState<SpeechLanguage>('en-US');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');
  const [selectedMember, setSelectedMember] = useState<{ author: string; isYou: boolean } | null>(null);
  const [rankingsOpen, setRankingsOpen] = useState(false);
  const [communityOpen, setCommunityOpen] = useState(false);
  const [community, setCommunity] = useState<CommunityState>(DEFAULT_COMMUNITY_STATE);
  const [communitiesOpen, setCommunitiesOpen] = useState(false);
  const [communities, setCommunities] = useState<CommunitiesState>(DEFAULT_COMMUNITIES_STATE);
  const [communitiesViewerId, setCommunitiesViewerId] = useState<string | null>(null);
  const [communityMemberNames, setCommunityMemberNames] = useState<Record<string, string>>({});

  useEffect(() => subscribeWeightUnit(setWeightUnit), []);
  useEffect(() => subscribeLanguage(setLanguage), []);
  useEffect(() => {
    loadCommunityState().then(setCommunity);
    services
      .loadCommunity()
      .then((res) => {
        if (res.result === 'done') setCommunity(res.state);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadCommunitiesState().then(setCommunities);
    services
      .loadCommunities()
      .then((res) => {
        if (res.result === 'done') {
          setCommunities(res.state);
          if (res.viewerId) setCommunitiesViewerId(res.viewerId);
          if (res.memberDisplayMap) setCommunityMemberNames(res.memberDisplayMap);
        }
      })
      .catch(() => {});
  }, []);

  const updateCommunity = useCallback((next: CommunityState) => {
    setCommunity(next);
    saveCommunityState(next).catch(() => {});
  }, []);

  const handleToggleFollow = useCallback(
    async (handle: string) => {
      const previous = community;
      const optimistic = toggleFollow(previous, handle);
      setCommunity(optimistic);
      saveCommunityState(optimistic).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = await services.toggleFollowMember(handle);
        if (getSession()?.generation !== generation) return;
        if (res.result === 'done' && res.followingIds && res.followerIds) {
          const synced: CommunityState = {
            ...optimistic,
            followingIds: res.followingIds,
            followerIds: res.followerIds,
          };
          setCommunity(synced);
          saveCommunityState(synced).catch(() => {});
        } else if (res.result !== 'offline') {
          setCommunity(previous);
          saveCommunityState(previous).catch(() => {});
        }
      } catch (error) {
        if (error instanceof AccountChangedError) return;
        setCommunity(previous);
        saveCommunityState(previous).catch(() => {});
      }
    },
    [community],
  );

  const communityViewerHandle = getSignedInUser()?.name ?? 'You';

  const handleCreateGymGroup = useCallback(
    async (input: { name: string; memberIds: string[] }): Promise<boolean> => {
      const previous = community;
      const local = createLocalGymGroup(previous, input.name, input.memberIds);
      if (!local.ok) return false;
      const optimisticGroup = { ...local.group, createdByIsYou: true };
      const optimistic: CommunityState = {
        ...local.state,
        groups: [...previous.groups, optimisticGroup],
      };
      setCommunity(optimistic);
      saveCommunityState(optimistic).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = await services.createGymGroup(input);
        if (getSession()?.generation !== generation) return true;
        if (res.result === 'done' && res.group) {
          const saved = { ...res.group, createdByIsYou: res.group.createdByIsYou ?? true };
          const synced: CommunityState = {
            ...optimistic,
            groups: optimistic.groups.map((g) => (g.id === optimisticGroup.id ? saved : g)),
          };
          setCommunity(synced);
          saveCommunityState(synced).catch(() => {});
          return true;
        }
        if (res.result === 'offline') return true;
        setCommunity(previous);
        saveCommunityState(previous).catch(() => {});
        return false;
      } catch (error) {
        if (error instanceof AccountChangedError) return true;
        setCommunity(previous);
        saveCommunityState(previous).catch(() => {});
        return false;
      }
    },
    [community],
  );

  const handleDeleteGymGroup = useCallback(
    async (groupId: string): Promise<void> => {
      const previous = community;
      const optimistic = deleteLocalGymGroup(previous, groupId);
      setCommunity(optimistic);
      saveCommunityState(optimistic).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = await services.deleteGymGroup(groupId);
        if (getSession()?.generation !== generation) return;
        if (res !== 'done' && res !== 'offline') {
          setCommunity(previous);
          saveCommunityState(previous).catch(() => {});
        }
      } catch (error) {
        if (error instanceof AccountChangedError) return;
        setCommunity(previous);
        saveCommunityState(previous).catch(() => {});
      }
    },
    [community],
  );

  const handleScheduleGroupSession = useCallback(
    async (input: {
      groupId: string;
      title: string;
      date: string;
      time: string;
      location?: string;
    }): Promise<boolean> => {
      const previous = community;
      const local = scheduleLocalGroupSession(previous, input, communityViewerHandle);
      if (!local.ok) return false;
      setCommunity(local.state);
      saveCommunityState(local.state).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = await services.scheduleGroupSession(input);
        if (getSession()?.generation !== generation) return true;
        if (res.result === 'done' && res.session) {
          const saved = res.session;
          const synced: CommunityState = {
            ...local.state,
            sessions: local.state.sessions.map((s) => (s.id === local.session.id ? saved : s)),
          };
          setCommunity(synced);
          saveCommunityState(synced).catch(() => {});
          return true;
        }
        if (res.result === 'offline') return true;
        setCommunity(previous);
        saveCommunityState(previous).catch(() => {});
        return false;
      } catch (error) {
        if (error instanceof AccountChangedError) return true;
        setCommunity(previous);
        saveCommunityState(previous).catch(() => {});
        return false;
      }
    },
    [community, communityViewerHandle],
  );

  const handleSetSessionRsvp = useCallback(
    async (sessionId: string, status: RsvpStatus): Promise<void> => {
      const previous = community;
      const optimistic = setLocalSessionRsvp(previous, sessionId, communityViewerHandle, status);
      setCommunity(optimistic);
      saveCommunityState(optimistic).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = await services.setSessionRsvp(sessionId, status);
        if (getSession()?.generation !== generation) return;
        if (res.result === 'done' && res.session) {
          const saved = res.session;
          const synced: CommunityState = {
            ...optimistic,
            sessions: optimistic.sessions.map((s) => (s.id === saved.id ? saved : s)),
          };
          setCommunity(synced);
          saveCommunityState(synced).catch(() => {});
        } else if (res.result !== 'offline') {
          setCommunity(previous);
          saveCommunityState(previous).catch(() => {});
        }
      } catch (error) {
        if (error instanceof AccountChangedError) return;
        setCommunity(previous);
        saveCommunityState(previous).catch(() => {});
      }
    },
    [community, communityViewerHandle],
  );

  const updateCommunities = useCallback((next: CommunitiesState) => {
    setCommunities(next);
    saveCommunitiesState(next).catch(() => {});
  }, []);

  const communitiesViewerHandle = communitiesViewerId ?? getSignedInUser()?.name ?? 'You';

  const handleCreateCommunity = useCallback(
    async (input: { name: string; description: string }): Promise<boolean> => {
      const previous = communities;
      const local = createLocalCommunity(previous, {
        name: input.name,
        description: input.description,
        hostId: communitiesViewerHandle,
      });
      if (!local.ok) return false;
      setCommunities(local.state);
      saveCommunitiesState(local.state).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = await services.createCommunity({ name: input.name, description: input.description });
        if (getSession()?.generation !== generation) return true;
        if (res.result === 'done' && res.community) {
          const saved = res.community;
          setCommunitiesViewerId(saved.hostId);
          const synced: CommunitiesState = {
            ...local.state,
            communities: local.state.communities.map((c) => (c.id === local.community.id ? saved : c)),
          };
          setCommunities(synced);
          saveCommunitiesState(synced).catch(() => {});
          return true;
        }
        if (res.result === 'offline') return true;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
        return false;
      } catch (error) {
        if (error instanceof AccountChangedError) return true;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
        return false;
      }
    },
    [communities, communitiesViewerHandle],
  );

  const handleToggleCommunityMembership = useCallback(
    async (communityId: string, isMember: boolean): Promise<boolean> => {
      const previous = communities;
      const optimistic = isMember
        ? leaveLocalCommunity(previous, communityId, communitiesViewerHandle)
        : joinLocalCommunity(previous, communityId, communitiesViewerHandle);
      setCommunities(optimistic);
      saveCommunitiesState(optimistic).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = isMember ? await services.leaveCommunity(communityId) : await services.joinCommunity(communityId);
        if (getSession()?.generation !== generation) return true;
        if (res.result === 'done' && res.community) {
          const saved = res.community;
          const synced: CommunitiesState = {
            ...optimistic,
            communities: optimistic.communities.map((c) => (c.id === saved.id ? saved : c)),
          };
          setCommunities(synced);
          saveCommunitiesState(synced).catch(() => {});
          return true;
        }
        if (res.result === 'offline') return true;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
        return false;
      } catch (error) {
        if (error instanceof AccountChangedError) return true;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
        return false;
      }
    },
    [communities, communitiesViewerHandle],
  );

  const handleDeleteCommunity = useCallback(
    async (communityId: string): Promise<void> => {
      const previous = communities;
      const optimistic = deleteLocalCommunity(previous, communityId, communitiesViewerHandle);
      setCommunities(optimistic);
      saveCommunitiesState(optimistic).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = await services.deleteCommunity(communityId);
        if (getSession()?.generation !== generation) return;
        if (res !== 'done' && res !== 'offline') {
          setCommunities(previous);
          saveCommunitiesState(previous).catch(() => {});
        }
      } catch (error) {
        if (error instanceof AccountChangedError) return;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
      }
    },
    [communities, communitiesViewerHandle],
  );

  const handleSetCommunityOperator = useCallback(
    async (communityId: string, memberId: string, isOperator: boolean): Promise<boolean> => {
      const previous = communities;
      const optimistic = setLocalCommunityOperator(
        previous,
        communityId,
        memberId,
        isOperator,
        communitiesViewerHandle,
      );
      setCommunities(optimistic);
      saveCommunitiesState(optimistic).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = await services.setCommunityOperator(communityId, memberId, isOperator);
        if (getSession()?.generation !== generation) return true;
        if (res.result === 'done' && res.community) {
          const saved = res.community;
          const synced: CommunitiesState = {
            ...optimistic,
            communities: optimistic.communities.map((c) => (c.id === saved.id ? saved : c)),
          };
          setCommunities(synced);
          saveCommunitiesState(synced).catch(() => {});
          return true;
        }
        if (res.result === 'offline') return true;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
        return false;
      } catch (error) {
        if (error instanceof AccountChangedError) return true;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
        return false;
      }
    },
    [communities, communitiesViewerHandle],
  );

  const handleCreateCommunityEvent = useCallback(
    async (input: {
      communityId: string;
      title: string;
      date: string;
      time: string;
      location: string;
      visibility: CommunityVisibility;
    }): Promise<boolean> => {
      const previous = communities;
      const local = createLocalCommunityEvent(previous, { ...input, hostId: communitiesViewerHandle });
      if (!local.ok) return false;
      setCommunities(local.state);
      saveCommunitiesState(local.state).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = await services.createCommunityEvent(input);
        if (getSession()?.generation !== generation) return true;
        if (res.result === 'done' && res.event) {
          const saved = res.event;
          setCommunitiesViewerId(saved.hostId);
          const synced: CommunitiesState = {
            ...local.state,
            events: local.state.events.map((e) => (e.id === local.event.id ? saved : e)),
          };
          setCommunities(synced);
          saveCommunitiesState(synced).catch(() => {});
          return true;
        }
        if (res.result === 'offline') return true;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
        return false;
      } catch (error) {
        if (error instanceof AccountChangedError) return true;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
        return false;
      }
    },
    [communities, communitiesViewerHandle],
  );

  const handleRsvpCommunityEvent = useCallback(
    async (eventId: string, status: CommunityEventRsvp): Promise<boolean> => {
      const previous = communities;
      const local = rsvpLocalCommunityEvent(previous, eventId, communitiesViewerHandle, status);
      if (!local.ok) return false;
      setCommunities(local.state);
      saveCommunitiesState(local.state).catch(() => {});
      const generation = getSession()?.generation;
      try {
        const res = await services.rsvpCommunityEvent(eventId, status);
        if (getSession()?.generation !== generation) return true;
        if (res.result === 'done' && res.event) {
          const saved = res.event;
          const synced: CommunitiesState = {
            ...local.state,
            events: local.state.events.map((e) => (e.id === saved.id ? saved : e)),
          };
          setCommunities(synced);
          saveCommunitiesState(synced).catch(() => {});
          return true;
        }
        if (res.result === 'offline') return true;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
        return false;
      } catch (error) {
        if (error instanceof AccountChangedError) return true;
        setCommunities(previous);
        saveCommunitiesState(previous).catch(() => {});
        return false;
      }
    },
    [communities, communitiesViewerHandle],
  );

  // recheck: only when the user taps ↻ Refresh (not after a session change), so a denial asks whoami at most once.
  const refresh = useCallback(async (options: { recheck: boolean } = { recheck: false }) => {
    loadLogPreferences().then((p) => {
      setLanguage(p.language);
      setWeightUnit(p.weightUnit);
    });
    if (!getSignedInUser()) {
      router.replace('/');
      return;
    }
    if (refreshingRef.current) return;
    if (options.recheck) setVisibleCount(ACTIVITY_PAGE_SIZE);
    // Answers are shown only if the session is the same when they arrive.
    const generation = getSession()?.generation;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      const loaded = await services.refreshFeed(options);
      if (getSession()?.generation !== generation) return;
      setFeed({ items: loaded.items, nextCursor: loaded.nextCursor });
      if (loaded.memberProfiles) setMemberProfiles(loaded.memberProfiles);
      setResult(loaded.result);
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, []);

  async function loadMore() {
    if (!feed.nextCursor || loadingMore || refreshing) return;
    const generation = getSession()?.generation;
    setLoadingMore(true);
    try {
      const more = await services.loadMoreFeed(feed.nextCursor);
      if (getSession()?.generation !== generation) return;
      if (more.result === 'notMember') {
        setFeed({ items: [], nextCursor: null });
        setMemberProfiles({});
      } else {
        setFeed((current) => ({
          items: [...current.items, ...more.items.filter((i) => !current.items.some((c) => c.id === i.id))],
          nextCursor: more.nextCursor,
        }));
        if (more.memberProfiles) {
          setMemberProfiles((current) => ({ ...current, ...more.memberProfiles }));
        }
      }
      setResult(more.result);
    } catch (error) {
      if (!(error instanceof AccountChangedError)) throw error;
    } finally {
      setLoadingMore(false);
    }
  }

  // Another account, a sign-out or a denial: clear the feed at once, then load for the new session.
  useSessionChange(() => {
    setFeed({ items: [], nextCursor: null });
    setMemberProfiles({});
    setResult('done');
    setSelectedMember(null);
    setRankingsOpen(false);
    setCommunityOpen(false);
    setCommunitiesOpen(false);
    setCommunitiesViewerId(null);
    setVisibleCount(ACTIVITY_PAGE_SIZE);
    refresh();
  });

  const handleToggleReaction = useCallback(async (item: FeedItem, emoji: ReactionEmoji) => {
    if (!canReactToWorkout(item.isYou)) return;
    const generation = getSession()?.generation;
    const previousKudos = item.kudos ?? [];
    const author = getSignedInUser()?.name ?? 'You';
    setFeed((current) => ({
      ...current,
      items: current.items.map((entry) =>
        entry.id === item.id
          ? {
              ...entry,
              kudos: applyReactionToggle(entry.kudos ?? [], { emoji, author, created_at: new Date().toISOString() }),
            }
          : entry,
      ),
    }));
    try {
      const res = await services.toggleReaction(item.id, emoji);
      if (getSession()?.generation !== generation) return;
      if (res.result !== 'done') {
        setFeed((current) => ({
          ...current,
          items: current.items.map((entry) => (entry.id === item.id ? { ...entry, kudos: previousKudos } : entry)),
        }));
        setResult(res.result);
      }
    } catch (error) {
      if (error instanceof AccountChangedError) return;
      setFeed((current) => ({
        ...current,
        items: current.items.map((entry) => (entry.id === item.id ? { ...entry, kudos: previousKudos } : entry)),
      }));
    }
  }, []);

  const handleAddComment = useCallback(async (item: FeedItem, body: string): Promise<boolean> => {
    const generation = getSession()?.generation;
    const previousComments = item.comments ?? [];
    const tempId = `temp-${Date.now()}`;
    const optimistic: WorkoutComment = {
      id: tempId,
      workout_id: item.id,
      author: getSignedInUser()?.name ?? 'You',
      isYou: true,
      body,
      created_at: new Date().toISOString(),
    };
    setFeed((current) => ({
      ...current,
      items: current.items.map((entry) =>
        entry.id === item.id ? { ...entry, comments: [...(entry.comments ?? []), optimistic] } : entry,
      ),
    }));
    try {
      const res = await services.addComment(item.id, body);
      if (getSession()?.generation !== generation) return false;
      if (res.result === 'done' && res.comment) {
        const saved = res.comment;
        setFeed((current) => ({
          ...current,
          items: current.items.map((entry) =>
            entry.id === item.id
              ? { ...entry, comments: (entry.comments ?? []).map((c) => (c.id === tempId ? saved : c)) }
              : entry,
          ),
        }));
        return true;
      }
      setFeed((current) => ({
        ...current,
        items: current.items.map((entry) => (entry.id === item.id ? { ...entry, comments: previousComments } : entry)),
      }));
      setResult(res.result);
      return false;
    } catch (error) {
      if (error instanceof AccountChangedError) return false;
      setFeed((current) => ({
        ...current,
        items: current.items.map((entry) => (entry.id === item.id ? { ...entry, comments: previousComments } : entry)),
      }));
      return false;
    }
  }, []);

  const handleDeleteComment = useCallback(async (item: FeedItem, commentId: string) => {
    const generation = getSession()?.generation;
    const previousComments = item.comments ?? [];
    setFeed((current) => ({
      ...current,
      items: current.items.map((entry) =>
        entry.id === item.id ? { ...entry, comments: (entry.comments ?? []).filter((c) => c.id !== commentId) } : entry,
      ),
    }));
    try {
      const res = await services.deleteComment(commentId);
      if (getSession()?.generation !== generation) return;
      if (res !== 'done') {
        setFeed((current) => ({
          ...current,
          items: current.items.map((entry) =>
            entry.id === item.id ? { ...entry, comments: previousComments } : entry,
          ),
        }));
        setResult(res);
      }
    } catch (error) {
      if (error instanceof AccountChangedError) return;
      setFeed((current) => ({
        ...current,
        items: current.items.map((entry) => (entry.id === item.id ? { ...entry, comments: previousComments } : entry)),
      }));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const visibleItems = useMemo(() => feed.items.slice(0, visibleCount), [feed.items, visibleCount]);

  function handleLoadMorePress() {
    if (visibleCount < feed.items.length) {
      const nextCount = visibleCount + ACTIVITY_PAGE_SIZE;
      setVisibleCount(nextCount);
      if (nextCount >= feed.items.length && feed.nextCursor) {
        void loadMore();
      }
      return;
    }
    if (feed.nextCursor) {
      setVisibleCount((c) => c + ACTIVITY_PAGE_SIZE);
      void loadMore();
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader
        title={t('tabActivity')}
        account
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('refresh')}
            disabled={refreshing}
            style={[
              styles.headerButton,
              refreshing && styles.buttonDisabled,
              { flexDirection: 'row', alignItems: 'center', gap: 6 },
            ]}
            onPress={() => refresh({ recheck: true })}
          >
            {refreshing ? (
              <>
                <ActivityIndicator size="small" color={theme.accent} />
                <Text style={styles.headerButtonText}>{t('refreshing')}</Text>
              </>
            ) : (
              <Text style={styles.headerButtonText}>{t('refresh')}</Text>
            )}
          </Pressable>
        }
      />
      <FlatList
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        data={visibleItems}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => refresh({ recheck: true })}
            tintColor={theme.accent}
            colors={[theme.accent]}
          />
        }
        ListHeaderComponent={
          <>
            <View
              style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', gap: 8, marginBottom: 8 }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('activityRankings')}
                style={styles.softButton}
                onPress={() => setRankingsOpen(true)}
              >
                <Text style={styles.softButtonText}>{t('activityRankings')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('activityFriends')}
                style={styles.softButton}
                onPress={() => setCommunityOpen(true)}
              >
                <Text style={styles.softButtonText}>{t('activityFriends')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('activityClubs')}
                style={styles.softButton}
                onPress={() => setCommunitiesOpen(true)}
              >
                <Text style={styles.softButtonText}>{t('activityClubs')}</Text>
              </Pressable>
            </View>
            {result === 'offline' && <Text style={styles.status}>{t('offlineSavedFeed')}</Text>}
            <SyncProblem result={result} onSignedIn={() => refresh()} />
          </>
        }
        ListEmptyComponent={
          // A non-member sees only the message.
          result === 'notMember' ? undefined : (
            <Text style={styles.note}>{refreshing ? t('loading') : t('noWorkoutsYet')}</Text>
          )
        }
        renderItem={({ item }) => (
          <WorkoutCard
            card={item}
            name={item.isYou ? t('you') : item.author}
            avatarName={item.author}
            picture={item.isYou ? getSignedInUser()?.picture : undefined}
            language={language}
            weightUnit={weightUnit}
            isOwnWorkout={item.isYou}
            authorPet={item.authorPet}
            userLevel={item.userLevel}
            onToggleReaction={item.isYou ? undefined : (emoji) => handleToggleReaction(item, emoji)}
            onAddComment={(body) => handleAddComment(item, body)}
            onDeleteComment={(commentId) => handleDeleteComment(item, commentId)}
            onPressAuthor={() => setSelectedMember({ author: item.author, isYou: item.isYou })}
          />
        )}
        ListFooterComponent={
          visibleItems.length < feed.items.length || feed.nextCursor ? (
            <Pressable
              accessibilityRole="button"
              style={styles.softButton}
              disabled={loadingMore}
              onPress={handleLoadMorePress}
            >
              <Text style={styles.softButtonText}>{loadingMore ? t('loading') : t('loadMore')}</Text>
            </Pressable>
          ) : undefined
        }
      />
      {selectedMember && (
        <UserProfileModal
          visible={!!selectedMember}
          author={selectedMember.author}
          displayName={selectedMember.isYou ? t('you') : selectedMember.author}
          isYou={selectedMember.isYou}
          picture={selectedMember.isYou ? getSignedInUser()?.picture : undefined}
          items={feed.items}
          weightUnit={weightUnit}
          isFollowing={isFollowing(community, selectedMember.author)}
          onToggleFollow={selectedMember.isYou ? undefined : () => void handleToggleFollow(selectedMember.author)}
          onClose={() => setSelectedMember(null)}
        />
      )}
      <RankingsModal
        visible={rankingsOpen}
        items={feed.items}
        weightUnit={weightUnit}
        currentUserPicture={getSignedInUser()?.picture}
        profilesByMember={memberProfiles}
        onClose={() => setRankingsOpen(false)}
      />
      <CommunityModal
        visible={communityOpen}
        memberHandles={Array.from(new Set(feed.items.filter((i) => !i.isYou).map((i) => i.author))).sort((a, b) =>
          a.localeCompare(b),
        )}
        viewerHandle={communityViewerHandle}
        state={community}
        onChange={updateCommunity}
        onToggleFollow={handleToggleFollow}
        onCreateGroup={handleCreateGymGroup}
        onDeleteGroup={handleDeleteGymGroup}
        onScheduleSession={handleScheduleGroupSession}
        onRsvpSession={handleSetSessionRsvp}
        onClose={() => setCommunityOpen(false)}
      />
      <CommunitiesModal
        visible={communitiesOpen}
        viewerHandle={communitiesViewerHandle}
        memberDisplayMap={communityMemberNames}
        state={communities}
        onChange={updateCommunities}
        onCreateCommunity={handleCreateCommunity}
        onToggleCommunityMembership={handleToggleCommunityMembership}
        onDeleteCommunity={handleDeleteCommunity}
        onSetCommunityOperator={handleSetCommunityOperator}
        onCreateCommunityEvent={handleCreateCommunityEvent}
        onRsvpCommunityEvent={handleRsvpCommunityEvent}
        onClose={() => setCommunitiesOpen(false)}
      />
    </View>
  );
}
