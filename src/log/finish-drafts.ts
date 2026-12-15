// Finish with unsaved Voice lines or Form input asks first: "Add and finish", "Finish without them", or "Cancel".
export type Drafts = { voice: boolean; form: boolean; listening?: boolean };
export type FinishChoice = 'add' | 'without' | 'cancel';
export type FinishPlan = { ask: boolean; add: ('voice' | 'form')[]; finish: boolean; message?: string };

export const LISTENING_MESSAGE = 'Still listening — one moment';

// Finish is enabled with something added, or with a draft the question can add.
export const canFinish = (items: number, drafts: Drafts) => items > 0 || drafts.voice || drafts.form;

export function finishPlan(drafts: Drafts, choice?: FinishChoice): FinishPlan {
  // Words still on their way would be lost: wait, whatever was chosen.
  if (drafts.listening && choice !== 'cancel') return { ask: false, add: [], finish: false, message: LISTENING_MESSAGE };
  const unsaved = (['voice', 'form'] as const).filter((kind) => drafts[kind]);
  if (unsaved.length === 0) return { ask: false, add: [], finish: true };
  if (!choice) return { ask: true, add: [], finish: false };
  if (choice === 'cancel') return { ask: false, add: [], finish: false };
  return { ask: false, add: choice === 'add' ? unsaved : [], finish: true };
}
