import type { SpeechError } from '@/infra/speech';

const MESSAGES: Record<SpeechError, string> = {
  denied: 'Microphone access is blocked. Allow it in the browser settings, or type a line.',
  noSpeech: "Didn't catch that. Hold and speak.",
  offline: 'Voice needs a signal. Type a line instead; saving works offline.',
  failed: 'Voice input stopped. Try again, or type a line.',
  stuck: 'Voice input is stuck on this iPhone. Tap "+ Type a line" and use the keyboard microphone instead.',
};

export const speechErrorMessage = (error: SpeechError) => MESSAGES[error];
