import type { PersistedBadgeUnlocks } from '@/domain/badges';
import type { Category } from '@/domain/categories';
import type {
  CommunitiesState,
  Community,
  CommunityEvent,
  CommunityEventRsvp,
  CommunityVisibility,
} from '@/domain/communities';
import type { CommunityState, GroupSession, GymGroup, RsvpStatus } from '@/domain/community';
import type { EditableMemberProfile, VisibleProfileSnapshot } from '@/domain/editable-profile';
import type { CreatedMcpToken, McpScope, McpTokenRecord } from '@/domain/mcp-tokens';
import { PET_SPECIES_LIST, type PetProfile, type PetSpecies } from '@/domain/pet/pet';
import { isPartnerSkinId, type PartnerProgressMap, type PartnerSkinId } from '@/domain/pet/skins';
import type { CreateTrainingPlanInput, TrainingPlan, UpdateTrainingPlanInput } from '@/domain/training-plans';
import type {
  AuthorPet,
  CardSet,
  FeedItem,
  Kudos,
  ReactionEmoji,
  VoiceNote,
  Workout,
  WorkoutCard,
  WorkoutComment,
  WorkoutSet,
} from '@/domain/workout/types';

export type {
  AuthorPet,
  CardSet,
  FeedItem,
  Kudos,
  ReactionEmoji,
  VoiceNote,
  Workout,
  WorkoutCard,
  WorkoutComment,
  WorkoutSet,
};

// Calls to the Roku Pack Apps Script web app (backend/Code.js).

export type Exercise = { id: string; category: Category; name: string; name_ja?: string };
export type History = { workouts: WorkoutCard[] };
export type FeedPage = {
  items: FeedItem[];
  nextCursor: string | null;
  memberProfiles?: Record<string, VisibleProfileSnapshot>;
};

export type NotificationType = 'friend_activity' | 'kudos' | 'comments';

export type AppNotification = {
  id: string;
  actor_id: string;
  actor_name: string;
  type: NotificationType;
  workout_id: string;
  message: string;
  read: boolean;
  created_at: string;
};

export type NotificationPrefs = {
  enabled: boolean;
  friend_activity: boolean;
  kudos: boolean;
  comments: boolean;
  language?: 'en-US' | 'ja-JP';
  partner_nudges?: boolean;
};

export type NotificationsPage = {
  notifications: AppNotification[];
  unread_count: number;
};

// The script refused the sign-in (missing, invalid or expired token).
export class AuthError extends Error {}
// Signed in, but not on the friends list.
export class NotMemberError extends Error {}
export class ApiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export type WhoAmI = { displayName: string; sessionToken?: string; sessionExpiresAt?: number };

export type PushSubscriptionInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent?: string;
};

export type PushSubscriptionStatus = {
  subscribed: boolean;
  count: number;
  endpoints: string[];
};

