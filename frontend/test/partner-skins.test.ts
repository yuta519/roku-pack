import {
  activeSkinForSpecies,
  hasSkinArt,
  isPartnerSkinId,
  isSkinUnlocked,
  PARTNER_SKIN_CATALOG,
  type PartnerProgressMap,
  partnerXpForSpecies,
} from '@/domain/pet/skins';

describe('partner skins domain (#138)', () => {
  test('catalog defines classic (0 XP), suit (150 XP), and hoodie (300 XP)', () => {
    expect(PARTNER_SKIN_CATALOG).toEqual([
      { id: 'classic', minXp: 0, nameKey: 'skinClassic' },
      { id: 'suit', minXp: 150, nameKey: 'skinSuit' },
      { id: 'hoodie', minXp: 300, nameKey: 'skinHoodie' },
    ]);
  });

  test('isPartnerSkinId validates known skin ids', () => {
    expect(isPartnerSkinId('classic')).toBe(true);
    expect(isPartnerSkinId('suit')).toBe(true);
    expect(isPartnerSkinId('tuxedo')).toBe(false);
    expect(isPartnerSkinId(undefined)).toBe(false);
  });

  test('isSkinUnlocked enforces XP thresholds', () => {
    expect(isSkinUnlocked('classic', 0)).toBe(true);
    expect(isSkinUnlocked('suit', 0)).toBe(false);
    expect(isSkinUnlocked('suit', 149)).toBe(false);
    expect(isSkinUnlocked('suit', 150)).toBe(true);
    expect(isSkinUnlocked('suit', 300)).toBe(true);
  });

  test('partnerXpForSpecies and activeSkinForSpecies read per-species state with safe defaults', () => {
    const progress: PartnerProgressMap = {
      shiba: { species: 'shiba', xp: 210, activeSkin: 'suit' },
      bear: { species: 'bear', xp: 65, activeSkin: 'classic' },
    };

    expect(partnerXpForSpecies(progress, 'shiba', 999)).toBe(210);
    expect(partnerXpForSpecies(progress, 'bear', 999)).toBe(65);
    expect(partnerXpForSpecies(progress, 'cat', 120)).toBe(120);
    expect(partnerXpForSpecies(progress, 'cat')).toBe(0);

    expect(activeSkinForSpecies(progress, 'shiba')).toBe('suit');
    expect(activeSkinForSpecies(progress, 'bear')).toBe('classic');
    expect(activeSkinForSpecies(progress, 'cat')).toBe('classic');
  });

  test('hasSkinArt reports hoodie art availability by species', () => {
    expect(hasSkinArt('shiba', 'hoodie')).toBe(true);
    expect(hasSkinArt('bear', 'hoodie')).toBe(true);
    expect(hasSkinArt('cat', 'hoodie')).toBe(true);
    expect(hasSkinArt('fox', 'hoodie')).toBe(false);
    expect(hasSkinArt('tanuki', 'hoodie')).toBe(false);
    expect(hasSkinArt('shima_enaga', 'hoodie')).toBe(false);
    expect(hasSkinArt('snow_monkey', 'hoodie')).toBe(false);
  });
});
