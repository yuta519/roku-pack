import { speechErrorMessage } from '@/features/log/speech-messages';
import {
  isIOS27Plus,
  isSpeechAvailable,
  resetSharedRecognitionForTests,
  speechLanguageFor,
  startHoldToTalk,
} from '@/infra/web/speech';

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
  onaudiostart: (() => void) | null = null;
  onspeechstart: (() => void) | null = null;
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
  say(text: string, isFinal = true) {
    this.results.push(Object.assign([{ transcript: text }], { isFinal }));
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
  jest.useFakeTimers();
  FakeRecognition.all = [];
  resetSharedRecognitionForTests();
  (globalThis as any).SpeechRecognition = FakeRecognition;
});

afterEach(() => {
  jest.useRealTimers();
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

  expect(FakeRecognition.last).toMatchObject({ lang: 'ja-JP', continuous: true, interimResults: true, started: 1 });
});

test('on iOS, one continuous round per hold, instance reused, no timer restart', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15' },
    configurable: true,
  });
  try {
    const first = hold('ja-JP');
    expect(FakeRecognition.last).toMatchObject({ lang: 'ja-JP', continuous: true, interimResults: true, started: 1 });
    FakeRecognition.last.say('ベンチプレス');
    // iOS ends the round itself while still held: no timer restart, words delivered.
    FakeRecognition.last.end();
    jest.advanceTimersByTime(1000);
    expect(FakeRecognition.last.started).toBe(1);
    expect(first.onDone).toHaveBeenCalledWith('ベンチプレス');
    first.session.release();
    // A second hold reuses the same instance (fresh ones go silent on iOS).
    hold('ja-JP');
    expect(FakeRecognition.all).toHaveLength(1);
    expect(FakeRecognition.last.started).toBe(2);
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
  }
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

test('interim-only speech survives release when no final arrives (Android stop race)', () => {
  const { session, onDone } = hold();
  FakeRecognition.last.say('bench', false);
  FakeRecognition.last.say('bench 60 kilo', false);

  session.release();
  FakeRecognition.last.end();

  expect(onDone).toHaveBeenCalledWith('bench 60 kilo');
});

