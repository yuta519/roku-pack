import { isSpeechAvailable, listenOnce, speechLanguageFor } from '../src/speech';

class FakeRecognition {
  static last: FakeRecognition;
  lang = '';
  continuous = true;
  interimResults = true;
  started = false;
  stopped = false;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
  say(text: string) {
    this.onresult?.({ results: [[{ transcript: text }]] });
  }
}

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
  expect(isSpeechAvailable()).toBe(false);
  (globalThis as any).webkitSpeechRecognition = FakeRecognition;
  expect(isSpeechAvailable()).toBe(true);
});

test('listens once in the chosen language and passes on the phrase', () => {
  (globalThis as any).SpeechRecognition = FakeRecognition;
  const onPhrase = jest.fn();
  const onEnd = jest.fn();

  const stop = listenOnce('ja-JP', { onPhrase, onError: jest.fn(), onEnd });
  const recognition = FakeRecognition.last;
  recognition.say(' ベンチ 60キロ 10回 ');
  recognition.onend?.();

  expect(recognition).toMatchObject({ lang: 'ja-JP', continuous: false, interimResults: false, started: true });
  expect(onPhrase).toHaveBeenCalledWith('ベンチ 60キロ 10回');
  expect(onEnd).toHaveBeenCalled();
  stop();
  expect(recognition.stopped).toBe(true);
});

test.each([
  ['not-allowed', 'denied'],
  ['service-not-allowed', 'denied'],
  ['no-speech', 'noSpeech'],
  ['network', 'failed'],
  ['audio-capture', 'failed'],
])('maps the browser error %s to %s', (browserError, kind) => {
  (globalThis as any).SpeechRecognition = FakeRecognition;
  const onError = jest.fn();

  listenOnce('en-US', { onPhrase: jest.fn(), onError, onEnd: jest.fn() });
  FakeRecognition.last.onerror?.({ error: browserError });

  expect(onError).toHaveBeenCalledWith(kind);
});

test('stopping on purpose is not an error', () => {
  (globalThis as any).SpeechRecognition = FakeRecognition;
  const onError = jest.fn();

  listenOnce('en-US', { onPhrase: jest.fn(), onError, onEnd: jest.fn() });
  FakeRecognition.last.onerror?.({ error: 'aborted' });

  expect(onError).not.toHaveBeenCalled();
});
