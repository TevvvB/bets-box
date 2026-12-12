import { describe, expect, it } from "vitest";
import { periodFor } from "@/domain/period";
import { zonedDateTimeToUtc } from "@/domain/time";

describe("time periods", () => {
  const created = zonedDateTimeToUtc(2026, 12, 9, 15, 0, 0);

  it("calls a resolution inside the New York week This week", () => {
    expect(periodFor(created, zonedDateTimeToUtc(2026, 12, 13, 18, 0, 0))).toBe("This week");
  });

  it("calls a later date in the same month This month", () => {
    expect(periodFor(created, zonedDateTimeToUtc(2026, 12, 20, 12, 0, 0))).toBe("This month");
  });

  it("calls a date in a later month Season-long", () => {
    expect(periodFor(created, zonedDateTimeToUtc(2027, 1, 4, 12, 0, 0))).toBe("Season-long");
  });
});
