import type { FeedItem } from '@/domain/workout/types';

export type FeedScope = 'all' | 'following' | 'mutuals';
export type RsvpStatus = 'going' | 'maybe' | 'declined';

export type GymGroup = {
  id: string;
  name: string;
  memberIds: string[];
  memberUserIds?: string[];
  createdAt: string;
  createdBy?: string;
  createdByIsYou?: boolean;
};

export type GroupSession = {
  id: string;
  groupId: string;
  title: string;
  date: string;
  time: string;
  location: string;
  rsvps: Record<string, RsvpStatus>;
  rsvpsByUserId?: Record<string, RsvpStatus>;
  createdBy?: string;
  createdAt: string;
};

export type CommunityState = {
  followingIds: string[];
  followerIds: string[];
  groups: GymGroup[];
  sessions: GroupSession[];
  memberDisplayMap?: Record<string, string>;
};

export const COMMUNITY_STORAGE_KEY = 'roku-pack.communityGraph';
export const MAX_GROUP_NAME_CHARS = 48;
export const MAX_SESSION_TITLE_CHARS = 64;
export const MAX_SESSION_LOCATION_CHARS = 64;

export const DEFAULT_COMMUNITY_STATE: CommunityState = {
  followingIds: [],
  followerIds: [],
  groups: [],
  sessions: [],
};

function cleanHandle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim();
}

