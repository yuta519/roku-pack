// Which account the unsaved Voice and Form drafts belong to. The key changes when another account signs
// in, on sign-out, or on a denial, so the draft editors start empty; a token renewal for the same account
// (and switching Voice ⇄ Form) keeps it.
export function createDraftOwner(sub: string | null) {
  let owner = sub;
  let version = 0;
  return {
    key: () => `${owner ?? 'signed-out'}#${version}`,
    sessionChanged(next: string | null) {
      if (next === owner) return;
      owner = next;
      version += 1;
    },
    denied() {
      version += 1;
    },
  };
}
