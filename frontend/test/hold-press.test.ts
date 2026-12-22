import { attachHoldPress } from '@/features/log/hold-press';

// A fake event target that records listeners.
function fakeTarget<T extends object>(extra: T) {
  const listeners = new Map<string, Set<(event: any) => void>>();
  return Object.assign(extra, {
    addEventListener: (type: string, listener: (event: any) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener: (type: string, listener: (event: any) => void) => listeners.get(type)?.delete(listener),
    fire(type: string, event: Record<string, unknown> = {}) {
      const full = { button: 0, pointerId: 1, pointerType: 'touch', preventDefault: jest.fn(), ...event };
      for (const listener of [...(listeners.get(type) ?? [])]) listener(full);
      return full;
    },
    count: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  });
}

function setup() {
  const element = fakeTarget({
    style: {} as Record<string, string>,
    releasedPointers: [] as number[],
    releasePointerCapture(id: number) {
      this.releasedPointers.push(id);
    },
  });
  const win = fakeTarget({});
  const doc = fakeTarget({ visibilityState: 'visible' as string });
  const onStart = jest.fn();
  const onEnd = jest.fn();
  const detach = attachHoldPress(element as any, { onStart, onEnd }, { window: win as any, document: doc as any });
  return { element, win, doc, onStart, onEnd, detach };
}

test('press starts and release ends, for touch and mouse alike', () => {
  const { element, onStart, onEnd } = setup();

  element.fire('pointerdown', { pointerType: 'touch' });
  expect(onStart).toHaveBeenCalledTimes(1);
  element.fire('pointerup');
  expect(onEnd).toHaveBeenCalledTimes(1);

  element.fire('pointerdown', { pointerType: 'mouse' });
  element.fire('pointerup', { pointerType: 'mouse' });
  expect(onStart).toHaveBeenCalledTimes(2);
  expect(onEnd).toHaveBeenCalledTimes(2);
});

test.each(['pointerleave', 'pointercancel'])('%s on the button counts as letting go, once', (type) => {
  const { element, onEnd } = setup();

  element.fire('pointerdown');
  element.fire(type);
  element.fire('pointerup');

  expect(onEnd).toHaveBeenCalledTimes(1);
});

test.each([
  ['pointerup on the window', 'win', 'pointerup', {}],
  ['pointercancel on the window', 'win', 'pointercancel', {}],
  ['the window losing focus', 'win', 'blur', {}],
])('a release the button misses still ends the hold: %s', (_, where, type, event) => {
  const s = setup();
  s.element.fire('pointerdown');

  (where === 'win' ? s.win : s.doc).fire(type, event);

  expect(s.onEnd).toHaveBeenCalledTimes(1);
});

test('a primary mouse button let go anywhere ends a mouse hold; other buttons do not', () => {
  const { element, win, onEnd } = setup();
  element.fire('pointerdown', { pointerType: 'mouse' });

  win.fire('mouseup', { button: 2 });
  expect(onEnd).not.toHaveBeenCalled();
  win.fire('mouseup', { button: 0 });
  expect(onEnd).toHaveBeenCalledTimes(1);
});

test('the page being hidden ends the hold; becoming visible does not', () => {
  const { element, doc, onEnd } = setup();
  element.fire('pointerdown');

  doc.fire('visibilitychange');
  expect(onEnd).not.toHaveBeenCalled();
  doc.visibilityState = 'hidden';
  doc.fire('visibilitychange');
  expect(onEnd).toHaveBeenCalledTimes(1);
});

test('after the hold ends, the window and page listeners are removed', () => {
  const { element, win, doc } = setup();
  element.fire('pointerdown');
  expect(win.count()).toBeGreaterThan(0);

  element.fire('pointerup');

  expect(win.count()).toBe(0);
  expect(doc.count()).toBe(0);
});

test('a second finger neither starts a new hold nor ends the first one', () => {
  const { element, win, onStart, onEnd } = setup();

  element.fire('pointerdown', { pointerId: 1 });
  element.fire('pointerdown', { pointerId: 2 });
  element.fire('pointerup', { pointerId: 2 });
  win.fire('pointerup', { pointerId: 2 });
  win.fire('pointercancel', { pointerId: 2 });
  element.fire('pointerleave', { pointerId: 2 });
  expect(onStart).toHaveBeenCalledTimes(1);
  expect(onEnd).not.toHaveBeenCalled();

  win.fire('pointerup', { pointerId: 1 });
  expect(onEnd).toHaveBeenCalledTimes(1);
});

test('a touch is not captured by the button, so sliding off fires pointerleave', () => {
  const { element } = setup();

  element.fire('pointerdown', { pointerId: 7 });

  expect(element.releasedPointers).toEqual([7]);
});

test('ignores a right or middle mouse button, and leaving without a press', () => {
  const { element, onStart, onEnd } = setup();

  element.fire('pointerdown', { button: 2, pointerType: 'mouse' });
  element.fire('pointerleave');

  expect(onStart).not.toHaveBeenCalled();
  expect(onEnd).not.toHaveBeenCalled();
});

test('holding does not select text, open the long-press menu, or scroll', () => {
  const { element } = setup();

  const down = element.fire('pointerdown');
  const menu = element.fire('contextmenu');

  expect(down.preventDefault).toHaveBeenCalled();
  expect(menu.preventDefault).toHaveBeenCalled();
  expect(element.style).toMatchObject({
    userSelect: 'none',
    webkitUserSelect: 'none',
    webkitTouchCallout: 'none',
    touchAction: 'none',
  });
});

test('detach removes every listener, during a hold too', () => {
  const { element, win, doc, detach } = setup();
  element.fire('pointerdown');

  detach();

  expect(element.count()).toBe(0);
  expect(win.count()).toBe(0);
  expect(doc.count()).toBe(0);
});

describe('mouse chords', () => {
  test('primary let go while another button stays down ends a mouse hold, with no mouseup', () => {
    const { element, win, onEnd } = setup();
    element.fire('pointerdown', { pointerType: 'mouse', pointerId: 1 });

    // Secondary pressed: primary still down.
    win.fire('pointermove', { pointerType: 'mouse', pointerId: 1, buttons: 3 });
    expect(onEnd).not.toHaveBeenCalled();
    // Primary let go, secondary still down: only a pointermove fires.
    win.fire('pointermove', { pointerType: 'mouse', pointerId: 1, buttons: 2 });

    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  test('a moving mouse with the primary button still down keeps the hold', () => {
    const { element, win, onEnd } = setup();
    element.fire('pointerdown', { pointerType: 'mouse', pointerId: 1 });

    win.fire('pointermove', { pointerType: 'mouse', pointerId: 1, buttons: 1 });

    expect(onEnd).not.toHaveBeenCalled();
  });

  test('touch moves do not end a touch hold', () => {
    const { element, win, onEnd } = setup();
    element.fire('pointerdown', { pointerType: 'touch', pointerId: 4 });

    win.fire('pointermove', { pointerType: 'touch', pointerId: 4, buttons: 0 });

    expect(onEnd).not.toHaveBeenCalled();
  });
});
