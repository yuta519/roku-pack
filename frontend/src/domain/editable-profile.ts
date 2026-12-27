import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';

export type ProfileVisibility = 'private' | 'friends';
export type ViewerScope = 'self' | 'friends' | 'public';

export const PROFILE_FIELD_KEYS = ['weightKg', 'heightCm', 'ageBracket', 'region', 'bio', 'hobbies'] as const;
export type ProfileFieldKey = (typeof PROFILE_FIELD_KEYS)[number];

export const AGE_BRACKETS = ['', 'under-20', '20-29', '30-39', '40-49', '50+'] as const;
export type AgeBracket = (typeof AGE_BRACKETS)[number];

export const EDITABLE_PROFILE_STORAGE_KEY = 'roku-pack.editableMemberProfile';
export const MAX_REGION_CHARS = 48;
export const MAX_BIO_CHARS = 240;
export const MAX_HOBBIES_CHARS = 160;
export const MAX_WEIGHT_KG = 500;
export const MAX_HEIGHT_CM = 300;

export type EditableMemberProfile = {
  weightKg: number | null;
  heightCm: number | null;
  ageBracket: AgeBracket;
  region: string;
  bio: string;
  hobbies: string;
  visibility: Record<ProfileFieldKey, ProfileVisibility>;
};

export type VisibleProfileSnapshot = {
  weightKg?: number | null;
  weightDisplay?: number | null;
  weightUnit?: WeightUnit;
  heightCm?: number | null;
  ageBracket?: AgeBracket;
  region?: string;
  bio?: string;
  hobbies?: string;
};

export const DEFAULT_PROFILE_VISIBILITY: Record<ProfileFieldKey, ProfileVisibility> = {
  weightKg: 'private',
  heightCm: 'private',
  ageBracket: 'private',
  region: 'private',
  bio: 'private',
  hobbies: 'private',
};

export const DEFAULT_EDITABLE_PROFILE: EditableMemberProfile = {
  weightKg: null,
  heightCm: null,
  ageBracket: '',
  region: '',
  bio: '',
  hobbies: '',
  visibility: { ...DEFAULT_PROFILE_VISIBILITY },
};

const round1 = (n: number) => Math.round(n * 10) / 10;

function parseBoundedNumber(raw: unknown, max: number): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num > max) return null;
  return round1(num);
}

function parseCleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function parseAgeBracket(raw: unknown): AgeBracket {
  if (typeof raw !== 'string') return '';
  return (AGE_BRACKETS as readonly string[]).includes(raw) ? (raw as AgeBracket) : '';
}

export function normalizeVisibility(
  raw?: Partial<Record<string, unknown>>,
): Record<ProfileFieldKey, ProfileVisibility> {
  return {
    weightKg: raw?.weightKg === 'friends' ? 'friends' : 'private',
    heightCm: raw?.heightCm === 'friends' ? 'friends' : 'private',
    ageBracket: raw?.ageBracket === 'friends' ? 'friends' : 'private',
    region: raw?.region === 'friends' ? 'friends' : 'private',
    bio: raw?.bio === 'friends' ? 'friends' : 'private',
    hobbies: raw?.hobbies === 'friends' ? 'friends' : 'private',
  };
}

// Sanitizes arbitrary input into a clean EditableMemberProfile and strips any unknown or auth/PII fields.
export function sanitizeEditableProfile(raw?: Record<string, unknown> | null): EditableMemberProfile {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_EDITABLE_PROFILE,
      visibility: { ...DEFAULT_PROFILE_VISIBILITY },
    };
  }
  const visRaw =
    raw.visibility && typeof raw.visibility === 'object' ? (raw.visibility as Record<string, unknown>) : undefined;
  return {
    weightKg: parseBoundedNumber(raw.weightKg, MAX_WEIGHT_KG),
    heightCm: parseBoundedNumber(raw.heightCm, MAX_HEIGHT_CM),
    ageBracket: parseAgeBracket(raw.ageBracket),
    region: parseCleanText(raw.region, MAX_REGION_CHARS),
    bio: parseCleanText(raw.bio, MAX_BIO_CHARS),
    hobbies: parseCleanText(raw.hobbies, MAX_HOBBIES_CHARS),
    visibility: normalizeVisibility(visRaw),
  };
}

export function formatProfileWeight(weightKg: number | null, unit: WeightUnit): number | null {
  if (weightKg === null || !Number.isFinite(weightKg) || weightKg <= 0) return null;
  return round1(toDisplayWeight(weightKg, unit));
}

// Returns only the profile fields allowed for the given viewer scope.
// Never exposes email, google_sub, or auth metadata.
export function filterVisibleProfileFields(
  profile: EditableMemberProfile,
  viewerScope: ViewerScope,
  weightUnit: WeightUnit = 'kg',
): VisibleProfileSnapshot {
  const clean = sanitizeEditableProfile(profile as unknown as Record<string, unknown>);
  if (viewerScope === 'public') return {};

  const allow = (key: ProfileFieldKey) => viewerScope === 'self' || clean.visibility[key] === 'friends';
  const out: VisibleProfileSnapshot = {};

  if (allow('weightKg')) {
    out.weightKg = clean.weightKg;
    out.weightDisplay = formatProfileWeight(clean.weightKg, weightUnit);
    out.weightUnit = weightUnit;
  }
  if (allow('heightCm')) out.heightCm = clean.heightCm;
  if (allow('ageBracket')) out.ageBracket = clean.ageBracket;
  if (allow('region')) out.region = clean.region;
  if (allow('bio')) out.bio = clean.bio;
  if (allow('hobbies')) out.hobbies = clean.hobbies;

  return out;
}
export const MAX_DISPLAY_NAME_CHARS = 40;
export function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return (
    raw
      // biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally strips ASCII control characters from display names
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_DISPLAY_NAME_CHARS)
  );
}

export function validateDisplayName(
  raw: string,
): { ok: true; value: string } | { ok: false; error: 'empty' | 'too_long' } {
  const cleaned = raw
    // biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally strips ASCII control characters from display names
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return { ok: false, error: 'empty' };
  if (cleaned.length > MAX_DISPLAY_NAME_CHARS) return { ok: false, error: 'too_long' };
  return { ok: true, value: cleaned };
}
