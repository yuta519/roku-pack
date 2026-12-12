// Speech recognition for the web. The native app will swap this file (like connectivity.ts).

export type SpeechLanguage = 'ja-JP' | 'en-US';
export type SpeechError = 'denied' | 'noSpeech' | 'offline' | 'failed';

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

function recognitionClass(): (new () => Recognition) | undefined {
  const g = globalThis as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export const isSpeechAvailable = () => recognitionClass() !== undefined;

export const speechLanguageFor = (browserLanguage: string | undefined): SpeechLanguage =>
  browserLanguage?.toLowerCase().startsWith('ja') ? 'ja-JP' : 'en-US';

export const phoneSpeechLanguage = () => speechLanguageFor(navigator.language);

export type HoldSession = {
  // Let go: stop, then onDone gets what was said ("" if nothing).
  release(): void;
  // A quick tap: stop and drop what was heard.
  cancel(): void;
};

// Listens while the mic is held. Pauses do not stop it: if the browser ends recognition while held,
// it restarts quietly. Results that arrive after release, before the browser ends, are kept.
export function startHoldToTalk(
  language: SpeechLanguage,
  handlers: { onDone(text: string): void; onError(error: SpeechError): void },
): HoldSession {
  const Recognition = recognitionClass()!;
  const phrases: string[] = [];
  let held = true;
  let finished = false;
  let recognition: Recognition | null = null;

  function fail(error: SpeechError) {
    if (finished) return;
    finished = true;
    held = false;
    handlers.onError(error);
  }

  function begin() {
    try {
      recognition = new Recognition();
      recognition.lang = language;
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const text = event.results[i]?.[0]?.transcript.trim();
          if (text) phrases.push(text);
        }
      };
      recognition.onerror = (event) => {
        // "aborted" is our own cancel; "no-speech" just ends this round, and onend restarts while held.
        if (event.error === 'aborted' || event.error === 'no-speech') return;
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') fail('denied');
        else if (event.error === 'network') fail('offline');
        else fail('failed');
      };
      recognition.onend = () => {
        if (finished) return;
        if (held) begin();
        else {
          finished = true;
          handlers.onDone(phrases.join(' '));
        }
      };
      recognition.start();
    } catch {
      // e.g. already started, or blocked by the browser.
      fail('failed');
    }
  }

  begin();
  return {
    release() {
      if (!held) return;
      held = false;
      recognition?.stop();
    },
    cancel() {
      held = false;
      finished = true;
      recognition?.abort();
    },
  };
}
