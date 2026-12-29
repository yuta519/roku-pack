import type { PetSpecies } from './pet';

export type PartnerSkinId = 'classic' | 'suit' | 'hoodie';

export type PartnerProgressEntry = {
  species: PetSpecies;
  xp: number;
  activeSkin: PartnerSkinId;
};

export type PartnerProgressMap = Partial<Record<PetSpecies, PartnerProgressEntry>>;

export type PartnerSkinMeta = {
  id: PartnerSkinId;
  minXp: number;
  nameKey: 'skinClassic' | 'skinSuit' | 'skinHoodie';
};

export const PARTNER_SKIN_CATALOG: readonly PartnerSkinMeta[] = [
  { id: 'classic', minXp: 0, nameKey: 'skinClassic' },
  { id: 'suit', minXp: 150, nameKey: 'skinSuit' },
  { id: 'hoodie', minXp: 300, nameKey: 'skinHoodie' },
] as const;

export function isPartnerSkinId(value: unknown): value is PartnerSkinId {
  return value === 'classic' || value === 'suit' || value === 'hoodie';
}

export function isSkinUnlocked(skinId: PartnerSkinId, partnerXp: number): boolean {
  const meta = PARTNER_SKIN_CATALOG.find((s) => s.id === skinId);
  if (!meta) return false;
  return Math.max(0, Math.floor(partnerXp)) >= meta.minXp;
}

export function partnerXpForSpecies(progress: PartnerProgressMap, species: PetSpecies, fallbackPersonalXp = 0): number {
  const entry = progress[species];
  if (entry && Number.isFinite(entry.xp)) {
    return Math.max(0, Math.floor(entry.xp));
  }
  return Math.max(0, Math.floor(fallbackPersonalXp));
}

export function hasSkinArt(species: PetSpecies, skinId: PartnerSkinId): boolean {
  if (skinId === 'classic') return true;
  if (skinId === 'suit')
    return (
      species === 'shiba' ||
      species === 'bear' ||
      species === 'cat' ||
      species === 'fox' ||
      species === 'otter' ||
      species === 'owl'
    );
  if (skinId === 'hoodie') return species === 'shiba' || species === 'bear' || species === 'cat';
  return false;
}

export function activeSkinForSpecies(progress: PartnerProgressMap, species: PetSpecies): PartnerSkinId {
  const entry = progress[species];
  if (entry && isPartnerSkinId(entry.activeSkin)) {
    return entry.activeSkin;
  }
  return 'classic';
}
