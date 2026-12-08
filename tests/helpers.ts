import type { MarketSnapshot } from "@/domain/step";

export const T0 = new Date("2026-06-01T15:00:00.000Z");

export function hours(count: number): Date {
  return new Date(T0.getTime() + count * 60 * 60 * 1000);
}

export function days(count: number): Date {
  return hours(count * 24);
}

export function market(overrides: Partial<MarketSnapshot> = {}): MarketSnapshot {
  return {
    status: "open",
    entryClosesAt: days(3),
    resolvesAt: days(21),
    proposerSide: "yes",
    hasTaker: false,
    firstTakerAt: null,
    proposerCancelSigned: false,
    takerCancelSigned: false,
    judge: { status: "none" },
    vetoesUsed: 0,
    claimFiledAt: null,
    rulingMode: null,
    voteOpensAt: null,
    voteClosesAt: null,
    countedVotes: { yes: 0, no: 0, void: 0, notYet: 0 },
    settledOutcome: null,
    ...overrides,
  };
}
