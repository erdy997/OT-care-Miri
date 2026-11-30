// Time helpers. The clinic runs on Asia/Kuching (UTC+8, no DST).
// Appointment dates/times are stored as local wall-clock values, so most
// helpers work on plain "YYYY-MM-DD" and "HH:MM" strings — independent of
// the browser's own timezone.

export const TIMEZONE = 'Asia/Kuching';

const pad = (n: number) => String(n).padStart(2, '0');

/** Today's date in Asia/Kuching as YYYY-MM-DD. */
export function todayKuching(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Current time in Asia/Kuching as HH:MM. */
export function nowTimeKuching(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('hour')}:${get('minute')}`;
}

/** Parse YYYY-MM-DD into a UTC-midnight Date (calendar arithmetic only). */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISODate(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toISODate(d);
}

export function addMonths(iso: string, months: number): string {
  const d = parseISODate(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return toISODate(d);
}

/** ISO weekday: 1 = Monday … 7 = Sunday */
export function isoWeekday(iso: string): number {
  const wd = parseISODate(iso).getUTCDay();
  return wd === 0 ? 7 : wd;
}

/** Monday of the week containing iso. */
export function startOfWeek(iso: string): string {
  return addDays(iso, 1 - isoWeekday(iso));
}

export function endOfWeek(iso: string): string {
  return addDays(startOfWeek(iso), 6);
}

export function startOfMonth(iso: string): string {
  return iso.slice(0, 8) + '01';
}

export function endOfMonth(iso: string): string {
  const d = parseISODate(startOfMonth(iso));
  return toISODate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
}

/** Dates (YYYY-MM-DD) from start to end inclusive. */
export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  let cur = start;
  let guard = 0;
  while (cur <= end && guard < 1000) {
    out.push(cur);
    cur = addDays(cur, 1);
    guard++;
  }
  return out;
}

/** 6×7 month grid starting on Monday. */
export function monthGrid(iso: string): string[] {
  const first = startOfWeek(startOfMonth(iso));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

/** "HH:MM[:SS]" → minutes since midnight */
export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function minutesToTime(mins: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, mins));
  return `${pad(Math.floor(clamped / 60))}:${pad(clamped % 60)}`;
}

export function addMinutesToTime(t: string, mins: number): string {
  return minutesToTime(timeToMinutes(t) + mins);
}

/** "HH:MM:SS" → "HH:MM" */
export function shortTime(t: string | null | undefined): string {
  return t ? t.slice(0, 5) : '';
}

/** 24h → "9:00 AM" */
export function formatTime12(t: string | null | undefined): string {
  if (!t) return '';
  const mins = timeToMinutes(t);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${suffix}`;
}

/** Time slots between start and end, every `step` minutes. */
export function timeSlots(start: string, end: string, step: number): string[] {
  const out: string[] = [];
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  const st = Math.max(5, step);
  for (let m = s; m < e; m += st) out.push(minutesToTime(m));
  return out;
}

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_MS = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const DAYS_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAYS_MS = ['Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu', 'Ahad'];

export type Lang = 'en' | 'ms';

export function monthName(monthIndex0: number, lang: Lang = 'en'): string {
  return (lang === 'ms' ? MONTHS_MS : MONTHS_EN)[monthIndex0];
}

export function dayName(iso: string, lang: Lang = 'en', short = false): string {
  const name = (lang === 'ms' ? DAYS_MS : DAYS_EN)[isoWeekday(iso) - 1];
  return short ? name.slice(0, 3) : name;
}

/** "2026-11-30" → "30 November 2026" */
export function formatDateLong(iso: string | null | undefined, lang: Lang = 'en'): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${monthName(m - 1, lang)} ${y}`;
}

/** "2026-11-30" → "30/11/2026" */
export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function formatMonthYear(iso: string, lang: Lang = 'en'): string {
  const [y, m] = iso.split('-').map(Number);
  return `${monthName(m - 1, lang)} ${y}`;
}

/** timestamptz → "30/11/2026, 09:05" in Asia/Kuching */
export function formatTimestamp(ts: string | null | undefined): string {
  if (!ts) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(ts));
}

/** Age in whole years at `onDate`. */
export function ageFromDob(dob: string | null | undefined, onDate: string = todayKuching()): number | null {
  if (!dob) return null;
  const [by, bm, bd] = dob.split('-').map(Number);
  const [ty, tm, td] = onDate.split('-').map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age--;
  return age >= 0 ? age : null;
}
