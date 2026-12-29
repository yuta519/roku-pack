// Speech recognition for the web. The native app will swap this file (like connectivity.ts).

export type SpeechLanguage = 'ja-JP' | 'en-US';
export type SpeechError = 'denied' | 'noSpeech' | 'offline' | 'failed' | 'stuck';

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onaudiostart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

function recognitionClass(): (new () => Recognition) | undefined {
  const g = globalThis as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition;
}

export const isSpeechAvailable = () => recognitionClass() !== undefined;

export const speechLanguageFor = (browserLanguage: string | undefined): SpeechLanguage =>
  browserLanguage?.toLowerCase().startsWith('ja') ? 'ja-JP' : 'en-US';

export const phoneSpeechLanguage = () => speechLanguageFor(globalThis.navigator?.language);

export type HoldSession = {
  // Let go: stop, then onDone gets what was said ("" if nothing).
  release(): void;
  // A quick tap: stop and drop what was heard.
  cancel(): void;
};

// Restarting at once after the browser ends can loop; wait a moment.
const RESTART_DELAY_MS = 150;
// This many ends in a row, each quick and with nothing heard, means recognition is not working.
const MAX_QUICK_EMPTY_ENDS = 5;
const QUICK_END_MS = 1000;
// If the browser never ends after stop(), finish anyway.
const STOP_TIMEOUT_MS = 2000;
// iOS bug 326069: audiostart fires but speechstart never does. Give up and
// point at keyboard dictation instead of hanging silently.
const STUCK_TIMEOUT_MS = 5500;

// Android Chrome in continuous mode can repeat earlier words in a new final.
const isAndroid = () => /Android/i.test(globalThis.navigator?.userAgent ?? '');

// iOS Safari: restarting recognition from a timer (no user gesture) goes silent
// after the first round, so keep one continuous round per hold instead.
// Interim results stay on: iOS may never deliver a final without them.
const isIOS = () => {
  const nav = globalThis.navigator as { userAgent?: string; platform?: string; maxTouchPoints?: number } | undefined;
  return (
    /iPhone|iPad|iPod/i.test(nav?.userAgent ?? '') || (nav?.platform === 'MacIntel' && (nav?.maxTouchPoints ?? 0) > 1)
  );
};

// iOS 27 WebKit regression (bug 326069): recognition works once per tab, then
// receives silence. The OS token in the UA is frozen (e.g. "iPhone OS 18_7"),
// so read the Safari Version token instead, which tracks the iOS major.
export const isIOS27Plus = (userAgent: string = globalThis.navigator?.userAgent ?? ''): boolean =>
  /iPhone|iPad|iPod/i.test(userAgent) && Number(userAgent.match(/Version\/(\d+)/)?.[1] ?? 0) >= 27;

// On iOS, a fresh Recognition per round/hold works once after a page load, then
// silently returns nothing; reusing one instance across holds stays working.
let sharedIOSRecognition: { cls: new () => Recognition; instance: Recognition } | null = null;

export function resetSharedRecognitionForTests() {
  sharedIOSRecognition = null;
}

function recognitionInstance(Recognition: new () => Recognition): Recognition {
  if (!isIOS()) return new Recognition();
  if (!sharedIOSRecognition || sharedIOSRecognition.cls !== Recognition) {
    sharedIOSRecognition = { cls: Recognition, instance: new Recognition() };
  }
  return sharedIOSRecognition.instance;
}

// Listens while the mic is held. Pauses do not stop it: if the browser ends recognition while held,
// it restarts after a moment. Results that arrive after release, before the browser ends, are kept.
// If an error ends the hold, words already heard are still passed to onDone, then onError.
export type TranscribeAudio = (input: {
  audioBase64: string;
  mimeType: string;
  language: SpeechLanguage;
}) => Promise<string>;

// iOS 27 (WebKit bug 326069): web recognition dies after one use, so record
// the hold and let the backend transcribe it instead.
function startRecordedHold(
  language: SpeechLanguage,
  handlers: { onDone(text: string): void; onError(error: SpeechError): void },
  transcribe: TranscribeAudio,
): HoldSession {
  let cancelled = false;
  let released = false;
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  const chunks: Blob[] = [];

  const finish = async () => {
    const mimeType = (recorder?.mimeType || 'audio/mp4').split(';')[0];
    const blob = new Blob(chunks, { type: mimeType });
    stream?.getTracks().forEach((track) => {
      track.stop();
    });
    if (cancelled) return;
    if (blob.size === 0) {
      handlers.onDone('');
      return;
    }
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      bytes.forEach((byte) => {
        binary += String.fromCharCode(byte);
      });
      const text = await transcribe({ audioBase64: btoa(binary), mimeType, language });
      if (!cancelled) handlers.onDone(text.trim());
    } catch {
      if (!cancelled) handlers.onError('failed');
    }
  };

  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((mediaStream) => {
      stream = mediaStream;
      if (cancelled) {
        stream.getTracks().forEach((track) => {
          track.stop();
        });
        return;
      }
      const mimeType = ['audio/mp4', 'audio/webm', 'audio/ogg'].find((type) => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => void finish();
      recorder.start();
      if (released) recorder.stop();
    })
    .catch(() => {
      if (!cancelled) handlers.onError('denied');
    });

  return {
    release() {
      released = true;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
    },
    cancel() {
      cancelled = true;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      stream?.getTracks().forEach((track) => {
        track.stop();
      });
    },
  };
}

