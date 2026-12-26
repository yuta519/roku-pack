import AsyncStorage from '@react-native-async-storage/async-storage';

import { sanitizeCustomAnalyticsCards, type AnalyticsCardConfig } from '@/domain/analytics-cards';
import { getSession } from '@/infra/auth';

const STORAGE_PREFIX = 'roku-pack.analyticsCards.';

function storageKey(): string | null {
  const sub = getSession()?.sub;
  return sub ? `${STORAGE_PREFIX}${sub}` : null;
}

export async function loadCustomAnalyticsCards(): Promise<AnalyticsCardConfig[]> {
  const key = storageKey();
  if (!key) return [];
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return [];
    return sanitizeCustomAnalyticsCards(JSON.parse(raw));
  } catch {
    return [];
  }
}

export async function saveCustomAnalyticsCards(cards: AnalyticsCardConfig[]): Promise<AnalyticsCardConfig[]> {
  const clean = sanitizeCustomAnalyticsCards(cards);
  const key = storageKey();
  if (key) {
    await AsyncStorage.setItem(key, JSON.stringify(clean));
  }
  return clean;
}
