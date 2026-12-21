// Tests auth against a fake Google Identity Services script (accounts.id, ID tokens).

type Config = { client_id: string; callback(response: { credential: string }): void; auto_select?: boolean };
type Notification = { isNotDisplayed?(): boolean; isSkippedMoment?(): boolean };

let google: { config: Config | null; buttons: unknown[]; prompts: ((n: Notification) => void)[]; autoSelectDisabled: number };
let scriptsAdded = 0;

// An ID token shaped like Google's (header.payload.signature); the payload is what the app reads.
function idToken(claims: Record<string, unknown>) {
  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${b64({ alg: 'RS256' })}.${b64(claims)}.signature`;
}
const NOW = Date.parse('2026-12-12T20:00:00Z');
const userClaims = (sub: string, extra: Record<string, unknown> = {}) => ({
  sub,
  email: `${sub}@example.com`,
  name: 'Member Ä',
  exp: NOW / 1000 + 3600,
  ...extra,
});

function setUpBrowser() {
  const storage = new Map<string, string>();
  google = { config: null, buttons: [], prompts: [], autoSelectDisabled: 0 };
  scriptsAdded = 0;
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    document: {
      createElement: () => ({ remove() {} }),
      head: {
        appendChild: (script: { onload(): void }) => {
          scriptsAdded += 1;
          script.onload();
        },
      },
    },
    google: {
      accounts: {
        id: {
          initialize: (config: Config) => (google.config = config),
          renderButton: (element: unknown, options: unknown) => google.buttons.push({ element, options }),
          prompt: (listener: (n: Notification) => void) => google.prompts.push(listener),
          disableAutoSelect: () => (google.autoSelectDisabled += 1),
        },
      },
    },
  });
  return storage;
}

function loadAuth(env: { clientId?: string; demo?: boolean } = {}): typeof import('../src/auth') {
  if (env.clientId) process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = env.clientId;
  else delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  if (env.demo) process.env.EXPO_PUBLIC_DEMO_MODE = 'true';
  else delete process.env.EXPO_PUBLIC_DEMO_MODE;
  let auth!: typeof import('../src/auth');
  jest.isolateModules(() => {
    auth = require('../src/auth');
  });
  return auth;
}

beforeEach(() => {
  setUpBrowser();
  jest.useFakeTimers({ now: NOW });
});
afterEach(() => {
  jest.useRealTimers();
  delete process.env.EXPO_PUBLIC_DEMO_MODE;
});

test("asks Google for ID tokens with this client ID, and draws Google's own button", async () => {
  const auth = loadAuth({ clientId: 'client-id' });
  await auth.loadGoogleIdentity();
  const element = {};

  auth.renderGoogleButton(element, 'dark');

  expect(google.config).toMatchObject({ client_id: 'client-id', auto_select: true });
  expect(google.buttons).toEqual([{ element, options: expect.objectContaining({ theme: 'filled_black', text: 'signin_with' }) }]);
});

test('a credential from Google signs the user in: token for requests, and who they are', async () => {
  const auth = loadAuth({ clientId: 'client-id' });
  await auth.loadGoogleIdentity();
  const signedIn = jest.fn();
  auth.onSignedIn(signedIn);
  const token = idToken(userClaims('user-1'));

  google.config!.callback({ credential: token });

  expect(auth.getIdToken()).toBe(token);
  expect(auth.getSignedInUser()).toEqual({ sub: 'user-1', email: 'user-1@example.com', name: 'Member Ä' });
  expect(signedIn).toHaveBeenCalledTimes(1);
});

test("the token's Google profile picture is kept for the account menu, only if it is an https address", async () => {
  const auth = loadAuth({ clientId: 'client-id' });
  await auth.loadGoogleIdentity();

  google.config!.callback({ credential: idToken(userClaims('user-1', { picture: 'https://lh3.googleusercontent.com/a/photo' })) });
  expect(auth.getSignedInUser()).toEqual({ sub: 'user-1', email: 'user-1@example.com', name: 'Member Ä', picture: 'https://lh3.googleusercontent.com/a/photo' });

  google.config!.callback({ credential: idToken(userClaims('user-1', { picture: 'javascript:alert(1)' })) });
  expect(auth.getSignedInUser()).toEqual({ sub: 'user-1', email: 'user-1@example.com', name: 'Member Ä' });
});

test('a credential that is not a readable ID token is ignored', async () => {
  const auth = loadAuth({ clientId: 'client-id' });
  await auth.loadGoogleIdentity();

  google.config!.callback({ credential: 'garbage' });
  google.config!.callback({ credential: idToken({ email: 'no-sub@example.com', exp: NOW / 1000 + 60 }) });

  expect(auth.getIdToken()).toBeNull();
  expect(auth.getSignedInUser()).toBeNull();
});

test('the token is treated as expired a minute early; who the user is stays after it expires', async () => {
  const auth = loadAuth({ clientId: 'client-id' });
  await auth.loadGoogleIdentity();
  google.config!.callback({ credential: idToken(userClaims('user-1', { exp: NOW / 1000 + 120 })) });

  jest.setSystemTime(NOW + 59_000);
  expect(auth.getIdToken()).not.toBeNull();
  jest.setSystemTime(NOW + 61_000);
  expect(auth.getIdToken()).toBeNull();
  expect(auth.getSignedInUser()?.sub).toBe('user-1');
});

test('the token and user survive a reload; clearing forgets only the token', async () => {
  let auth = loadAuth({ clientId: 'client-id' });
  await auth.loadGoogleIdentity();
  const token = idToken(userClaims('user-1'));
  google.config!.callback({ credential: token });

  auth = loadAuth({ clientId: 'client-id' });
  expect(auth.getIdToken()).toBe(token);

  auth.clearIdToken();
  auth = loadAuth({ clientId: 'client-id' });
  expect(auth.getIdToken()).toBeNull();
  expect(auth.getSignedInUser()?.sub).toBe('user-1');
});

test('renewing quietly resolves with the next credential', async () => {
  const auth = loadAuth({ clientId: 'client-id' });
  await auth.loadGoogleIdentity();

  const renewed = auth.renewSignIn();
  expect(google.prompts).toHaveLength(1);
  const token = idToken(userClaims('user-1'));
  google.config!.callback({ credential: token });

  await expect(renewed).resolves.toBe(token);
});

test.each(['isNotDisplayed', 'isSkippedMoment'] as const)('renewing fails when Google says %s, so the app shows Sign in again', async (moment) => {
  const auth = loadAuth({ clientId: 'client-id' });
  await auth.loadGoogleIdentity();

  const renewed = auth.renewSignIn();
  google.prompts[0]({ [moment]: () => true });

  await expect(renewed).rejects.toThrow();
});

test('renewing gives up after about 5 s if Google never answers', async () => {
  const auth = loadAuth({ clientId: 'client-id' });
  await auth.loadGoogleIdentity();
  let settled = false;

  const renewed = auth.renewSignIn();
  renewed.catch(() => {}).finally(() => (settled = true));
  jest.advanceTimersByTime(4_900);
  await Promise.resolve();
  expect(settled).toBe(false);
  jest.advanceTimersByTime(100);

  await expect(renewed).rejects.toThrow();
});

test('"Use another Google account" forgets the user and token, and stops Google picking the same account', async () => {
  const auth = loadAuth({ clientId: 'client-id' });
  await auth.loadGoogleIdentity();
  google.config!.callback({ credential: idToken(userClaims('user-1')) });

  auth.forgetSignedInUser();

  expect(auth.getIdToken()).toBeNull();
  expect(auth.getSignedInUser()).toBeNull();
  expect(google.autoSelectDisabled).toBe(1);
  expect(loadAuth({ clientId: 'client-id' }).getSignedInUser()).toBeNull();
});

test('renewing before Google has loaded loads it first, then prompts quietly', async () => {
  const auth = loadAuth({ clientId: 'client-id' });

  const renewal = auth.renewSignIn().catch((e) => e);
  await Promise.resolve();
  await Promise.resolve();
  expect(scriptsAdded).toBe(1);
  expect(google.prompts).toHaveLength(1);
  google.prompts[0]({ isSkippedMoment: () => true });

  const error = await renewal;
  expect(error.message).toBe('Google did not sign in quietly');
});

test('a missing client ID gives a clear error, and loads no Google script', async () => {
  const auth = loadAuth();

  await expect(auth.loadGoogleIdentity()).rejects.toBeInstanceOf(auth.SignInNotSetUpError);
  expect(scriptsAdded).toBe(0);
  expect(auth.signInErrorMessage(await auth.renewSignIn().catch((e) => e))).toBe('Sign-in is not set up: missing client ID.');
});

describe('demo mode', () => {
  test('signs in with a fake token and loads no Google script', async () => {
    const auth = loadAuth({ demo: true });
    await auth.loadGoogleIdentity();

    auth.demoSignIn();

    expect(scriptsAdded).toBe(0);
    expect(auth.getIdToken()).toMatch(/^demo\./);
    expect(auth.getSignedInUser()).toMatchObject({ sub: 'demo-you' });
  });

  test('after Expire sign-in, the next quiet renewal fails once, then works', async () => {
    let auth!: typeof import('../src/auth');
    let demoSignIn!: typeof import('../src/demo/demo-sign-in');
    process.env.EXPO_PUBLIC_DEMO_MODE = 'true';
    jest.isolateModules(() => {
      auth = require('../src/auth');
      demoSignIn = require('../src/demo/demo-sign-in');
    });
    auth.demoSignIn();

    auth.clearIdToken();
    demoSignIn.refuseNextDemoSignIn();

    await expect(auth.renewSignIn()).rejects.toThrow('Demo: sign-in refused');
    await expect(auth.renewSignIn()).resolves.toMatch(/^demo\./);
  });
});

describe('the session: who is signed in, their token, and a generation', () => {
  test('every sign-in and sign-out moves the generation on, so A → B → A is not mistaken for A', async () => {
    const auth = loadAuth({ clientId: 'client-id' });
    await auth.loadGoogleIdentity();
    const changes = jest.fn();
    auth.onSessionChange(changes);

    google.config!.callback({ credential: idToken(userClaims('user-a')) });
    const first = auth.getSession()!;
    google.config!.callback({ credential: idToken(userClaims('user-b')) });
    google.config!.callback({ credential: idToken(userClaims('user-a')) });
    const again = auth.getSession()!;

    expect(first.sub).toBe('user-a');
    expect(again.sub).toBe('user-a');
    expect(again.generation).toBeGreaterThan(first.generation + 1);
    expect(changes).toHaveBeenCalledTimes(3);

    auth.forgetSignedInUser();
    expect(auth.getSession()).toBeNull();
    expect(changes).toHaveBeenCalledTimes(4);
  });

  test('the session carries the current token, or null once it has expired', async () => {
    const auth = loadAuth({ clientId: 'client-id' });
    await auth.loadGoogleIdentity();
    const token = idToken(userClaims('user-a', { exp: NOW / 1000 + 120 }));
    google.config!.callback({ credential: token });

    expect(auth.getSession()).toMatchObject({ sub: 'user-a', token });
    jest.setSystemTime(NOW + 61_000);
    expect(auth.getSession()).toMatchObject({ sub: 'user-a', token: null });
  });

  test('invalidating the session (e.g. a denial) moves the generation on without signing out', async () => {
    const auth = loadAuth({ clientId: 'client-id' });
    await auth.loadGoogleIdentity();
    google.config!.callback({ credential: idToken(userClaims('user-a')) });
    const before = auth.getSession()!.generation;

    auth.invalidateSession();

    expect(auth.getSession()).toMatchObject({ sub: 'user-a', generation: before + 1 });
  });

  test("a refused token is cleared only if it is still the active one", async () => {
    const auth = loadAuth({ clientId: 'client-id' });
    await auth.loadGoogleIdentity();
    const tokenA = idToken(userClaims('user-a'));
    const tokenB = idToken(userClaims('user-b'));
    google.config!.callback({ credential: tokenA });
    google.config!.callback({ credential: tokenB });

    auth.clearIdTokenIf(tokenA);
    expect(auth.getIdToken()).toBe(tokenB);
    auth.clearIdTokenIf(tokenB);
    expect(auth.getIdToken()).toBeNull();
  });

  test("acceptSessionToken updates the active token for matching sub without changing generation", async () => {
    const auth = loadAuth({ clientId: 'client-id' });
    await auth.loadGoogleIdentity();
    google.config!.callback({ credential: idToken(userClaims('user-a')) });
    const gen = auth.getSession()!.generation;
    const future = Date.now() + 30 * 24 * 60 * 60 * 1000;

    auth.acceptSessionToken('rp1.abc.sig', future, 'user-b');
    expect(auth.getIdToken()).not.toBe('rp1.abc.sig');

    auth.acceptSessionToken('rp1.abc.sig', future, 'user-a');
    expect(auth.getIdToken()).toBe('rp1.abc.sig');
    expect(auth.getSession()!.generation).toBe(gen);
  });
});
