import { describe, expect, it } from "vitest";
import { bankrollFromLedger } from "@/domain/bankroll";
import { planSeasonGrants } from "@/domain/grants";
import {
  allowanceMondayInstants,
  dueAllowanceMondays,
  seasonEndsAt,
  zonedDateTimeToUtc,
} from "@/domain/time";

const start = zonedDateTimeToUtc(2026, 1, 5);
const end = seasonEndsAt(start);

describe("seasons and allowance", () => {
  it("runs a season for eight New York weeks and starts everyone at 1,000", () => {
    expect(start.toISOString()).toBe("2026-01-05T05:00:00.000Z");
    expect(end.toISOString()).toBe("2026-03-02T05:00:00.000Z");

    const drafts = planSeasonGrants({
      season: { id: "s1", startsAt: start, endsAt: end },
      members: [{ userId: "u1", joinedAt: new Date(start.getTime() - 86_400_000) }],
      existingKeys: new Set(),
      now: start,
    });

    expect(drafts).toEqual([
      expect.objectContaining({
        amount: 1000,
        kind: "starting_bankroll",
        idempotencyKey: "starting:s1:u1",
        occurredAt: start,
      }),
    ]);
    expect(bankrollFromLedger(drafts)).toBe(1000);
    expect(
      bankrollFromLedger([{ amount: 1000 }, { amount: 100 }, { amount: -40 }]),
    ).toBe(1060);
  });

  it("pays +100 at Monday 00:00 America/New_York, skipping the opener and stopping at the end", () => {
    expect(allowanceMondayInstants({ startsAt: start, endsAt: end }).map((day) => day.toISOString())).toEqual([
      "2026-01-12T05:00:00.000Z",
      "2026-01-19T05:00:00.000Z",
      "2026-01-26T05:00:00.000Z",
      "2026-02-02T05:00:00.000Z",
      "2026-02-09T05:00:00.000Z",
      "2026-02-16T05:00:00.000Z",
      "2026-02-23T05:00:00.000Z",
    ]);
    expect(dueAllowanceMondays({ startsAt: start, endsAt: end }, start, new Date(0))).toEqual([]);
    expect(zonedDateTimeToUtc(2026, 3, 9).toISOString()).toBe("2026-03-09T04:00:00.000Z");
    expect(
      allowanceMondayInstants({
        startsAt: zonedDateTimeToUtc(2026, 3, 1),
        endsAt: zonedDateTimeToUtc(2026, 3, 20),
      }).map((day) => day.toISOString()),
    ).toContain("2026-03-09T04:00:00.000Z");
  });

  it("is idempotent and does not backfill Mondays from before a member joined", () => {
    const joined = zonedDateTimeToUtc(2026, 2, 3);
    const now = zonedDateTimeToUtc(2026, 3, 1);
    const season = { id: "s1", startsAt: start, endsAt: end };
    const first = planSeasonGrants({
      season,
      members: [{ userId: "u1", joinedAt: joined }],
      existingKeys: new Set(),
      now,
    });
    const allowances = first.filter((draft) => draft.kind === "weekly_allowance");

    expect(allowances.map((draft) => draft.idempotencyKey)).toEqual([
      "allowance:s1:u1:2026-02-09",
      "allowance:s1:u1:2026-02-16",
      "allowance:s1:u1:2026-02-23",
    ]);
    expect(allowances.every((draft) => draft.amount === 100)).toBe(true);
    expect(first.some((draft) => draft.kind === "starting_bankroll" && draft.amount === 1000)).toBe(true);

    const second = planSeasonGrants({
      season,
      members: [{ userId: "u1", joinedAt: joined }],
      existingKeys: new Set(first.map((draft) => draft.idempotencyKey)),
      now,
    });
    expect(second).toEqual([]);
    expect(
      planSeasonGrants({
        season,
        members: [{ userId: "u1", joinedAt: joined }],
        existingKeys: new Set(),
        now: end,
      }),
    ).toEqual([]);
  });
});
