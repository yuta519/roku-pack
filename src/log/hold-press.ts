// Press-and-hold for the web, using pointer events so touch and a held mouse button both work.
// The native app will swap this file.

type HoldElement = Pick<HTMLElement, 'addEventListener' | 'removeEventListener' | 'releasePointerCapture'> & {
  style: Record<string, string>;
};

// Returns a function that detaches the listeners.
export function attachHoldPress(element: HoldElement, handlers: { onStart(): void; onEnd(): void }): () => void {
  // Holding must not select text, open the iPhone long-press menu, or scroll the page.
  Object.assign(element.style, {
    userSelect: 'none',
    webkitUserSelect: 'none',
    webkitTouchCallout: 'none',
    touchAction: 'none',
  });

  let holding = false;
  const end = () => {
    if (!holding) return;
    holding = false;
    handlers.onEnd();
  };
  const listeners: [string, (event: any) => void][] = [
    [
      'pointerdown',
      (event: PointerEvent) => {
        if (event.button !== 0) return;
        event.preventDefault();
        // Touch pointers stick to the button they started on; release it so sliding off fires pointerleave.
        try {
          element.releasePointerCapture(event.pointerId);
        } catch {
          // Not captured.
        }
        holding = true;
        handlers.onStart();
      },
    ],
    ['pointerup', end],
    ['pointerleave', end],
    ['pointercancel', end],
    ['contextmenu', (event: Event) => event.preventDefault()],
  ];
  for (const [type, listener] of listeners) element.addEventListener(type, listener);
  return () => {
    for (const [type, listener] of listeners) element.removeEventListener(type, listener);
  };
}
