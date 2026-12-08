export type Side = "yes" | "no";
export type Outcome = "yes" | "no" | "void";

export type Position = {
  userId: string;
  side: Side;
  amount: number;
  firstStakedAt: Date;
};

export type PayoutLine = {
  userId: string;
  amount: number;
  kind: "payout" | "refund";
};

function assertPoints(amount: number, label: string) {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new Error(`${label} must be a non-negative integer`);
  }
}

/** Sum stake rows on the same side. A user cannot hold both sides. */
export function aggregatePositions(positions: Position[]): Position[] {
  const byUser = new Map<string, Position>();
  for (const position of positions) {
    assertPoints(position.amount, "Stake");
    const existing = byUser.get(position.userId);
    if (!existing) {
      byUser.set(position.userId, {
        ...position,
        firstStakedAt: new Date(position.firstStakedAt),
      });
      continue;
    }
    if (existing.side !== position.side) {
      throw new Error(`User ${position.userId} has stakes on both sides`);
    }
    existing.amount += position.amount;
    if (position.firstStakedAt.getTime() < existing.firstStakedAt.getTime()) {
      existing.firstStakedAt = new Date(position.firstStakedAt);
    }
  }
  return [...byUser.values()];
}

function refunds(positions: Position[]): PayoutLine[] {
  return positions
    .filter((position) => position.amount > 0)
    .map((position) => ({
      userId: position.userId,
      amount: position.amount,
      kind: "refund" as const,
    }))
    .sort((a, b) => a.userId.localeCompare(b.userId));
}

/**
 * Winners split the whole pool in proportion to stake.
 * Rounding leftovers go to the largest winning stake, then the earliest, then user id.
 */
export function settlePool(positions: Position[], outcome: Outcome): PayoutLine[] {
  const aggregated = aggregatePositions(positions);
  if (outcome === "void" || aggregated.length === 0) return refunds(aggregated);

  const pool = aggregated.reduce((sum, position) => sum + position.amount, 0);
  const winners = aggregated.filter((position) => position.side === outcome && position.amount > 0);
  const winningTotal = winners.reduce((sum, position) => sum + position.amount, 0);
  if (winningTotal === 0) return refunds(aggregated);

  const lines = winners.map((winner) => ({
    userId: winner.userId,
    amount: Math.floor((pool * winner.amount) / winningTotal),
    stake: winner.amount,
    firstStakedAt: winner.firstStakedAt,
  }));
  const leftover = pool - lines.reduce((sum, line) => sum + line.amount, 0);
  if (leftover > 0) {
    const [recipient] = [...lines].sort((a, b) => {
      if (b.stake !== a.stake) return b.stake - a.stake;
      const time = a.firstStakedAt.getTime() - b.firstStakedAt.getTime();
      if (time !== 0) return time;
      return a.userId.localeCompare(b.userId);
    });
    recipient.amount += leftover;
  }

  return lines
    .map(({ userId, amount }) => ({ userId, amount, kind: "payout" as const }))
    .sort((a, b) => a.userId.localeCompare(b.userId));
}
