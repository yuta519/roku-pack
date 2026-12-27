import { addVoiceNote, startWorkout } from '@/domain/current-workout';
import { AUTO_FINISH_GRACE_MS, evaluateIdleWorkout, lastActivityMs } from '@/domain/idle-workout';

const START = Date.parse('2026-12-20T10:00:00Z');
const MIN = 60_000;

describe('idle workout detection', () => {
  test('is active before idle threshold or when disabled (0)', () => {
    const w = startWorkout(new Date(START), 'w-1');
    expect(
      evaluateIdleWorkout({
        workout: w,
        lastEditMs: null,
        promptedAtMs: null,
        idleMinutes: 30,
        nowMs: START + 29 * MIN,
      }),
    ).toEqual({
      state: 'active',
    });
    expect(
      evaluateIdleWorkout({
        workout: w,
        lastEditMs: null,
        promptedAtMs: null,
        idleMinutes: 0,
        nowMs: START + 120 * MIN,
      }),
    ).toEqual({
      state: 'active',
    });
  });

  test('asks once idle threshold passes and counts down 30 minutes before autoFinish', () => {
    const w = startWorkout(new Date(START), 'w-1');
    const askAt = START + 30 * MIN;
    expect(
      evaluateIdleWorkout({ workout: w, lastEditMs: null, promptedAtMs: null, idleMinutes: 30, nowMs: askAt }),
    ).toEqual({
      state: 'ask',
      idleMinutes: 30,
    });
    expect(
      evaluateIdleWorkout({
        workout: w,
        lastEditMs: null,
        promptedAtMs: askAt,
        idleMinutes: 30,
        nowMs: askAt + 10 * MIN,
      }),
    ).toEqual({
      state: 'waiting',
      remainingMinutes: 20,
    });
    expect(
      evaluateIdleWorkout({
        workout: w,
        lastEditMs: null,
        promptedAtMs: askAt,
        idleMinutes: 30,
        nowMs: askAt + AUTO_FINISH_GRACE_MS,
      }),
    ).toEqual({ state: 'autoFinish' });
  });

  test('lastActivityMs uses the latest item or draft edit timestamp', () => {
    const w0 = startWorkout(new Date(START), 'w-1');
    const added = addVoiceNote(w0, 'Bench 60kg', new Date(START + 15 * MIN));
    if (!added.ok) throw new Error('expected ok');
    expect(lastActivityMs(added.workout, null)).toBe(START + 15 * MIN);
    expect(lastActivityMs(added.workout, START + 25 * MIN)).toBe(START + 25 * MIN);
  });
});
