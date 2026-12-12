import { describe, expect, it } from "vitest";
import { periodFor, suggestSeasonId } from "@/domain/period";
import { zonedDateTimeToUtc } from "@/domain/time";

describe("time periods", () => {
  const created = zonedDateTimeToUtc(2026, 12, 9, 15, 0, 0);

  it("calls a resolution inside the New York week This week", () => {
    expect(periodFor(created, zonedDateTimeToUtc(2026, 12, 13, 18, 0, 0))).toBe("This week");
  });

  it("calls a later date in the same month This month", () => {
    expect(periodFor(created, zonedDateTimeToUtc(2026, 12, 20, 12, 0, 0))).toBe("This month");
  });

  it("calls a later month Long-term unless the bet is tagged to a season", () => {
    const later = zonedDateTimeToUtc(2027, 1, 4, 12, 0, 0);
    expect(periodFor(created, later)).toBe("Long-term");
    expect(periodFor(created, later, { taggedSeason: true })).toBe("Season-long");
  });

  it("lets a Q1 2027 bet be created today with no season, and suggests a season only when the date falls inside one", () => {
    const today = zonedDateTimeToUtc(2026, 12, 12, 12, 0, 0);
    const resolves = zonedDateTimeToUtc(2027, 3, 31, 23, 59, 0);
    expect(periodFor(today, resolves)).toBe("Long-term");
    expect(suggestSeasonId([], resolves)).toBeNull();
    const winter = {
      id: "winter",
      startsAt: zonedDateTimeToUtc(2026, 12, 1),
      endsAt: zonedDateTimeToUtc(2027, 2, 1),
    };
    const q1 = {
      id: "q1",
      startsAt: zonedDateTimeToUtc(2027, 1, 1),
      endsAt: zonedDateTimeToUtc(2027, 4, 1),
    };
    expect(suggestSeasonId([winter], resolves)).toBeNull();
    expect(suggestSeasonId([winter, q1], resolves)).toBe("q1");
  });
});
