const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_KEY = /^(\d{4})-(\d{2})$/;

function parseDateKey(value: string) {
  const match = DATE_KEY.exec(value);
  if (!match) throw new Error(`Tanggal tidak valid: ${value}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (candidate.getUTCFullYear() !== year || candidate.getUTCMonth() !== month - 1 || candidate.getUTCDate() !== day) {
    throw new Error(`Tanggal tidak valid: ${value}`);
  }
  return { year, month, day };
}

export function dateKeyAddDays(value: string, amount: number): string {
  const { year, month, day } = parseDateKey(value);
  const next = new Date(Date.UTC(year, month - 1, day + amount));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
}

export function dateKeyMonthParts(value: string) {
  const match = MONTH_KEY.exec(value);
  if (!match) throw new Error(`Bulan tidak valid: ${value}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) throw new Error(`Bulan tidak valid: ${value}`);
  return { year, month };
}

export function monthKeyAdd(value: string, amount: number): string {
  const { year, month } = dateKeyMonthParts(value);
  const next = new Date(Date.UTC(year, month - 1 + amount, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function daysInMonth(value: string): number {
  const { year, month } = dateKeyMonthParts(value);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function weekdayIndex(value: string): number {
  const { year, month } = dateKeyMonthParts(value.slice(0, 7));
  const day = value.length === 10 ? parseDateKey(value).day : 1;
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function dateForFormatting(value: string): Date {
  const { year, month, day } = parseDateKey(value);
  // Noon UTC keeps a date-only value on the same civil date for all supported
  // user timezones, including the negative UTC offsets.
  return new Date(Date.UTC(year, month - 1, day, 12));
}

export function formatDateKey(value: string, timeZone = 'Asia/Jakarta', locale = 'id-ID', options: Intl.DateTimeFormatOptions = {}) {
  try {
    return new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(dateForFormatting(value));
  } catch {
    return new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(dateForFormatting(value));
  }
}

export function formatMonthKey(value: string, timeZone = 'Asia/Jakarta', locale = 'id-ID') {
  return formatDateKey(`${value}-01`, timeZone, locale, { month: 'long', year: 'numeric' });
}
