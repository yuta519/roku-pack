// The fixed exercise categories. backend/Code.js has the same ids in the same order (checked by a test).
export const CATEGORIES = [
  { id: 'chest', name: 'Chest' },
  { id: 'back', name: 'Back' },
  { id: 'legs', name: 'Legs' },
  { id: 'shoulders', name: 'Shoulders' },
  { id: 'arms', name: 'Arms' },
  { id: 'core', name: 'Core' },
  { id: 'cardio', name: 'Cardio' },
  { id: 'other', name: 'Other' },
] as const;

export type Category = (typeof CATEGORIES)[number]['id'];

export const categoryName = (id: string): string => CATEGORIES.find((c) => c.id === id)?.name ?? 'Other';
