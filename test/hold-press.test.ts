import { attachHoldPress } from '../src/log/hold-press';

// A fake DOM element that records listeners and styles.
function fakeElement() {
  const listeners = new Map<string, (event: any) => void>();
  return {
    style: {} as Record<string, string>,
    releasedPointers: [] as number[],
    addEventListener: (type: string, listener: (event: any) => void) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
    releasePointerCapture(id: number) {
      this.releasedPointers.push(id);
    },
    fire(type: string, event: Record<string, unknown> = {}) {
      const full = { button: 0, pointerId: 1, preventDefault: jest.fn(), ...event };
      listeners.get(type)?.(full);
      return full;
    },
    listeners,
  };
}

function setup() {
  const element = fakeElement();
  const onStart = jest.fn();
  const onEnd = jest.fn();
  const detach = attachHoldPress(element as any, { onStart, onEnd });
  return { element, onStart, onEnd, detach };
}

test('press starts and release ends, for touch and mouse alike', () => {
  const { element, onStart, onEnd } = setup();

  element.fire('pointerdown', { pointerType: 'touch' });
  expect(onStart).toHaveBeenCalledTimes(1);
  element.fire('pointerup');
  expect(onEnd).toHaveBeenCalledTimes(1);

  element.fire('pointerdown', { pointerType: 'mouse' });
  element.fire('pointerup');
  expect(onStart).toHaveBeenCalledTimes(2);
  expect(onEnd).toHaveBeenCalledTimes(2);
});

test.each(['pointerleave', 'pointercancel'])('%s counts as letting go, once', (type) => {
  const { element, onEnd } = setup();

  element.fire('pointerdown');
  element.fire(type);
  element.fire('pointerup');

  expect(onEnd).toHaveBeenCalledTimes(1);
});

test('a touch is not captured by the button, so sliding off fires pointerleave', () => {
  const { element } = setup();

  element.fire('pointerdown', { pointerId: 7 });

  expect(element.releasedPointers).toEqual([7]);
});

test('ignores a right or middle mouse button, and leaving without a press', () => {
  const { element, onStart, onEnd } = setup();

  element.fire('pointerdown', { button: 2 });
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

test('detach removes the listeners', () => {
  const { element, detach } = setup();

  detach();

  expect(element.listeners.size).toBe(0);
});
