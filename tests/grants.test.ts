import { describe, expect, it } from "vitest";
import { bankrollFromLedger } from "@/domain/bankroll";
import { coveredGrantKeys, planMemberGrants } from "@/domain/grants";
import { memberAllowanceMondays, seasonEndsAt, zonedDateTimeToUtc } from "@/domain/time";

const start = zonedDateTimeToUtc(2026, 1, 5);
const end = seasonEndsAt(start);

describe("member grants", () => {
  it("pays 1,000 at join with no season, and an eight-week season is still eight weeks", () => {
    expect(start.toISOString()).toBe("2026-01-05T05:00:00.000Z");
    expect(end.toISOString()).toBe("2026-03-02T05:00:00.000Z");
    const joined = start;
    const drafts = planMemberGrants({
      members: [{ userId: "u1", joinedAt: joined }],
      existingKeys: new Set(),
      now: joined,
    });
    expect(drafts).toEqual([
      expect.objectContaining({
        amount: 100,
        kind: "weekly_allowance",
        seasonId: null,
        idempotencyKey: "allowance:u1:2026-01-05",
      }),
      expect.objectContaining({
        amount: 1000,
        kind: "starting_bankroll",
        seasonId: null,
        idempotencyKey: "starting:u1",
        occurredAt: joined,
      }),
    ]);
    expect(bankrollFromLedger(drafts)).toBe(1100);
  });

  it("pays +100 each Monday after join, with no season, and a second pass inserts nothing", () => {
    const joined = zonedDateTimeToUtc(2026, 2, 3);
    const now = zonedDateTimeToUtc(2026, 3, 1);
    expect(memberAllowanceMondays(joined, now).map((day) => day.toISOString())).toEqual([
      "2026-02-09T05:00:00.000Z",
      "2026-02-16T05:00:00.000Z",
      "2026-02-23T05:00:00.000Z",
    ]);
    const first = planMemberGrants({
      members: [{ userId: "u1", joinedAt: joined }],
      existingKeys: new Set(),
      now,
    });
    const allowances = first.filter((draft) => draft.kind === "weekly_allowance");
    expect(allowances.map((draft) => draft.idempotencyKey)).toEqual([
      "allowance:u1:2026-02-09",
      "allowance:u1:2026-02-16",
      "allowance:u1:2026-02-23",
    ]);
    expect(allowances.every((draft) => draft.amount === 100 && draft.seasonId === null)).toBe(true);
    expect(first.some((draft) => draft.kind === "starting_bankroll")).toBe(true);
    const second = planMemberGrants({
      members: [{ userId: "u1", joinedAt: joined }],
      existingKeys: new Set(first.map((draft) => draft.idempotencyKey)),
      now,
    });
    expect(second).toEqual([]);
  });

  it("treats an old season-scoped grant row as already paid", () => {
    const joined = zonedDateTimeToUtc(2026, 2, 3);
    const monday = zonedDateTimeToUtc(2026, 2, 9);
    const keys = coveredGrantKeys([
      { userId: "u1", kind: "starting_bankroll", occurredAt: joined, idempotencyKey: "starting:s1:u1" },
      { userId: "u1", kind: "weekly_allowance", occurredAt: monday, idempotencyKey: "allowance:s1:u1:2026-02-09" },
    ]);
    const drafts = planMemberGrants({
      members: [{ userId: "u1", joinedAt: joined }],
      existingKeys: keys,
      now: monday,
    });
    expect(drafts.some((draft) => draft.kind === "starting_bankroll")).toBe(false);
    expect(drafts.map((draft) => draft.idempotencyKey)).not.toContain("allowance:u1:2026-02-09");
  });
});
