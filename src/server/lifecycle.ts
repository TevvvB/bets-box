import "server-only";
import { eq, inArray } from "drizzle-orm";
import { aggregatePositions, settlePool, type Position, type Side } from "@/domain/payout";
import { countSentimentVotes } from "@/domain/sentiment";
import {
  step,
  type JudgeSnapshot,
  type MarketSnapshot,
  type StepEvent,
  type StepResult,
} from "@/domain/step";
import type { DbTx } from "@/db/client";
import { withTransaction } from "@/db/client";
import {
  ledgerEntries,
  marketEvents,
  markets,
  members,
  notifications,
  seasons,
  stakes,
  users,
  votes,
} from "@/db/schema";

const OPENISH = ["open", "grace", "locked", "awaiting_result", "ruling"] as const;

type StakeRow = {
  userId: string;
  side: Side;
  amount: number;
  createdAt: Date;
  seasonId: string;
};

async function loadSnapshot(tx: DbTx, marketId: string): Promise<{
  row: typeof markets.$inferSelect;
  snapshot: MarketSnapshot;
  stakes: StakeRow[];
} | null> {
  const [row] = await tx.select().from(markets).where(eq(markets.id, marketId)).limit(1);
  if (!row) return null;
  const stakeRows = await tx
    .select({
      userId: stakes.userId,
      side: stakes.side,
      amount: stakes.amount,
      createdAt: stakes.createdAt,
      seasonId: stakes.seasonId,
    })
    .from(stakes)
    .where(eq(stakes.marketId, marketId));
  const typedStakes: StakeRow[] = stakeRows.map((stake) => ({
    ...stake,
    side: stake.side as Side,
  }));
  const opposite = typedStakes
    .filter((stake) => stake.side !== row.proposerSide)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.userId.localeCompare(b.userId));
  const events = await tx
    .select({ type: marketEvents.type, payload: marketEvents.payload, createdAt: marketEvents.createdAt })
    .from(marketEvents)
    .where(eq(marketEvents.marketId, marketId));
  const voteRows = await tx
    .select({ userId: votes.userId, choice: votes.choice, at: votes.createdAt })
    .from(votes)
    .where(eq(votes.marketId, marketId));
  const proposerCancelSigned = events.some(
    (event) => event.type === "cancel_signed" && event.payload?.by === "proposer",
  );
  const takerCancelSigned = events.some(
    (event) => event.type === "cancel_signed" && event.payload?.by === "taker",
  );
  const invited = events.find((event) => event.type === "judge_invited");
  const accepted = events.find((event) => event.type === "judge_accepted");
  let judge: JudgeSnapshot = { status: "none" };
  if (row.judgeStatus === "invited") {
    judge = { status: "invited", invitedAt: invited?.createdAt ?? row.createdAt };
  } else if (row.judgeStatus === "accepted") {
    judge = { status: "accepted", acceptedAt: accepted?.createdAt ?? row.createdAt };
  } else if (row.judgeStatus === "declined" || row.judgeStatus === "vetoed") {
    judge = { status: row.judgeStatus };
  }
  const countedVotes = countSentimentVotes(
    voteRows.map((vote) => ({
      userId: vote.userId,
      choice: vote.choice as "yes" | "no" | "void" | "not_yet",
      at: vote.at,
    })),
    new Set(typedStakes.map((stake) => stake.userId)),
  );
  const snapshot: MarketSnapshot = {
    status: row.status,
    entryClosesAt: row.entryClosesAt,
    resolvesAt: row.resolvesAt,
    proposerSide: row.proposerSide as Side,
    hasTaker: opposite.length > 0,
    firstTakerAt: opposite[0]?.createdAt ?? null,
    proposerCancelSigned,
    takerCancelSigned,
    judge,
    vetoesUsed: row.vetoesUsed,
    claimFiledAt: row.claimOpenAt,
    rulingMode: row.rulingMode,
    voteOpensAt: row.voteOpensAt,
    voteClosesAt: row.voteClosesAt,
    countedVotes,
    settledOutcome: row.settledOutcome,
  };
  return { row, snapshot, stakes: typedStakes };
}

async function seasonFor(tx: DbTx, instant: Date, fallback: string): Promise<string> {
  const rows = await tx.select().from(seasons);
  const match = rows.find(
    (season) => instant.getTime() >= season.startsAt.getTime() && instant.getTime() < season.endsAt.getTime(),
  );
  return match?.id ?? fallback;
}

async function credit(
  tx: DbTx,
  input: {
    userId: string;
    seasonId: string;
    marketId: string;
    amount: number;
    kind: "refund" | "payout";
    key: string;
    at: Date;
  },
) {
  if (input.amount === 0) return;
  await tx
    .insert(ledgerEntries)
    .values({
      userId: input.userId,
      seasonId: input.seasonId,
      marketId: input.marketId,
      amount: input.amount,
      kind: input.kind,
      idempotencyKey: input.key,
      occurredAt: input.at,
    })
    .onConflictDoNothing({ target: ledgerEntries.idempotencyKey });
}

async function notify(
  tx: DbTx,
  userIds: string[],
  marketId: string,
  kind: string,
  payload: Record<string, unknown>,
) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  await tx.insert(notifications).values(
    unique.map((userId) => ({ userId, marketId, kind, payload })),
  );
}

