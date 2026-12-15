// An editor's unsaved draft, changed at once (not on the next render), so Finish reads what is really there:
// right after a Submit consumed it, or a speech result added a line.
export function createDraftSnapshot<T>(initial: T, isDraft: (value: T) => boolean) {
  let value = initial;
  return {
    get: () => value,
    // Returns the new value, for the editor's state.
    update(change: (current: T) => T): T {
      value = change(value);
      return value;
    },
    hasDraft: () => isDraft(value),
  };
}
