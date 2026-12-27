import { attachHoldPress } from '@/features/log/hold-press';
import { copyText } from '@/infra/clipboard';
import { isOnline, onOnline } from '@/infra/connectivity';
import { isSpeechAvailable, phoneSpeechLanguage } from '@/infra/speech';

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

  test('connectivity isOnline returns true and onOnline is a safe no-op', () => {
    expect(isOnline()).toBe(true);
    const unsubscribe = onOnline(() => {});
    expect(typeof unsubscribe).toBe('function');
    expect(() => unsubscribe()).not.toThrow();
  });

  test('speech phoneSpeechLanguage and isSpeechAvailable do not throw', () => {
    expect(phoneSpeechLanguage()).toBe('en-US');
    expect(isSpeechAvailable()).toBe(false);
  });

  test('clipboard copyText returns false without throwing', async () => {
    await expect(copyText('hello')).resolves.toBe(false);
  });

  test('auth loadGoogleIdentity rejects cleanly, and clearIdToken/forgetSignedInUser do not throw', async () => {
    const prevClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    try {
      let auth!: typeof import('@/infra/auth');
      jest.isolateModules(() => {
        auth = require('@/infra/auth');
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

  test('attachHoldPress returns a safe no-op when window and document are undefined', () => {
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
});
