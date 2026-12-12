import { describe, expect, it } from "vitest";
import { countSentimentVotes } from "@/domain/sentiment";
import { stakingClosesAt, step, unansweredGraceEndsAt } from "@/domain/step";
import { days, hours, market, T0 } from "./helpers";

describe("step", () => {
  it("moves an unanswered market into grace at entry close without mutating the input", () => {
    const input = market();
    const early = step(input, new Date(input.entryClosesAt.getTime() - 1), { type: "tick" });
    expect(early.market.status).toBe("open");
    expect(input.status).toBe("open");

    const closed = step(input, input.entryClosesAt, { type: "tick" });
    expect(closed.market.status).toBe("grace");
    expect(closed.transitions).toEqual(["grace"]);
    expect(input.status).toBe("open");
  });

  it("cancels and refunds when nobody takes the bet within seven days", () => {
    const entry = T0;
    const input = market({
      status: "grace",
      entryClosesAt: entry,
      resolvesAt: new Date(entry.getTime() + 30 * 24 * 60 * 60 * 1000),
    });
    const almost = new Date(entry.getTime() + 7 * 24 * 60 * 60 * 1000 - 1);
    expect(step(input, almost, { type: "tick" }).market.status).toBe("grace");

    const done = step(input, new Date(entry.getTime() + 7 * 24 * 60 * 60 * 1000), {
      type: "tick",
    });
    expect(done.market.status).toBe("cancelled");
    expect(done.effects).toContainEqual({ type: "refund_all" });
  });

  it("cancels at resolution when that arrives before the seven-day grace ends", () => {
    const entry = T0;
    const resolvesAt = new Date(entry.getTime() + 2 * 24 * 60 * 60 * 1000);
    const input = market({ status: "grace", entryClosesAt: entry, resolvesAt });
    expect(unansweredGraceEndsAt(input).toISOString()).toBe(resolvesAt.toISOString());
    expect(step(input, new Date(resolvesAt.getTime() - 1), { type: "tick" }).market.status).toBe(
      "grace",
    );

    const done = step(input, resolvesAt, { type: "tick" });
    expect(done.market.status).toBe("cancelled");
    expect(done.effects).toEqual([{ type: "refund_all" }]);
  });

  it("locks the market once both sides are in and staking closes", () => {
    const input = market({
      hasTaker: true,
      firstTakerAt: T0,
      entryClosesAt: hours(48),
      resolvesAt: days(10),
    });
    expect(stakingClosesAt(input).toISOString()).toBe(hours(48).toISOString());
    expect(step(input, new Date(hours(48).getTime() - 1), { type: "tick" }).market.status).toBe(
      "open",
    );

    const locked = step(input, hours(48), { type: "tick" });
    expect(locked.market.status).toBe("locked");
    expect(locked.effects).toContainEqual({ type: "odds_locked" });
  });

  it("enters awaiting result, then ruling, when a locked market reaches resolution", () => {
    const resolvesAt = days(10);
    const input = market({
      status: "locked",
      hasTaker: true,
      firstTakerAt: T0,
      resolvesAt,
    });
    const result = step(input, resolvesAt, { type: "tick" });
    expect(result.transitions[0]).toBe("awaiting_result");
    expect(result.transitions).toContain("ruling");
    expect(result.market.status).toBe("ruling");
    expect(result.market.rulingMode).toBe("community");
    expect(result.market.voteClosesAt?.toISOString()).toBe(
      new Date(resolvesAt.getTime() + 48 * 60 * 60 * 1000).toISOString(),
    );
  });

  it("settles when the accepted judge rules", () => {
    const input = market({
      status: "ruling",
      rulingMode: "judge",
      hasTaker: true,
      firstTakerAt: T0,
      judge: { status: "accepted", acceptedAt: T0 },
      resolvesAt: days(1),
    });
    const now = new Date(input.resolvesAt.getTime() + 1000);
    const yes = step(input, now, { type: "judge_ruled", outcome: "yes" });
    expect(yes.market.status).toBe("settled");
    expect(yes.market.settledOutcome).toBe("yes");
    expect(yes.effects).toEqual([{ type: "payout", outcome: "yes" }]);

    const voided = step(input, now, { type: "judge_ruled", outcome: "void" });
    expect(voided.market.settledOutcome).toBe("void");
    expect(voided.effects).toEqual([{ type: "payout", outcome: "void" }]);
  });

  it("opens a 48-hour community vote when the judge declines, is vetoed, never accepts, or stays silent for 72 hours", () => {
    const declined = market({
      status: "locked",
      hasTaker: true,
      firstTakerAt: T0,
      resolvesAt: days(5),
      judge: { status: "declined" },
    });
    const declinedVote = step(declined, declined.resolvesAt, { type: "tick" });
    expect(declinedVote.market.rulingMode).toBe("community");
    expect(declinedVote.market.voteClosesAt?.toISOString()).toBe(
      new Date(declined.resolvesAt.getTime() + 48 * 60 * 60 * 1000).toISOString(),
    );

    const accepted = market({
      status: "ruling",
      rulingMode: "judge",
      hasTaker: true,
      firstTakerAt: T0,
      resolvesAt: days(2),
      judge: { status: "accepted", acceptedAt: T0 },
    });
    const deadline = new Date(accepted.resolvesAt.getTime() + 72 * 60 * 60 * 1000);
    expect(step(accepted, new Date(deadline.getTime() - 1), { type: "tick" }).market.rulingMode).toBe(
      "judge",
    );
    const silent = step(accepted, deadline, { type: "tick" });
    expect(silent.market.rulingMode).toBe("community");
    expect(silent.effects[0]).toMatchObject({ type: "vote_opened" });
    expect(silent.market.voteClosesAt?.toISOString()).toBe(
      new Date(deadline.getTime() + 48 * 60 * 60 * 1000).toISOString(),
    );

    const invited = market({
      status: "locked",
      hasTaker: true,
      firstTakerAt: T0,
      resolvesAt: days(4),
      judge: { status: "invited", invitedAt: T0 },
    });
    expect(step(invited, invited.resolvesAt, { type: "tick" }).market.rulingMode).toBe("community");

    const vetoBase = market({
      status: "locked",
      hasTaker: true,
      firstTakerAt: T0,
      entryClosesAt: hours(48),
      resolvesAt: days(6),
      judge: { status: "accepted", acceptedAt: T0 },
    });
    const vetoed = step(vetoBase, new Date(T0.getTime() + 2 * 60 * 60 * 1000), {
      type: "judge_vetoed",
    });
    expect(vetoed.market.judge.status).toBe("vetoed");
    expect(vetoed.market.vetoesUsed).toBe(1);
    expect(step(vetoed.market, vetoed.market.resolvesAt, { type: "tick" }).market.rulingMode).toBe(
      "community",
    );

    const late = step(vetoBase, new Date(T0.getTime() + 25 * 60 * 60 * 1000), {
      type: "judge_vetoed",
    });
    expect(late.market.judge.status).toBe("accepted");
    expect(late.transitions).toEqual([]);
  });

  it("settles a judged Yes and pays the pool without a season", () => {
    const input = market({
      status: "ruling",
      rulingMode: "judge",
      hasTaker: true,
      firstTakerAt: T0,
      resolvesAt: days(2),
      judge: { status: "accepted", acceptedAt: T0 },
    });
    const ruled = step(input, days(2), { type: "judge_ruled", outcome: "yes" });
    expect(ruled.market.status).toBe("settled");
    expect(ruled.market.settledOutcome).toBe("yes");
    expect(ruled.effects).toEqual([{ type: "payout", outcome: "yes" }]);
  });

  it("counts a majority of at least three non-stakers, using each person's latest vote", () => {
    const counted = countSentimentVotes(
      [
        { userId: "staker", choice: "yes", at: hours(1) },
        { userId: "n1", choice: "no", at: hours(1) },
        { userId: "n1", choice: "yes", at: hours(2) },
        { userId: "n2", choice: "yes", at: hours(1) },
        { userId: "n3", choice: "yes", at: hours(1) },
      ],
      new Set(["staker"]),
    );
    expect(counted).toEqual({ yes: 3, no: 0, void: 0, notYet: 0 });

    const closes = hours(10);
    const input = market({
      status: "ruling",
      rulingMode: "community",
      hasTaker: true,
      firstTakerAt: T0,
      voteOpensAt: hours(1),
      voteClosesAt: closes,
      resolvesAt: days(20),
      countedVotes: counted,
    });
    const settled = step(input, closes, { type: "tick" });
    expect(settled.market.status).toBe("settled");
    expect(settled.market.settledOutcome).toBe("yes");
  });

  it("settles void on a tie or when fewer than three votes count", () => {
    const community = (yes: number, no: number) =>
      market({
        status: "ruling",
        rulingMode: "community",
        hasTaker: true,
        firstTakerAt: T0,
        voteOpensAt: T0,
        voteClosesAt: hours(5),
        resolvesAt: days(30),
        countedVotes: { yes, no, void: 0, notYet: 0 },
      });

    expect(step(community(2, 0), hours(5), { type: "tick" }).market.settledOutcome).toBe("void");
    const tie = step(community(2, 2), hours(5), { type: "tick" });
    expect(tie.market.settledOutcome).toBe("void");
    expect(tie.effects).toEqual([{ type: "payout", outcome: "void" }]);
  });

  it("returns an early claim to locked when Not yet is the majority", () => {
    const closes = new Date(T0.getTime() + 48 * 60 * 60 * 1000);
    const input = market({
      status: "ruling",
      rulingMode: "community",
      hasTaker: true,
      firstTakerAt: new Date(T0.getTime() - 24 * 60 * 60 * 1000),
      claimFiledAt: T0,
      voteOpensAt: T0,
      voteClosesAt: closes,
      resolvesAt: days(10),
      countedVotes: { yes: 0, no: 0, void: 0, notYet: 3 },
    });
    const back = step(input, closes, { type: "tick" });
    expect(back.market.status).toBe("locked");
    expect(back.market.claimFiledAt).toBeNull();
    expect(back.market.rulingMode).toBeNull();

    const stay = step(back.market, closes, { type: "tick" });
    expect(stay.market.status).toBe("locked");
    expect(stay.transitions).toEqual([]);
  });

  it("refunds everyone when the proposer and the taker both sign a cancellation", () => {
    const openMarket = market({
      hasTaker: true,
      firstTakerAt: T0,
      entryClosesAt: days(2),
      resolvesAt: days(10),
    });
    const one = step(openMarket, hours(1), { type: "cancel_signed", by: "proposer" });
    expect(one.market.status).toBe("open");
    const both = step(one.market, hours(1), { type: "cancel_signed", by: "taker" });
    expect(both.market.status).toBe("cancelled");
    expect(both.effects).toContainEqual({ type: "refund_all" });

    const locked = market({
      status: "locked",
      hasTaker: true,
      firstTakerAt: T0,
      proposerCancelSigned: true,
      resolvesAt: days(10),
    });
    expect(step(locked, hours(2), { type: "cancel_signed", by: "taker" }).market.status).toBe(
      "cancelled",
    );
  });
});
