import type { Outcome, Side } from "./payout";
import {
  JUDGE_RULING_DEADLINE_HOURS,
  JUDGE_VETO_LIMIT,
  JUDGE_VETO_WINDOW_HOURS,
  LATE_RAISE_CUTOFF_MS,
  POST_FIRST_TAKER_JOIN_WINDOW_HOURS,
  SENTIMENT_VOTE_HOURS,
  UNANSWERED_GRACE_DAYS,
} from "./rules";
import { sentimentResult, type CountedVotes } from "./sentiment";

export type { Outcome, Side };

export type MarketStatus =
  | "open"
  | "grace"
  | "locked"
  | "awaiting_result"
  | "ruling"
  | "settled"
  | "cancelled";

export type JudgeSnapshot =
  | { status: "none" }
  | { status: "invited"; invitedAt: Date }
  | { status: "accepted"; acceptedAt: Date }
  | { status: "declined" }
  | { status: "vetoed" };

export type MarketSnapshot = {
  status: MarketStatus;
  entryClosesAt: Date;
  resolvesAt: Date;
  proposerSide: Side;
  hasTaker: boolean;
  firstTakerAt: Date | null;
  proposerCancelSigned: boolean;
  takerCancelSigned: boolean;
  judge: JudgeSnapshot;
  vetoesUsed: number;
  claimFiledAt: Date | null;
  rulingMode: "judge" | "community" | null;
  voteOpensAt: Date | null;
  voteClosesAt: Date | null;
  countedVotes: CountedVotes;
  settledOutcome: Outcome | null;
};

export type StepEvent =
  | { type: "tick" }
  | { type: "taker_joined"; at: Date }
  | { type: "judge_invited"; at: Date }
  | { type: "judge_accepted" }
  | { type: "judge_declined" }
  | { type: "judge_vetoed" }
  | { type: "cancel_signed"; by: "proposer" | "taker" }
  | { type: "claim_filed"; at: Date }
  | { type: "judge_ruled"; outcome: Outcome }
  | { type: "votes_updated"; countedVotes: CountedVotes };

export type Effect =
  | { type: "refund_all" }
  | { type: "odds_locked" }
  | { type: "vote_opened"; closesAt: Date }
  | { type: "payout"; outcome: Outcome };

