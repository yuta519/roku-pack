import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  COMMUNITY_STORAGE_KEY,
  type CommunityState,
  DEFAULT_COMMUNITY_STATE,
  sanitizeCommunityState,
} from '@/domain/community';

type CommunityListener = (state: CommunityState) => void;
const listeners = new Set<CommunityListener>();

export function subscribeCommunityState(listener: CommunityListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(state: CommunityState) {
  for (const listener of listeners) {
    listener(state);
  }
}

export async function loadCommunityState(): Promise<CommunityState> {
  try {
    const raw = await AsyncStorage.getItem(COMMUNITY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_COMMUNITY_STATE, followingIds: [], followerIds: [], groups: [], sessions: [] };
    return sanitizeCommunityState(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return { ...DEFAULT_COMMUNITY_STATE, followingIds: [], followerIds: [], groups: [], sessions: [] };
  }
}

export async function saveCommunityState(state: CommunityState): Promise<CommunityState> {
  const clean = sanitizeCommunityState(state as unknown as Record<string, unknown>);
  await AsyncStorage.setItem(COMMUNITY_STORAGE_KEY, JSON.stringify(clean));
  notify(clean);
  return clean;
}