function uniqueSorted(ids: string[]): string[] {
  return Array.from(new Set(ids.map(cleanHandle).filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

function normalizeRsvps(raw: unknown): Record<string, RsvpStatus> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, RsvpStatus> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const id = cleanHandle(k);
    if (!id) continue;
    if (v === 'going' || v === 'maybe' || v === 'declined') {
      out[id] = v;
    }
  }
  return out;
}

// Sanitizes raw JSON into a clean CommunityState and strips any unknown or email/auth metadata.
export function sanitizeCommunityState(raw?: Record<string, unknown> | null): CommunityState {
  if (!raw || typeof raw !== 'object') {
    return { followingIds: [], followerIds: [], groups: [], sessions: [] };
  }
  const followingIds = Array.isArray(raw.followingIds)
    ? uniqueSorted(raw.followingIds.filter((x): x is string => typeof x === 'string'))
    : [];
  const followerIds = Array.isArray(raw.followerIds)
    ? uniqueSorted(raw.followerIds.filter((x): x is string => typeof x === 'string'))
    : [];

  const groups: GymGroup[] = [];
  if (Array.isArray(raw.groups)) {
    for (const g of raw.groups) {
      if (!g || typeof g !== 'object') continue;
      const obj = g as Record<string, unknown>;
      const id = cleanHandle(obj.id);
      const name = cleanHandle(obj.name).slice(0, MAX_GROUP_NAME_CHARS);
      if (!id || !name) continue;
      const memberIds = Array.isArray(obj.memberIds)
        ? uniqueSorted(obj.memberIds.filter((x): x is string => typeof x === 'string'))
        : [];
      const createdAt = typeof obj.createdAt === 'string' ? obj.createdAt : '';
      const createdBy = typeof obj.createdBy === 'string' && obj.createdBy.trim() ? obj.createdBy.trim() : undefined;
      const createdByIsYou = typeof obj.createdByIsYou === 'boolean' ? obj.createdByIsYou : undefined;
      groups.push({
        id,
        name,
        memberIds,
        createdAt,
        ...(createdBy ? { createdBy } : {}),
        ...(createdByIsYou !== undefined ? { createdByIsYou } : {}),
      });
    }
  }

  const sessions: GroupSession[] = [];
  if (Array.isArray(raw.sessions)) {
    for (const s of raw.sessions) {
      if (!s || typeof s !== 'object') continue;
      const obj = s as Record<string, unknown>;
      const id = cleanHandle(obj.id);
      const groupId = cleanHandle(obj.groupId);
      const title = cleanHandle(obj.title).slice(0, MAX_SESSION_TITLE_CHARS);
      if (!id || !groupId || !title) continue;
      sessions.push({
        id,
        groupId,
        title,
        date: typeof obj.date === 'string' ? obj.date.trim() : '',
        time: typeof obj.time === 'string' ? obj.time.trim() : '',
        location: typeof obj.location === 'string' ? obj.location.trim().slice(0, MAX_SESSION_LOCATION_CHARS) : '',
        rsvps: normalizeRsvps(obj.rsvps),
        createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : '',
      });
    }
  }

  return { followingIds, followerIds, groups, sessions };
}

export function isFollowing(state: Pick<CommunityState, 'followingIds'>, memberId: string): boolean {
  const id = cleanHandle(memberId);
  if (!id) return false;
  return state.followingIds.includes(id);
}

export function toggleFollow(state: CommunityState, memberId: string): CommunityState {
  const id = cleanHandle(memberId);
  if (!id) return state;
  const exists = state.followingIds.includes(id);
  const nextFollowing = exists ? state.followingIds.filter((x) => x !== id) : uniqueSorted([...state.followingIds, id]);
  return { ...state, followingIds: nextFollowing };
}

export function computeMutualFriends(followingIds: string[], followerIds: string[]): string[] {
  const followers = new Set(followerIds.map(cleanHandle).filter(Boolean));
  return uniqueSorted(followingIds.filter((id) => followers.has(cleanHandle(id))));
}

export function filterFeedByScope(
  items: FeedItem[],
  scope: FeedScope,
  followingIds: string[],
  viewerId: string,
  followerIds: string[] = [],
): FeedItem[] {
  if (scope === 'all') return items;
  const viewer = cleanHandle(viewerId);
  const allowed =
    scope === 'following'
      ? new Set(followingIds.map(cleanHandle).filter(Boolean))
      : new Set(computeMutualFriends(followingIds, followerIds));

  return items.filter((item) => item.isYou || item.author === viewer || allowed.has(cleanHandle(item.author)));
}

export function createGymGroup(
  state: CommunityState,
  nameRaw: string,
  memberIdsRaw: string[],
  now: Date = new Date(),
): { ok: true; state: CommunityState; group: GymGroup } | { ok: false; error: string } {
  const name = cleanHandle(nameRaw).slice(0, MAX_GROUP_NAME_CHARS);
  if (!name) return { ok: false, error: 'Enter a group name.' };

  const memberIds = uniqueSorted(memberIdsRaw);
  if (memberIds.length === 0) {
    return { ok: false, error: 'Select at least one mutual friend.' };
  }

  const mutualSet = new Set(computeMutualFriends(state.followingIds, state.followerIds));
  const nonMutual = memberIds.find((id) => !mutualSet.has(id));
  if (nonMutual) {
    return { ok: false, error: 'Groups can only include mutual friends.' };
  }

  const group: GymGroup = {
    id: `grp-${now.getTime()}-${state.groups.length + 1}`,
    name,
    memberIds,
    createdAt: now.toISOString(),
  };

  return {
    ok: true,
    group,
    state: { ...state, groups: [...state.groups, group] },
  };
}

export function addGroupMember(
  state: CommunityState,
  groupId: string,
  memberIdRaw: string,
): { ok: true; state: CommunityState } | { ok: false; error: string } {
  const memberId = cleanHandle(memberIdRaw);
  if (!memberId) return { ok: false, error: 'Invalid member handle.' };
  const target = state.groups.find((g) => g.id === groupId);
  if (!target) return { ok: false, error: 'Group not found.' };

  const mutualSet = new Set(computeMutualFriends(state.followingIds, state.followerIds));
  if (!mutualSet.has(memberId)) {
    return { ok: false, error: 'Only mutual friends can be added to a group.' };
  }

  if (target.memberIds.includes(memberId)) return { ok: true, state };
  return {
    ok: true,
    state: {
      ...state,
      groups: state.groups.map((g) =>
        g.id === groupId ? { ...g, memberIds: uniqueSorted([...g.memberIds, memberId]) } : g,
      ),
    },
  };
}

export function removeGroupMember(state: CommunityState, groupId: string, memberIdRaw: string): CommunityState {
  const memberId = cleanHandle(memberIdRaw);
  return {
    ...state,
    groups: state.groups.map((g) =>
      g.id === groupId ? { ...g, memberIds: g.memberIds.filter((id) => id !== memberId) } : g,
    ),
  };
}

export function deleteGymGroup(state: CommunityState, groupId: string): CommunityState {
  const id = cleanHandle(groupId);
  if (!id) return state;
  return {
    ...state,
    groups: state.groups.filter((g) => g.id !== id),
    sessions: state.sessions.filter((s) => s.groupId !== id),
  };
}

export function scheduleGroupSession(
  state: CommunityState,
  input: { groupId: string; title: string; date: string; time: string; location?: string },
  creatorId: string,
  now: Date = new Date(),
): { ok: true; state: CommunityState; session: GroupSession } | { ok: false; error: string } {
  const group = state.groups.find((g) => g.id === input.groupId);
  if (!group) return { ok: false, error: 'Select a valid group.' };

  const title = cleanHandle(input.title).slice(0, MAX_SESSION_TITLE_CHARS);
  if (!title) return { ok: false, error: 'Enter a session title.' };

  const date = cleanHandle(input.date);
  const time = cleanHandle(input.time);
  if (!date || !time) return { ok: false, error: 'Enter a date and time.' };

  const location = cleanHandle(input.location ?? '').slice(0, MAX_SESSION_LOCATION_CHARS);
  const creator = cleanHandle(creatorId);
  const rsvps: Record<string, RsvpStatus> = creator ? { [creator]: 'going' } : {};

  const session: GroupSession = {
    id: `ses-${now.getTime()}-${state.sessions.length + 1}`,
    groupId: group.id,
    title,
    date,
    time,
    location,
    rsvps,
    createdAt: now.toISOString(),
  };

  return {
    ok: true,
    session,
    state: { ...state, sessions: [...state.sessions, session] },
  };
}

export function setSessionRsvp(
  state: CommunityState,
  sessionId: string,
  memberIdRaw: string,
  status: RsvpStatus,
): CommunityState {
  const memberId = cleanHandle(memberIdRaw);
  if (!memberId) return state;
  return {
    ...state,
    sessions: state.sessions.map((s) => (s.id === sessionId ? { ...s, rsvps: { ...s.rsvps, [memberId]: status } } : s)),
  };
}

export function parseSessionTimestamp(session: Pick<GroupSession, 'date' | 'time'>): number | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(session.date.trim());
  if (!dateMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);

  let hour = 23;
  let minute = 59;
  const timeRaw = session.time.trim();
  if (timeRaw) {
    const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(timeRaw);
    if (timeMatch) {
      const h = Number(timeMatch[1]);
      const m = Number(timeMatch[2]);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        hour = h;
        minute = m;
      }
    }
  }

  const d = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d.getTime();
}

