import {
  createRestTimer,
  formatPresetLabel,
  formatRestSeconds,
  pauseRestTimer,
  REST_PRESETS,
  resetRestTimer,
  startRestTimer,
  tickRestTimer,
} from '@/domain/rest-timer';

describe('rest-timer domain', () => {
  test('createRestTimer initializes idle state with default 90s or custom duration', () => {
    expect(createRestTimer()).toEqual({
      status: 'idle',
      durationSec: 90,
      remainingSec: 90,
      endsAtMs: null,
    });
    expect(createRestTimer(120)).toEqual({
      status: 'idle',
      durationSec: 120,
      remainingSec: 120,
      endsAtMs: null,
    });
  });

  test('start, tick, pause, resume, and finish lifecycle', () => {
    const t0 = 1_000_000;
    const idle = createRestTimer(60);

    const running = startRestTimer(idle, t0);
    expect(running).toEqual({
      status: 'running',
      durationSec: 60,
      remainingSec: 60,
      endsAtMs: t0 + 60_000,
    });

    // 14.2 seconds elapsed -> ceil(45.8) = 46s remaining
    const ticked = tickRestTimer(running, t0 + 14_200);
    expect(ticked.status).toBe('running');
    expect(ticked.remainingSec).toBe(46);

    // Pause at 15s elapsed -> 45s remaining
    const paused = pauseRestTimer(running, t0 + 15_000);
    expect(paused).toEqual({
      status: 'paused',
      durationSec: 60,
      remainingSec: 45,
      endsAtMs: null,
    });

    // Ticking while paused does not change state
    expect(tickRestTimer(paused, t0 + 30_000)).toBe(paused);

    // Resume at t0 + 25_000 -> endsAtMs is 45s from resume time
    const resumed = startRestTimer(paused, t0 + 25_000);
    expect(resumed).toEqual({
      status: 'running',
      durationSec: 60,
      remainingSec: 45,
      endsAtMs: t0 + 25_000 + 45_000,
    });

    // Backgrounded past end -> transitions to 'done'
    const done = tickRestTimer(resumed, t0 + 80_000);
    expect(done).toEqual({
      status: 'done',
      durationSec: 60,
      remainingSec: 0,
      endsAtMs: null,
    });

    // Starting from done restarts full duration
    const restarted = startRestTimer(done, t0 + 81_000);
    expect(restarted).toEqual({
      status: 'running',
      durationSec: 60,
      remainingSec: 60,
      endsAtMs: t0 + 81_000 + 60_000,
    });
  });

  test('resetRestTimer resets to current or new duration', () => {
    const running = startRestTimer(createRestTimer(90), 5_000);
    expect(resetRestTimer(running)).toEqual({
      status: 'idle',
      durationSec: 90,
      remainingSec: 90,
      endsAtMs: null,
    });
    expect(resetRestTimer(running, 180)).toEqual({
      status: 'idle',
      durationSec: 180,
      remainingSec: 180,
      endsAtMs: null,
    });
  });

  test('formatRestSeconds and formatPresetLabel', () => {
    expect(formatRestSeconds(0)).toBe('0:00');
    expect(formatRestSeconds(45)).toBe('0:45');
    expect(formatRestSeconds(90)).toBe('1:30');
    expect(formatRestSeconds(180)).toBe('3:00');

    expect(REST_PRESETS).toEqual([60, 90, 120, 180]);
    expect(REST_PRESETS.map(formatPresetLabel)).toEqual(['60s', '90s', '2m', '3m']);
  });
});
