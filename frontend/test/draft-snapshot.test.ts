import { createDraftSnapshot } from '@/features/log/draft-snapshot';
import { finishPlan, runFinish, type Drafts } from '@/features/log/finish-drafts';
import { createMicHold } from '@/features/log/mic-hold';

test('a change is readable at once, before any render', () => {
  const draft = createDraftSnapshot<string[]>([], (lines) => lines.length > 0);

  expect(draft.update((lines) => [...lines, 'bench 60'])).toEqual(['bench 60']);
  expect(draft.hasDraft()).toBe(true);
  draft.update(() => []);
  expect(draft.hasDraft()).toBe(false);
});

// Voice and Form editors as Log sees them: each Submit consumes its draft in the snapshot when the add resolves.
function editors(initial: { voice: string[]; form: string[] }) {
  const voice = createDraftSnapshot(initial.voice, (l) => l.length > 0);
  const form = createDraftSnapshot(initial.form, (l) => l.length > 0);
  const calls = { added: [] as string[], finished: 0, asked: [] as boolean[], said: [] as string[] };
  let listening = false;
  return {
    voice,
    calls,
    setListening: (on: boolean) => (listening = on),
    finishing: {
      drafts: (): Drafts => ({ voice: voice.hasDraft(), form: form.hasDraft(), listening }),
      async submit(kind: 'voice' | 'form') {
        const draft = kind === 'voice' ? voice : form;
        const submitted = draft.get();
        await Promise.resolve();
        calls.added.push(...submitted);
        draft.update((current) => current.filter((x) => !submitted.includes(x)));
        return true;
      },
      async finish() {
        calls.finished += 1;
      },
      ask: (show: boolean) => calls.asked.push(show),
      say: (message: string) => calls.said.push(message),
    },
  };
}

test('Add and finish with voice and form drafts both present finishes in one tap', async () => {
  const t = editors({ voice: ['felt strong'], form: ['squat 5 × 100'] });

  await runFinish(t.finishing);
  expect(t.calls.asked).toEqual([true]);
  await runFinish(t.finishing, 'add');

  expect(t.calls.added).toEqual(['felt strong', 'squat 5 × 100']);
  expect(t.calls.finished).toBe(1);
  expect(t.calls.asked).toEqual([true, false]);
});

test('a draft typed while adding brings the question back instead of being dropped', async () => {
  const t = editors({ voice: [], form: ['squat 5 × 100'] });
  const submit = t.finishing.submit;
  t.finishing.submit = async (kind) => {
    const ok = await submit(kind);
    t.voice.update((lines) => [...lines, 'typed meanwhile']);
    return ok;
  };

  await runFinish(t.finishing, 'add');

  expect(t.calls.finished).toBe(0);
  expect(t.calls.asked).toEqual([false, true]);
});

describe('a speech result after release, at Finish', () => {
  function withMic() {
    const t = editors({ voice: [], form: [] });
    let handlers!: { onDone(text: string): void };
    let time = 0;
    const mic = createMicHold({
      start: (h) => {
        handlers = h;
        return { release() {}, cancel() {} };
      },
      now: () => time,
      addLine: (text) => t.voice.update((lines) => [...lines, text]),
      showMessage: () => {},
      setListening: () => {},
    });
    t.finishing.drafts = () => ({ voice: t.voice.hasDraft(), form: false, listening: mic.isBusy() });
    mic.press();
    time += 1000;
    mic.letGo();
    return { t, mic, done: (text: string) => handlers.onDone(text) };
  }

  test('Finish before the words arrive waits: "Still listening"', async () => {
    const { t } = withMic();

    await runFinish(t.finishing);

    expect(t.calls.said).toEqual(['Still listening — one moment']);
    expect(t.calls.finished).toBe(0);
  });

  test('the line is in the draft before listening ends, so Finish right after asks about it', async () => {
    const { t, mic, done } = withMic();
    const seen: Drafts[] = [];
    const addLine = t.voice.update;
    t.voice.update = (change) => {
      const next = addLine(change);
      seen.push({ voice: t.voice.hasDraft(), form: false, listening: mic.isBusy() });
      return next;
    };

    done('bench 60 for 10');
    await runFinish(t.finishing);

    // Never "not listening" with the line missing.
    expect(seen).toEqual([{ voice: true, form: false, listening: true }]);
    expect(t.calls.asked).toEqual([true]);
    expect(t.calls.finished).toBe(0);
    expect(finishPlan(t.finishing.drafts())).toMatchObject({ ask: true });
  });
});
