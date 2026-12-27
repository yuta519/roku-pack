// Online state for the web. The native app will swap this file (like auth.ts).

export function isOnline(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') return true;
  return navigator.onLine;
}

// Returns a function that stops listening.
export function onOnline(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {};
  window.addEventListener('online', listener);
  return () => window.removeEventListener('online', listener);
}