// Each call can take a token snapshot, so a request started for one account is sent with that account's token.
export type ApiClient = {
  whoami(idToken?: string): Promise<WhoAmI>;
  exercises(idToken?: string): Promise<Exercise[]>;
  // The canonical exercise: the existing one with the same name in the category, or this one.
  addExercise(exercise: Exercise, idToken?: string): Promise<Exercise>;
  saveWorkout(workout: Workout, idToken?: string): Promise<void>;
  convertVoiceNotes(workoutId: string, idToken?: string): Promise<{ converted: number }>;
  transcribeVoice(
    input: { audioBase64: string; mimeType: string; language: string },
    idToken?: string,
  ): Promise<string>;
  deleteWorkout(workoutId: string, idToken?: string): Promise<void>;
  updateWorkoutSets(workoutId: string, sets: WorkoutSet[], idToken?: string): Promise<void>;
  history(idToken?: string): Promise<History>;
  feed(cursor?: string | null, idToken?: string): Promise<FeedPage>;
  toggleReaction(
    workoutId: string,
    emoji: ReactionEmoji,
    idToken?: string,
  ): Promise<{ active: boolean; emoji: ReactionEmoji | null }>;
  addComment(workoutId: string, body: string, idToken?: string): Promise<WorkoutComment>;
  deleteComment(commentId: string, idToken?: string): Promise<void>;
  listNotifications(idToken?: string): Promise<NotificationsPage>;
  markNotificationsRead(opts: { ids?: string[]; all?: boolean }, idToken?: string): Promise<{ updated: number }>;
  getNotificationPrefs(idToken?: string): Promise<NotificationPrefs>;
  updateNotificationPrefs(prefs: NotificationPrefs, idToken?: string): Promise<NotificationPrefs>;
  getPushSubscriptionStatus(idToken?: string): Promise<PushSubscriptionStatus>;
  savePushSubscription(input: PushSubscriptionInput, idToken?: string): Promise<{ subscribed: boolean; count: number }>;
  removePushSubscription(
    endpoint?: string,
    idToken?: string,
  ): Promise<{ removed: number; subscribed: boolean; count: number }>;
  getPet(idToken?: string): Promise<PetProfile | null>;
  savePet(pet: PetProfile, idToken?: string): Promise<PetProfile>;
  getPartnerProgress(idToken?: string): Promise<PartnerProgressMap>;
  setPartnerSkin(
    species: PetSpecies,
    skin: PartnerSkinId,
    idToken?: string,
  ): Promise<{ species: PetSpecies; xp: number; activeSkin: PartnerSkinId }>;
  createMcpToken(label: string, scopes: McpScope, idToken?: string): Promise<CreatedMcpToken>;
  listMcpTokens(idToken?: string): Promise<McpTokenRecord[]>;
  revokeMcpToken(tokenId: string, idToken?: string): Promise<void>;
  getBadgeUnlocks(idToken?: string): Promise<PersistedBadgeUnlocks>;
  syncBadgeUnlocks(input: { badges: string[]; companions: string[] }, idToken?: string): Promise<PersistedBadgeUnlocks>;
  getMemberProfile(
    userId?: string,
    idToken?: string,
  ): Promise<{ profile: EditableMemberProfile | VisibleProfileSnapshot; isSelf: boolean; displayName?: string }>;
  updateMyProfile(
    profile: EditableMemberProfile,
    idToken?: string,
    displayName?: string,
  ): Promise<EditableMemberProfile>;
  getCommunityState(idToken?: string): Promise<CommunityState>;
  toggleFollow(
    targetUserId: string,
    idToken?: string,
  ): Promise<{ following: boolean; followingIds: string[]; followerIds: string[] }>;
  createGymGroup(input: { name: string; memberIds: string[] }, idToken?: string): Promise<GymGroup>;
  addGroupMember(groupId: string, memberId: string, idToken?: string): Promise<GymGroup>;
  removeGroupMember(groupId: string, memberId: string, idToken?: string): Promise<GymGroup>;
  deleteGymGroup(groupId: string, idToken?: string): Promise<void>;
  scheduleGroupSession(
    input: { groupId: string; title: string; date: string; time: string; location?: string },
    idToken?: string,
  ): Promise<GroupSession>;
  setSessionRsvp(sessionId: string, status: RsvpStatus, idToken?: string): Promise<GroupSession>;
  getCommunitiesState(
    idToken?: string,
  ): Promise<CommunitiesState & { viewerId?: string; memberDisplayMap?: Record<string, string> }>;
  createCommunity(
    input: { name: string; description?: string; visibility?: CommunityVisibility; invitedIds?: string[] },
    idToken?: string,
  ): Promise<Community>;
  joinCommunity(communityId: string, idToken?: string): Promise<Community>;
  leaveCommunity(communityId: string, idToken?: string): Promise<Community>;
  deleteCommunity(communityId: string, idToken?: string): Promise<void>;
  setCommunityOperator(
    communityId: string,
    memberId: string,
    isOperator: boolean,
    idToken?: string,
  ): Promise<Community>;
  inviteToCommunityEvent(eventId: string, inviteeId: string, idToken?: string): Promise<CommunityEvent>;
  createCommunityEvent(
    input: {
      communityId: string;
      title: string;
      description?: string;
      date: string;
      time: string;
      location?: string;
      visibility: CommunityVisibility;
      invitedIds?: string[];
    },
    idToken?: string,
  ): Promise<CommunityEvent>;
  rsvpCommunityEvent(eventId: string, status: CommunityEventRsvp, idToken?: string): Promise<CommunityEvent>;
  listTrainingPlans(idToken?: string): Promise<TrainingPlan[]>;
  createTrainingPlan(input: CreateTrainingPlanInput, idToken?: string): Promise<TrainingPlan>;
  updateTrainingPlan(input: UpdateTrainingPlanInput, idToken?: string): Promise<TrainingPlan>;
  deleteTrainingPlan(planId: string, idToken?: string): Promise<void>;
};

