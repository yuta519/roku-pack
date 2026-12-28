const mockCheckMembership = jest.fn(async () => 'done');
const mockForgetSignedInUser = jest.fn();

jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
}));

jest.mock('@/infra/auth', () => ({
  forgetSignedInUser: () => mockForgetSignedInUser(),
}));

jest.mock('@/infra/services', () => ({
  services: {
    checkMembership: () => mockCheckMembership(),
  },
}));

jest.mock('@/ui/GoogleSignInButton', () => ({
  GoogleSignInButton: () => null,
}));

jest.mock('@/ui/i18n', () => ({
  useI18n: () => ({
    language: 'en-US',
    locale: 'en',
    t: (key: string) => {
      const map: Record<string, string> = {
        syncFailed: 'Could not sync, will retry.',
        appNotConfigured: 'The app is not set up yet.',
        notMemberMessage: 'This account is not on the friends list yet.',
        syncNeedsSignIn: 'Sign in again to send and see your workouts.',
        wrongAccountButton: 'Use another Google account',
      };
      return map[key] ?? key;
    },
  }),
}));

jest.mock('@/ui/styles', () => ({
  useStyles: () => new Proxy({}, { get: () => ({}) }),
}));

import { GoogleSignInButton } from '@/ui/GoogleSignInButton';
import { NotMember, SyncProblem } from '@/ui/SyncProblem';
import { collectText, findElements } from './component-harness';

describe('SyncProblem component (#42)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('when result === "needsSignIn", calls checkMembership() before calling onSignedIn()', async () => {
    const order: string[] = [];
    mockCheckMembership.mockImplementationOnce(async () => {
      order.push('checkMembership');
      return 'done';
    });
    const onSignedIn = jest.fn(() => {
      order.push('onSignedIn');
    });

    const tree = SyncProblem({ result: 'needsSignIn', onSignedIn });
    expect(collectText(tree)).toContain('Sign in again to send and see your workouts.');

    const button = findElements(tree, (el) => el.type === GoogleSignInButton)[0];
    expect(button).toBeDefined();
    await (button.props.onSignedIn as () => Promise<void>)();

    expect(mockCheckMembership).toHaveBeenCalledTimes(1);
    expect(onSignedIn).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['checkMembership', 'onSignedIn']);
  });

  test('renders failed message cleanly', () => {
    const tree = SyncProblem({ result: 'failed', onSignedIn: jest.fn() });
    expect(collectText(tree)).toBe('Could not sync, will retry.');
  });

  test('renders notConfigured message cleanly', () => {
    const tree = SyncProblem({ result: 'notConfigured', onSignedIn: jest.fn() });
    expect(collectText(tree)).toBe('The app is not set up yet.');
  });

  test('renders NotMember component when result === "notMember"', () => {
    const onSignedIn = jest.fn();
    const tree = SyncProblem({ result: 'notMember', onSignedIn });
    expect(tree).not.toBeNull();
    expect(findElements(tree, (el) => el.type === NotMember)).toHaveLength(1);
    const notMemberTree = NotMember({ onSignedIn });
    expect(collectText(notMemberTree)).toContain('This account is not on the friends list yet.');
  });

  test('returns null for offline and done', () => {
    expect(SyncProblem({ result: 'offline', onSignedIn: jest.fn() })).toBeNull();
    expect(SyncProblem({ result: 'done', onSignedIn: jest.fn() })).toBeNull();
  });
});
