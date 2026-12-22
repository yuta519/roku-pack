import type { OpenWorkout } from '@/domain/current-workout';

export const DEFAULT_IDLE_MINUTES = 30;
export const IDLE_TIMEOUT_OPTIONS = [15, 30, 60, 0] as const;
export const AUTO_FINISH_GRACE_MS = 30 * 60_000;

export type IdleStatus =
  | { state: 'active' }
  | { state: 'ask'; idleMinutes: number }
  | { state: 'waiting'; remainingMinutes: number }
  | { state: 'autoFinish' };

export function lastActivityMs(workout: OpenWorkout, lastEditMs: number | null): number {
  const times = [Date.parse(workout.started_at), ...workout.items.map((i) => Date.parse(i.created_at))];
  if (lastEditMs !== null && Number.isFinite(lastEditMs)) times.push(lastEditMs);
  return Math.max(...times.filter((t) => Number.isFinite(t)));
}

export function evaluateIdleWorkout(params: {
  workout: OpenWorkout | null;
  lastEditMs: number | null;
  promptedAtMs: number | null;
  idleMinutes: number;
  nowMs: number;
}): IdleStatus {
  const { workout, lastEditMs, promptedAtMs, idleMinutes, nowMs } = params;
  if (!workout || idleMinutes <= 0) return { state: 'active' };

  const lastMs = lastActivityMs(workout, lastEditMs);
  const idleMs = nowMs - lastMs;
  const thresholdMs = idleMinutes * 60_000;

  if (idleMs < thresholdMs) return { state: 'active' };
  if (promptedAtMs === null) return { state: 'ask', idleMinutes: Math.floor(idleMs / 60_000) };

  const elapsedSincePrompt = nowMs - promptedAtMs;
  if (elapsedSincePrompt >= AUTO_FINISH_GRACE_MS) return { state: 'autoFinish' };

  const remainingMinutes = Math.max(1, Math.ceil((AUTO_FINISH_GRACE_MS - elapsedSincePrompt) / 60_000));
  return { state: 'waiting', remainingMinutes };
}
