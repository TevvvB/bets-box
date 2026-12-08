import type { Outcome, Side } from "./payout";

export const REACTION_EMOJIS = ["👍", "🔥", "😬"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export type UserBetResult = {
  marketId: string;
  question: string;
  outcome: Outcome;
  side: Side | null;
  stake: number;
  payout: number;
};

export type CallRecord = {
  marketId: string;
  question: string;
  profit: number;
};

/** Profit on a settled bet: payout credit minus the stake that already left the bankroll. */
export function betProfit(result: UserBetResult): number {
  if (!result.side || result.stake <= 0) return 0;
  if (result.outcome === "void") return result.payout - result.stake;
  if (result.side === result.outcome) return result.payout - result.stake;
  return -result.stake;
}

export function recordLine(results: UserBetResult[]): { wins: number; losses: number; voids: number } {
  const record = { wins: 0, losses: 0, voids: 0 };
  for (const result of results) {
    if (!result.side || result.stake <= 0) continue;
    if (result.outcome === "void") record.voids += 1;
    else if (result.side === result.outcome) record.wins += 1;
    else record.losses += 1;
  }
  return record;
}

/** Largest profit on a winning Yes/No bet. */
export function bestCall(results: UserBetResult[]): CallRecord | null {
  let best: CallRecord | null = null;
  for (const result of results) {
    if (!result.side || result.outcome === "void" || result.side !== result.outcome) continue;
    const profit = betProfit(result);
    if (!best || profit > best.profit) {
      best = { marketId: result.marketId, question: result.question, profit };
    }
  }
  return best;
}

/** Largest stake lost on a Yes/No bet the user got wrong. */
export function worstBeat(results: UserBetResult[]): CallRecord | null {
  let worst: CallRecord | null = null;
  for (const result of results) {
    if (!result.side || result.outcome === "void" || result.side === result.outcome) continue;
    const lost = result.stake;
    if (!worst || lost > worst.profit) {
      worst = { marketId: result.marketId, question: result.question, profit: lost };
    }
  }
  return worst;
}

export type HeadToHead = {
  otherUserId: string;
  wins: number;
  losses: number;
  net: number;
};

/**
 * Opposite-side settled Yes/No bets only.
 * Net is this user's profit across those bets (payout − stake, or −stake).
 */
export function headToHead(
  mine: UserBetResult[],
  others: { userId: string; marketId: string; side: Side; stake: number }[],
): HeadToHead[] {
  const byMarket = new Map(mine.filter((row) => row.side && row.outcome !== "void").map((row) => [row.marketId, row]));
  const totals = new Map<string, HeadToHead>();
  for (const other of others) {
    const row = byMarket.get(other.marketId);
    if (!row?.side || row.side === other.side) continue;
    const entry = totals.get(other.userId) ?? { otherUserId: other.userId, wins: 0, losses: 0, net: 0 };
    const profit = betProfit(row);
    if (row.side === row.outcome) entry.wins += 1;
    else entry.losses += 1;
    entry.net += profit;
    totals.set(other.userId, entry);
  }
  return [...totals.values()].sort((a, b) => b.net - a.net || a.otherUserId.localeCompare(b.otherUserId));
}