async function persist(
  tx: DbTx,
  loaded: NonNullable<Awaited<ReturnType<typeof loadSnapshot>>>,
  result: StepResult,
  actorId: string | null,
  now: Date,
  judgeUserId?: string,
) {
  const next = result.market;
  await tx
    .update(markets)
    .set({
      status: next.status,
      judgeStatus: next.judge.status,
      ...(judgeUserId ? { judgeUserId } : {}),
      rulingMode: next.rulingMode,
      voteOpensAt: next.voteOpensAt,
      voteClosesAt: next.voteClosesAt,
      claimOpenAt: next.claimFiledAt,
      settledOutcome: next.settledOutcome,
      vetoesUsed: next.vetoesUsed,
    })
    .where(eq(markets.id, loaded.row.id));

  if (next.proposerCancelSigned && !loaded.snapshot.proposerCancelSigned) {
    await tx.insert(marketEvents).values({
      marketId: loaded.row.id,
      actorId,
      type: "cancel_signed",
      payload: { by: "proposer" },
    });
  }
  if (next.takerCancelSigned && !loaded.snapshot.takerCancelSigned) {
    await tx.insert(marketEvents).values({
      marketId: loaded.row.id,
      actorId,
      type: "cancel_signed",
      payload: { by: "taker" },
    });
  }
  for (const status of result.transitions) {
    await tx.insert(marketEvents).values({
      marketId: loaded.row.id,
      actorId,
      type: status,
      payload: { from: loaded.snapshot.status },
    });
  }
  for (const effect of result.effects) {
    await tx.insert(marketEvents).values({
      marketId: loaded.row.id,
      actorId,
      type: effect.type,
      payload: effect.type === "payout" ? { outcome: effect.outcome } : effect.type === "vote_opened" ? { closesAt: effect.closesAt.toISOString() } : {},
    });
  }

  const paySeason = await seasonFor(tx, loaded.row.resolvesAt, loaded.row.seasonId);
  const positions: Position[] = aggregatePositions(
    loaded.stakes.map((stake) => ({
      userId: stake.userId,
      side: stake.side,
      amount: stake.amount,
      firstStakedAt: stake.createdAt,
    })),
  );
  for (const effect of result.effects) {
    if (effect.type === "refund_all") {
      for (const position of positions) {
        await credit(tx, {
          userId: position.userId,
          seasonId: paySeason,
          marketId: loaded.row.id,
          amount: position.amount,
          kind: "refund",
          key: `refund:${loaded.row.id}:${position.userId}`,
          at: now,
        });
      }
      await notify(tx, positions.map((position) => position.userId), loaded.row.id, "settled", {
        question: loaded.row.question,
        outcome: "cancelled",
      });
    }
    if (effect.type === "payout") {
      const lines = settlePool(positions, effect.outcome);
      for (const line of lines) {
        await credit(tx, {
          userId: line.userId,
          seasonId: paySeason,
          marketId: loaded.row.id,
          amount: line.amount,
          kind: line.kind,
          key: `${line.kind}:${loaded.row.id}:${line.userId}:${effect.outcome}`,
          at: now,
        });
      }
      await notify(tx, positions.map((position) => position.userId), loaded.row.id, "settled", {
        question: loaded.row.question,
        outcome: effect.outcome,
      });
    }
  }
}

export async function applyEvent(
  marketId: string,
  event: StepEvent,
  options: { actorId?: string | null; judgeUserId?: string; now?: Date; tx?: DbTx } = {},
): Promise<StepResult | null> {
  const now = options.now ?? new Date(Date.parse(new Date().toISOString()));
  const run = async (tx: DbTx) => {
    const loaded = await loadSnapshot(tx, marketId);
    if (!loaded) return null;
    const result = step(loaded.snapshot, now, event);
    const changed =
      result.transitions.length > 0 ||
      result.effects.length > 0 ||
      result.market.status !== loaded.snapshot.status ||
      result.market.judge.status !== loaded.snapshot.judge.status ||
      result.market.rulingMode !== loaded.snapshot.rulingMode ||
      result.market.claimFiledAt?.getTime() !== loaded.snapshot.claimFiledAt?.getTime() ||
      result.market.vetoesUsed !== loaded.snapshot.vetoesUsed ||
      result.market.proposerCancelSigned !== loaded.snapshot.proposerCancelSigned ||
      result.market.takerCancelSigned !== loaded.snapshot.takerCancelSigned;
    if (changed) {
      await persist(tx, loaded, result, options.actorId ?? null, now, options.judgeUserId);
    }
    return result;
  };
  if (options.tx) return run(options.tx);
  return withTransaction(run);
}

export async function advanceMarket(marketId: string, now: Date, tx?: DbTx) {
  return applyEvent(marketId, { type: "tick" }, { now, tx, actorId: null });
}

export async function advanceDueMarkets(now: Date) {
  const { getDb } = await import("@/db/client");
  const db = getDb();
  const due = await db
    .select({ id: markets.id })
    .from(markets)
    .where(inArray(markets.status, [...OPENISH]));
  for (const market of due) {
    await advanceMarket(market.id, now);
  }
  return due.length;
}

export async function listMemberOptions() {
  const { getDb } = await import("@/db/client");
  const db = getDb();
  return db
    .select({ id: users.id, email: users.email, displayName: users.displayName, role: members.role })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId));
}

export async function countUnread(userId: string) {
  const { getDb } = await import("@/db/client");
  const rows = await getDb()
    .select({ readAt: notifications.readAt })
    .from(notifications)
    .where(eq(notifications.userId, userId));
  return rows.filter((row) => row.readAt === null).length;
}