export type StepResult = {
  market: MarketSnapshot;
  effects: Effect[];
  transitions: MarketStatus[];
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

type ClockMarket = {
  entryClosesAt: Date;
  resolvesAt: Date;
  firstTakerAt: Date | null;
};

export function unansweredGraceEndsAt(market: {
  entryClosesAt: Date;
  resolvesAt: Date;
}): Date {
  const graceEnds =
    market.entryClosesAt.getTime() + UNANSWERED_GRACE_DAYS * DAY_MS;
  return new Date(Math.min(graceEnds, market.resolvesAt.getTime()));
}

export function stakingClosesAt(market: ClockMarket): Date {
  if (!market.firstTakerAt) return unansweredGraceEndsAt(market);
  const joinDeadline = Math.min(
    market.firstTakerAt.getTime() + POST_FIRST_TAKER_JOIN_WINDOW_HOURS * HOUR_MS,
    market.resolvesAt.getTime(),
  );
  return new Date(
    Math.min(
      Math.max(market.entryClosesAt.getTime(), joinDeadline),
      market.resolvesAt.getTime(),
    ),
  );
}

export function raisesCloseAt(market: ClockMarket): Date {
  return new Date(stakingClosesAt(market).getTime() - LATE_RAISE_CUTOFF_MS);
}

export function raisesAreOpen(market: MarketSnapshot, now: Date): boolean {
  if (market.status !== "open" && market.status !== "grace") return false;
  return now.getTime() < raisesCloseAt(market).getTime();
}

export function joinsAreOpen(market: MarketSnapshot, now: Date): boolean {
  if (market.status !== "open" && market.status !== "grace") return false;
  if (now.getTime() >= market.resolvesAt.getTime()) return false;
  return now.getTime() < stakingClosesAt(market).getTime();
}

/** During unanswered grace, only the opposite side can take the bet. */
export function joinSideAllowed(
  market: { status: MarketStatus; hasTaker: boolean; proposerSide: Side },
  side: Side,
): boolean {
  if (!market.hasTaker && market.status === "grace") {
    return side !== market.proposerSide;
  }
  return true;
}

function ms(date: Date): number {
  return date.getTime();
}

function enter(
  market: MarketSnapshot,
  status: MarketStatus,
  transitions: MarketStatus[],
) {
  if (market.status === status) return;
  market.status = status;
  transitions.push(status);
}

function fingerprint(market: MarketSnapshot): string {
  return [
    market.status,
    market.rulingMode,
    market.voteOpensAt?.getTime() ?? "",
    market.voteClosesAt?.getTime() ?? "",
    market.claimFiledAt?.getTime() ?? "",
    market.settledOutcome ?? "",
    market.hasTaker,
    market.judge.status,
    market.proposerCancelSigned,
    market.takerCancelSigned,
  ].join("|");
}

function acceptedJudgeCanRule(market: MarketSnapshot, now: Date): boolean {
  if (market.judge.status !== "accepted") return false;
  const deadline =
    market.resolvesAt.getTime() + JUDGE_RULING_DEADLINE_HOURS * HOUR_MS;
  return now.getTime() < deadline;
}

function bothCancel(market: MarketSnapshot): boolean {
  return (
    market.hasTaker && market.proposerCancelSigned && market.takerCancelSigned
  );
}

function armCommunityVote(
  market: MarketSnapshot,
  now: Date,
  effects: Effect[],
  transitions: MarketStatus[],
) {
  market.rulingMode = "community";
  if (!market.voteOpensAt || !market.voteClosesAt) {
    market.voteOpensAt = new Date(now.getTime());
    market.voteClosesAt = new Date(
      now.getTime() + SENTIMENT_VOTE_HOURS * HOUR_MS,
    );
    effects.push({
      type: "vote_opened",
      closesAt: new Date(market.voteClosesAt.getTime()),
    });
  }
  enter(market, "ruling", transitions);
}

function beginDecision(
  market: MarketSnapshot,
  now: Date,
  effects: Effect[],
  transitions: MarketStatus[],
) {
  enter(market, "awaiting_result", transitions);
  if (acceptedJudgeCanRule(market, now)) {
    market.rulingMode = "judge";
    enter(market, "ruling", transitions);
    return;
  }
  armCommunityVote(market, now, effects, transitions);
}

function cancel(
  market: MarketSnapshot,
  effects: Effect[],
  transitions: MarketStatus[],
) {
  enter(market, "cancelled", transitions);
  effects.push({ type: "refund_all" });
}

function tally(
  market: MarketSnapshot,
  transitions: MarketStatus[],
  effects: Effect[],
) {
  const notYetAvailable = Boolean(
    market.claimFiledAt &&
      market.voteClosesAt &&
      market.voteClosesAt.getTime() < market.resolvesAt.getTime(),
  );
  const result = sentimentResult(market.countedVotes, {
    earlyClaim: notYetAvailable,
  });
  if (result === "not_yet") {
    market.claimFiledAt = null;
    market.rulingMode = null;
    market.voteOpensAt = null;
    market.voteClosesAt = null;
    market.countedVotes = { yes: 0, no: 0, void: 0, notYet: 0 };
    enter(market, "locked", transitions);
    return;
  }
  market.settledOutcome = result;
  enter(market, "settled", transitions);
  effects.push({ type: "payout", outcome: result });
}

function advanceTime(
  market: MarketSnapshot,
  now: Date,
  effects: Effect[],
  transitions: MarketStatus[],
) {
  for (let i = 0; i < 8; i += 1) {
    if (market.status === "settled" || market.status === "cancelled") return;
    const before = fingerprint(market);
    const staking = ["open", "grace"].includes(market.status);

    if (
      (market.status === "open" ||
        market.status === "grace" ||
        market.status === "locked") &&
      bothCancel(market)
    ) {
      cancel(market, effects, transitions);
    } else if (
      staking &&
      !market.hasTaker &&
      ms(now) >= unansweredGraceEndsAt(market).getTime()
    ) {
      cancel(market, effects, transitions);
    } else if (staking && market.hasTaker && ms(now) >= stakingClosesAt(market).getTime()) {
      effects.push({ type: "odds_locked" });
      if (ms(now) >= ms(market.resolvesAt) || market.claimFiledAt) {
        beginDecision(market, now, effects, transitions);
      } else {
        enter(market, "locked", transitions);
      }
    } else if (staking && !market.hasTaker && ms(now) >= ms(market.entryClosesAt)) {
      enter(market, "grace", transitions);
    } else if (market.status === "grace" && market.hasTaker) {
      enter(market, "open", transitions);
    } else if (
      market.status === "locked" &&
      (market.claimFiledAt !== null || ms(now) >= ms(market.resolvesAt))
    ) {
      beginDecision(market, now, effects, transitions);
    } else if (
      market.status === "ruling" &&
      market.rulingMode === "judge" &&
      !acceptedJudgeCanRule(market, now)
    ) {
      armCommunityVote(market, now, effects, transitions);
    } else if (
      market.status === "ruling" &&
      market.rulingMode === "community" &&
      market.voteClosesAt &&
      ms(now) >= ms(market.voteClosesAt)
    ) {
      tally(market, transitions, effects);
    } else if (market.status === "awaiting_result") {
      beginDecision(market, now, effects, transitions);
    }

    if (fingerprint(market) === before) return;
  }
}

function applyEvent(
  market: MarketSnapshot,
  now: Date,
  event: StepEvent,
  effects: Effect[],
  transitions: MarketStatus[],
): boolean {
  if (event.type === "tick") return true;

  if (event.type === "taker_joined") {
    if (market.hasTaker) return true;
    if (market.status !== "open" && market.status !== "grace") return false;
    if (event.at.getTime() >= stakingClosesAt(market).getTime()) return false;
    if (event.at.getTime() >= market.resolvesAt.getTime()) return false;
    market.hasTaker = true;
    market.firstTakerAt = new Date(event.at);
    return true;
  }

  if (event.type === "judge_invited") {
    if (market.status !== "open" && market.status !== "grace") return false;
    if (
      market.judge.status !== "none" &&
      market.judge.status !== "declined" &&
      market.judge.status !== "vetoed"
    ) {
      return false;
    }
    if (event.at.getTime() >= market.entryClosesAt.getTime()) return false;
    market.judge = { status: "invited", invitedAt: new Date(event.at) };
    return true;
  }

  if (event.type === "judge_accepted") {
    if (market.judge.status !== "invited") return false;
    if (now.getTime() >= market.entryClosesAt.getTime()) return false;
    market.judge = { status: "accepted", acceptedAt: new Date(now) };
    return true;
  }

  if (event.type === "judge_declined") {
    if (market.judge.status !== "invited" && market.judge.status !== "accepted") {
      return false;
    }
    market.judge = { status: "declined" };
    return true;
  }

  if (event.type === "judge_vetoed") {
    if (market.vetoesUsed >= JUDGE_VETO_LIMIT) return false;
    if (!market.firstTakerAt) return false;
    const vetoDeadline =
      market.firstTakerAt.getTime() + JUDGE_VETO_WINDOW_HOURS * HOUR_MS;
    if (now.getTime() > vetoDeadline) return false;
    if (market.judge.status !== "invited" && market.judge.status !== "accepted") {
      return false;
    }
    if (
      market.status !== "open" &&
      market.status !== "grace" &&
      market.status !== "locked"
    ) {
      return false;
    }
    market.vetoesUsed += 1;
    market.judge = { status: "vetoed" };
    return true;
  }

  if (event.type === "cancel_signed") {
    if (
      market.status !== "open" &&
      market.status !== "grace" &&
      market.status !== "locked"
    ) {
      return false;
    }
    if (event.by === "proposer") {
      market.proposerCancelSigned = true;
      return true;
    }
    if (!market.hasTaker) return false;
    market.takerCancelSigned = true;
    return true;
  }

  if (event.type === "claim_filed") {
    if (market.status !== "locked" || market.claimFiledAt) return false;
    market.claimFiledAt = new Date(event.at);
    return true;
  }

  if (event.type === "judge_ruled") {
    if (market.status !== "ruling" || market.rulingMode !== "judge") return false;
    if (!acceptedJudgeCanRule(market, now)) return false;
    market.settledOutcome = event.outcome;
    enter(market, "settled", transitions);
    effects.push({ type: "payout", outcome: event.outcome });
    return true;
  }

  if (event.type === "votes_updated") {
    if (market.status !== "ruling" || market.rulingMode !== "community") return false;
    if (!market.voteClosesAt || now.getTime() >= market.voteClosesAt.getTime()) {
      return false;
    }
    market.countedVotes = { ...event.countedVotes };
    return true;
  }

  return false;
}

/** Pure bet transition. Callers persist the result; this function has no I/O. */
export function step(
  market: MarketSnapshot,
  now: Date,
  event: StepEvent,
): StepResult {
  if (market.status === "settled" || market.status === "cancelled") {
    return { market: structuredClone(market), effects: [], transitions: [] };
  }

  const next = structuredClone(market);
  const effects: Effect[] = [];
  const transitions: MarketStatus[] = [];
  const accepted = applyEvent(next, now, event, effects, transitions);
  if (!accepted) {
    return { market: structuredClone(market), effects: [], transitions: [] };
  }
  if (next.status !== "settled" && next.status !== "cancelled") {
    advanceTime(next, now, effects, transitions);
  }
  return { market: next, effects, transitions };
}