export function startHoldToTalk(
  language: SpeechLanguage,
  handlers: { onDone(text: string): void; onError(error: SpeechError): void },
  transcribe?: TranscribeAudio,
): HoldSession {
  if (
    transcribe &&
    isIOS27Plus() &&
    typeof MediaRecorder !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  ) {
    return startRecordedHold(language, handlers, transcribe);
  }
  const Recognition = recognitionClass()!;
  // Japanese is written without spaces between phrases.
  const separator = language === 'ja-JP' ? '' : ' ';
  // Each recognition round (one per restart): final phrases, plus the latest interim transcript.
  // On Android, releasing the hold can end recognition before any final arrives, so the interim
  // is kept as a fallback for rounds with no final; a final supersedes it (never duplicated).
  const rounds: { finals: string[]; interim: string }[] = [];
  let held = true;
  let finished = false;
  let recognition: Recognition | null = null;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  let stopTimer: ReturnType<typeof setTimeout> | null = null;
  let stuckTimer: ReturnType<typeof setTimeout> | null = null;
  const androidRepeats = isAndroid();
  let roundStartedAt = 0;
  let quickEmptyEnds = 0;

  const heardText = () =>
    rounds
      .map((round) => (round.finals.length ? round.finals.join(separator) : round.interim))
      .filter(Boolean)
      .join(separator);

  function stopRestart() {
    if (restartTimer !== null) clearTimeout(restartTimer);
    if (stopTimer !== null) clearTimeout(stopTimer);
    if (stuckTimer !== null) clearTimeout(stuckTimer);
    restartTimer = null;
    stopTimer = null;
    stuckTimer = null;
  }

  function done() {
    if (finished) return;
    finished = true;
    stopRestart();
    handlers.onDone(heardText());
  }

  function fail(error: SpeechError) {
    if (finished) return;
    finished = true;
    held = false;
    stopRestart();
    const text = heardText();
    if (text) handlers.onDone(text);
    handlers.onError(error);
  }

  // Elsewhere a repeat is really said twice ("8 reps", pause, "8 reps"), so it is kept.
  function addFinal(round: string[], text: string) {
    if (!androidRepeats) {
      round.push(text);
      return;
    }
    // On Android, compare with everything heard so far in this round.
    const soFar = round.join(separator);
    if (soFar && text.startsWith(soFar)) round.splice(0, round.length, text);
    // Drop only a real repeat of the start (at a word boundary; Japanese has no spaces), not a phrase found
    // inside earlier words: "squat 100" then "10" keeps "10".
    else if (!(soFar === text || soFar.startsWith(text + separator))) round.push(text);
  }

  function begin() {
    restartTimer = null;
    const round = { finals: [] as string[], interim: '' };
    rounds.push(round);
    roundStartedAt = Date.now();
    try {
      recognition = recognitionInstance(Recognition);
      recognition.lang = language;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onaudiostart = () => {
        if (!isIOS() || stuckTimer !== null) return;
        stuckTimer = setTimeout(() => {
          stuckTimer = null;
          try {
            recognition?.abort();
          } catch {
            // Already closed.
          }
          fail('stuck');
        }, STUCK_TIMEOUT_MS);
      };
      recognition.onspeechstart = () => {
        if (stuckTimer !== null) clearTimeout(stuckTimer);
        stuckTimer = null;
      };
      recognition.onresult = (event) => {
        if (stuckTimer !== null) clearTimeout(stuckTimer);
        stuckTimer = null;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result?.[0]?.transcript.trim();
          if (!text) continue;
          if (result.isFinal === false) round.interim = text;
          else addFinal(round.finals, text);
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
        if (!held) {
          done();
          return;
        }
        // iOS: a timer restart has no user gesture and goes silent; end the hold
        // with whatever was heard instead of restarting.
        if (isIOS()) {
          done();
          return;
        }
        const quickAndEmpty = round.finals.length === 0 && !round.interim && Date.now() - roundStartedAt < QUICK_END_MS;
        quickEmptyEnds = quickAndEmpty ? quickEmptyEnds + 1 : 0;
        if (quickEmptyEnds >= MAX_QUICK_EMPTY_ENDS) fail('failed');
        else restartTimer = setTimeout(begin, RESTART_DELAY_MS);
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
      // Between rounds nothing is listening, so finish now.
      if (restartTimer !== null) {
        done();
        return;
      }
      const stopping = recognition;
      const closeAndFinish = () => {
        try {
          stopping?.abort();
        } catch {
          // Already closed.
        }
        done();
      };
      // Armed before stop(), so a stop() that throws or never ends still closes the mic.
      stopTimer = setTimeout(closeAndFinish, STOP_TIMEOUT_MS);
      try {
        stopping?.stop();
      } catch {
        closeAndFinish();
      }
    },
    cancel() {
      held = false;
      finished = true;
      stopRestart();
      recognition?.abort();
    },
  };
}
