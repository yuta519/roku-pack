import {
  DEFAULT_EDITABLE_PROFILE,
  filterVisibleProfileFields,
  formatProfileWeight,
  MAX_BIO_CHARS,
  MAX_DISPLAY_NAME_CHARS,
  MAX_HOBBIES_CHARS,
  MAX_REGION_CHARS,
  PROFILE_FIELD_KEYS,
  sanitizeDisplayName,
  sanitizeEditableProfile,
  validateDisplayName,
} from '@/domain/editable-profile';

describe('editable member profile', () => {
  test('defaults all fields empty and every visibility toggle to private', () => {
    expect(DEFAULT_EDITABLE_PROFILE.weightKg).toBeNull();
    expect(DEFAULT_EDITABLE_PROFILE.heightCm).toBeNull();
    expect(DEFAULT_EDITABLE_PROFILE.ageBracket).toBe('');
    expect(DEFAULT_EDITABLE_PROFILE.region).toBe('');
    expect(DEFAULT_EDITABLE_PROFILE.bio).toBe('');
    expect(DEFAULT_EDITABLE_PROFILE.hobbies).toBe('');
    for (const key of PROFILE_FIELD_KEYS) {
      expect(DEFAULT_EDITABLE_PROFILE.visibility[key]).toBe('private');
    }
  });

  test('sanitizes text lengths, bounds numbers, and strips unknown/PII fields', () => {
    const dirty = {
      weightKg: '72.44',
      heightCm: 999,
      ageBracket: '20-29',
      region: `  ${'T'.repeat(MAX_REGION_CHARS + 20)}  `,
      bio: `  ${'B'.repeat(MAX_BIO_CHARS + 20)}  `,
      hobbies: `  ${'H'.repeat(MAX_HOBBIES_CHARS + 20)}  `,
      visibility: { region: 'friends', bio: 'public' },
      email: 'secret@example.com',
      google_sub: '123456',
    };

    const clean = sanitizeEditableProfile(dirty);
    expect(clean.weightKg).toBe(72.4);
    expect(clean.heightCm).toBeNull();
    expect(clean.ageBracket).toBe('20-29');
    expect(clean.region).toHaveLength(MAX_REGION_CHARS);
    expect(clean.bio).toHaveLength(MAX_BIO_CHARS);
    expect(clean.hobbies).toHaveLength(MAX_HOBBIES_CHARS);
    expect(clean.visibility.region).toBe('friends');
    expect(clean.visibility.bio).toBe('private'); // unknown scope coerces to private
    expect(clean).not.toHaveProperty('email');
    expect(clean).not.toHaveProperty('google_sub');
  });

  test('filters visible fields strictly by viewerScope and never leaks email/auth metadata', () => {
    const profile = sanitizeEditableProfile({
      weightKg: 70,
      heightCm: 175,
      ageBracket: '30-39',
      region: 'Toronto',
      bio: 'Early morning lifter',
      hobbies: 'Running, bouldering',
      visibility: {
        weightKg: 'private',
        heightCm: 'private',
        ageBracket: 'friends',
        region: 'friends',
        bio: 'friends',
        hobbies: 'private',
      },
      email: 'leak@example.com',
      google_sub: 'sub-999',
    });

    const forFriends = filterVisibleProfileFields(profile, 'friends', 'kg');
    expect(forFriends).toEqual({
      ageBracket: '30-39',
      region: 'Toronto',
      bio: 'Early morning lifter',
    });
    expect(forFriends).not.toHaveProperty('weightKg');
    expect(forFriends).not.toHaveProperty('heightCm');
    expect(forFriends).not.toHaveProperty('hobbies');
    expect(forFriends).not.toHaveProperty('email');
    expect(forFriends).not.toHaveProperty('google_sub');

    const forPublic = filterVisibleProfileFields(profile, 'public', 'kg');
    expect(forPublic).toEqual({});

    const forSelf = filterVisibleProfileFields(profile, 'self', 'lb');
    expect(forSelf.weightKg).toBe(70);
    expect(forSelf.weightUnit).toBe('lb');
    expect(forSelf.weightDisplay).toBeCloseTo(154.3, 1);
    expect(forSelf.hobbies).toBe('Running, bouldering');
  });

  test('formatProfileWeight converts kg to lb and handles null', () => {
    expect(formatProfileWeight(null, 'kg')).toBeNull();
    expect(formatProfileWeight(80, 'kg')).toBe(80);
    expect(formatProfileWeight(80, 'lb')).toBeCloseTo(176.4, 1);
  });
  test('sanitizeDisplayName trims and strips control chars/newlines', () => {
    expect(sanitizeDisplayName('  Alice\nBob\u0000\u001F  ')).toBe('Alice Bob');
    expect(sanitizeDisplayName('A'.repeat(MAX_DISPLAY_NAME_CHARS + 10))).toHaveLength(MAX_DISPLAY_NAME_CHARS);
  });
  test('validateDisplayName rejects empty and >40 char names and accepts valid names', () => {
    expect(validateDisplayName('').ok).toBe(false);
    expect(validateDisplayName('   \n\t  ').ok).toBe(false);
    expect(validateDisplayName('A'.repeat(MAX_DISPLAY_NAME_CHARS + 1)).ok).toBe(false);
    const ok = validateDisplayName('  Yuta\nSato  ');
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.value).toBe('Yuta Sato');
  });
});
