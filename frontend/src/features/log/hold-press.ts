// Press-and-hold for the web, using pointer events so touch and a held mouse button both work.
// The native app will swap this file.

type Listen = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
type HoldElement = Listen & Pick<HTMLElement, 'releasePointerCapture'> & { style: Record<string, string> };
type Page = { window: Listen; document: Listen & { visibilityState: string } };

// Returns a function that detaches the listeners.
export function attachHoldPress(
  element: HoldElement,
  handlers: { onStart(): void; onEnd(): void },
  page?: Page,
): () => void {
  const resolvedPage: Page | undefined =
    page ?? (typeof window !== 'undefined' && typeof document !== 'undefined' ? { window, document } : undefined);
  if (!resolvedPage) return () => {};
  const activePage = resolvedPage;
  // Holding must not select text, open the iPhone long-press menu, or scroll the page.
  Object.assign(element.style, {
    userSelect: 'none',
    webkitUserSelect: 'none',
    webkitTouchCallout: 'none',
    touchAction: 'none',
  });

  // The pointer that started the hold; other fingers are ignored.
  let holding: { pointerId: number; pointerType: string } | null = null;

  const end = () => {
    if (!holding) return;
    holding = null;
    for (const [target, type, listener] of whileHeld) target.removeEventListener(type, listener);
    handlers.onEnd();
  };
  const endIfSamePointer = (event: PointerEvent) => {
    if (holding && event.pointerId === holding.pointerId) end();
  };

  // A release the button misses (outside the page, a lost focus, the app sent to the background) still ends the hold.
  const whileHeld: [Listen, string, (event: any) => void][] = [
    [activePage.window, 'pointerup', endIfSamePointer],
    [activePage.window, 'pointercancel', endIfSamePointer],
    [
      activePage.window,
      'mouseup',
      (event: MouseEvent) => event.button === 0 && holding?.pointerType === 'mouse' && end(),
    ],
    // Mouse chord: primary let go while another button stays down fires only pointermove, with the primary bit clear.
    [
      activePage.window,
      'pointermove',
      (event: PointerEvent) =>
        holding?.pointerType === 'mouse' && event.pointerId === holding.pointerId && (event.buttons & 1) === 0 && end(),
    ],
    [activePage.window, 'blur', end],
    [activePage.document, 'visibilitychange', () => activePage.document.visibilityState === 'hidden' && end()],
  ];

  const onButton: [string, (event: any) => void][] = [
    [
      'pointerdown',
      (event: PointerEvent) => {
        if (event.button !== 0 || holding) return;
        event.preventDefault();
        // Touch pointers stick to the button they started on; release it so sliding off fires pointerleave.
        try {
          element.releasePointerCapture(event.pointerId);
        } catch {
          // Not captured.
        }
        holding = { pointerId: event.pointerId, pointerType: event.pointerType };
        for (const [target, type, listener] of whileHeld) target.addEventListener(type, listener);
        handlers.onStart();
      },
    ],
    ['pointerup', endIfSamePointer],
    ['pointerleave', endIfSamePointer],
    ['pointercancel', endIfSamePointer],
    ['contextmenu', (event: Event) => event.preventDefault()],
  ];
  for (const [type, listener] of onButton) element.addEventListener(type, listener);

  return () => {
    for (const [type, listener] of onButton) element.removeEventListener(type, listener);
    for (const [target, type, listener] of whileHeld) target.removeEventListener(type, listener);
    holding = null;
  };
}