// The script refuses these for good: sending the same item again will never work.
export const isPermanentRejection = (error: unknown) =>
  error instanceof ApiError && (error.code === 'bad_request' || error.code === 'conflict');

export function createApiClient(options: {
  url: string;
  getIdToken: () => string | null;
  // Looks up the global fetch at call time, not when the client is made.
  fetchFn?: typeof fetch;
}): ApiClient {
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));

  async function call(action: string, extra: Record<string, unknown>, tokenSnapshot?: string): Promise<any> {
    if (!options.url) throw new ApiError('not_configured');
    const idToken = tokenSnapshot ?? options.getIdToken();
    if (!idToken) throw new AuthError('No ID token');
    // text/plain is a "simple" request, so the browser sends no CORS preflight; Apps Script answers
    // through a redirect, which fetch follows.
    const res = await fetchFn(options.url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, idToken, ...extra }),
    });
    if (!res.ok) throw new ApiError(`http_${res.status}`);
    let data: any;
    try {
      data = await res.json();
    } catch {
      throw new ApiError('bad_response');
    }
    if (!data || typeof data !== 'object' || typeof data.ok !== 'boolean') throw new ApiError('bad_response');
    if (data.ok) return data;
    if (data.error === 'unauthenticated') throw new AuthError(data.error);
    if (data.error === 'not_member') throw new NotMemberError(data.error);
    throw new ApiError(typeof data.error === 'string' ? data.error : 'unknown');
  }

  return {
    async whoami(idToken) {
      const data = await call('whoami', {}, idToken);
      const res: WhoAmI = { displayName: String(data.displayName) };
      if (typeof data.sessionToken === 'string' && typeof data.sessionExpiresAt === 'number') {
        res.sessionToken = data.sessionToken;
        res.sessionExpiresAt = data.sessionExpiresAt;
      }
      return res;
    },
    async exercises(idToken) {
      const data = await call('exercises', {}, idToken);
      return data.exercises ?? [];
    },
    async addExercise(exercise, idToken) {
      const data = await call('addExercise', { exercise }, idToken);
      if (!data.exercise || typeof data.exercise.id !== 'string') throw new ApiError('bad_response');
      return data.exercise;
    },
    async saveWorkout(workout, idToken) {
      await call('saveWorkout', { workout }, idToken);
    },
    async convertVoiceNotes(workoutId, idToken) {
      const data = await call('convertVoiceNotes', { workoutId }, idToken);
      return { converted: typeof data.converted === 'number' ? data.converted : 0 };
    },
    async transcribeVoice(input, idToken) {
      const data = await call('transcribeVoice', input, idToken);
      return typeof data.text === 'string' ? data.text : '';
    },
    async deleteWorkout(workoutId, idToken) {
      await call('deleteWorkout', { workoutId }, idToken);
    },
    async updateWorkoutSets(workoutId, sets, idToken) {
      await call('updateWorkoutSets', { workoutId, sets }, idToken);
    },
    async history(idToken) {
      const data = await call('history', {}, idToken);
      return { workouts: data.workouts ?? [] };
    },
    async feed(cursor, idToken) {
      const data = await call('feed', cursor ? { cursor } : {}, idToken);
      const memberProfiles =
        data.memberProfiles && typeof data.memberProfiles === 'object'
          ? (data.memberProfiles as Record<string, VisibleProfileSnapshot>)
          : undefined;
      return { items: data.items ?? [], nextCursor: data.nextCursor ?? null, memberProfiles };
    },
    async toggleReaction(workoutId, emoji, idToken) {
      const data = await call('toggleReaction', { workoutId, emoji }, idToken);
      return { active: Boolean(data.active), emoji: (data.emoji ?? null) as ReactionEmoji | null };
    },
    async addComment(workoutId, body, idToken) {
      const data = await call('addComment', { workoutId, body }, idToken);
      if (!data.comment || typeof data.comment.id !== 'string') throw new ApiError('bad_response');
      return data.comment;
    },
    async deleteComment(commentId, idToken) {
      await call('deleteComment', { commentId }, idToken);
    },
    async listNotifications(idToken) {
      const data = await call('listNotifications', {}, idToken);
      return {
        notifications: Array.isArray(data.notifications) ? data.notifications : [],
        unread_count: typeof data.unread_count === 'number' ? data.unread_count : 0,
      };
    },
    async markNotificationsRead(opts, idToken) {
      const data = await call('markNotificationsRead', opts, idToken);
      return { updated: typeof data.updated === 'number' ? data.updated : 0 };
    },
    async getNotificationPrefs(idToken) {
      const data = await call('getNotificationPrefs', {}, idToken);
      if (!data.prefs || typeof data.prefs !== 'object') throw new ApiError('bad_response');
      return data.prefs as NotificationPrefs;
    },
    async updateNotificationPrefs(prefs, idToken) {
      const data = await call('updateNotificationPrefs', prefs, idToken);
      if (!data.prefs || typeof data.prefs !== 'object') throw new ApiError('bad_response');
      return data.prefs as NotificationPrefs;
    },
    async getPushSubscriptionStatus(idToken) {
      const data = await call('getPushSubscriptionStatus', {}, idToken);
      return {
        subscribed: Boolean(data.subscribed),
        count: typeof data.count === 'number' ? data.count : 0,
        endpoints: Array.isArray(data.endpoints) ? (data.endpoints as string[]) : [],
      };
    },
    async savePushSubscription(input, idToken) {
      const data = await call('savePushSubscription', input, idToken);
      return {
        subscribed: Boolean(data.subscribed),
        count: typeof data.count === 'number' ? data.count : 0,
      };
    },
    async removePushSubscription(endpoint, idToken) {
      const data = await call('removePushSubscription', endpoint ? { endpoint } : {}, idToken);
      return {
        removed: typeof data.removed === 'number' ? data.removed : 0,
        subscribed: Boolean(data.subscribed),
        count: typeof data.count === 'number' ? data.count : 0,
      };
    },
    async getPet(idToken) {
      const data = await call('getPet', {}, idToken);
      if (data.pet === null || data.pet === undefined) return null;
      if (typeof data.pet !== 'object') throw new ApiError('bad_response');
      return data.pet as PetProfile;
    },
    async savePet(pet, idToken) {
      const data = await call('savePet', pet, idToken);
      if (!data.pet || typeof data.pet !== 'object') throw new ApiError('bad_response');
      return data.pet as PetProfile;
    },
    async getPartnerProgress(idToken) {
      const data = await call('getPartnerProgress', {}, idToken);
      const raw = data.progress && typeof data.progress === 'object' ? (data.progress as Record<string, any>) : {};
      const out: PartnerProgressMap = {};
      for (const sp of PET_SPECIES_LIST) {
        const entry = raw[sp];
        if (entry && typeof entry === 'object') {
          const rawSkin = entry.active_skin ?? entry.activeSkin;
          out[sp] = {
            species: sp,
            xp: typeof entry.xp === 'number' && Number.isFinite(entry.xp) ? Math.max(0, Math.floor(entry.xp)) : 0,
            activeSkin: isPartnerSkinId(rawSkin) ? rawSkin : 'classic',
          };
        }
      }
      return out;
    },
    async setPartnerSkin(species, skin, idToken) {
      const data = await call('setPartnerSkin', { species, skin }, idToken);
      return {
        species,
        xp: typeof data.xp === 'number' && Number.isFinite(data.xp) ? Math.max(0, Math.floor(data.xp)) : 0,
        activeSkin: isPartnerSkinId(data.active_skin) ? data.active_skin : 'classic',
      };
    },
    async createMcpToken(label, scopes, idToken) {
      const data = await call('createMcpToken', { label, scopes }, idToken);
      if (typeof data.token !== 'string' || !data.record || typeof data.record !== 'object') {
        throw new ApiError('bad_response');
      }
      return { token: data.token, record: data.record as McpTokenRecord };
    },
    async listMcpTokens(idToken) {
      const data = await call('listMcpTokens', {}, idToken);
      return Array.isArray(data.tokens) ? (data.tokens as McpTokenRecord[]) : [];
    },
    async revokeMcpToken(tokenId, idToken) {
      await call('revokeMcpToken', { tokenId }, idToken);
    },
    async getBadgeUnlocks(idToken) {
      const data = await call('getBadgeUnlocks', {}, idToken);
      if (!data.unlocks || typeof data.unlocks !== 'object') throw new ApiError('bad_response');
      const u = data.unlocks as Partial<PersistedBadgeUnlocks>;
      return {
        badges: u.badges && typeof u.badges === 'object' ? u.badges : {},
        companions: u.companions && typeof u.companions === 'object' ? u.companions : {},
      };
    },
    async syncBadgeUnlocks(input, idToken) {
      const data = await call('syncBadgeUnlocks', input, idToken);
      if (!data.unlocks || typeof data.unlocks !== 'object') throw new ApiError('bad_response');
      const u = data.unlocks as Partial<PersistedBadgeUnlocks>;
      return {
        badges: u.badges && typeof u.badges === 'object' ? u.badges : {},
        companions: u.companions && typeof u.companions === 'object' ? u.companions : {},
      };
    },
    async getMemberProfile(userId, idToken) {
      const data = await call('getMemberProfile', userId ? { userId } : {}, idToken);
      if (!data.profile || typeof data.profile !== 'object') throw new ApiError('bad_response');
      return {
        profile: data.profile as EditableMemberProfile | VisibleProfileSnapshot,
        isSelf: Boolean(data.isSelf),
        ...(typeof data.displayName === 'string' ? { displayName: data.displayName } : {}),
      };
    },
    async updateMyProfile(profile, idToken, displayName) {
      const data = await call(
        'updateMyProfile',
        { profile, ...(displayName !== undefined ? { displayName } : {}) },
        idToken,
      );
      if (!data.profile || typeof data.profile !== 'object') throw new ApiError('bad_response');
      return data.profile as EditableMemberProfile;
    },
    async getCommunityState(idToken) {
      const data = await call('getCommunityState', {}, idToken);
      if (!data.state || typeof data.state !== 'object') throw new ApiError('bad_response');
      const raw = data.state as Record<string, unknown>;
      const followingIds = Array.isArray(raw.following)
        ? (raw.following as string[])
        : Array.isArray(raw.followingIds)
          ? (raw.followingIds as string[])
          : [];
      const followerIds = Array.isArray(raw.followers)
        ? (raw.followers as string[])
        : Array.isArray(raw.followerIds)
          ? (raw.followerIds as string[])
          : [];
      const memberDisplayMap: Record<string, string> = {};
      const groups = Array.isArray(raw.groups)
        ? raw.groups.map((g) => {
            if (!g || typeof g !== 'object') return g;
            const obj = g as Record<string, unknown>;
            const memberUserIds = Array.isArray(obj.memberIds) ? (obj.memberIds as string[]) : undefined;
            const memberIds = Array.isArray(obj.memberNames)
              ? (obj.memberNames as string[])
              : Array.isArray(obj.memberIds)
                ? (obj.memberIds as string[])
                : [];
            if (memberUserIds && Array.isArray(obj.memberNames)) {
              for (let i = 0; i < memberUserIds.length; i++) {
                const uid = memberUserIds[i];
                const name = (obj.memberNames as string[])[i];
                if (typeof uid === 'string' && uid && typeof name === 'string' && name) {
                  memberDisplayMap[uid] = name;
                }
              }
            }
            return { ...obj, memberIds, ...(memberUserIds ? { memberUserIds } : {}) } as GymGroup;
          })
        : [];
      const sessions = Array.isArray(raw.sessions)
        ? raw.sessions.map((s) => {
            if (!s || typeof s !== 'object') return s;
            const obj = s as Record<string, unknown>;
            const rsvpsByUserId =
              obj.rsvps && typeof obj.rsvps === 'object' ? (obj.rsvps as Record<string, RsvpStatus>) : undefined;
            const rsvps =
              obj.rsvpNames && typeof obj.rsvpNames === 'object'
                ? (obj.rsvpNames as Record<string, RsvpStatus>)
                : (rsvpsByUserId ?? {});
            return { ...obj, rsvps, ...(rsvpsByUserId ? { rsvpsByUserId } : {}) } as GroupSession;
          })
        : [];
      return {
        followingIds,
        followerIds,
        groups: groups as GymGroup[],
        sessions: sessions as GroupSession[],
        ...(Object.keys(memberDisplayMap).length > 0 ? { memberDisplayMap } : {}),
      };
    },
    async toggleFollow(targetUserId, idToken) {
      const data = await call('toggleFollow', { targetUserId }, idToken);
      return {
        following: Boolean(data.following),
        followingIds: Array.isArray(data.followingNames)
          ? (data.followingNames as string[])
          : Array.isArray(data.followingIds)
            ? (data.followingIds as string[])
            : [],
        followerIds: Array.isArray(data.followerNames)
          ? (data.followerNames as string[])
          : Array.isArray(data.followerIds)
            ? (data.followerIds as string[])
            : [],
      };
    },
    async createGymGroup(input, idToken) {
      const data = await call('createGymGroup', input, idToken);
      if (!data.group || typeof data.group !== 'object') throw new ApiError('bad_response');
      const raw = data.group as Record<string, unknown>;
      const memberIds = Array.isArray(raw.memberNames)
        ? (raw.memberNames as string[])
        : Array.isArray(raw.memberIds)
          ? (raw.memberIds as string[])
          : [];
      return { ...raw, memberIds } as GymGroup;
    },
    async addGroupMember(groupId, memberId, idToken) {
      const data = await call('addGroupMember', { groupId, memberId }, idToken);
      if (!data.group || typeof data.group !== 'object') throw new ApiError('bad_response');
      return data.group as GymGroup;
    },
    async removeGroupMember(groupId, memberId, idToken) {
      const data = await call('removeGroupMember', { groupId, memberId }, idToken);
      if (!data.group || typeof data.group !== 'object') throw new ApiError('bad_response');
      return data.group as GymGroup;
    },
    async deleteGymGroup(groupId, idToken) {
      await call('deleteGymGroup', { groupId }, idToken);
    },
    async scheduleGroupSession(input, idToken) {
      const data = await call('scheduleGroupSession', input, idToken);
      if (!data.session || typeof data.session !== 'object') throw new ApiError('bad_response');
      const raw = data.session as Record<string, unknown>;
      const rsvpsByUserId =
        raw.rsvps && typeof raw.rsvps === 'object' ? (raw.rsvps as Record<string, RsvpStatus>) : undefined;
      const rsvps =
        raw.rsvpNames && typeof raw.rsvpNames === 'object'
          ? (raw.rsvpNames as Record<string, RsvpStatus>)
          : (rsvpsByUserId ?? {});
      return { ...raw, rsvps, ...(rsvpsByUserId ? { rsvpsByUserId } : {}) } as GroupSession;
    },
    async setSessionRsvp(sessionId, status, idToken) {
      const data = await call('setSessionRsvp', { sessionId, status }, idToken);
      if (!data.session || typeof data.session !== 'object') throw new ApiError('bad_response');
      const raw = data.session as Record<string, unknown>;
      const rsvpsByUserId =
        raw.rsvps && typeof raw.rsvps === 'object' ? (raw.rsvps as Record<string, RsvpStatus>) : undefined;
      const rsvps =
        raw.rsvpNames && typeof raw.rsvpNames === 'object'
          ? (raw.rsvpNames as Record<string, RsvpStatus>)
          : (rsvpsByUserId ?? {});
      return { ...raw, rsvps, ...(rsvpsByUserId ? { rsvpsByUserId } : {}) } as GroupSession;
    },
    async getCommunitiesState(idToken) {
      const data = await call('getCommunitiesState', {}, idToken);
      if (!data.state || typeof data.state !== 'object') throw new ApiError('bad_response');
      const state = data.state as CommunitiesState;
      const viewerId = typeof data.viewerId === 'string' && data.viewerId.trim() ? data.viewerId.trim() : undefined;
      const memberDisplayMap =
        data.memberDisplayMap && typeof data.memberDisplayMap === 'object'
          ? (data.memberDisplayMap as Record<string, string>)
          : undefined;
      return {
        ...state,
        ...(viewerId ? { viewerId } : {}),
        ...(memberDisplayMap ? { memberDisplayMap } : {}),
      };
    },
    async createCommunity(input, idToken) {
      const data = await call('createCommunity', input, idToken);
      if (!data.community || typeof data.community !== 'object') throw new ApiError('bad_response');
      return data.community as Community;
    },
    async joinCommunity(communityId, idToken) {
      const data = await call('joinCommunity', { communityId }, idToken);
      if (!data.community || typeof data.community !== 'object') throw new ApiError('bad_response');
      return data.community as Community;
    },
    async leaveCommunity(communityId, idToken) {
      const data = await call('leaveCommunity', { communityId }, idToken);
      if (!data.community || typeof data.community !== 'object') throw new ApiError('bad_response');
      return data.community as Community;
    },
    async deleteCommunity(communityId, idToken) {
      await call('deleteCommunity', { communityId }, idToken);
    },
    async setCommunityOperator(communityId, memberId, isOperator, idToken) {
      const data = await call('setCommunityOperator', { communityId, memberId, isOperator }, idToken);
      if (!data.community || typeof data.community !== 'object') throw new ApiError('bad_response');
      return data.community as Community;
    },
    async inviteToCommunityEvent(eventId, inviteeId, idToken) {
      const data = await call('inviteToCommunityEvent', { eventId, inviteeId }, idToken);
      if (!data.event || typeof data.event !== 'object') throw new ApiError('bad_response');
      return data.event as CommunityEvent;
    },
    async createCommunityEvent(input, idToken) {
      const data = await call('createCommunityEvent', input, idToken);
      if (!data.event || typeof data.event !== 'object') throw new ApiError('bad_response');
      return data.event as CommunityEvent;
    },
    async rsvpCommunityEvent(eventId, status, idToken) {
      const data = await call('rsvpCommunityEvent', { eventId, status }, idToken);
      if (!data.event || typeof data.event !== 'object') throw new ApiError('bad_response');
      return data.event as CommunityEvent;
    },
    async listTrainingPlans(idToken) {
      const data = await call('listTrainingPlans', {}, idToken);
      return Array.isArray(data.plans) ? (data.plans as TrainingPlan[]) : [];
    },
    async createTrainingPlan(input, idToken) {
      const data = await call('createTrainingPlan', input, idToken);
      if (!data.plan || typeof data.plan !== 'object') throw new ApiError('bad_response');
      return data.plan as TrainingPlan;
    },
    async updateTrainingPlan(input, idToken) {
      const data = await call('updateTrainingPlan', input, idToken);
      if (!data.plan || typeof data.plan !== 'object') throw new ApiError('bad_response');
      return data.plan as TrainingPlan;
    },
    async deleteTrainingPlan(planId, idToken) {
      await call('deleteTrainingPlan', { planId }, idToken);
    },
  };
}
