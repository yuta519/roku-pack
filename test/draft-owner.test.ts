import { createDraftOwner } from '@/features/log/draft-owner';

test('unsaved drafts belong to one account: a new account or a denial resets them', () => {
  const owner = createDraftOwner('user-a');
  const first = owner.key();

  owner.sessionChanged('user-a');
  expect(owner.key()).toBe(first);

  owner.sessionChanged('user-b');
  const second = owner.key();
  expect(second).not.toBe(first);

  owner.denied();
  expect(owner.key()).not.toBe(second);
});

test(`A → B → A does not bring back A's old drafts`, () => {
  const owner = createDraftOwner('user-a');
  const first = owner.key();

  owner.sessionChanged('user-b');
  owner.sessionChanged('user-a');

  expect(owner.key()).not.toBe(first);
});

test('signing out resets the drafts too', () => {
  const owner = createDraftOwner('user-a');
  const first = owner.key();

  owner.sessionChanged(null);

  expect(owner.key()).not.toBe(first);
});
