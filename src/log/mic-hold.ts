import type { HoldSession, SpeechError } from '../speech';
import { speechErrorMessage } from './speech-messages';

// A press shorter than this does not record; the screen shows "Hold to talk".
export const QUICK_TAP_MS = 300;

export const whatLettingGoMeans = (heldMs: number): 'quickTap' | 'release' =>
  heldMs < QUICK_TAP_MS ? 'quickTap' : 'release';

type SpeechHandlers = { onDone(text: string): void; onError(error: SpeechError): void };

// What pressing and letting go of the mic does. The screen passes in how to show things.
export function createMicHold(deps: {
  start(handlers: SpeechHandlers): HoldSession;
  now(): number;
  addLine(text: string): void;
  showMessage(message: string | null): void;
  setListening(listening: boolean): void;
}) {
  type Hold = {
    session: HoldSession | null;
    pressedAt: number;
    released: boolean;
    // Set when an error ended the session while the finger was still down.
    endedEarly: boolean;
    textBeforeRelease: string;
  };
  let hold: Hold | null = null;

  return {
    press() {
      if (hold) return;
      const current: Hold = { session: null, pressedAt: deps.now(), released: false, endedEarly: false, textBeforeRelease: '' };
      hold = current;
      deps.showMessage(null);
      deps.setListening(true);
      current.session = deps.start({
        onDone: (text) => {
          // An error ended it while held: keep the words until release decides (quick tap or full hold).
          if (!current.released) {
            current.textBeforeRelease = text;
            return;
          }
          if (text) deps.addLine(text);
          else deps.showMessage(speechErrorMessage('noSpeech'));
        },
        onError: (error) => {
          deps.showMessage(speechErrorMessage(error));
          if (!current.released) {
            current.endedEarly = true;
            deps.setListening(false);
          }
        },
      });
    },

    letGo() {
      const current = hold;
      if (!current) return;
      hold = null;
      current.released = true;
      deps.setListening(false);
      const quickTap = whatLettingGoMeans(deps.now() - current.pressedAt) === 'quickTap';
      if (current.endedEarly) {
        if (!quickTap && current.textBeforeRelease) deps.addLine(current.textBeforeRelease);
        return;
      }
      if (quickTap) {
        current.session?.cancel();
        deps.showMessage('Hold to talk');
      } else {
        current.session?.release();
      }
    },

    // e.g. the language changed or Form was shown: drop the hold.
    cancel() {
      const current = hold;
      if (!current) return;
      hold = null;
      current.released = true;
      current.session?.cancel();
      deps.setListening(false);
    },
  };
}
