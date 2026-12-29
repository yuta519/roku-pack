// React Native speech shell (issue 162).

export type SpeechLanguage = 'ja-JP' | 'en-US';
export type SpeechError = 'denied' | 'noSpeech' | 'offline' | 'failed' | 'stuck';

export type HoldSession = {
  release(): void;
  cancel(): void;
};

export const isSpeechAvailable = () => false;

export const isIOS27Plus = (_userAgent?: string): boolean => false;

export const speechLanguageFor = (browserLanguage: string | undefined): SpeechLanguage =>
  browserLanguage?.toLowerCase().startsWith('ja') ? 'ja-JP' : 'en-US';

export const phoneSpeechLanguage = (): SpeechLanguage => 'en-US';

export type TranscribeAudio = (input: {
  audioBase64: string;
  mimeType: string;
  language: SpeechLanguage;
}) => Promise<string>;

export function startHoldToTalk(
  _language: SpeechLanguage,
  handlers: { onDone(text: string): void; onError(error: SpeechError): void },
  _transcribe?: TranscribeAudio,
): HoldSession {
  handlers.onError('failed');
  return {
    release() {},
    cancel() {},
  };
}
