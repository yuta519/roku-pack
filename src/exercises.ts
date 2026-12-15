import type { Category } from './categories';
import type { Exercise } from './api-client';

// As the backend stores names: trimmed, inner spaces collapsed.
export const normaliseName = (name: string) => name.trim().replace(/\s+/g, ' ');

// Names match ignoring case and spaces (as the backend dedupes).
const nameKey = (name: string) => name.replace(/\s+/g, '').toLowerCase();

export const findSameName = (catalog: Exercise[], category: Category, name: string) =>
  catalog.find((e) => e.category === category && nameKey(e.name) === nameKey(name));

// A category's exercises by name; the search matches any part of the name, in any case.
export function exercisesIn(catalog: Exercise[], category: Category, search: string): Exercise[] {
  const query = search.trim().toLowerCase();
  return catalog
    .filter((e) => e.category === category && e.name.toLowerCase().includes(query))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The loaded catalog with the exercises still waiting to be sent.
export const mergeCatalog = (loaded: Exercise[], waiting: Exercise[]) => [...loaded, ...waiting.filter((w) => !loaded.some((e) => e.id === w.id))];
