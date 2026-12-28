// React Native speech shell (issue 162).

export type SpeechLanguage = 'ja-JP' | 'en-US';
export type SpeechError = 'denied' | 'noSpeech' | 'offline' | 'failed';

export type HoldSession = {
  release(): void;
  cancel(): void;
};

export const isSpeechAvailable = () => false;

export const speechLanguageFor = (browserLanguage: string | undefined): SpeechLanguage =>
  browserLanguage?.toLowerCase().startsWith('ja') ? 'ja-JP' : 'en-US';

export const phoneSpeechLanguage = (): SpeechLanguage => 'en-US';

export function startHoldToTalk(
  _language: SpeechLanguage,
  handlers: { onDone(text: string): void; onError(error: SpeechError): void },
): HoldSession {
  handlers.onError('failed');
  return {
    release() {},
    cancel() {},
  };
}
