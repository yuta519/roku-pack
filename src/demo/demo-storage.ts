import type { KeyValueStorage } from '../outbox';

export type RemovableStorage = KeyValueStorage & { removeItem(key: string): Promise<void> };

// Demo data uses its own keys, so a demo note is never sent to the real backend.
export function withKeyPrefix<T extends KeyValueStorage>(storage: T, prefix: string): T {
  const prefixed: KeyValueStorage & Partial<RemovableStorage> = {
    getItem: (key) => storage.getItem(prefix + key),
    setItem: (key, value) => storage.setItem(prefix + key, value),
  };
  const removable = storage as Partial<RemovableStorage>;
  if (removable.removeItem) prefixed.removeItem = (key) => removable.removeItem!(prefix + key);
  return prefixed as T;
}
