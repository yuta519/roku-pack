jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';

function makeToken(claims: Record<string, unknown>): string {
  const encode = (obj: unknown) => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}.sig`;
}

function loadNativeAuth() {
  let mod!: typeof import('@/infra/native/auth');
  jest.isolateModules(() => {
    mod = require('@/infra/native/auth');
  });
  return mod;
}

describe('native Google Sign-In auth', () => {
  const originalClientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  const originalIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = 'web-client-id.apps.googleusercontent.com';
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = 'ios-client-id.apps.googleusercontent.com';
  });

  afterAll(() => {
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = originalClientId;
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = originalIosClientId;
  });

  test('loadGoogleIdentity rejects when EXPO_PUBLIC_GOOGLE_CLIENT_ID is missing', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
    const auth = loadNativeAuth();
    await expect(auth.loadGoogleIdentity()).rejects.toThrow('missing client ID');
  });

  test('signInWithGoogleNative saves v13 response token + user to memory and AsyncStorage', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const idToken = makeToken({
      sub: 'sub-123',
      email: 'alice@example.com',
      name: 'Alice',
      picture: 'https://example.com/alice.png',
      exp,
    });
    (GoogleSignin.signIn as jest.Mock).mockResolvedValueOnce({ type: 'success', data: { idToken } });

    const auth = loadNativeAuth();
    const onSignedIn = jest.fn();
    const onSessionChange = jest.fn();
    auth.onSignedIn(onSignedIn);
    auth.onSessionChange(onSessionChange);

    await auth.signInWithGoogleNative();

    expect(GoogleSignin.configure).toHaveBeenCalledWith({
      webClientId: 'web-client-id.apps.googleusercontent.com',
      iosClientId: 'ios-client-id.apps.googleusercontent.com',
    });
    expect(auth.getIdToken()).toBe(idToken);
    expect(auth.getSignedInUser()).toEqual({
      sub: 'sub-123',
      email: 'alice@example.com',
      name: 'Alice',
      picture: 'https://example.com/alice.png',
    });
    expect(onSignedIn).toHaveBeenCalledTimes(1);
    expect(onSessionChange).toHaveBeenCalledTimes(1);
    expect(JSON.parse((await AsyncStorage.getItem('roku-pack.idToken')) ?? 'null')).toEqual({
      idToken,
      expiresAt: exp * 1000,
    });
    expect(JSON.parse((await AsyncStorage.getItem('roku-pack.user')) ?? 'null')).toEqual({
      sub: 'sub-123',
      email: 'alice@example.com',
      name: 'Alice',
      picture: 'https://example.com/alice.png',
    });
  });

  test('hydrateNativeAuth restores persisted token and user into memory', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const idToken = makeToken({ sub: 'sub-456', email: 'bob@example.com', name: 'Bob', exp });
    await AsyncStorage.setItem('roku-pack.idToken', JSON.stringify({ idToken, expiresAt: exp * 1000 }));
    await AsyncStorage.setItem(
      'roku-pack.user',
      JSON.stringify({ sub: 'sub-456', email: 'bob@example.com', name: 'Bob' }),
    );

    const auth = loadNativeAuth();
    expect(auth.getSignedInUser()).toBeNull();
    expect(auth.getIdToken()).toBeNull();

    await auth.hydrateNativeAuth();
    await auth.hydrateNativeAuth();

    expect(auth.getIdToken()).toBe(idToken);
    expect(auth.getSignedInUser()).toEqual({ sub: 'sub-456', email: 'bob@example.com', name: 'Bob' });
  });

  test('renewSignIn silently refreshes token and persists it', async () => {
    const exp = Math.floor(Date.now() / 1000) + 7200;
    const refreshed = makeToken({ sub: 'sub-789', email: 'carol@example.com', name: 'Carol', exp });
    (GoogleSignin.signInSilently as jest.Mock).mockResolvedValueOnce({ type: 'success', data: { idToken: refreshed } });

    const auth = loadNativeAuth();
    const returned = await auth.renewSignIn();

    expect(returned).toBe(refreshed);
    expect(auth.getIdToken()).toBe(refreshed);
    expect(auth.getSignedInUser()?.email).toBe('carol@example.com');
  });

  test('forgetSignedInUser clears memory, AsyncStorage, and calls GoogleSignin.signOut', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const idToken = makeToken({ sub: 'sub-1', email: 'dan@example.com', name: 'Dan', exp });
    (GoogleSignin.signIn as jest.Mock).mockResolvedValueOnce({ idToken });

    const auth = loadNativeAuth();
    await auth.signInWithGoogleNative();

    const onSessionChange = jest.fn();
    auth.onSessionChange(onSessionChange);

    auth.forgetSignedInUser();

    expect(auth.getIdToken()).toBeNull();
    expect(auth.getSignedInUser()).toBeNull();
    expect(onSessionChange).toHaveBeenCalledTimes(1);
    expect(GoogleSignin.signOut).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(await AsyncStorage.getItem('roku-pack.idToken')).toBeNull();
    expect(await AsyncStorage.getItem('roku-pack.user')).toBeNull();
  });

  test('isSignInCancelled detects SIGN_IN_CANCELLED error code', () => {
    const auth = loadNativeAuth();
    expect(auth.isSignInCancelled({ code: statusCodes.SIGN_IN_CANCELLED })).toBe(true);
    expect(auth.isSignInCancelled(new Error('other'))).toBe(false);
  });
});
