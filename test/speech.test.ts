import { speechErrorMessage } from '../src/log/speech-messages';
import { isSpeechAvailable, speechLanguageFor, startHoldToTalk } from '../src/speech';

// A fake browser recognizer. Each start() makes a new session; tests drive its events.
class FakeRecognition {
  static all: FakeRecognition[] = [];
  static get last() {
    return FakeRecognition.all[FakeRecognition.all.length - 1];
  }
  lang = '';
  continuous = false;
  interimResults = true;
  started = 0;
  stopped = false;
  aborted = false;
  private results: { transcript: string }[][] = [];
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    FakeRecognition.all.push(this);
  }
  start() {
    this.started += 1;
  }
  stop() {
    this.stopped = true;
  }
  abort() {
    this.aborted = true;
  }
  // Continuous mode: results grow; resultIndex points at the new one.
  say(text: string) {
    this.results.push([{ transcript: text }]);
    this.onresult?.({ resultIndex: this.results.length - 1, results: this.results });
  }
  end() {
    this.onend?.();
  }
}

function hold(language: 'ja-JP' | 'en-US' = 'en-US') {
  const onDone = jest.fn();
  const onError = jest.fn();
  const session = startHoldToTalk(language, { onDone, onError });
  return { session, onDone, onError };
}

beforeEach(() => {
  FakeRecognition.all = [];
  (globalThis as any).SpeechRecognition = FakeRecognition;
});

afterEach(() => {
  delete (globalThis as any).SpeechRecognition;
  delete (globalThis as any).webkitSpeechRecognition;
});

test.each([
  ['ja', 'ja-JP'],
  ['ja-JP', 'ja-JP'],
  ['en-CA', 'en-US'],
  ['fr-FR', 'en-US'],
  [undefined, 'en-US'],
])('the first language for browser language %s is %s', (browser, expected) => {
  expect(speechLanguageFor(browser)).toBe(expected);
});

test('is available with SpeechRecognition or the webkit name, not without', () => {
  delete (globalThis as any).SpeechRecognition;
  expect(isSpeechAvailable()).toBe(false);
  (globalThis as any).webkitSpeechRecognition = FakeRecognition;
  expect(isSpeechAvailable()).toBe(true);
});

test('listens continuously in the chosen language while held', () => {
  hold('ja-JP');

  expect(FakeRecognition.last).toMatchObject({ lang: 'ja-JP', continuous: true, interimResults: false, started: 1 });
});

test('on release, what was said becomes one line, pauses included', () => {
  const { session, onDone } = hold();
  FakeRecognition.last.say(' bench 60 kilo ');
  FakeRecognition.last.say('10 reps then 8');

  session.release();
  expect(FakeRecognition.last.stopped).toBe(true);
  expect(onDone).not.toHaveBeenCalled();
  FakeRecognition.last.end();

  expect(onDone).toHaveBeenCalledWith('bench 60 kilo 10 reps then 8');
});

test('a final result that arrives just after release is still added', () => {
  const { session, onDone } = hold();
  FakeRecognition.last.say('squat 80');

  session.release();
  FakeRecognition.last.say('five reps');
  FakeRecognition.last.end();

  expect(onDone).toHaveBeenCalledWith('squat 80 five reps');
});

test('if the browser ends while still held, it restarts quietly and keeps what was said', () => {
  const { session, onDone, onError } = hold();
  const first = FakeRecognition.last;
  first.say('bench 60');
  first.onerror?.({ error: 'no-speech' });
  first.end();

  expect(FakeRecognition.all).toHaveLength(2);
  expect(FakeRecognition.last.started).toBe(1);
  FakeRecognition.last.say('ten reps');
  session.release();
  FakeRecognition.last.end();

  expect(onError).not.toHaveBeenCalled();
  expect(onDone).toHaveBeenCalledWith('bench 60 ten reps');
});

test('nothing recognised gives an empty line, so the screen can say so', () => {
  const { session, onDone } = hold();

  session.release();
  FakeRecognition.last.onerror?.({ error: 'no-speech' });
  FakeRecognition.last.end();

  expect(onDone).toHaveBeenCalledWith('');
});

test('cancel (a quick tap) records nothing and does not restart', () => {
  const { session, onDone, onError } = hold();
  FakeRecognition.last.say('oops');

  session.cancel();
  FakeRecognition.last.onerror?.({ error: 'aborted' });
  FakeRecognition.last.end();

  expect(FakeRecognition.last.aborted).toBe(true);
  expect(FakeRecognition.all).toHaveLength(1);
  expect(onDone).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});

test.each([
  ['not-allowed', 'denied'],
  ['service-not-allowed', 'denied'],
  ['network', 'offline'],
  ['audio-capture', 'failed'],
])('the browser error %s ends the hold as %s, without restarting', (browserError, kind) => {
  const { onDone, onError } = hold();

  FakeRecognition.last.onerror?.({ error: browserError });
  FakeRecognition.last.end();

  expect(onError).toHaveBeenCalledWith(kind);
  expect(onDone).not.toHaveBeenCalled();
  expect(FakeRecognition.all).toHaveLength(1);
});

test('a recognizer that fails to start reports a failure at once', () => {
  class BrokenRecognition extends FakeRecognition {
    start() {
      throw new Error('InvalidStateError');
    }
  }
  (globalThis as any).SpeechRecognition = BrokenRecognition;

  const { session, onError } = hold();

  expect(onError).toHaveBeenCalledWith('failed');
  expect(() => session.release()).not.toThrow();
});

test('has a message for each error', () => {
  expect(speechErrorMessage('offline')).toBe('Voice needs a signal. Type a line instead; saving works offline.');
  expect(speechErrorMessage('noSpeech')).toBe("Didn't catch that. Hold and speak.");
  expect(speechErrorMessage('denied')).toMatch(/Microphone/);
  expect(speechErrorMessage('failed')).toMatch(/stopped/);
});
