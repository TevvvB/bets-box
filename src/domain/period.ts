import { zonedDateTimeToUtc, zonedParts } from "./time";

export const TIME_PERIODS = ["This week", "This month", "Season-long"] as const;
export type TimePeriod = (typeof TIME_PERIODS)[number];

function addCalendarDays(year: number, month: number, day: number, days: number): Date {
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return zonedDateTimeToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
}

/** Exclusive end of the America/New_York week that contains `instant`. Weeks start Monday. */
export function endOfNyWeek(instant: Date): Date {
  const parts = zonedParts(instant);
  const daysUntilNextMonday = parts.weekday === 0 ? 1 : 8 - parts.weekday;
  return addCalendarDays(parts.year, parts.month, parts.day, daysUntilNextMonday);
}

/** Exclusive end of the America/New_York calendar month that contains `instant`. */
export function endOfNyMonth(instant: Date): Date {
  const parts = zonedParts(instant);
  const year = parts.month === 12 ? parts.year + 1 : parts.year;
  const month = parts.month === 12 ? 1 : parts.month + 1;
  return zonedDateTimeToUtc(year, month, 1);
}

/**
 * This week: resolution is inside the New York week of creation.
 * This month: later, but still inside that New York month.
 * Season-long: after that month. Callers still require the date to fall before season end.
 */
export function periodFor(createdAt: Date, resolvesAt: Date): TimePeriod {
  if (resolvesAt.getTime() <= endOfNyWeek(createdAt).getTime()) return "This week";
  if (resolvesAt.getTime() <= endOfNyMonth(createdAt).getTime()) return "This month";
  return "Season-long";
}
