export type SessionDatePresetKey = 'today' | 'tomorrow' | 'thisSat' | 'thisSun';

export type SessionDatePreset = {
  key: SessionDatePresetKey;
  /** Local calendar date formatted as YYYY-MM-DD. */
  date: string;
  /** Concise localized date label ("Jan 2" or "1/2"). */
  shortDate: string;
};

export const SESSION_TIME_PRESETS = ['07:00', '10:00', '12:00', '17:00', '19:00', '20:00', '21:00'] as const;

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addLocalDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

export function formatYmd(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatShortDate(date: Date, locale: 'en' | 'ja' = 'en'): string {
  const month = date.getMonth();
  const day = date.getDate();
  if (locale === 'ja') return `${month + 1}/${day}`;
  return `${EN_MONTHS[month]} ${day}`;
}

/**
 * Returns local date presets for Today, Tomorrow, This Saturday, and This Sunday.
 * When `now` is Saturday, `thisSat` resolves to today (offset 0) and `thisSun` to tomorrow (offset 1).
 * When `now` is Sunday, `thisSun` resolves to today (offset 0) and `thisSat` to next Saturday (offset 6).
 */
export function getSessionDatePresets(now: Date = new Date(), locale: 'en' | 'ja' = 'en'): SessionDatePreset[] {
  const dow = now.getDay(); // 0 = Sun ... 6 = Sat
  const satOffset = (6 - dow + 7) % 7;
  const sunOffset = (7 - dow) % 7;

  const entries: { key: SessionDatePresetKey; offset: number }[] = [
    { key: 'today', offset: 0 },
    { key: 'tomorrow', offset: 1 },
    { key: 'thisSat', offset: satOffset },
    { key: 'thisSun', offset: sunOffset },
  ];

  const seenDates = new Set<string>();
  const presets: SessionDatePreset[] = [];
  for (const { key, offset } of entries) {
    const target = addLocalDays(now, offset);
    const date = formatYmd(target);
    if (seenDates.has(date)) continue;
    seenDates.add(date);
    presets.push({
      key,
      date,
      shortDate: formatShortDate(target, locale),
    });
  }
  return presets;
}
