import { formatShortDate, formatYmd, getSessionDatePresets, SESSION_TIME_PRESETS } from '@/domain/session-presets';

describe('session-presets (#223)', () => {
  test('formats YYYY-MM-DD and localized short dates', () => {
    const d = new Date(2027, 0, 2); // Jan 2, 2027
    expect(formatYmd(d)).toBe('2027-01-02');
    expect(formatShortDate(d, 'en')).toBe('Jan 2');
    expect(formatShortDate(d, 'ja')).toBe('1/2');
  });

  test('computes presets on a weekday (Friday Jan 1, 2027)', () => {
    const friday = new Date(2027, 0, 1); // Friday
    const enPresets = getSessionDatePresets(friday, 'en');
    expect(enPresets).toEqual([
      { key: 'today', date: '2027-01-01', shortDate: 'Jan 1' },
      { key: 'tomorrow', date: '2027-01-02', shortDate: 'Jan 2' },
      { key: 'thisSat', date: '2027-01-02', shortDate: 'Jan 2' },
      { key: 'thisSun', date: '2027-01-03', shortDate: 'Jan 3' },
    ]);

    const jaPresets = getSessionDatePresets(friday, 'ja');
    expect(jaPresets.map((p) => p.shortDate)).toEqual(['1/1', '1/2', '1/2', '1/3']);
  });

  test('computes presets when today IS Saturday (Jan 2, 2027)', () => {
    const saturday = new Date(2027, 0, 2); // Saturday
    const presets = getSessionDatePresets(saturday, 'en');
    expect(presets).toEqual([
      { key: 'today', date: '2027-01-02', shortDate: 'Jan 2' },
      { key: 'tomorrow', date: '2027-01-03', shortDate: 'Jan 3' },
      { key: 'thisSat', date: '2027-01-02', shortDate: 'Jan 2' },
      { key: 'thisSun', date: '2027-01-03', shortDate: 'Jan 3' },
    ]);
  });

  test('computes presets when today IS Sunday (Jan 3, 2027)', () => {
    const sunday = new Date(2027, 0, 3); // Sunday
    const presets = getSessionDatePresets(sunday, 'en');
    expect(presets).toEqual([
      { key: 'today', date: '2027-01-03', shortDate: 'Jan 3' },
      { key: 'tomorrow', date: '2027-01-04', shortDate: 'Jan 4' },
      { key: 'thisSat', date: '2027-01-09', shortDate: 'Jan 9' },
      { key: 'thisSun', date: '2027-01-03', shortDate: 'Jan 3' },
    ]);
  });

  test('rolls cleanly across month and year boundaries (Dec 31, 2026)', () => {
    const newYearsEve = new Date(2026, 11, 31); // Thursday
    const presets = getSessionDatePresets(newYearsEve, 'ja');
    expect(presets).toEqual([
      { key: 'today', date: '2026-12-31', shortDate: '12/31' },
      { key: 'tomorrow', date: '2027-01-01', shortDate: '1/1' },
      { key: 'thisSat', date: '2027-01-02', shortDate: '1/2' },
      { key: 'thisSun', date: '2027-01-03', shortDate: '1/3' },
    ]);
  });

  test('exports expected gym time presets', () => {
    expect(SESSION_TIME_PRESETS).toEqual(['07:00', '10:00', '12:00', '17:00', '19:00', '20:00', '21:00']);
  });
});