export function isSessionPast(session: Pick<GroupSession, 'date' | 'time'>, now: Date = new Date()): boolean {
  const ts = parseSessionTimestamp(session);
  if (ts === null) return false;
  return ts < now.getTime();
}

export function splitSessionsByTime(
  sessions: GroupSession[],
  now: Date = new Date(),
): { upcoming: GroupSession[]; past: GroupSession[] } {
  const nowMs = now.getTime();
  const upcoming: { s: GroupSession; ts: number | null }[] = [];
  const past: { s: GroupSession; ts: number }[] = [];

  for (const s of sessions) {
    const ts = parseSessionTimestamp(s);
    if (ts !== null && ts < nowMs) {
      past.push({ s, ts });
    } else {
      upcoming.push({ s, ts });
    }
  }

  upcoming.sort((a, b) => {
    if (a.ts === null && b.ts === null) return a.s.createdAt.localeCompare(b.s.createdAt);
    if (a.ts === null) return 1;
    if (b.ts === null) return -1;
    if (a.ts !== b.ts) return a.ts - b.ts;
    return a.s.createdAt.localeCompare(b.s.createdAt);
  });

  past.sort((a, b) => {
    if (a.ts !== b.ts) return b.ts - a.ts;
    return b.s.createdAt.localeCompare(a.s.createdAt);
  });

  return {
    upcoming: upcoming.map((item) => item.s),
    past: past.map((item) => item.s),
  };
}

export function nextUpcomingSessionForGroup(
  sessions: GroupSession[],
  groupId: string,
  now: Date = new Date(),
): GroupSession | null {
  const { upcoming } = splitSessionsByTime(
    sessions.filter((s) => s.groupId === groupId),
    now,
  );
  return upcoming[0] ?? null;
}

export function groupNameForSession(session: Pick<GroupSession, 'groupId'>, groups: GymGroup[]): string | null {
  const match = groups.find((g) => g.id === session.groupId);
  return match ? match.name : null;
}

export type SessionRsvpSummary = {
  going: string[];
  maybe: string[];
  declined: string[];
  pending: string[];
};

