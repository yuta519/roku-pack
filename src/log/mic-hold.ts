// A press shorter than this does not record; the screen shows "Hold to talk".
export const QUICK_TAP_MS = 300;

export const whatLettingGoMeans = (heldMs: number): 'quickTap' | 'release' =>
  heldMs < QUICK_TAP_MS ? 'quickTap' : 'release';
