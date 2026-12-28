// React Native connectivity shell (issue 162).

export function isOnline(): boolean {
  return true;
}

export function onOnline(_listener: () => void): () => void {
  return () => {};
}
