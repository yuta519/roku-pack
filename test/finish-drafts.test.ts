import { finishPlan } from '../src/log/finish-drafts';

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
