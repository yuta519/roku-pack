import { Pressable } from 'react-native';
import { createHookHarness } from './component-harness';

const mockHooks = createHookHarness();
const mockPush = jest.fn();
const mockLoadNotifications = jest.fn();
const mockMarkNotificationsRead = jest.fn(async (_payload: unknown) => ({ result: 'done' }));

jest.mock('expo-router', () => ({
  router: { push: (target: unknown) => mockPush(target) },
}));

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: (initial: unknown) => mockHooks.hooks.useState(initial as never),
    useEffect: (effect: () => undefined | (() => void), deps?: readonly unknown[]) =>
      mockHooks.hooks.useEffect(effect, deps),
    useRef: (initial: unknown) => mockHooks.hooks.useRef(initial),
    useMemo: (factory: () => unknown, deps: readonly unknown[]) => mockHooks.hooks.useMemo(factory, deps),
    useCallback: (fn: unknown, deps: readonly unknown[]) => mockHooks.hooks.useCallback(fn, deps),
  };
});

jest.mock('@/infra/services', () => ({
  services: {
    loadNotifications: () => mockLoadNotifications(),
    markNotificationsRead: (payload: unknown) => mockMarkNotificationsRead(payload),
  },
}));

jest.mock('@/ui/cards', () => ({
  formatCardTime: () => 'Mon Dec 28 · 8:48 PM',
}));

jest.mock('@/ui/i18n', () => ({
  useI18n: () => ({
    language: 'ja-JP',
    locale: 'ja',
    t: (key: string) => key,
  }),
}));

jest.mock('@/ui/styles', () => ({
  useStyles: () => new Proxy({}, { get: () => ({}) }),
}));

import { NotificationsModal } from '@/ui/NotificationsModal';
import { collectText, findElements } from './component-harness';

async function flushAsync() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('NotificationsModal navigation', () => {
  beforeEach(() => {
    mockHooks.reset();
    jest.clearAllMocks();
    mockLoadNotifications.mockResolvedValue({
      result: 'done',
      page: {
        unread_count: 1,
        notifications: [
          {
            id: 'n1',
            actor_id: 'u2',
            actor_name: 'Ryo',
            type: 'kudos',
            workout_id: 'w1',
            message: 'Ryo reacted 🔥 to your workout',
            read: false,
            created_at: '2026-12-28T20:48:00Z',
          },
          {
            id: 'n2',
            actor_id: 'u3',
            actor_name: 'Taiki',
            type: 'friend_activity',
            workout_id: 'w2',
            message: 'Taiki logged a workout',
            read: true,
            created_at: '2026-12-28T20:46:00Z',
          },
          {
            id: 'n3',
            actor_id: '',
            actor_name: '',
            type: 'system_alert',
            workout_id: '',
            message: 'Notice',
            read: true,
            created_at: '2026-12-28T20:40:00Z',
          },
        ],
      },
    });
  });

  test('tapping rows marks read, closes modal, and navigates based on type', async () => {
    const onClose = jest.fn();
    const render = () => mockHooks.render(() => NotificationsModal({ visible: true, onClose }));

    render();
    mockHooks.flushEffects();
    await flushAsync();
    const tree = render();

    const reactionRow = findElements(
      tree,
      (el) =>
        el.type === Pressable && collectText(el).includes('Ryoさんがあなたのワークアウトに🔥リアクションしました'),
    )[0];
    expect(reactionRow).toBeDefined();
    expect(collectText(reactionRow)).toContain('›');
    (reactionRow.props.onPress as () => void)();
    expect(mockMarkNotificationsRead).toHaveBeenCalledWith({ ids: ['n1'] });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/history', params: { workoutId: 'w1' } });

    const activityRow = findElements(
      tree,
      (el) => el.type === Pressable && collectText(el).includes('Taikiさんがワークアウトを記録しました'),
    )[0];
    expect(activityRow).toBeDefined();
    expect(collectText(activityRow)).toContain('›');
    (activityRow.props.onPress as () => void)();
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/activity', params: { workoutId: 'w2', actorId: 'u3' } });

    const unknownRow = findElements(tree, (el) => el.type === Pressable && collectText(el).includes('Notice'))[0];
    expect(unknownRow).toBeDefined();
    expect(collectText(unknownRow)).not.toContain('›');
    (unknownRow.props.onPress as () => void)();
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(mockPush).toHaveBeenCalledTimes(2);
  });
});
