import NetInfo from '@react-native-community/netinfo';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';

import { copyText } from '@/infra/native/clipboard';
import { hapticPersonalRecord, hapticRestDone, hapticSetSaved } from '@/infra/native/haptics';
import { isSpeechAvailable, startHoldToTalk } from '@/infra/native/speech';
import {
  hapticPersonalRecord as webHapticPersonalRecord,
  hapticRestDone as webHapticRestDone,
  hapticSetSaved as webHapticSetSaved,
} from '@/infra/web/haptics';

type NetInfoListener = (state: { isConnected: boolean | null; isInternetReachable: boolean | null }) => void;
type SpeechEventHandler = (event: unknown) => void;

describe('native connectivity adapter', () => {
  afterEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  test('tracks online/offline state and notifies only on offline-to-online transitions', async () => {
    const listeners: NetInfoListener[] = [];
    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({ isConnected: true, isInternetReachable: true });
    (NetInfo.addEventListener as jest.Mock).mockImplementation((cb: NetInfoListener) => {
      listeners.push(cb);
      return () => {
        const idx = listeners.indexOf(cb);
        if (idx >= 0) listeners.splice(idx, 1);
      };
    });

    const connectivity = require('@/infra/native/connectivity') as typeof import('@/infra/native/connectivity');
    expect(connectivity.isOnline()).toBe(true);

    const onReconnect = jest.fn();
    const unsubscribe = connectivity.onOnline(onReconnect);

    for (const cb of [...listeners]) cb({ isConnected: false, isInternetReachable: false });
    expect(connectivity.isOnline()).toBe(false);
    expect(onReconnect).not.toHaveBeenCalled();

    for (const cb of [...listeners]) cb({ isConnected: true, isInternetReachable: true });
    expect(connectivity.isOnline()).toBe(true);
    expect(onReconnect).toHaveBeenCalledTimes(1);

    // Repeating online state should not fire again.
    for (const cb of [...listeners]) cb({ isConnected: true, isInternetReachable: true });
    expect(onReconnect).toHaveBeenCalledTimes(1);

    unsubscribe();
  });
});

describe('native clipboard adapter', () => {
  beforeEach(() => jest.clearAllMocks());

  test('copies text with expo-clipboard and returns true', async () => {
    (Clipboard.setStringAsync as jest.Mock).mockResolvedValueOnce(true);
    await expect(copyText('roku-token-123')).resolves.toBe(true);
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('roku-token-123');
  });

  test('returns false when expo-clipboard throws', async () => {
    (Clipboard.setStringAsync as jest.Mock).mockRejectedValueOnce(new Error('denied'));
    await expect(copyText('roku-token-123')).resolves.toBe(false);
  });
});

describe('native and web haptics adapters', () => {
  beforeEach(() => jest.clearAllMocks());

  test('triggers light impact on set save and success notification on PR / rest done', async () => {
    await hapticSetSaved();
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);

    await hapticPersonalRecord();
    await hapticRestDone();
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(2);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
  });

  test('swallows errors from expo-haptics', async () => {
    (Haptics.impactAsync as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
    (Haptics.notificationAsync as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
    await expect(hapticSetSaved()).resolves.toBeUndefined();
    await expect(hapticRestDone()).resolves.toBeUndefined();
  });

  test('web haptics are silent no-ops', async () => {
    await expect(webHapticSetSaved()).resolves.toBeUndefined();
    await expect(webHapticPersonalRecord()).resolves.toBeUndefined();
    await expect(webHapticRestDone()).resolves.toBeUndefined();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });
});

describe('native speech recognition adapter', () => {
  beforeEach(() => jest.clearAllMocks());

  test('reports unavailable and calls onError(failed) when native recognizer is absent', () => {
    (ExpoSpeechRecognitionModule.isRecognitionAvailable as jest.Mock).mockReturnValueOnce(false);
    expect(isSpeechAvailable()).toBe(false);

    const onDone = jest.fn();
    const onError = jest.fn();
    const session = startHoldToTalk('ja-JP', { onDone, onError });
    expect(onError).toHaveBeenCalledWith('failed');
    expect(onDone).not.toHaveBeenCalled();
    expect(() => session.release()).not.toThrow();
    expect(() => session.cancel()).not.toThrow();
  });

  test('reports denied when permission is refused', async () => {
    (ExpoSpeechRecognitionModule.isRecognitionAvailable as jest.Mock).mockReturnValue(true);
    (ExpoSpeechRecognitionModule.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false });

    const onDone = jest.fn();
    const onError = jest.fn();
    startHoldToTalk('en-US', { onDone, onError });
    await Promise.resolve();
    await Promise.resolve();

    expect(onError).toHaveBeenCalledWith('denied');
    expect(onDone).not.toHaveBeenCalled();
  });

  test('starts recognition in requested language and delivers final transcript on end', async () => {
    const handlers = new Map<string, SpeechEventHandler>();
    (ExpoSpeechRecognitionModule.isRecognitionAvailable as jest.Mock).mockReturnValue(true);
    (ExpoSpeechRecognitionModule.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: true });
    (ExpoSpeechRecognitionModule.addListener as jest.Mock).mockImplementation(
      (event: string, cb: SpeechEventHandler) => {
        handlers.set(event, cb);
        return { remove: jest.fn(() => handlers.delete(event)) };
      },
    );

    const onDone = jest.fn();
    const onError = jest.fn();
    const session = startHoldToTalk('ja-JP', { onDone, onError });
    await Promise.resolve();
    await Promise.resolve();

    expect(ExpoSpeechRecognitionModule.start).toHaveBeenCalledWith({
      lang: 'ja-JP',
      interimResults: true,
      continuous: true,
    });

    handlers.get('result')?.({ isFinal: true, results: [{ transcript: 'ベンチプレス 60キロ 10回' }] });
    session.release();
    expect(ExpoSpeechRecognitionModule.stop).toHaveBeenCalledTimes(1);

    handlers.get('end')?.(null);
    expect(onDone).toHaveBeenCalledWith('ベンチプレス 60キロ 10回');
    expect(onError).not.toHaveBeenCalled();
  });
});
