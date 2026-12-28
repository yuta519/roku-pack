import type { ImageSourcePropType } from 'react-native';

import type { PetSpecies } from '@/domain/pet/pet';

export const PARTNER_AVATARS: Record<PetSpecies, ImageSourcePropType> = {
  shiba: require('../../assets/partners/shiba.jpg'),
  bear: require('../../assets/partners/bear.jpg'),
  cat: require('../../assets/partners/cat.jpg'),
  fox: require('../../assets/partners/fox.jpg'),
  otter: require('../../assets/partners/otter.jpg'),
  owl: require('../../assets/partners/owl.jpg'),
};

export const PARTNER_SUIT_AVATARS: Partial<Record<PetSpecies, ImageSourcePropType>> = {
  shiba: require('../../assets/partners/shiba-suit.jpg'),
  bear: require('../../assets/partners/bear-suit.jpg'),
  cat: require('../../assets/partners/cat-suit.jpg'),
  fox: require('../../assets/partners/fox-suit.jpg'),
  otter: require('../../assets/partners/otter-suit.jpg'),
  owl: require('../../assets/partners/owl-suit.jpg'),
};

export function partnerAvatar(species: string | undefined, skin?: string): ImageSourcePropType | null {
  if (!species) return null;
  if (Object.hasOwn(PARTNER_AVATARS, species)) {
    const sp = species as PetSpecies;
    if (skin === 'suit' && PARTNER_SUIT_AVATARS[sp]) {
      return PARTNER_SUIT_AVATARS[sp]!;
    }
    return PARTNER_AVATARS[sp];
  }
  return null;
}
