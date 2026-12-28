import {
  type CommunitiesState,
  type Community,
  type CommunityEvent,
  type CommunityEventRsvp,
  type CommunityVisibility,
  sanitizeCommunitiesState,
} from '@/domain/communities';
import {
  type CommunityState,
  type GroupSession,
  type GymGroup,
  type RsvpStatus,
  sanitizeCommunityState,
} from '@/domain/community';
import type {
  ApiClient,
  NotificationPrefs,
  NotificationsPage,
  PushSubscriptionInput,
  PushSubscriptionStatus,
  ReactionEmoji,
  WorkoutComment,
} from '@/infra/api-client';
import { loadCommunitiesState, saveCommunitiesState } from '@/infra/communities-storage';
import { loadCommunityState, saveCommunityState } from '@/infra/community-storage';
import { isOnline } from '@/infra/connectivity';
import { captureFresh, type ServiceCore, type SyncResult } from '@/infra/services/core';

export function createSocialServices(api: ApiClient, core: ServiceCore) {
  const { handleError, runOnlineMutation } = core;

  return {
    async toggleReaction(
      workoutId: string,
      emoji: ReactionEmoji,
    ): Promise<{ result: SyncResult; active?: boolean; emoji?: ReactionEmoji | null }> {
      const res = await runOnlineMutation((ctx) => api.toggleReaction(workoutId, emoji, ctx.token));
      return { result: res.result, active: res.value?.active, emoji: res.value?.emoji };
    },

    async addComment(workoutId: string, body: string): Promise<{ result: SyncResult; comment?: WorkoutComment }> {
      const res = await runOnlineMutation((ctx) => api.addComment(workoutId, body, ctx.token));
      return { result: res.result, comment: res.value };
    },

    async deleteComment(commentId: string): Promise<SyncResult> {
      const res = await runOnlineMutation((ctx) => api.deleteComment(commentId, ctx.token));
      return res.result;
    },

    async loadNotifications(): Promise<{ result: SyncResult; page?: NotificationsPage }> {
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn' };
      if (!isOnline()) return { result: 'offline' };
      try {
        const page = await api.listNotifications(ctx.token);
        ctx.check();
        return { result: 'done', page };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result };
      }
    },

    async markNotificationsRead(opts: {
      ids?: string[];
      all?: boolean;
    }): Promise<{ result: SyncResult; updated?: number }> {
      const res = await runOnlineMutation((ctx) => api.markNotificationsRead(opts, ctx.token));
      return { result: res.result, updated: res.value?.updated };
    },

    async loadNotificationPrefs(): Promise<{ result: SyncResult; prefs?: NotificationPrefs }> {
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn' };
      if (!isOnline()) return { result: 'offline' };
      try {
        const prefs = await api.getNotificationPrefs(ctx.token);
        ctx.check();
        return { result: 'done', prefs };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result };
      }
    },

    async saveNotificationPrefs(prefs: NotificationPrefs): Promise<{ result: SyncResult; prefs?: NotificationPrefs }> {
      const res = await runOnlineMutation((ctx) => api.updateNotificationPrefs(prefs, ctx.token));
      return { result: res.result, prefs: res.value };
    },

    async loadCommunity(): Promise<{ result: SyncResult; state: CommunityState }> {
      const cached = await loadCommunityState();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', state: cached };
      if (!isOnline()) return { result: 'offline', state: cached };
      try {
        const remote = await api.getCommunityState(ctx.token);
        ctx.check();
        const clean = await saveCommunityState(sanitizeCommunityState(remote as unknown as Record<string, unknown>));
        return { result: 'done', state: clean };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, state: cached };
      }
    },

    async toggleFollowMember(
      targetUserId: string,
    ): Promise<{ result: SyncResult; followingIds?: string[]; followerIds?: string[] }> {
      const res = await runOnlineMutation((ctx) => api.toggleFollow(targetUserId, ctx.token));
      if (res.result === 'done' && res.value) {
        const cached = await loadCommunityState();
        await saveCommunityState({
          ...cached,
          followingIds: res.value.followingIds,
          followerIds: res.value.followerIds,
        });
        return { result: 'done', followingIds: res.value.followingIds, followerIds: res.value.followerIds };
      }
      return { result: res.result };
    },

    async createGymGroup(input: {
      name: string;
      memberIds: string[];
    }): Promise<{ result: SyncResult; group?: GymGroup }> {
      const res = await runOnlineMutation((ctx) => api.createGymGroup(input, ctx.token));
      return { result: res.result, group: res.value };
    },

    async deleteGymGroup(groupId: string): Promise<SyncResult> {
      const res = await runOnlineMutation((ctx) => api.deleteGymGroup(groupId, ctx.token));
      return res.result;
    },

    async scheduleGroupSession(input: {
      groupId: string;
      title: string;
      date: string;
      time: string;
      location?: string;
    }): Promise<{ result: SyncResult; session?: GroupSession }> {
      const res = await runOnlineMutation((ctx) => api.scheduleGroupSession(input, ctx.token));
      return { result: res.result, session: res.value };
    },

    async setSessionRsvp(
      sessionId: string,
      status: RsvpStatus,
    ): Promise<{ result: SyncResult; session?: GroupSession }> {
      const res = await runOnlineMutation((ctx) => api.setSessionRsvp(sessionId, status, ctx.token));
      return { result: res.result, session: res.value };
    },

    async setGroupSessionRsvp(sessionId: string, status: RsvpStatus): Promise<{ result: SyncResult }> {
      const res = await runOnlineMutation((ctx) => api.setSessionRsvp(sessionId, status, ctx.token));
      return { result: res.result };
    },

    async loadCommunities(): Promise<{
      result: SyncResult;
      state: CommunitiesState;
      viewerId?: string;
      memberDisplayMap?: Record<string, string>;
    }> {
      const cached = await loadCommunitiesState();
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', state: cached };
      if (!isOnline()) return { result: 'offline', state: cached };
      try {
        const remote = await api.getCommunitiesState(ctx.token);
        ctx.check();
        const clean = await saveCommunitiesState(
          sanitizeCommunitiesState(remote as unknown as Record<string, unknown>),
        );
        return { result: 'done', state: clean, viewerId: remote.viewerId, memberDisplayMap: remote.memberDisplayMap };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, state: cached };
      }
    },

    async createCommunity(input: {
      name: string;
      description?: string;
      visibility?: CommunityVisibility;
      invitedIds?: string[];
    }): Promise<{ result: SyncResult; community?: Community }> {
      const res = await runOnlineMutation((ctx) => api.createCommunity(input, ctx.token));
      return { result: res.result, community: res.value };
    },

    async joinCommunity(communityId: string): Promise<{ result: SyncResult; community?: Community }> {
      const res = await runOnlineMutation((ctx) => api.joinCommunity(communityId, ctx.token));
      return { result: res.result, community: res.value };
    },

    async leaveCommunity(communityId: string): Promise<{ result: SyncResult; community?: Community }> {
      const res = await runOnlineMutation((ctx) => api.leaveCommunity(communityId, ctx.token));
      return { result: res.result, community: res.value };
    },

    async deleteCommunity(communityId: string): Promise<SyncResult> {
      const res = await runOnlineMutation((ctx) => api.deleteCommunity(communityId, ctx.token));
      return res.result;
    },

    async setCommunityOperator(
      communityId: string,
      memberId: string,
      isOperator: boolean,
    ): Promise<{ result: SyncResult; community?: Community }> {
      const res = await runOnlineMutation((ctx) =>
        api.setCommunityOperator(communityId, memberId, isOperator, ctx.token),
      );
      return { result: res.result, community: res.value };
    },

    async createCommunityEvent(input: {
      communityId: string;
      title: string;
      description?: string;
      date: string;
      time: string;
      location?: string;
      visibility: CommunityVisibility;
      invitedIds?: string[];
    }): Promise<{ result: SyncResult; event?: CommunityEvent }> {
      const res = await runOnlineMutation((ctx) => api.createCommunityEvent(input, ctx.token));
      return { result: res.result, event: res.value };
    },

    async rsvpCommunityEvent(
      eventId: string,
      status: CommunityEventRsvp,
    ): Promise<{ result: SyncResult; event?: CommunityEvent }> {
      const res = await runOnlineMutation((ctx) => api.rsvpCommunityEvent(eventId, status, ctx.token));
      return { result: res.result, event: res.value };
    },

    async rsvpOpenCommunityEvent(eventId: string, status: CommunityEventRsvp): Promise<{ result: SyncResult }> {
      const res = await runOnlineMutation((ctx) => api.rsvpCommunityEvent(eventId, status, ctx.token));
      return { result: res.result };
    },

    async getPushSubscriptionStatus(): Promise<{ result: SyncResult; status: PushSubscriptionStatus }> {
      const empty: PushSubscriptionStatus = { subscribed: false, count: 0, endpoints: [] };
      const ctx = await captureFresh();
      if (!ctx?.token) return { result: 'needsSignIn', status: empty };
      if (!isOnline()) return { result: 'offline', status: empty };
      try {
        const status = await api.getPushSubscriptionStatus(ctx.token);
        ctx.check();
        return { result: 'done', status };
      } catch (error) {
        const result = await handleError(error, ctx);
        return { result, status: empty };
      }
    },

    async savePushSubscription(
      input: PushSubscriptionInput,
    ): Promise<{ result: SyncResult; subscribed: boolean; count: number }> {
      const res = await runOnlineMutation((ctx) => api.savePushSubscription(input, ctx.token));
      if (res.result !== 'done' || !res.value) return { result: res.result, subscribed: false, count: 0 };
      return { result: 'done', subscribed: res.value.subscribed, count: res.value.count };
    },

    async removePushSubscription(
      endpoint?: string,
    ): Promise<{ result: SyncResult; subscribed: boolean; count: number }> {
      const res = await runOnlineMutation((ctx) => api.removePushSubscription(endpoint, ctx.token));
      if (res.result !== 'done' || !res.value) return { result: res.result, subscribed: false, count: 0 };
      return { result: 'done', subscribed: res.value.subscribed, count: res.value.count };
    },
  };
}
