jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import * as androidPlatform from '@/infra/android';
import * as iosPlatform from '@/infra/ios';
import { copyText } from '@/infra/web/clipboard';
import { isOnline, onOnline } from '@/infra/web/connectivity';
import { attachHoldPress } from '@/infra/web/hold-press';
import { isSpeechAvailable, phoneSpeechLanguage } from '@/infra/web/speech';

function savedDescriptor(name: string) {
  return Object.getOwnPropertyDescriptor(globalThis, name);
}

function restoreDescriptor(name: string, desc: PropertyDescriptor | undefined) {
  if (desc) Object.defineProperty(globalThis, name, desc);
  else delete (globalThis as Record<string, unknown>)[name];
}

function hideGlobal(name: string) {
  Object.defineProperty(globalThis, name, {
    value: undefined,
    configurable: true,
    writable: true,
  });
}

describe('native runtime safety (no browser globals)', () => {
  const globals = ['window', 'document', 'navigator', 'localStorage'] as const;
  const saved = new Map<string, PropertyDescriptor | undefined>();

  beforeEach(() => {
    for (const name of globals) {
      saved.set(name, savedDescriptor(name));
      hideGlobal(name);
    }
  });

  afterEach(() => {
    for (const name of globals) {
      restoreDescriptor(name, saved.get(name));
    }
    jest.resetModules();
  });

  test('web connectivity isOnline returns true and onOnline is a safe no-op', () => {
    expect(isOnline()).toBe(true);
    const unsubscribe = onOnline(() => {});
    expect(typeof unsubscribe).toBe('function');
    expect(() => unsubscribe()).not.toThrow();
  });

  test('web speech phoneSpeechLanguage and isSpeechAvailable do not throw', () => {
    expect(phoneSpeechLanguage()).toBe('en-US');
    expect(isSpeechAvailable()).toBe(false);
  });

  test('web clipboard copyText returns false without throwing', async () => {
    await expect(copyText('hello')).resolves.toBe(false);
  });

  test('web auth loadGoogleIdentity rejects cleanly, and clearIdToken/forgetSignedInUser do not throw', async () => {
    const prevClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    try {
      let auth!: typeof import('@/infra/web/auth');
      jest.isolateModules(() => {
        auth = require('@/infra/web/auth');
      });
      await expect(auth.loadGoogleIdentity()).rejects.toBeInstanceOf(auth.GoogleNotReadyError);
      expect(() => auth.clearIdToken()).not.toThrow();
      expect(() => auth.forgetSignedInUser()).not.toThrow();
      expect(() => auth.clearIdTokenIf('fake-token')).not.toThrow();
    } finally {
      if (prevClientId === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
      else process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = prevClientId;
    }
  });

  test('web attachHoldPress returns a safe no-op when window and document are undefined', () => {
    const el = {
      style: {} as Record<string, string>,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      releasePointerCapture: jest.fn(),
    };
    const detach = attachHoldPress(el, { onStart: () => {}, onEnd: () => {} });
    expect(typeof detach).toBe('function');
    expect(() => detach()).not.toThrow();
    expect(el.addEventListener).not.toHaveBeenCalled();
  });

  test.each([
    ['ios', iosPlatform],
    ['android', androidPlatform],
  ] as const)('%s platform barrel provides safe native implementations', async (_name, platform) => {
    expect(platform.isOnline()).toBe(true);
    expect(() => platform.onOnline(() => {})()).not.toThrow();
    expect(await platform.copyText('hello')).toBe(true);
    expect(platform.isSpeechAvailable()).toBe(false);
    expect(platform.phoneSpeechLanguage()).toBe('en-US');
    await expect(platform.hapticSetSaved()).resolves.toBeUndefined();
    await expect(platform.hapticPersonalRecord()).resolves.toBeUndefined();
    await expect(platform.hapticRestDone()).resolves.toBeUndefined();
    expect(platform.isWebPushSupported()).toBe(true);
    expect(await platform.subscribeToWebPush()).toMatchObject({
      endpoint: 'ExponentPushToken[mock-token]',
      p256dh: 'expo',
      auth: 'expo',
    });
    expect(await platform.unsubscribeFromWebPush()).toBe('ExponentPushToken[mock-token]');
    await expect(platform.loadGoogleIdentity()).rejects.toBeInstanceOf(platform.SignInNotSetUpError);
    expect(() => platform.clearIdToken()).not.toThrow();
    expect(() => platform.forgetSignedInUser()).not.toThrow();
    const el = {
      style: {} as Record<string, string>,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      releasePointerCapture: jest.fn(),
    };
    expect(() => platform.attachHoldPress(el, { onStart: () => {}, onEnd: () => {} })()).not.toThrow();
  });
});
