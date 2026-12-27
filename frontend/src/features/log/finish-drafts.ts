// Finish with unsaved Voice lines or Form input asks first: "Add and finish", "Finish without them", or "Cancel".
export type Drafts = { voice: boolean; form: boolean; listening?: boolean };
export type FinishChoice = 'add' | 'without' | 'cancel';
export type FinishPlan = { ask: boolean; add: ('voice' | 'form')[]; finish: boolean; message?: string };

export const LISTENING_MESSAGE = 'Still listening — one moment';

// Finish is enabled with something added, or with a draft the question can add.
export const canFinish = (items: number, drafts: Drafts) => items > 0 || drafts.voice || drafts.form;

// Discard asks for confirmation when the workout has saved items or unsaved drafts.
export const needsDiscardConfirm = (items: number, drafts: Pick<Drafts, 'voice' | 'form'>) =>
  items > 0 || drafts.voice || drafts.form;

// What Log gives runFinish: the editors' live drafts, adding one, closing the Workout, and showing things.
export type FinishSteps = {
  drafts(): Drafts;
  submit(kind: 'voice' | 'form'): Promise<boolean>;
  finish(): Promise<void>;
  ask(show: boolean): void;
  say(message: string): void;
};

// The Finish tap, or a choice in the question. Drafts are read again right before closing: words may have
// arrived, or a draft been typed, while adding.
export async function runFinish(steps: FinishSteps, choice?: FinishChoice): Promise<void> {
  const plan = finishPlan(steps.drafts(), choice);
  if (plan.message) {
    steps.say(plan.message);
    return;
  }
  steps.ask(plan.ask);
  for (const kind of plan.add) {
    // A draft that cannot be added (e.g. a bad number) stops here; its message shows.
    if (!(await steps.submit(kind))) return;
  }
  if (!plan.finish) return;
  const now = steps.drafts();
  if (now.listening || (choice !== 'without' && (now.voice || now.form))) return runFinish(steps);
  await steps.finish();
}

export function finishPlan(drafts: Drafts, choice?: FinishChoice): FinishPlan {
  // Words still on their way would be lost: wait, whatever was chosen.
  if (drafts.listening && choice !== 'cancel')
    return { ask: false, add: [], finish: false, message: LISTENING_MESSAGE };
  const unsaved = (['voice', 'form'] as const).filter((kind) => drafts[kind]);
  if (unsaved.length === 0) return { ask: false, add: [], finish: true };
  if (!choice) return { ask: true, add: [], finish: false };
  if (choice === 'cancel') return { ask: false, add: [], finish: false };
  return { ask: false, add: choice === 'add' ? unsaved : [], finish: true };
}
