// Tests auth against a fake Google Identity Services script.

type TokenResponse = { access_token?: string; expires_in?: number; state?: string };
type Config = { callback(response: TokenResponse): void; error_callback(error: { type: string }): void };

let google: { config: Config | null; popups: { state?: string }[] };

function setUpBrowser() {
  const storage = new Map<string, string>();
  google = { config: null, popups: [] };
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    document: {
      createElement: () => ({ remove() {} }),
      // "Loads" the script at once.
      head: { appendChild: (script: { onload(): void }) => script.onload() },
    },
    google: {
      accounts: {
        oauth2: {
          initTokenClient(config: Config) {
            google.config = config;
            return { requestAccessToken: (options: { state?: string }) => google.popups.push(options) };
          },
        },
      },
    },
  });
}

function loadAuth(clientId: string | undefined): typeof import('../src/auth') {
  if (clientId) process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = clientId;
  else delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  let auth!: typeof import('../src/auth');
  jest.isolateModules(() => {
    auth = require('../src/auth');
  });
  return auth;
}

beforeEach(setUpBrowser);

test('a second tap while waiting gets the same request and opens no second popup', async () => {
  const auth = loadAuth('client-id');
  await auth.loadGoogleIdentity();

  const first = auth.requestAccessToken();
  const second = auth.requestAccessToken();

  expect(second).toBe(first);
  expect(google.popups).toHaveLength(1);
  google.config!.callback({ access_token: 'token-1', expires_in: 3600, state: google.popups[0].state });
  await expect(first).resolves.toBe('token-1');
  expect(auth.getAccessToken()).toBe('token-1');
});

test('a late reply from an older popup does not settle a newer request', async () => {
  const auth = loadAuth('client-id');
  await auth.loadGoogleIdentity();

  const older = auth.requestAccessToken();
  google.config!.error_callback({ type: 'popup_closed' });
  await expect(older).rejects.toThrow('popup_closed');

  const newer = auth.requestAccessToken();
  google.config!.callback({ access_token: 'stale', expires_in: 3600, state: google.popups[0].state });
  google.config!.callback({ access_token: 'token-2', expires_in: 3600, state: google.popups[1].state });

  await expect(newer).resolves.toBe('token-2');
});

test('a tap before Google has loaded says to try again', async () => {
  const auth = loadAuth('client-id');

  await expect(auth.requestAccessToken()).rejects.toBeInstanceOf(auth.GoogleNotReadyError);
  expect(auth.signInErrorMessage(new auth.GoogleNotReadyError())).toBe('Try again in a moment.');
});

test('a missing client ID gives a clear error, not "try again"', async () => {
  const auth = loadAuth(undefined);

  await expect(auth.loadGoogleIdentity()).rejects.toBeInstanceOf(auth.SignInNotSetUpError);
  const error = await auth.requestAccessToken().catch((e) => e);
  expect(error).toBeInstanceOf(auth.SignInNotSetUpError);
  expect(auth.signInErrorMessage(error)).toBe('Sign-in is not set up: missing client ID.');
});

test('demo mode signs in with a fake token and loads no Google script', async () => {
  process.env.EXPO_PUBLIC_DEMO_MODE = 'true';
  const appendChild = jest.fn();
  (globalThis as any).document.head.appendChild = appendChild;
  try {
    const auth = loadAuth(undefined);

    await auth.loadGoogleIdentity();
    await expect(auth.requestAccessToken()).resolves.toBe('demo-token');
    expect(auth.getAccessToken()).toBe('demo-token');
    expect(appendChild).not.toHaveBeenCalled();
    expect(google.popups).toEqual([]);
  } finally {
    delete process.env.EXPO_PUBLIC_DEMO_MODE;
  }
});

test('demo mode: after Expire sign-in, the next request fails once, like a refused Google popup', async () => {
  process.env.EXPO_PUBLIC_DEMO_MODE = 'true';
  try {
    // Load both in one module registry so they share the demo state.
    let auth!: typeof import('../src/auth');
    let demoSignIn!: typeof import('../src/demo/demo-sign-in');
    jest.isolateModules(() => {
      auth = require('../src/auth');
      demoSignIn = require('../src/demo/demo-sign-in');
    });
    await auth.requestAccessToken();

    auth.clearAccessToken();
    demoSignIn.refuseNextDemoSignIn();

    expect(auth.getAccessToken()).toBeNull();
    await expect(auth.requestAccessToken()).rejects.toThrow('Demo: sign-in refused');
    await expect(auth.requestAccessToken()).resolves.toBe('demo-token');
  } finally {
    delete process.env.EXPO_PUBLIC_DEMO_MODE;
  }
});
