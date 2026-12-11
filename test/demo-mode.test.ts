// The demo flag must only work in a development build.

function loadDemoMode(isDevBuild: boolean, flag: string | undefined) {
  const globals = globalThis as { __DEV__?: boolean };
  const wasDev = globals.__DEV__;
  globals.__DEV__ = isDevBuild;
  if (flag === undefined) delete process.env.EXPO_PUBLIC_DEMO_MODE;
  else process.env.EXPO_PUBLIC_DEMO_MODE = flag;
  try {
    let demoMode!: typeof import('../src/demo/demo-mode');
    jest.isolateModules(() => {
      demoMode = require('../src/demo/demo-mode');
    });
    return demoMode.DEMO_MODE;
  } finally {
    globals.__DEV__ = wasDev;
    delete process.env.EXPO_PUBLIC_DEMO_MODE;
  }
}

test('is on in a development build with the flag', () => {
  expect(loadDemoMode(true, 'true')).toBe(true);
});

test('stays off in a release build even with the flag set', () => {
  expect(loadDemoMode(false, 'true')).toBe(false);
});

test('is off without the flag', () => {
  expect(loadDemoMode(true, undefined)).toBe(false);
});
