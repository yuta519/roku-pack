import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';

import {
  cancelRestTimerNotification,
  getActiveBrowserPushEndpoint,
  getVapidPublicKey,
  isWebPushSupported,
  NATIVE_PUSH_TOKEN_KEY,
  scheduleRestTimerNotification,
  subscribeToWebPush,
  unsubscribeFromWebPush,
} from '@/infra/native/push';

describe('native push and rest timer notifications (#190)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    (Device as { isDevice: boolean }).isDevice = true;
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ status: 'granted' });
    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue({ status: 'granted' });
    (Notifications.getExpoPushTokenAsync as jest.Mock).mockResolvedValue({
      data: 'ExponentPushToken[test-device-token]',
    });
    (Notifications.scheduleNotificationAsync as jest.Mock).mockResolvedValue('rest-notif-1');
  });

  test('reports push supported on real devices and expo VAPID sentinel', () => {
    expect(isWebPushSupported()).toBe(true);
    expect(getVapidPublicKey()).toBe('expo');
    (Device as { isDevice: boolean }).isDevice = false;
    expect(isWebPushSupported()).toBe(false);
  });

  test('subscribeToWebPush requests permissions, persists Expo token, and returns payload', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({ status: 'undetermined' });
    const payload = await subscribeToWebPush();

    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(1);
    expect(payload).toMatchObject({
      endpoint: 'ExponentPushToken[test-device-token]',
      p256dh: 'expo',
      auth: 'expo',
    });
    expect(payload?.user_agent).toMatch(/^native-/);
    expect(await getActiveBrowserPushEndpoint()).toBe('ExponentPushToken[test-device-token]');
  });

  test('subscribeToWebPush returns null when permission is denied', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({ status: 'denied' });
    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({ status: 'denied' });
    expect(await subscribeToWebPush()).toBeNull();
    expect(await getActiveBrowserPushEndpoint()).toBeNull();
  });

  test('unsubscribeFromWebPush removes and returns stored token', async () => {
    await AsyncStorage.setItem(NATIVE_PUSH_TOKEN_KEY, 'ExponentPushToken[stored]');
    expect(await unsubscribeFromWebPush()).toBe('ExponentPushToken[stored]');
    expect(await getActiveBrowserPushEndpoint()).toBeNull();
    expect(await unsubscribeFromWebPush()).toBeNull();
  });

  test('scheduleRestTimerNotification replaces previous alert and cancelRestTimerNotification cancels it', async () => {
    (Notifications.scheduleNotificationAsync as jest.Mock)
      .mockResolvedValueOnce('rest-notif-1')
      .mockResolvedValueOnce('rest-notif-2');

    const id1 = await scheduleRestTimerNotification(90, 'Roku Pack', 'Rest done!');
    expect(id1).toBe('rest-notif-1');
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ title: 'Roku Pack', body: 'Rest done!' }),
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 90 },
      }),
    );

    const id2 = await scheduleRestTimerNotification(60, 'Roku Pack', 'Rest done!');
    expect(id2).toBe('rest-notif-2');
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('rest-notif-1');

    await cancelRestTimerNotification();
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('rest-notif-2');
  });

  test('scheduleRestTimerNotification ignores non-positive durations', async () => {
    expect(await scheduleRestTimerNotification(0, 'Roku Pack', 'Rest done!')).toBeNull();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});
