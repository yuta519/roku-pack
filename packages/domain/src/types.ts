import type { Category } from './categories';

export type Language = 'en-US' | 'ja-JP';

export type Exercise = {
  id: string;
  category: Category;
  name: string;
  name_ja?: string;
};

export * from './workout/types';
