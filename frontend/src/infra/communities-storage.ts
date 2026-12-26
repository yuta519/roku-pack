import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  COMMUNITIES_STORAGE_KEY,
  DEFAULT_COMMUNITIES_STATE,
  sanitizeCommunitiesState,
  type CommunitiesState,
} from '@/domain/communities';

type CommunitiesListener = (state: CommunitiesState) => void;
const listeners = new Set<CommunitiesListener>();

export function subscribeCommunitiesState(listener: CommunitiesListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(state: CommunitiesState) {
  for (const listener of listeners) {
    listener(state);
  }
}

export async function loadCommunitiesState(): Promise<CommunitiesState> {
  try {
    const raw = await AsyncStorage.getItem(COMMUNITIES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_COMMUNITIES_STATE, communities: [], events: [] };
    return sanitizeCommunitiesState(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return { ...DEFAULT_COMMUNITIES_STATE, communities: [], events: [] };
  }
}

export async function saveCommunitiesState(state: CommunitiesState): Promise<CommunitiesState> {
  const clean = sanitizeCommunitiesState(state as unknown as Record<string, unknown>);
  await AsyncStorage.setItem(COMMUNITIES_STORAGE_KEY, JSON.stringify(clean));
  notify(clean);
  return clean;
}
