import { MAX_STAKE_NET_WORTH_FRACTION, MIN_STAKE_PTS } from "./rules";

export type StakeDenial =
  | "raises_closed"
  | "joins_closed"
  | "below_minimum"
  | "exceeds_cap"
  | "exceeds_bankroll";

export type StakeDecision =
  | { ok: true; capPts: number }
  | { ok: false; reason: StakeDenial; capPts: number };

/** floor(net worth × 25%). Net worth is an integer number of points. */
export function stakeCapPts(netWorthPts: number): number {
  if (!Number.isInteger(netWorthPts)) {
    throw new Error("Net worth must be an integer number of points");
  }
  if (netWorthPts <= 0) return 0;
  return Math.floor(netWorthPts * MAX_STAKE_NET_WORTH_FRACTION);
}

/**
 * `atRiskPts` includes this bet's open stake. Check order: clock, minimum, cap, bankroll.
 */
export function evaluateStake(input: {
  bankrollPts: number;
  atRiskPts: number;
  existingOnBetPts: number;
  amountPts: number;
  action: "join" | "raise";
  joinsOpen: boolean;
  raisesOpen: boolean;
}): StakeDecision {
  const capPts = stakeCapPts(input.bankrollPts + input.atRiskPts);
  if (input.action === "raise" && !input.raisesOpen) {
    return { ok: false, reason: "raises_closed", capPts };
  }
  if (input.action === "join" && !input.joinsOpen) {
    return { ok: false, reason: "joins_closed", capPts };
  }
  if (!Number.isInteger(input.amountPts) || input.amountPts < MIN_STAKE_PTS) {
    return { ok: false, reason: "below_minimum", capPts };
  }
  if (input.existingOnBetPts + input.amountPts > capPts) {
    return { ok: false, reason: "exceeds_cap", capPts };
  }
  if (input.amountPts > input.bankrollPts) {
    return { ok: false, reason: "exceeds_bankroll", capPts };
  }
  return { ok: true, capPts };
}
