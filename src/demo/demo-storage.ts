import type { KeyValueStorage } from '../outbox';

// Demo data uses its own keys, so a demo note is never sent to a real sheet.
export function withKeyPrefix(storage: KeyValueStorage, prefix: string): KeyValueStorage {
  return {
    getItem: (key) => storage.getItem(prefix + key),
    setItem: (key, value) => storage.setItem(prefix + key, value),
  };
}
