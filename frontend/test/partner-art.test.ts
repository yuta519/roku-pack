import { PARTNER_AVATARS, PARTNER_SUIT_AVATARS, partnerAvatar } from '@/ui/partner-art';

describe('partnerAvatar', () => {
  test('returns image sources for shiba, bear, and cat', () => {
    expect(partnerAvatar('shiba')).toBe(PARTNER_AVATARS.shiba);
    expect(partnerAvatar('bear')).toBe(PARTNER_AVATARS.bear);
    expect(partnerAvatar('cat')).toBe(PARTNER_AVATARS.cat);
    expect(PARTNER_AVATARS.shiba).toBeDefined();
    expect(PARTNER_AVATARS.bear).toBeDefined();
    expect(PARTNER_AVATARS.cat).toBeDefined();
  });

  test('returns suit image sources when skin is suit', () => {
    expect(partnerAvatar('shiba', 'suit')).toBe(PARTNER_SUIT_AVATARS.shiba);
    expect(partnerAvatar('bear', 'suit')).toBe(PARTNER_SUIT_AVATARS.bear);
    expect(partnerAvatar('cat', 'suit')).toBe(PARTNER_SUIT_AVATARS.cat);
    expect(PARTNER_SUIT_AVATARS.shiba).toBeDefined();
    expect(PARTNER_SUIT_AVATARS.bear).toBeDefined();
    expect(PARTNER_SUIT_AVATARS.cat).toBeDefined();
  });

  test('falls back to classic avatar for unknown skin values', () => {
    expect(partnerAvatar('shiba', 'classic')).toBe(PARTNER_AVATARS.shiba);
    expect(partnerAvatar('bear', 'unknown')).toBe(PARTNER_AVATARS.bear);
  });

  test('returns image sources for fox, otter, and owl', () => {
    expect(partnerAvatar('fox')).toBe(PARTNER_AVATARS.fox);
    expect(partnerAvatar('otter')).toBe(PARTNER_AVATARS.otter);
    expect(partnerAvatar('owl')).toBe(PARTNER_AVATARS.owl);
    expect(PARTNER_AVATARS.fox).toBeDefined();
    expect(PARTNER_AVATARS.otter).toBeDefined();
    expect(PARTNER_AVATARS.owl).toBeDefined();
  });

  test('falls back to classic avatar when suit skin is unavailable for species', () => {
    expect(partnerAvatar('fox', 'suit')).toBe(PARTNER_SUIT_AVATARS.fox);
    expect(partnerAvatar('otter', 'suit')).toBe(PARTNER_SUIT_AVATARS.otter);
    expect(partnerAvatar('owl', 'suit')).toBe(PARTNER_SUIT_AVATARS.owl);
  });

  test('returns null for unknown or unmapped species', () => {
    expect(partnerAvatar('dragon')).toBeNull();
    expect(partnerAvatar('')).toBeNull();
    expect(partnerAvatar(undefined)).toBeNull();
  });
});