export type SummarizeSessionRsvpsOptions = {
  viewerId?: string | null;
  memberDisplayMap?: Record<string, string>;
};

export function summarizeSessionRsvps(
  session: Pick<GroupSession, 'groupId' | 'rsvps' | 'rsvpsByUserId'>,
  groups: GymGroup[],
  viewerHandle?: string,
  options?: SummarizeSessionRsvpsOptions,
): SessionRsvpSummary {
  const group = groups.find((g) => g.id === session.groupId);
  const rsvpsById = session.rsvpsByUserId;

  // Prefer stable user_id keys when available so display-name updates never duplicate a member.
  if (rsvpsById && (group?.memberUserIds || options?.viewerId)) {
    const idRoster = new Set<string>();
    const displayById: Record<string, string> = { ...(options?.memberDisplayMap ?? {}) };

    if (group?.memberUserIds) {
      for (let i = 0; i < group.memberUserIds.length; i++) {
        const uid = cleanHandle(group.memberUserIds[i]);
        if (!uid) continue;
        idRoster.add(uid);
        const mappedName = cleanHandle(group.memberIds[i]);
        if (mappedName && !displayById[uid]) displayById[uid] = mappedName;
      }
    }
    for (const uidRaw of Object.keys(rsvpsById)) {
      const uid = cleanHandle(uidRaw);
      if (uid) idRoster.add(uid);
    }
    const viewerId = cleanHandle(options?.viewerId ?? '');
    if (viewerId && group) {
      idRoster.add(viewerId);
    }

    // Match any remaining display name from session.rsvps (backend's authoritative rsvpNames)
    // when a user_id isn't in memberDisplayMap yet (e.g. session creator who updated display name).
    const usedNames = new Set(
      Array.from(idRoster)
        .map((uid) => displayById[uid])
        .filter((name): name is string => Boolean(name)),
    );
    const unmatchedRsvpNamesByStatus: Record<RsvpStatus, string[]> = { going: [], maybe: [], declined: [] };
    for (const [nameRaw, status] of Object.entries(session.rsvps)) {
      const name = cleanHandle(nameRaw);
      if (name && !usedNames.has(name)) {
        unmatchedRsvpNamesByStatus[status].push(name);
      }
    }
    for (const uid of idRoster) {
      if (displayById[uid]) continue;
      const status = rsvpsById[uid];
      if (status && unmatchedRsvpNamesByStatus[status].length === 1) {
        const inferred = unmatchedRsvpNamesByStatus[status].pop();
        if (inferred) displayById[uid] = inferred;
      } else if (uid === viewerId && cleanHandle(viewerHandle ?? '')) {
        displayById[uid] = cleanHandle(viewerHandle ?? '');
      } else {
        displayById[uid] = uid;
      }
    }

    const going: string[] = [];
    const maybe: string[] = [];
    const declined: string[] = [];
    const pending: string[] = [];

    for (const uid of idRoster) {
      const label = displayById[uid] || uid;
      const status = rsvpsById[uid];
      if (status === 'going') going.push(label);
      else if (status === 'maybe') maybe.push(label);
      else if (status === 'declined') declined.push(label);
      else pending.push(label);
    }

    const byName = (a: string, b: string) => a.localeCompare(b);
    return {
      going: going.sort(byName),
      maybe: maybe.sort(byName),
      declined: declined.sort(byName),
      pending: pending.sort(byName),
    };
  }

  const rosterSet = new Set<string>();
  if (group) {
    for (const id of group.memberIds) {
      const cleaned = cleanHandle(id);
      if (cleaned) rosterSet.add(cleaned);
    }
  }
  for (const id of Object.keys(session.rsvps)) {
    const cleaned = cleanHandle(id);
    if (cleaned) rosterSet.add(cleaned);
  }
  const viewer = cleanHandle(viewerHandle ?? '');
  if (viewer && group) {
    rosterSet.add(viewer);
  }

  const going: string[] = [];
  const maybe: string[] = [];
  const declined: string[] = [];
  const pending: string[] = [];

  for (const id of Array.from(rosterSet).sort((a, b) => a.localeCompare(b))) {
    const status = session.rsvps[id];
    if (status === 'going') going.push(id);
    else if (status === 'maybe') maybe.push(id);
    else if (status === 'declined') declined.push(id);
    else pending.push(id);
  }

  return { going, maybe, declined, pending };
}
