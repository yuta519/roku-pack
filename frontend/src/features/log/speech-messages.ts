import type { SpeechError } from '@/infra/speech';

const MESSAGES: Record<SpeechError, string> = {
  denied: 'Microphone access is blocked. Allow it in the browser settings, or type a line.',
  noSpeech: "Didn't catch that. Hold and speak.",
  offline: 'Voice needs a signal. Type a line instead; saving works offline.',
  failed: 'Voice input stopped. Try again, or type a line.',
};

export const speechErrorMessage = (error: SpeechError) => MESSAGES[error];
