import type { ImageSourcePropType } from 'react-native';

import type { PetSpecies } from '@/domain/pet/pet';

export const PARTNER_AVATARS: Record<PetSpecies, ImageSourcePropType> = {
  shiba: require('../../assets/partners/shiba.jpg'),
  bear: require('../../assets/partners/bear.jpg'),
  cat: require('../../assets/partners/cat.jpg'),
};

export function partnerAvatar(species: string | undefined): ImageSourcePropType | null {
  if (!species) return null;
  if (Object.prototype.hasOwnProperty.call(PARTNER_AVATARS, species)) {
    return PARTNER_AVATARS[species as PetSpecies];
  }
  return null;
}
