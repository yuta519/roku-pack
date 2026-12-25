export const REST_PRESETS = [60, 90, 120, 180] as const;

export type RestTimerStatus = 'idle' | 'running' | 'paused' | 'done';

export type RestTimerState = {
  status: RestTimerStatus;
  durationSec: number;
  remainingSec: number;
  endsAtMs: number | null;
};

const normalizeSec = (sec: number) => (Number.isFinite(sec) ? Math.max(0, Math.round(sec)) : 0);

export function createRestTimer(durationSec = 90): RestTimerState {
  const duration = normalizeSec(durationSec);
  return {
    status: 'idle',
    durationSec: duration,
    remainingSec: duration,
    endsAtMs: null,
  };
}

export function tickRestTimer(state: RestTimerState, nowMs: number): RestTimerState {
  if (state.status !== 'running' || state.endsAtMs === null) return state;
  const remainingMs = state.endsAtMs - nowMs;
  if (remainingMs <= 0) {
    return {
      status: 'done',
      durationSec: state.durationSec,
      remainingSec: 0,
      endsAtMs: null,
    };
  }
  const remainingSec = Math.ceil(remainingMs / 1000);
  if (remainingSec === state.remainingSec) return state;
  return {
    ...state,
    remainingSec,
  };
}

export function startRestTimer(state: RestTimerState, nowMs: number): RestTimerState {
  if (state.status === 'running') return tickRestTimer(state, nowMs);
  const remaining = state.status === 'paused' && state.remainingSec > 0 ? state.remainingSec : state.durationSec;
  if (remaining <= 0) {
    return {
      status: 'done',
      durationSec: state.durationSec,
      remainingSec: 0,
      endsAtMs: null,
    };
  }
  return {
    status: 'running',
    durationSec: state.durationSec,
    remainingSec: remaining,
    endsAtMs: nowMs + remaining * 1000,
  };
}

export function pauseRestTimer(state: RestTimerState, nowMs: number): RestTimerState {
  if (state.status !== 'running') return state;
  const ticked = tickRestTimer(state, nowMs);
  if (ticked.status === 'done') return ticked;
  return {
    ...ticked,
    status: 'paused',
    endsAtMs: null,
  };
}

export function resetRestTimer(state: RestTimerState, durationSec?: number): RestTimerState {
  return createRestTimer(durationSec ?? state.durationSec);
}

export function formatRestSeconds(sec: number): string {
  const clamped = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatPresetLabel(sec: number): string {
  if (sec >= 120 && sec % 60 === 0) return `${sec / 60}m`;
  return `${sec}s`;
}
