// React Native push & local rest-timer notifications via expo-notifications (issue 190).
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export type WebPushSubscriptionPayload = {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
};

export const NATIVE_PUSH_TOKEN_KEY = 'roku-pack.nativePushToken';
const DEFAULT_CHANNEL_ID = 'default';
const REST_TIMER_CHANNEL_ID = 'rest-timer';

let androidChannelsReady = false;
let activeRestTimerNotificationId: string | null = null;

// Display notifications cleanly while the app is foregrounded.
if (typeof Notifications.setNotificationHandler === 'function') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== 'android' || androidChannelsReady) return;
  if (typeof Notifications.setNotificationChannelAsync !== 'function') return;
  try {
    await Notifications.setNotificationChannelAsync(DEFAULT_CHANNEL_ID, {
      name: 'General',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
    await Notifications.setNotificationChannelAsync(REST_TIMER_CHANNEL_ID, {
      name: 'Rest Timer',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
    });
    androidChannelsReady = true;
  } catch {
    // Non-fatal: channel setup may fail in limited test/emulator environments.
  }
}

export function isWebPushSupported(): boolean {
  return Device.isDevice !== false;
}

export function getVapidPublicKey(): string {
  return 'expo';
}

export function decodeBase64UrlToUint8Array(base64Url: string): Uint8Array {
  const normalized = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  const padded = normalized + padding;
  if (typeof atob === 'function') {
    const raw = atob(padded);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      output[i] = raw.charCodeAt(i);
    }
    return output;
  }
  const maybeBuffer = (
    globalThis as {
      Buffer?: { from(data: string, encoding: string): Uint8Array };
    }
  ).Buffer;
  if (maybeBuffer) {
    return new Uint8Array(maybeBuffer.from(padded, 'base64'));
  }
  return new Uint8Array();
}

export async function getActiveBrowserPushEndpoint(): Promise<string | null> {
  try {
    const token = await AsyncStorage.getItem(NATIVE_PUSH_TOKEN_KEY);
    return token && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

export async function subscribeToWebPush(_vapidKeyOverride?: string): Promise<WebPushSubscriptionPayload | null> {
  if (!isWebPushSupported()) return null;
  try {
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }
    if (status !== 'granted') return null;

    await ensureAndroidChannels();

    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    const tokenResponse = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    const token = tokenResponse?.data?.trim();
    if (!token) return null;

    await AsyncStorage.setItem(NATIVE_PUSH_TOKEN_KEY, token);
    return {
      endpoint: token,
      p256dh: 'expo',
      auth: 'expo',
      user_agent: `native-${Platform.OS}`,
    };
  } catch {
    return null;
  }
}

export async function unsubscribeFromWebPush(): Promise<string | null> {
  try {
    const token = await AsyncStorage.getItem(NATIVE_PUSH_TOKEN_KEY);
    await AsyncStorage.removeItem(NATIVE_PUSH_TOKEN_KEY);
    return token && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

export async function scheduleRestTimerNotification(
  seconds: number,
  title: string,
  body: string,
): Promise<string | null> {
  await cancelRestTimerNotification();
  const safeSeconds = Math.round(seconds);
  if (!Number.isFinite(safeSeconds) || safeSeconds <= 0) return null;
  try {
    await ensureAndroidChannels();
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: 'default',
        ...(Platform.OS === 'android' ? { channelId: REST_TIMER_CHANNEL_ID } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: safeSeconds,
      },
    });
    activeRestTimerNotificationId = id;
    return id;
  } catch {
    return null;
  }
}

export async function cancelRestTimerNotification(): Promise<void> {
  const id = activeRestTimerNotificationId;
  activeRestTimerNotificationId = null;
  if (!id) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // Non-fatal if notification already fired or was dismissed.
  }
}
