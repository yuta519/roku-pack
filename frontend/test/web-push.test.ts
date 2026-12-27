import {
  decodeBase64UrlToUint8Array,
  getActiveBrowserPushEndpoint,
  getVapidPublicKey,
  isWebPushSupported,
  subscribeToWebPush,
  unsubscribeFromWebPush,
} from '@/infra/web/push';

describe('decodeBase64UrlToUint8Array', () => {
  test('decodes standard base64url strings with "-" and "_"', () => {
    // 0xfb, 0xff, 0xfe -> base64 "+//+" -> base64url "-__-"
    const bytes = decodeBase64UrlToUint8Array('-__-');
    expect(Array.from(bytes)).toEqual([0xfb, 0xff, 0xfe]);
  });

  test('handles unpadded base64url strings across padding lengths', () => {
    // "f" (1 byte -> 2 chars, needs "==")
    expect(Buffer.from(decodeBase64UrlToUint8Array('Zg')).toString('utf8')).toBe('f');
    // "fo" (2 bytes -> 3 chars, needs "=")
    expect(Buffer.from(decodeBase64UrlToUint8Array('Zm8')).toString('utf8')).toBe('fo');
    // "foo" (3 bytes -> 4 chars, needs "")
    expect(Buffer.from(decodeBase64UrlToUint8Array('Zm9v')).toString('utf8')).toBe('foo');
    // "foob" (4 bytes -> 6 chars, needs "==")
    expect(Buffer.from(decodeBase64UrlToUint8Array('Zm9vYg')).toString('utf8')).toBe('foob');
    // empty string
    expect(Array.from(decodeBase64UrlToUint8Array(''))).toEqual([]);
  });
});

describe('getVapidPublicKey', () => {
  const originalKey = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;
    } else {
      process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY = originalKey;
    }
  });

  test('returns empty string when unset', () => {
    delete process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;
    expect(getVapidPublicKey()).toBe('');
  });

  test('returns trimmed VAPID key when set', () => {
    process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY = '  BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA  ';
    expect(getVapidPublicKey()).toBe('BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA');
  });
});

describe('isWebPushSupported and graceful no-ops', () => {
  const originalWindow = globalThis.window;
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true, writable: true });
  });

  test('returns false when window or PushManager is missing', () => {
    Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true, writable: true });
    expect(isWebPushSupported()).toBe(false);

    Object.defineProperty(globalThis, 'window', { value: { Notification: {} }, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'navigator', {
      value: { serviceWorker: {} },
      configurable: true,
      writable: true,
    });
    expect(isWebPushSupported()).toBe(false);
  });

  test('returns false when serviceWorker or Notification is missing', () => {
    Object.defineProperty(globalThis, 'window', {
      value: { PushManager: {}, Notification: {} },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
    expect(isWebPushSupported()).toBe(false);

    Object.defineProperty(globalThis, 'window', { value: { PushManager: {} }, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'navigator', {
      value: { serviceWorker: {} },
      configurable: true,
      writable: true,
    });
    expect(isWebPushSupported()).toBe(false);
  });

  test('returns true when serviceWorker, PushManager, and Notification are present', () => {
    Object.defineProperty(globalThis, 'window', {
      value: { PushManager: {}, Notification: {} },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: { serviceWorker: {} },
      configurable: true,
      writable: true,
    });
    expect(isWebPushSupported()).toBe(true);
  });

  test('subscribeToWebPush, unsubscribeFromWebPush, and getActiveBrowserPushEndpoint no-op to null when unsupported', async () => {
    Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true, writable: true });

    expect(await subscribeToWebPush('Zm9v')).toBeNull();
    expect(await unsubscribeFromWebPush()).toBeNull();
    expect(await getActiveBrowserPushEndpoint()).toBeNull();
  });

  test('subscribeToWebPush returns null when supported but VAPID key is blank', async () => {
    Object.defineProperty(globalThis, 'window', {
      value: { PushManager: {}, Notification: {} },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: { serviceWorker: {} },
      configurable: true,
      writable: true,
    });

    expect(await subscribeToWebPush('   ')).toBeNull();
  });
});
