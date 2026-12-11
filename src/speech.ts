// Speech recognition for the web. The native app will swap this file (like connectivity.ts).

export type SpeechLanguage = 'ja-JP' | 'en-US';
export type SpeechError = 'denied' | 'noSpeech' | 'offline' | 'failed';

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};

function recognitionClass(): (new () => Recognition) | undefined {
  const g = globalThis as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export const isSpeechAvailable = () => recognitionClass() !== undefined;

export const speechLanguageFor = (browserLanguage: string | undefined): SpeechLanguage =>
  browserLanguage?.toLowerCase().startsWith('ja') ? 'ja-JP' : 'en-US';

export const phoneSpeechLanguage = () => speechLanguageFor(navigator.language);

// One phrase per call; the browser also stops on its own after a pause. Returns a function that stops listening.
export function listenOnce(
  language: SpeechLanguage,
  handlers: { onPhrase(text: string): void; onError(error: SpeechError): void; onEnd(): void },
): () => void {
  const Recognition = recognitionClass()!;
  let recognition: Recognition;
  try {
    recognition = new Recognition();
  } catch {
    return failedToStart(handlers);
  }
  recognition.lang = language;
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.onresult = (event) => {
    const text = event.results[0]?.[0]?.transcript.trim();
    if (text) handlers.onPhrase(text);
  };
  recognition.onerror = (event) => {
    // "aborted" is our own stop.
    if (event.error === 'aborted') return;
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') handlers.onError('denied');
    else if (event.error === 'no-speech') handlers.onError('noSpeech');
    else if (event.error === 'network') handlers.onError('offline');
    else handlers.onError('failed');
  };
  recognition.onend = handlers.onEnd;
  try {
    recognition.start();
  } catch {
    // e.g. already started, or blocked by the browser.
    return failedToStart(handlers);
  }
  return () => recognition.stop();
}

function failedToStart(handlers: { onError(error: SpeechError): void; onEnd(): void }) {
  handlers.onError('failed');
  handlers.onEnd();
  return () => {};
}
