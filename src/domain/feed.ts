import type { Side } from "./payout";

export type FeedStaker = { id: string; name: string; side: Side; amount: number };

/** What the browser is allowed to hold. Other people's stakes are already removed. */
export type FeedSnapshotCard = {
  id: string;
  question: string;
  category: string | null;
  status: string;
  proposerName: string;
  yesPool: number;
  noPool: number;
  stakers: FeedStaker[];
  stakerCount: number;
  youStaked: boolean;
  namesPublic: boolean;
  needsJudge: boolean;
  hasTaker: boolean;
  judgeName: string | null;
  closesAt: string;
  createdAt: string;
  yourStake: { side: Side; amount: number } | null;
};

const PERIODS = new Set(["This week", "This month", "Season-long", "Long-term"]);

export function presentFeedCard(input: {
  id: string;
  question: string;
  category: string | null;
  status: string;
  proposerName: string;
  yesPool: number;
  noPool: number;
  stakers: FeedStaker[];
  namesPublic: boolean;
  viewerId: string | null;
  needsJudge: boolean;
  hasTaker: boolean;
  judgeName: string | null;
  closesAt: string;
  createdAt: string;
}): FeedSnapshotCard {
  const visible = input.namesPublic ? input.stakers : input.stakers.filter((staker) => staker.id === input.viewerId);
  const yours = input.viewerId ? input.stakers.filter((staker) => staker.id === input.viewerId) : [];
  const yourAmount = yours.reduce((sum, staker) => sum + staker.amount, 0);
  return {
    id: input.id,
    question: input.question,
    category: input.category,
    status: input.status,
    proposerName: input.proposerName,
    yesPool: input.yesPool,
    noPool: input.noPool,
    stakers: visible.map((staker) => ({ id: staker.id, name: staker.name, side: staker.side, amount: staker.amount })),
    stakerCount: input.stakers.length,
    youStaked: input.viewerId !== null && input.stakers.some((staker) => staker.id === input.viewerId),
    namesPublic: input.namesPublic,
    needsJudge: input.needsJudge,
    hasTaker: input.hasTaker,
    judgeName: input.judgeName,
    closesAt: input.closesAt,
    createdAt: input.createdAt,
    yourStake: yours[0] && yourAmount > 0 ? { side: yours[0].side, amount: yourAmount } : null,
  };
}

export function filterFeed(cards: FeedSnapshotCard[], tab: string, period: string | null): FeedSnapshotCard[] {
  const visible = cards.filter(
    (card) => card.status !== "cancelled" && (!period || !PERIODS.has(period) || card.category === period),
  );
  if (tab === "hot") return [...visible].sort((a, b) => b.yesPool + b.noPool - (a.yesPool + a.noPool));
  if (tab === "new") return [...visible].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (tab === "taker") {
    return visible
      .filter((card) => !card.hasTaker && (card.status === "open" || card.status === "grace"))
      .sort((a, b) => a.closesAt.localeCompare(b.closesAt));
  }
  if (tab === "judge") {
    return visible
      .filter((card) => card.needsJudge && card.status !== "settled")
      .sort((a, b) => a.closesAt.localeCompare(b.closesAt));
  }
  return visible
    .filter((card) => card.status === "open" || card.status === "grace" || card.status === "locked")
    .sort((a, b) => a.closesAt.localeCompare(b.closesAt));
}
