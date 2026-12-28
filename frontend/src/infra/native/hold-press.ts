// React Native hold-press shell (issue 162).

type Listen = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
type HoldElement = Listen & Pick<HTMLElement, 'releasePointerCapture'> & { style: Record<string, string> };
type Page = { window: Listen; document: Listen & { visibilityState: string } };

export function attachHoldPress(
  _element: HoldElement,
  _handlers: { onStart(): void; onEnd(): void },
  _page?: Page,
): () => void {
  return () => {};
}
