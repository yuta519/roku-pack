// Online state for the web. The native app will swap this file (like auth.ts).

export function isOnline(): boolean {
  return navigator.onLine;
}

// Returns a function that stops listening.
export function onOnline(listener: () => void): () => void {
  window.addEventListener('online', listener);
  return () => window.removeEventListener('online', listener);
}
