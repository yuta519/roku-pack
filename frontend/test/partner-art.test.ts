import { PARTNER_AVATARS, partnerAvatar } from '@/ui/partner-art';

describe('partnerAvatar', () => {
  test('returns image sources for shiba, bear, and cat', () => {
    expect(partnerAvatar('shiba')).toBe(PARTNER_AVATARS.shiba);
    expect(partnerAvatar('bear')).toBe(PARTNER_AVATARS.bear);
    expect(partnerAvatar('cat')).toBe(PARTNER_AVATARS.cat);
    expect(PARTNER_AVATARS.shiba).toBeDefined();
    expect(PARTNER_AVATARS.bear).toBeDefined();
    expect(PARTNER_AVATARS.cat).toBeDefined();
  });

  test('returns null for unknown or unmapped species', () => {
    expect(partnerAvatar('fox')).toBeNull();
    expect(partnerAvatar('otter')).toBeNull();
    expect(partnerAvatar('owl')).toBeNull();
    expect(partnerAvatar('')).toBeNull();
    expect(partnerAvatar(undefined)).toBeNull();
  });
});
