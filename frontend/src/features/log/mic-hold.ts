import { speechErrorMessage } from '@/features/log/speech-messages';
import type { HoldSession, SpeechError } from '@/infra/speech';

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
    // The session has given its words or its error, or was dropped.
    ended: boolean;
  };
  let hold: Hold | null = null;
  // Released holds whose words have not arrived yet.
  const finalising = new Set<Hold>();
  const end = (h: Hold) => {
    h.ended = true;
    finalising.delete(h);
  };

  return {
    press() {
      if (hold) return;
      const current: Hold = {
        session: null,
        pressedAt: deps.now(),
        released: false,
        endedEarly: false,
        textBeforeRelease: '',
        ended: false,
      };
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
          // The line goes into the draft before listening ends, so Finish always sees one or the other.
          if (text) deps.addLine(text);
          else deps.showMessage(speechErrorMessage('noSpeech'));
          end(current);
        },
        onError: (error) => {
          deps.showMessage(speechErrorMessage(error));
          if (!current.released) {
            current.endedEarly = true;
            deps.setListening(false);
          } else {
            end(current);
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
        end(current);
        if (!quickTap && current.textBeforeRelease) deps.addLine(current.textBeforeRelease);
        return;
      }
      if (quickTap) {
        end(current);
        current.session?.cancel();
        deps.showMessage('Hold to talk');
      } else {
        // The words come after release (the speech module always ends with words or an error).
        if (!current.ended) finalising.add(current);
        current.session?.release();
      }
    },

    // e.g. the language changed or Form was shown: drop the hold.
    cancel() {
      const current = hold;
      if (!current) return;
      hold = null;
      current.released = true;
      end(current);
      current.session?.cancel();
      deps.setListening(false);
    },

    // Held, or released and its words not in yet: Finish waits.
    isBusy: () => hold !== null || finalising.size > 0,
  };
}
