import type { ImageSourcePropType } from 'react-native';

import type { Category } from '@/domain/categories';

const CATEGORY_ICONS: Record<Category, ImageSourcePropType> = {
  chest: require('../../assets/categories/chest.jpg'),
  back: require('../../assets/categories/back.jpg'),
  legs: require('../../assets/categories/legs.jpg'),
  shoulders: require('../../assets/categories/shoulders.jpg'),
  arms: require('../../assets/categories/arms.jpg'),
  core: require('../../assets/categories/core.jpg'),
  cardio: require('../../assets/categories/cardio.jpg'),
  other: require('../../assets/categories/other.jpg'),
};

export function categoryIcon(category: string): ImageSourcePropType {
  if (category in CATEGORY_ICONS) {
    return CATEGORY_ICONS[category as Category];
  }
  return CATEGORY_ICONS.other;
}
