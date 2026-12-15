// Finish with unsaved Voice lines or Form input asks first: "Add and finish", "Finish without them", or "Cancel".
export type Drafts = { voice: boolean; form: boolean };
export type FinishChoice = 'add' | 'without' | 'cancel';
export type FinishPlan = { ask: boolean; add: ('voice' | 'form')[]; finish: boolean };

export function finishPlan(drafts: Drafts, choice?: FinishChoice): FinishPlan {
  const unsaved = (['voice', 'form'] as const).filter((kind) => drafts[kind]);
  if (unsaved.length === 0) return { ask: false, add: [], finish: true };
  if (!choice) return { ask: true, add: [], finish: false };
  if (choice === 'cancel') return { ask: false, add: [], finish: false };
  return { ask: false, add: choice === 'add' ? unsaved : [], finish: true };
}
