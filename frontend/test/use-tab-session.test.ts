jest.mock('@/infra/auth', () => ({
  getSession: jest.fn(() => undefined),
  getSignedInUser: jest.fn(() => null),
  onSessionChange: jest.fn(() => () => {}),
}));
jest.mock('@/infra/log-preferences', () => ({
  loadLogPreferences: jest.fn(async () => ({ language: 'en-US', weightUnit: 'kg' })),
  subscribeLanguage: jest.fn(() => () => {}),
  subscribeWeightUnit: jest.fn(() => () => {}),
}));
jest.mock('@/infra/services', () => ({
  AccountChangedError: class AccountChangedError extends Error {
    constructor() {
      super('Account changed');
      this.name = 'AccountChangedError';
    }
  },
}));
jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  useFocusEffect: jest.fn(),
}));

import { runForSession } from '@/hooks/useTabSession';
import { AccountChangedError } from '@/infra/services';

describe('runForSession (#39)', () => {
  test('applies result and returns true when session generation is unchanged', async () => {
    const generation = 3;
    const apply = jest.fn();

    const applied = await runForSession(async () => 'payload', apply, {
      getGeneration: () => generation,
    });

    expect(applied).toBe(true);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith('payload');
  });

  test('ignores stale result and returns false when session generation changes in flight', async () => {
    let generation: number | undefined = 1;
    const apply = jest.fn();

    const applied = await runForSession(
      async () => {
        generation = 2;
        return 'stale-payload';
      },
      apply,
      { getGeneration: () => generation },
    );

    expect(applied).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  test('ignores result when user signs out mid-flight (generation becomes undefined)', async () => {
    let generation: number | undefined = 5;
    const apply = jest.fn();

    const applied = await runForSession(
      async () => {
        generation = undefined;
        return 'private-data';
      },
      apply,
      { getGeneration: () => generation },
    );

    expect(applied).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  test('swallows AccountChangedError and returns false', async () => {
    const apply = jest.fn();

    const applied = await runForSession(
      async () => {
        throw new AccountChangedError();
      },
      apply,
      { getGeneration: () => 1 },
    );

    expect(applied).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  test('rethrows unexpected errors', async () => {
    const apply = jest.fn();

    await expect(
      runForSession(
        async () => {
          throw new Error('boom');
        },
        apply,
        { getGeneration: () => 1 },
      ),
    ).rejects.toThrow('boom');
    expect(apply).not.toHaveBeenCalled();
  });
});
