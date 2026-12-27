const pad = (n: number) => String(n).padStart(2, '0');

// "2026-12-10", in the phone's time zone.
export const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "2026-12-10T19:42:05-05:00": local time with its offset.
export function localTimestamp(d: Date): string {
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const offsetMinutes = -d.getTimezoneOffset();
  const abs = Math.abs(offsetMinutes);
  return `${localDate(d)}T${time}${offsetMinutes >= 0 ? '+' : '-'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}
