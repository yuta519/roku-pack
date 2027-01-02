import { createHookHarness } from './component-harness';

const mockHarness = createHookHarness();
const mockRelease = jest.fn();
const mockCancel = jest.fn();
const mockStartHoldToTalk = jest.fn((_lang: unknown, _handlers: unknown, _transcribe: unknown) => ({
  release: mockRelease,
  cancel: mockCancel,
}));
const mockAppStateListeners: Array<(state: string) => void> = [];
const mockAppStateRemove = jest.fn();
const mockAttachHoldPress = jest.fn((_el: unknown, _handlers: unknown) => jest.fn());

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: (initial: unknown) => mockHarness.hooks.useState(initial),
    useRef: (initial: unknown) => mockHarness.hooks.useRef(initial),
    useEffect: (effect: () => undefined | (() => void), deps?: readonly unknown[]) =>
      mockHarness.hooks.useEffect(effect, deps),
    useMemo: <T,>(factory: () => T, deps: readonly unknown[]) => mockHarness.hooks.useMemo(factory, deps),
    useCallback: <T,>(fn: T, deps: readonly unknown[]) => mockHarness.hooks.useCallback(fn, deps),
  };
});

jest.mock('@/features/log/draft-storage', () => ({
  parseVoiceDraft: jest.fn(() => null),
  serializeVoiceDraft: jest.fn(() => ''),
  useDraftAutosave: jest.fn(),
}));

jest.mock('@/infra/platform', () => ({
  attachHoldPress: (el: unknown, handlers: unknown) => mockAttachHoldPress(el, handlers),
}));

jest.mock('@/infra/services', () => ({
  services: { api: { transcribeVoice: jest.fn() } },
}));

jest.mock('@/infra/speech', () => ({
  isIOS27Plus: () => false,
  isSpeechAvailable: () => true,
  startHoldToTalk: (lang: unknown, handlers: unknown, transcribe: unknown) =>
    mockStartHoldToTalk(lang, handlers, transcribe),
}));

jest.mock('@/ui/i18n', () => ({
  useI18n: () => ({
    language: 'en-US',
    locale: 'en',
    t: (key: string) => {
      const map: Record<string, string> = {
        holdToTalk: 'Hold to talk',
        listeningRelease: 'Listening… release to stop',
        micHint: 'Hold, speak one set, let go',
        typeALine: '+ Type a line',
      };
      return map[key] ?? key;
    },
  }),
}));

jest.mock('@/ui/styles', () => ({
  useStyles: () => new Proxy({}, { get: () => ({}) }),
}));

jest.mock('@/ui/theme', () => ({
  useTheme: () => ({ placeholder: '#999' }),
}));

import { AppState, type AppStateStatus, Platform, Pressable } from 'react-native';
import { VoiceInput } from '@/features/log/VoiceInput';
import { findElements } from './component-harness';

describe('VoiceInput native hold-to-talk', () => {
  const originalPlatformOs = Platform.OS;
  let addEventListenerSpy: jest.SpyInstance;
  let dateNowSpy: jest.SpyInstance;
  let currentTime = 1000;

  beforeEach(() => {
    mockHarness.reset();
    mockRelease.mockClear();
    mockCancel.mockClear();
    mockStartHoldToTalk.mockClear();
    mockAttachHoldPress.mockClear();
    mockAppStateRemove.mockClear();
    mockAppStateListeners.length = 0;
    currentTime = 1000;

    dateNowSpy = jest.spyOn(Date, 'now').mockImplementation(() => currentTime);
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    addEventListenerSpy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
      mockAppStateListeners.push((state: string) => listener(state as AppStateStatus));
      return { remove: mockAppStateRemove } as ReturnType<typeof AppState.addEventListener>;
    });
  });

  afterEach(() => {
    addEventListenerSpy.mockRestore();
    dateNowSpy.mockRestore();
    Object.defineProperty(Platform, 'OS', { value: originalPlatformOs, configurable: true });
  });

  function renderVoice() {
    return mockHarness.render(() =>
      VoiceInput({
        language: 'en-US',
        visible: true,
        onSave: jest.fn(async () => true),
        onEdit: jest.fn(),
      }),
    );
  }

  test('renders Pressable mic button on Android, starts on onPressIn, releases on onPressOut', () => {
    const tree = renderVoice();
    mockHarness.flushEffects();

    expect(mockAttachHoldPress).not.toHaveBeenCalled();

    const micPressable = findElements(
      tree,
      (el) => el.type === Pressable && el.props.accessibilityLabel === 'Hold to talk',
    )[0];
    expect(micPressable).toBeDefined();

    (micPressable.props.onPressIn as () => void)();
    expect(mockStartHoldToTalk).toHaveBeenCalledTimes(1);

    currentTime += 500;
    (micPressable.props.onPressOut as () => void)();
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(mockCancel).not.toHaveBeenCalled();
  });

  test('releases active hold session when AppState leaves active on native', () => {
    const tree = renderVoice();
    mockHarness.flushEffects();

    expect(mockAppStateListeners).toHaveLength(1);

    const micPressable = findElements(
      tree,
      (el) => el.type === Pressable && el.props.accessibilityLabel === 'Hold to talk',
    )[0];
    (micPressable.props.onPressIn as () => void)();
    expect(mockStartHoldToTalk).toHaveBeenCalledTimes(1);

    currentTime += 500;
    mockAppStateListeners[0]('background');
    expect(mockRelease).toHaveBeenCalledTimes(1);

    mockHarness.reset();
    expect(mockAppStateRemove).toHaveBeenCalledTimes(1);
  });
});
