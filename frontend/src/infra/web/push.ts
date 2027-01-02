// Browser Web Push helpers (issue 72 Phase 2).
// Gracefully degrades to no-ops on unsupported browsers, iOS non-PWA, or when VAPID is unconfigured.

export type WebPushSubscriptionPayload = {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
};

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function getVapidPublicKey(): string {
  return (process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? '').trim();
}

export function decodeBase64UrlToUint8Array(base64Url: string): Uint8Array {
  const normalized = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  const raw = atob(normalized + padding);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function getActiveBrowserPushEndpoint(): Promise<string | null> {
  if (!isWebPushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    return subscription?.endpoint ?? null;
  } catch {
    return null;
  }
}

export async function subscribeToWebPush(vapidKeyOverride?: string): Promise<WebPushSubscriptionPayload | null> {
  if (!isWebPushSupported()) return null;
  const vapidPublicKey = (vapidKeyOverride ?? getVapidPublicKey()).trim();
  if (!vapidPublicKey) return null;

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return null;

    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const applicationServerKey = decodeBase64UrlToUint8Array(vapidPublicKey);
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      }));

    const p256dh = arrayBufferToBase64Url(subscription.getKey('p256dh'));
    const auth = arrayBufferToBase64Url(subscription.getKey('auth'));
    if (!subscription.endpoint || !p256dh || !auth) return null;

    return {
      endpoint: subscription.endpoint,
      p256dh,
      auth,
      user_agent: typeof navigator.userAgent === 'string' ? navigator.userAgent.slice(0, 256) : '',
    };
  } catch {
    return null;
  }
}

export async function unsubscribeFromWebPush(): Promise<string | null> {
  if (!isWebPushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return null;
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    return endpoint;
  } catch {
    return null;
  }
}

export async function scheduleRestTimerNotification(
  _seconds: number,
  _title: string,
  _body: string,
): Promise<string | null> {
  return null;
}

export async function cancelRestTimerNotification(): Promise<void> {}
