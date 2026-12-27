import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DEFAULT_EDITABLE_PROFILE,
  DEFAULT_PROFILE_VISIBILITY,
  EDITABLE_PROFILE_STORAGE_KEY,
  type EditableMemberProfile,
  sanitizeEditableProfile,
} from '@/domain/editable-profile';

type EditableProfileListener = (profile: EditableMemberProfile) => void;
const listeners = new Set<EditableProfileListener>();

export function subscribeEditableProfile(listener: EditableProfileListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(profile: EditableMemberProfile) {
  for (const listener of listeners) {
    listener(profile);
  }
}

export async function loadEditableProfile(): Promise<EditableMemberProfile> {
  try {
    const raw = await AsyncStorage.getItem(EDITABLE_PROFILE_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_EDITABLE_PROFILE, visibility: { ...DEFAULT_PROFILE_VISIBILITY } };
    }
    return sanitizeEditableProfile(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return { ...DEFAULT_EDITABLE_PROFILE, visibility: { ...DEFAULT_PROFILE_VISIBILITY } };
  }
}

export async function saveEditableProfile(profile: EditableMemberProfile): Promise<EditableMemberProfile> {
  const clean = sanitizeEditableProfile(profile as unknown as Record<string, unknown>);
  await AsyncStorage.setItem(EDITABLE_PROFILE_STORAGE_KEY, JSON.stringify(clean));
  notify(clean);
  return clean;
}
