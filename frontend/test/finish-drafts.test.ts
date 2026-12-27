import { canFinish, finishPlan, LISTENING_MESSAGE, needsDiscardConfirm } from '@/features/log/finish-drafts';

test('with nothing unsaved, Finish finishes at once', () => {
  expect(finishPlan({ voice: false, form: false })).toEqual({ ask: false, add: [], finish: true });
});

test('with unsaved Voice lines or Form input, Finish asks first', () => {
  expect(finishPlan({ voice: true, form: false }).ask).toBe(true);
  expect(finishPlan({ voice: false, form: true }).ask).toBe(true);
});

test('"Add and finish" adds each unsaved draft, then finishes; "Finish without them" just finishes; "Cancel" does nothing', () => {
  expect(finishPlan({ voice: true, form: true }, 'add')).toEqual({ ask: false, add: ['voice', 'form'], finish: true });
  expect(finishPlan({ voice: false, form: true }, 'add')).toEqual({ ask: false, add: ['form'], finish: true });
  expect(finishPlan({ voice: true, form: true }, 'without')).toEqual({ ask: false, add: [], finish: true });
  expect(finishPlan({ voice: true, form: true }, 'cancel')).toEqual({ ask: false, add: [], finish: false });
});

test('while speech is still being finalised, Finish waits: it neither asks nor finishes', () => {
  expect(finishPlan({ voice: false, form: false, listening: true })).toEqual({
    ask: false,
    add: [],
    finish: false,
    message: LISTENING_MESSAGE,
  });
  expect(finishPlan({ voice: true, form: false, listening: true }, 'add')).toMatchObject({
    add: [],
    finish: false,
    message: LISTENING_MESSAGE,
  });
  expect(LISTENING_MESSAGE).toBe('Still listening — one moment');
});

test('Finish can start with an unsaved draft even when nothing is added yet', () => {
  expect(canFinish(0, { voice: false, form: false })).toBe(false);
  expect(canFinish(0, { voice: true, form: false })).toBe(true);
  expect(canFinish(2, { voice: false, form: false })).toBe(true);
});

test('Discard confirms when the workout has saved items or unsaved drafts', () => {
  expect(needsDiscardConfirm(0, { voice: false, form: false })).toBe(false);
  expect(needsDiscardConfirm(1, { voice: false, form: false })).toBe(true);
  expect(needsDiscardConfirm(0, { voice: true, form: false })).toBe(true);
  expect(needsDiscardConfirm(0, { voice: false, form: true })).toBe(true);
});