test('a final supersedes the interim instead of duplicating it', () => {
  const { session, onDone } = hold();
  FakeRecognition.last.say('bench 60', false);
  FakeRecognition.last.say('bench 60 kilo');

  session.release();
  FakeRecognition.last.end();

  expect(onDone).toHaveBeenCalledWith('bench 60 kilo');
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('if the browser ends while still held, it restarts quietly and keeps what was said', () => {
  const { session, onDone, onError } = hold();
  const first = FakeRecognition.last;
  first.say('bench 60');
  first.onerror?.({ error: 'no-speech' });
  first.end();

  // The restart waits a moment.
  expect(FakeRecognition.all).toHaveLength(1);
  jest.advanceTimersByTime(150);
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

describe('version 1.1 hold fixes', () => {
  test('letting go while a restart is waiting ends at once, and no restart happens later', () => {
    const { session, onDone } = hold();
    FakeRecognition.last.say('bench 60');
    FakeRecognition.last.end();

    session.release();
    jest.advanceTimersByTime(1000);

    expect(FakeRecognition.all).toHaveLength(1);
    expect(onDone).toHaveBeenCalledWith('bench 60');
  });

  test('a cancel while a restart is waiting stops it too', () => {
    const { session, onDone } = hold();
    FakeRecognition.last.end();

    session.cancel();
    jest.advanceTimersByTime(1000);

    expect(FakeRecognition.all).toHaveLength(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  test('stops with "failed" after 5 quick ends with nothing heard, instead of looping', () => {
    const { onDone, onError } = hold();

    for (let round = 0; round < 5; round++) {
      jest.advanceTimersByTime(100);
      FakeRecognition.last.end();
      jest.advanceTimersByTime(150);
    }

    expect(onError).toHaveBeenCalledWith('failed');
    expect(onDone).not.toHaveBeenCalled();
    expect(FakeRecognition.all).toHaveLength(5);
  });

  test('slow ends, or ends after a result, keep restarting while held', () => {
    const { onError } = hold();

    for (let round = 0; round < 8; round++) {
      jest.advanceTimersByTime(round % 2 ? 1500 : 100);
      if (round % 3 === 0) FakeRecognition.last.say(`word ${round}`);
      FakeRecognition.last.end();
      jest.advanceTimersByTime(150);
    }

    expect(onError).not.toHaveBeenCalled();
    expect(FakeRecognition.all).toHaveLength(9);
  });

  test.each([
    ['network', 'offline'],
    ['audio-capture', 'failed'],
  ])('an error (%s) still keeps the words already heard, and shows the error', (browserError, kind) => {
    const { onDone, onError } = hold();
    FakeRecognition.last.say('bench 60 kilo');

    FakeRecognition.last.onerror?.({ error: browserError });
    FakeRecognition.last.end();

    expect(onDone).toHaveBeenCalledWith('bench 60 kilo');
    expect(onError).toHaveBeenCalledWith(kind);
  });

  test('a quick tap still discards what was heard, even if an error follows', () => {
    const { session, onDone, onError } = hold();
    FakeRecognition.last.say('oops');

    session.cancel();
    FakeRecognition.last.onerror?.({ error: 'network' });

    expect(onDone).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  test('Android repeats: a final that starts with the previous final replaces it', () => {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Linux; Android 15' }, configurable: true });
    const { session, onDone } = hold();
    FakeRecognition.last.say('bench');
    FakeRecognition.last.say('bench 60');
    FakeRecognition.last.say('bench 60 kilo');
    FakeRecognition.last.say('then 8');

    session.release();
    FakeRecognition.last.end();

    expect(onDone).toHaveBeenCalledWith('bench 60 kilo then 8');
  });

  test('a shorter repeat of the previous final is dropped, and non-final results are ignored', () => {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Linux; Android 15' }, configurable: true });
    const { session, onDone } = hold();
    FakeRecognition.last.say('bench 60 kilo');
    FakeRecognition.last.say('bench 60');
    FakeRecognition.last.say('ten', false);

    session.release();
    FakeRecognition.last.end();

    expect(onDone).toHaveBeenCalledWith('bench 60 kilo');
  });

  test('Japanese rounds are joined with no space; English with a space', () => {
    for (const [language, expected] of [
      ['ja-JP', 'ベンチ60キロ10回'],
      ['en-US', 'ベンチ60キロ 10回'],
    ] as const) {
      FakeRecognition.all = [];
      const { session, onDone } = hold(language);
      FakeRecognition.last.say('ベンチ60キロ');
      FakeRecognition.last.end();
      jest.advanceTimersByTime(150);
      FakeRecognition.last.say('10回');
      session.release();
      FakeRecognition.last.end();

      expect(onDone).toHaveBeenCalledWith(expected);
    }
  });
});

describe('fix round 2', () => {
  const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  function setUserAgent(userAgent: string) {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent, language: 'en-US' }, configurable: true });
  }
  afterEach(() => {
    if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
    else delete (globalThis as any).navigator;
  });

  test('not on Android, a real repeat is kept: "8 reps", pause, "8 reps"', () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    const { session, onDone } = hold();
    FakeRecognition.last.say('8 reps');
    FakeRecognition.last.say('8 reps');

    session.release();
    FakeRecognition.last.end();

    expect(onDone).toHaveBeenCalledWith('8 reps 8 reps');
  });

  test('on Android, a cumulative final replaces everything heard so far in the round', () => {
    setUserAgent('Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131.0');
    const { session, onDone } = hold();
    FakeRecognition.last.say('bench 60');
    FakeRecognition.last.say('ten reps');
    FakeRecognition.last.say('bench 60 ten reps then eight');

    session.release();
    FakeRecognition.last.end();

    expect(onDone).toHaveBeenCalledWith('bench 60 ten reps then eight');
  });

  test('on Android, a final already contained in the round is dropped; new words are added', () => {
    setUserAgent('Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131.0');
    const { session, onDone } = hold();
    FakeRecognition.last.say('bench 60 kilo');
    FakeRecognition.last.say('bench 60');
    FakeRecognition.last.say('then 8');

    session.release();
    FakeRecognition.last.end();

    expect(onDone).toHaveBeenCalledWith('bench 60 kilo then 8');
  });

  test('if onend never comes after release, it finishes after 2 s with the words heard', () => {
    const { session, onDone } = hold();
    FakeRecognition.last.say('squat 80');

    session.release();
    jest.advanceTimersByTime(1999);
    expect(onDone).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);

    expect(onDone).toHaveBeenCalledWith('squat 80');
    // A late onend does not report twice.
    FakeRecognition.last.end();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('the safety timer does nothing once onend has come', () => {
    const { session, onDone } = hold();

    session.release();
    FakeRecognition.last.end();
    jest.advanceTimersByTime(5000);

    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('round 3', () => {
  const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const onAndroid = () =>
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Linux; Android 15' }, configurable: true });
  afterEach(() => {
    if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
    else delete (globalThis as any).navigator;
  });

  test.each([
    [['squat 100', '10'], 'squat 100 10'],
    [['18 reps', '8 reps'], '18 reps 8 reps'],
    [['bench 60', 'ten reps', 'bench 60 ten reps then eight'], 'bench 60 ten reps then eight'],
    [['bench 60 kilo', 'bench 60'], 'bench 60 kilo'],
    [['bench 60', 'bench 60'], 'bench 60'],
  ])('Android drops only real repeats: %j gives %s', (finals, expected) => {
    onAndroid();
    const { session, onDone } = hold();
    for (const text of finals) FakeRecognition.last.say(text);

    session.release();
    FakeRecognition.last.end();

    expect(onDone).toHaveBeenCalledWith(expected);
  });

  test('Android Japanese: a repeat of the start is dropped with no word boundary', () => {
    onAndroid();
    const { session, onDone } = hold('ja-JP');
    FakeRecognition.last.say('ベンチ60キロ');
    FakeRecognition.last.say('ベンチ');
    FakeRecognition.last.say('10回');

    session.release();
    FakeRecognition.last.end();

    expect(onDone).toHaveBeenCalledWith('ベンチ60キロ10回');
  });

  test('if stop() throws, the recognizer is aborted and the hold finishes once', () => {
    const { session, onDone } = hold();
    const recognition = FakeRecognition.last;
    recognition.say('squat 80');
    recognition.stop = () => {
      throw new Error('InvalidStateError');
    };

    session.release();

    expect(recognition.aborted).toBe(true);
    expect(onDone).toHaveBeenCalledWith('squat 80');
    recognition.end();
    jest.advanceTimersByTime(3000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('when the 2 s watchdog fires, the recognizer is aborted and the hold finishes once', () => {
    const { session, onDone } = hold();
    const recognition = FakeRecognition.last;
    recognition.say('row 40');

    session.release();
    jest.advanceTimersByTime(2000);

    expect(recognition.aborted).toBe(true);
    expect(onDone).toHaveBeenCalledWith('row 40');
    recognition.end();
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

test('isIOS27Plus reads the Safari Version token, not the frozen OS token', () => {
  const ios27 =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/27.0 Mobile/15E148 Safari/604.1';
  const ios26 =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1';
  const android = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36';
  expect(isIOS27Plus(ios27)).toBe(true);
  expect(isIOS27Plus(ios26)).toBe(false);
  expect(isIOS27Plus(android)).toBe(false);
});

test('iOS audiostart without speechstart fails as stuck after 5.5s', () => {
  Object.defineProperty(globalThis.navigator, 'userAgent', {
    value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Version/27.0 Safari/604.1',
    configurable: true,
  });
  const { onError } = hold();
  FakeRecognition.last.onaudiostart?.();
  jest.advanceTimersByTime(5499);
  expect(onError).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(onError).toHaveBeenCalledWith('stuck');
  expect(speechErrorMessage('stuck')).toContain('keyboard microphone');
});

test('iOS 27 records the hold and sends it to backend transcription', async () => {
  Object.defineProperty(globalThis.navigator, 'userAgent', {
    value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Version/27.0 Safari/604.1',
    configurable: true,
  });
  const track = { stop: jest.fn() };
  (globalThis.navigator as any).mediaDevices = {
    getUserMedia: jest.fn(async () => ({ getTracks: () => [track] })),
  };
  class FakeRecorder {
    static isTypeSupported = (type: string) => type === 'audio/mp4';
    mimeType = 'audio/mp4';
    state = 'inactive';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/mp4' }) });
      this.onstop?.();
    }
  }
  (globalThis as any).MediaRecorder = FakeRecorder;
  const transcribe = jest.fn(async () => 'ベンチプレス60キロ10回');
  const onDone = jest.fn();
  const onError = jest.fn();
  const session = startHoldToTalk('ja-JP', { onDone, onError }, transcribe);
  await Promise.resolve();
  await Promise.resolve();
  session.release();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  expect(transcribe).toHaveBeenCalledWith(expect.objectContaining({ mimeType: 'audio/mp4', language: 'ja-JP' }));
  expect(onDone).toHaveBeenCalledWith('ベンチプレス60キロ10回');
  expect(onError).not.toHaveBeenCalled();
  delete (globalThis as any).MediaRecorder;
});
