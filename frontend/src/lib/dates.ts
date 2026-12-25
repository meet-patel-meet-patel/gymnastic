/** Days a visit can be booked: Monday (1) to Saturday (6). Sundays are for members. The server applies the same rule. */
export const visitDays: readonly number[] = [1, 2, 3, 4, 5, 6];
export const visitWindowDays = 14;

export const visitTimes = [
  { id: 'morning', label: 'Morning', hours: '07:00 to 11:00', phrase: 'in the morning' },
  { id: 'midday', label: 'Midday', hours: '11:00 to 15:00', phrase: 'around midday' },
  { id: 'evening', label: 'Evening', hours: '17:00 to 20:00', phrase: 'in the evening' },
] as const;

export type VisitDay = {
  /** Local calendar date, YYYY-MM-DD (never via toISOString, which is UTC). */
  value: string;
  date: Date;
  open: boolean;
  /** Column in a Monday-first week, 1 to 7. */
  column: number;
  /** Show the month beside the day number (first day, and each 1st). */
  showMonth: boolean;
};

const pad = (n: number) => String(n).padStart(2, '0');
export const localISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The days a visit can be requested for: tomorrow onward, for two weeks. */
export function upcomingDays(today = new Date()): VisitDay[] {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  return Array.from({ length: visitWindowDays }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const weekday = date.getDay();
    return { value: localISO(date), date, open: visitDays.includes(weekday), column: weekday === 0 ? 7 : weekday, showMonth: i === 0 || date.getDate() === 1 };
  });
}

const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, options);
export const fullDate = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
export const shortMonth = fmt({ month: 'short' });

/** Monday-first weekday names in the reader's language. */
export function weekdayNames() {
  const long = fmt({ weekday: 'long' });
  const short = fmt({ weekday: 'short' });
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2024, 0, 1 + i); // 1 January 2024 was a Monday
    return { short: short.format(d), long: long.format(d) };
  });
}
