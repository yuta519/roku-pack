import { createMicHold, QUICK_TAP_MS, whatLettingGoMeans } from '@/features/log/mic-hold';
import type { SpeechError } from '@/infra/speech';

test('a press shorter than about 300 ms is a quick tap; longer is a release', () => {
  expect(QUICK_TAP_MS).toBe(300);
  expect(whatLettingGoMeans(120)).toBe('quickTap');
  expect(whatLettingGoMeans(299)).toBe('quickTap');
  expect(whatLettingGoMeans(300)).toBe('release');
  expect(whatLettingGoMeans(4000)).toBe('release');
});

// A fake speech session the test can finish or fail.
function setup() {
  let time = 0;
  let handlers!: { onDone(text: string): void; onError(error: SpeechError): void };
  const session = { release: jest.fn(), cancel: jest.fn() };
  const lines: string[] = [];
  const messages: (string | null)[] = [];
  const listening: boolean[] = [];
  const mic = createMicHold({
    start: (h) => {
      handlers = h;
      return session;
    },
    now: () => time,
    addLine: (text) => lines.push(text),
    showMessage: (message) => messages.push(message),
    setListening: (on) => listening.push(on),
  });
  return {
    mic,
    session,
    lines,
    messages,
    listening,
    wait: (ms: number) => (time += ms),
    speech: () => handlers,
    lastMessage: () => messages[messages.length - 1],
  };
}

test('a full hold: release, then the words become a line', () => {
  const t = setup();
  t.mic.press();
  t.wait(800);
  t.mic.letGo();

  expect(t.session.release).toHaveBeenCalled();
  t.speech().onDone('bench 60');
  expect(t.lines).toEqual(['bench 60']);
  expect(t.listening).toEqual([true, false]);
});

test('a quick tap cancels and shows the hint', () => {
  const t = setup();
  t.mic.press();
  t.wait(100);
  t.mic.letGo();

  expect(t.session.cancel).toHaveBeenCalled();
  expect(t.lastMessage()).toBe('Hold to talk');
});

test('nothing heard: no line, and a message', () => {
  const t = setup();
  t.mic.press();
  t.wait(800);
  t.mic.letGo();
  t.speech().onDone('');

  expect(t.lines).toEqual([]);
  expect(t.lastMessage()).toBe("Didn't catch that. Hold and speak.");
});

test('an error while still held: the words wait for the release, then a full hold adds them', () => {
  const t = setup();
  t.mic.press();
  t.wait(800);
  t.speech().onDone('bench 60 kilo');
  t.speech().onError('offline');

  expect(t.lines).toEqual([]);
  expect(t.lastMessage()).toMatch(/needs a signal/);
  expect(t.listening).toEqual([true, false]);

  t.wait(200);
  t.mic.letGo();
  expect(t.lines).toEqual(['bench 60 kilo']);
  expect(t.session.release).not.toHaveBeenCalled();
});

test('an error while still held, then a quick tap: the words are thrown away', () => {
  const t = setup();
  t.mic.press();
  t.wait(50);
  t.speech().onDone('oops');
  t.speech().onError('failed');
  t.wait(100);
  t.mic.letGo();

  expect(t.lines).toEqual([]);
});

test('an error after release still adds the words and shows the error', () => {
  const t = setup();
  t.mic.press();
  t.wait(800);
  t.mic.letGo();
  t.speech().onDone('squat 80');
  t.speech().onError('offline');

  expect(t.lines).toEqual(['squat 80']);
  expect(t.lastMessage()).toMatch(/needs a signal/);
});

test('a second press while holding is ignored; cancel drops a hold', () => {
  const t = setup();
  t.mic.press();
  t.mic.press();
  t.mic.cancel();

  expect(t.session.cancel).toHaveBeenCalledTimes(1);
  expect(t.listening).toEqual([true, false]);
});

describe('busy: speech still being finalised', () => {
  test('from the press until the words arrive after release', () => {
    const t = setup();
    expect(t.mic.isBusy()).toBe(false);
    t.mic.press();
    expect(t.mic.isBusy()).toBe(true);
    t.wait(1000);
    t.mic.letGo();
    expect(t.mic.isBusy()).toBe(true);
    t.speech().onDone('bench 60');
    expect(t.mic.isBusy()).toBe(false);
  });

  test('until an error after release, too', () => {
    const t = setup();
    t.mic.press();
    t.wait(1000);
    t.mic.letGo();
    t.speech().onError('failed');
    expect(t.mic.isBusy()).toBe(false);
  });

  test('not after a quick tap, a cancel, or an error while held', () => {
    const quick = setup();
    quick.mic.press();
    quick.mic.letGo();
    expect(quick.mic.isBusy()).toBe(false);

    const cancelled = setup();
    cancelled.mic.press();
    cancelled.mic.cancel();
    expect(cancelled.mic.isBusy()).toBe(false);

    const failed = setup();
    failed.mic.press();
    failed.speech().onError('failed');
    failed.wait(1000);
    failed.mic.letGo();
    expect(failed.mic.isBusy()).toBe(false);
  });
});
