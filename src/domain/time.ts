import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import {
  ALLOWANCE_WEEKDAY,
  SEASON_LENGTH_WEEKS,
  TIME_ZONE,
} from "./rules";

export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
};

const WEEKDAYS: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** Wall-clock parts in America/New_York. Independent of the host timezone. */
export function zonedParts(instant: Date): ZonedParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  let hour = Number(get("hour"));
  if (hour === 24) hour = 0;
  const weekday = WEEKDAYS[get("weekday")];
  if (weekday === undefined) {
    throw new Error(`Unrecognised weekday ${get("weekday")}`);
  }
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour,
    minute: Number(get("minute")),
    second: Number(get("second")),
    weekday,
  };
}

/** Interpret a New York civil date-time as an absolute instant. Month is 1-based. */
export function zonedDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): Date {
  const local = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}`;
  return fromZonedTime(local, TIME_ZONE);
}

/** `YYYY-MM-DDTHH:mm` from a datetime-local input, read as America/New_York. */
export function zonedLocalInputToUtc(local: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) {
    throw new Error("Start time must be a local date and time");
  }
  return zonedDateTimeToUtc(
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
  );
}

/** Same civil clock time, eight weeks later, in America/New_York. */
export function seasonEndsAt(startsAt: Date): Date {
  const parts = zonedParts(startsAt);
  const calendar = new Date(
    Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day + SEASON_LENGTH_WEEKS * 7,
      parts.hour,
      parts.minute,
      parts.second,
    ),
  );
  return zonedDateTimeToUtc(
    calendar.getUTCFullYear(),
    calendar.getUTCMonth() + 1,
    calendar.getUTCDate(),
    calendar.getUTCHours(),
    calendar.getUTCMinutes(),
    calendar.getUTCSeconds(),
  );
}

/**
 * Monday 00:00 America/New_York instants strictly inside [startsAt, endsAt).
 * The opening instant is not an allowance, even when the season starts on Monday.
 */
export function allowanceMondayInstants(season: {
  startsAt: Date;
  endsAt: Date;
}): Date[] {
  const start = zonedParts(season.startsAt);
  const startWeekday = new Date(
    Date.UTC(start.year, start.month - 1, start.day),
  ).getUTCDay();
  if (startWeekday !== start.weekday) {
    throw new Error("New York weekday did not match the civil date");
  }
  const daysFromMonday = (startWeekday + 6) % 7;
  const cursor = new Date(
    Date.UTC(start.year, start.month - 1, start.day - daysFromMonday),
  );
  const mondays: Date[] = [];
  for (let i = 0; i < 16; i += 1) {
    if (cursor.getUTCDay() !== ALLOWANCE_WEEKDAY) {
      throw new Error("Allowance cursor left Monday");
    }
    const monday = zonedDateTimeToUtc(
      cursor.getUTCFullYear(),
      cursor.getUTCMonth() + 1,
      cursor.getUTCDate(),
    );
    if (monday.getTime() >= season.endsAt.getTime()) break;
    if (monday.getTime() > season.startsAt.getTime()) mondays.push(monday);
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return mondays;
}

/** Monday 00:00 America/New_York instants from join through `now`, inclusive of a Monday join. */
export function memberAllowanceMondays(joinedAt: Date, now: Date): Date[] {
  if (now.getTime() < joinedAt.getTime()) return [];
  const start = zonedParts(joinedAt);
  const daysFromMonday = (start.weekday + 6) % 7;
  const cursor = new Date(Date.UTC(start.year, start.month - 1, start.day - daysFromMonday));
  const mondays: Date[] = [];
  for (let i = 0; i < 520; i += 1) {
    const monday = zonedDateTimeToUtc(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, cursor.getUTCDate());
    if (monday.getTime() > now.getTime()) break;
    if (monday.getTime() >= joinedAt.getTime()) mondays.push(monday);
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return mondays;
}

export function dueAllowanceMondays(
  season: { startsAt: Date; endsAt: Date },
  now: Date,
  joinedAt: Date,
): Date[] {
  return allowanceMondayInstants(season).filter(
    (monday) =>
      monday.getTime() <= now.getTime() && monday.getTime() >= joinedAt.getTime(),
  );
}

export function formatNewYorkDate(instant: Date): string {
  return formatInTimeZone(instant, TIME_ZONE, "yyyy-MM-dd");
}

export function activeSeason<T extends { startsAt: Date; endsAt: Date }>(
  seasons: T[],
  now: Date,
): T | null {
  return (
    seasons.find(
      (season) =>
        now.getTime() >= season.startsAt.getTime() &&
        now.getTime() < season.endsAt.getTime(),
    ) ?? null
  );
}
