// Native speech recognition adapter backed by expo-speech-recognition (issue 191).
import { type ExpoSpeechRecognitionErrorCode, ExpoSpeechRecognitionModule } from 'expo-speech-recognition';

export type SpeechLanguage = 'ja-JP' | 'en-US';
export type SpeechError = 'denied' | 'noSpeech' | 'offline' | 'failed' | 'stuck';

export type HoldSession = {
  release(): void;
  cancel(): void;
};

export type TranscribeAudio = (input: {
  audioBase64: string;
  mimeType: string;
  language: SpeechLanguage;
}) => Promise<string>;

const STOP_TIMEOUT_MS = 2000;

export function isSpeechAvailable(): boolean {
  try {
    return ExpoSpeechRecognitionModule?.isRecognitionAvailable?.() === true;
  } catch {
    return false;
  }
}

export const isIOS27Plus = (_userAgent?: string): boolean => false;

export const speechLanguageFor = (browserLanguage: string | undefined): SpeechLanguage =>
  browserLanguage?.toLowerCase().startsWith('ja') ? 'ja-JP' : 'en-US';

export function phoneSpeechLanguage(): SpeechLanguage {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    return speechLanguageFor(locale);
  } catch {
    return 'en-US';
  }
}

function mapSpeechError(code: ExpoSpeechRecognitionErrorCode): SpeechError | null {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'denied';
    case 'no-speech':
    case 'speech-timeout':
      return 'noSpeech';
    case 'network':
      return 'offline';
    case 'aborted':
      return null;
    default:
      return 'failed';
  }
}

export function startHoldToTalk(
  language: SpeechLanguage,
  handlers: { onDone(text: string): void; onError(error: SpeechError): void },
  _transcribe?: TranscribeAudio,
): HoldSession {
  if (!isSpeechAvailable()) {
    handlers.onError('failed');
    return {
      release() {},
      cancel() {},
    };
  }

  let finished = false;
  let cancelled = false;
  let released = false;
  let started = false;
  let finalText = '';
  let interimText = '';
  let stopTimer: ReturnType<typeof setTimeout> | null = null;
  const subscriptions: Array<{ remove(): void }> = [];

  const cleanup = () => {
    if (stopTimer !== null) {
      clearTimeout(stopTimer);
      stopTimer = null;
    }
    while (subscriptions.length > 0) {
      subscriptions.pop()?.remove();
    }
  };

  const finish = (error?: SpeechError) => {
    if (finished) return;
    finished = true;
    cleanup();
    if (cancelled) return;
    const text = `${finalText} ${interimText}`.trim();
    if (error) {
      if (text) handlers.onDone(text);
      handlers.onError(error);
    } else {
      handlers.onDone(text);
    }
  };

  const beginRecognition = () => {
    subscriptions.push(
      ExpoSpeechRecognitionModule.addListener('result', (event) => {
        if (finished || cancelled) return;
        const transcript = event.results?.[0]?.transcript?.trim() ?? '';
        if (!transcript) return;
        if (event.isFinal) {
          finalText = finalText ? `${finalText} ${transcript}` : transcript;
          interimText = '';
        } else {
          interimText = transcript;
        }
      }),
    );

    subscriptions.push(
      ExpoSpeechRecognitionModule.addListener('error', (event) => {
        if (finished || cancelled) return;
        const mapped = mapSpeechError(event.error);
        if (mapped === null) {
          finish();
        } else {
          finish(mapped);
        }
      }),
    );

    subscriptions.push(
      ExpoSpeechRecognitionModule.addListener('end', () => {
        if (finished || cancelled) return;
        finish();
      }),
    );

    try {
      ExpoSpeechRecognitionModule.start({
        lang: language,
        interimResults: true,
        continuous: true,
      });
      started = true;
      if (released) {
        ExpoSpeechRecognitionModule.stop();
        stopTimer = setTimeout(() => finish(), STOP_TIMEOUT_MS);
      }
    } catch {
      finish('failed');
    }
  };

  ExpoSpeechRecognitionModule.requestPermissionsAsync()
    .then((perm) => {
      if (finished || cancelled) return;
      if (!perm?.granted) {
        finish('denied');
        return;
      }
      beginRecognition();
    })
    .catch(() => {
      finish('failed');
    });

  return {
    release() {
      if (finished || cancelled || released) return;
      released = true;
      if (started) {
        try {
          ExpoSpeechRecognitionModule.stop();
        } catch {
          finish();
          return;
        }
        stopTimer = setTimeout(() => finish(), STOP_TIMEOUT_MS);
      }
    },
    cancel() {
      if (finished || cancelled) return;
      cancelled = true;
      finished = true;
      cleanup();
      if (started) {
        try {
          ExpoSpeechRecognitionModule.abort();
        } catch {
          // Ignore abort errors on teardown.
        }
      }
    },
  };
}
