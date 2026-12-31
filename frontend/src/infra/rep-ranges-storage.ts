import AsyncStorage from '@react-native-async-storage/async-storage';

import { type RepRange, type RepRangeMap, sanitizeRepRange, sanitizeRepRangeMap } from '@/domain/coaching';
import { getSession } from '@/infra/auth';

const STORAGE_PREFIX = 'roku-pack.repRanges.';
const listeners = new Set<(map: RepRangeMap) => void>();

function storageKey(): string | null {
  const sub = getSession()?.sub;
  return sub ? `${STORAGE_PREFIX}${sub}` : null;
}

function notify(map: RepRangeMap): void {
  for (const listener of listeners) {
    listener(map);
  }
}

export function subscribeExerciseRepRanges(listener: (map: RepRangeMap) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function loadExerciseRepRanges(): Promise<RepRangeMap> {
  const key = storageKey();
  if (!key) return {};
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return {};
    return sanitizeRepRangeMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export async function saveExerciseRepRange(exerciseId: string, range: RepRange | null): Promise<RepRangeMap> {
  const cleanId = exerciseId.trim();
  const current = await loadExerciseRepRanges();
  if (!cleanId) return current;

  const next: RepRangeMap = { ...current };
  if (range === null) {
    delete next[cleanId];
  } else {
    const valid = sanitizeRepRange(range);
    if (!valid) return current;
    next[cleanId] = valid;
  }

  const key = storageKey();
  if (key) {
    await AsyncStorage.setItem(key, JSON.stringify(next));
  }
  notify(next);
  return next;
}
