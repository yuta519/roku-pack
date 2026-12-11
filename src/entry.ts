import { randomUUID } from 'expo-crypto';

export type Entry = {
  id: string;
  date: string;
  raw_text: string;
  created_at: string;
};

const pad = (n: number) => String(n).padStart(2, '0');

export function makeEntry(rawText: string, now = new Date(), id: string = randomUUID()): Entry {
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const offset = `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  return { id, date, raw_text: rawText, created_at: `${date}T${time}${offset}` };
}
