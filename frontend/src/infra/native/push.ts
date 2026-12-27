// React Native push shell (issue 162).
// Phase 3 overrides this in ios/ and android/ for APNs/FCM via expo-notifications.

export type WebPushSubscriptionPayload = {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
};

export function isWebPushSupported(): boolean {
  return false;
}

export function getVapidPublicKey(): string {
  return '';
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
  return null;
}

export async function subscribeToWebPush(_vapidKeyOverride?: string): Promise<WebPushSubscriptionPayload | null> {
  return null;
}

export async function unsubscribeFromWebPush(): Promise<string | null> {
  return null;
}
