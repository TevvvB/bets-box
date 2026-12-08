import { describe, expect, it } from "vitest";
import { evaluateStake, stakeCapPts } from "@/domain/stake";
import { joinsAreOpen, joinSideAllowed, raisesAreOpen, stakingClosesAt } from "@/domain/step";
import { days, hours, market } from "./helpers";

describe("stake limits", () => {
  it("caps a bet at 25% of net worth, rejects a stake under 10, and closes raises an hour early", () => {
    expect(stakeCapPts(1000)).toBe(250);
    expect(stakeCapPts(999)).toBe(249);

    const below = evaluateStake({
      bankrollPts: 1000,
      atRiskPts: 0,
      existingOnBetPts: 0,
      amountPts: 9,
      action: "join",
      joinsOpen: true,
      raisesOpen: true,
    });
    expect(below).toMatchObject({ ok: false, reason: "below_minimum" });

    const atCap = evaluateStake({
      bankrollPts: 760,
      atRiskPts: 240,
      existingOnBetPts: 240,
      amountPts: 10,
      action: "raise",
      joinsOpen: true,
      raisesOpen: true,
    });
    expect(atCap).toMatchObject({ ok: true, capPts: 250 });

    const overCap = evaluateStake({
      bankrollPts: 760,
      atRiskPts: 240,
      existingOnBetPts: 240,
      amountPts: 20,
      action: "raise",
      joinsOpen: true,
      raisesOpen: true,
    });
    expect(overCap).toMatchObject({ ok: false, reason: "exceeds_cap", capPts: 250 });

    const illiquid = evaluateStake({
      bankrollPts: 40,
      atRiskPts: 960,
      existingOnBetPts: 0,
      amountPts: 50,
      action: "join",
      joinsOpen: true,
      raisesOpen: true,
    });
    expect(illiquid).toMatchObject({ ok: false, reason: "exceeds_bankroll", capPts: 250 });

    const entry = hours(48);
    const open = market({
      hasTaker: true,
      firstTakerAt: hours(0),
      entryClosesAt: entry,
      resolvesAt: days(10),
    });
    const raiseDeadline = new Date(entry.getTime() - 60 * 60 * 1000);
    expect(raisesAreOpen(open, new Date(raiseDeadline.getTime() - 1))).toBe(true);
    expect(raisesAreOpen(open, raiseDeadline)).toBe(false);
    expect(joinsAreOpen(open, new Date(entry.getTime() - 1))).toBe(true);
    expect(joinsAreOpen(open, entry)).toBe(false);
    expect(
      evaluateStake({
        bankrollPts: 1000,
        atRiskPts: 0,
        existingOnBetPts: 100,
        amountPts: 10,
        action: "raise",
        joinsOpen: true,
        raisesOpen: false,
      }),
    ).toMatchObject({ ok: false, reason: "raises_closed" });

    const lateTakerAt = new Date(hours(2).getTime() - 30 * 60 * 1000);
    const late = market({
      hasTaker: true,
      firstTakerAt: lateTakerAt,
      entryClosesAt: hours(2),
      resolvesAt: days(10),
    });
    const extended = new Date(lateTakerAt.getTime() + 24 * 60 * 60 * 1000);
    expect(stakingClosesAt(late).toISOString()).toBe(extended.toISOString());
    expect(joinsAreOpen(late, new Date(hours(2).getTime() + 60 * 60 * 1000))).toBe(true);
    expect(raisesAreOpen(late, new Date(extended.getTime() - 30 * 60 * 1000))).toBe(false);

    const grace = market({ status: "grace", hasTaker: false, proposerSide: "yes" });
    expect(joinSideAllowed(grace, "no")).toBe(true);
    expect(joinSideAllowed(grace, "yes")).toBe(false);
  });
});
