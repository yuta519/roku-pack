import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import type { WeightUnit } from '@/domain/weight-unit';
import { getSession, getSignedInUser } from '@/infra/auth';
import { loadLogPreferences, subscribeLanguage, subscribeWeightUnit } from '@/infra/log-preferences';
import { AccountChangedError } from '@/infra/services';
import type { SpeechLanguage } from '@/infra/speech';
import { useSessionChange } from '@/ui/use-session';

export type SessionGuardDeps = {
  getGeneration: () => number | undefined;
  isAccountChangedError?: (error: unknown) => boolean;
};

const defaultSessionGuardDeps: SessionGuardDeps = {
  getGeneration: () => getSession()?.generation,
  isAccountChangedError: (error) => error instanceof AccountChangedError,
};

/**
 * Pure helper: runs `work()` and invokes `apply(value)` only if the session
 * generation is unchanged when it resolves. Swallows `AccountChangedError`.
 */
export async function runForSession<T>(
  work: () => Promise<T>,
  apply: (value: T) => void,
  deps: SessionGuardDeps = defaultSessionGuardDeps,
): Promise<boolean> {
  const generation = deps.getGeneration();
  const isAccountChanged = deps.isAccountChangedError ?? ((error) => error instanceof AccountChangedError);
  try {
    const value = await work();
    if (deps.getGeneration() === generation) {
      apply(value);
      return true;
    }
    return false;
  } catch (error) {
    if (isAccountChanged(error)) return false;
    throw error;
  }
}

export function useTabSession() {
  const [language, setLanguage] = useState<SpeechLanguage>('en-US');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');

  useEffect(() => subscribeWeightUnit(setWeightUnit), []);
  useEffect(() => subscribeLanguage(setLanguage), []);

  const refreshPreferences = useCallback(() => {
    loadLogPreferences().then((p) => {
      setLanguage(p.language);
      setWeightUnit(p.weightUnit);
    });
  }, []);

  const ensureSignedIn = useCallback((): boolean => {
    if (!getSignedInUser()) {
      router.replace('/');
      return false;
    }
    return true;
  }, []);

  const forThisSession = useCallback(
    <T>(work: () => Promise<T>, apply: (value: T) => void) => runForSession(work, apply),
    [],
  );

  return {
    language,
    weightUnit,
    refreshPreferences,
    ensureSignedIn,
    forThisSession,
  };
}

/**
 * Subscribes a tab screen to both session changes (clearing private state then
 * reloading) and screen focus (reloading latest data).
 */
export function useTabLifecycle(onLoad: () => void, onReset: () => void) {
  useSessionChange(() => {
    onReset();
    onLoad();
  });

  useFocusEffect(
    useCallback(() => {
      onLoad();
    }, [onLoad]),
  );
}
