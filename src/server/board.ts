import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Outcome, Side } from "@/domain/payout";
import { type TimePeriod } from "@/domain/period";
import { redactAuditActor, stakesArePublic, visibleStake } from "@/domain/privacy";
import { countSentimentVotes } from "@/domain/sentiment";
import { oneRowPerId } from "@/domain/rows";
import { bestCall, headToHead, recordLine, worstBeat, type UserBetResult } from "@/domain/profile-stats";
import type { MarketStatus } from "@/domain/step";
import { stakingClosesAt } from "@/domain/step";
import type { FeedCard as FeedCardView } from "@/components/feed-card";
import { getDb } from "@/db/client";
import {
  comments,
  judgeVolunteers,
  ledgerEntries,
  marketEvents,
  markets,
  members,
  notifications,
  rulings,
  seasons,
  stakes,
  users,
  votes,
} from "@/db/schema";
import { advanceDueMarkets } from "@/server/lifecycle";

export type FeedCard = FeedCardView & {
  status: MarketStatus;
  entryClosesAt: string;
  resolvesAt: string;
  createdAt: string;
  hasTaker: boolean;
  closesAt: string;
};

function nameOf(displayName: string | null, email: string) {
  return displayName || email.split("@")[0] || "Friend";
}

async function databaseReady() {
  const { connection } = await import("next/server");
  await connection();
  return Boolean(process.env.DATABASE_URL);
}

export async function loadFeed(tab: string, viewerId: string | null = null, period: string | null = null): Promise<FeedCard[]> {
  if (!(await databaseReady())) return [];
  try {
  await advanceDueMarkets(new Date());
  const db = getDb();
  const rows = await db
    .select({
      id: markets.id,
      question: markets.question,
      category: markets.category,
      status: markets.status,
      proposerSide: markets.proposerSide,
      entryClosesAt: markets.entryClosesAt,
      resolvesAt: markets.resolvesAt,
      createdAt: markets.createdAt,
      needsJudge: markets.needsJudge,
      judgeStatus: markets.judgeStatus,
      settledOutcome: markets.settledOutcome,
      proposerName: users.displayName,
      proposerEmail: users.email,
      judgeName: users.displayName,
    })
    .from(markets)
    .innerJoin(users, eq(users.id, markets.proposerId));
  const judgeRows = await db
    .select({ id: markets.id, name: users.displayName, email: users.email, status: markets.judgeStatus })
    .from(markets)
    .innerJoin(users, eq(users.id, markets.judgeUserId));
  const judgeById = new Map(judgeRows.map((row) => [row.id, row]));
  const stakeRows = await db
    .select({
      marketId: stakes.marketId,
      userId: stakes.userId,
      side: stakes.side,
      amount: stakes.amount,
      name: users.displayName,
      email: users.email,
      createdAt: stakes.createdAt,
    })
    .from(stakes)
    .innerJoin(users, eq(users.id, stakes.userId));

  const cards: FeedCard[] = oneRowPerId(rows).map((row) => {
    const mine = stakeRows.filter((stake) => stake.marketId === row.id);
    const byUser = new Map<string, { id: string; name: string; side: Side; amount: number; at: Date }>();
    for (const stake of mine) {
      const current = byUser.get(stake.userId);
      if (!current) {
        byUser.set(stake.userId, {
          id: stake.userId,
          name: nameOf(stake.name, stake.email),
          side: stake.side as Side,
          amount: stake.amount,
          at: stake.createdAt,
        });
      } else {
        current.amount += stake.amount;
      }
    }
    const stakers = [...byUser.values()];
    const yesPool = stakers.filter((staker) => staker.side === "yes").reduce((sum, staker) => sum + staker.amount, 0);
    const noPool = stakers.filter((staker) => staker.side === "no").reduce((sum, staker) => sum + staker.amount, 0);
    const opposite = mine
      .filter((stake) => stake.side !== row.proposerSide)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const closes = stakingClosesAt({
      entryClosesAt: row.entryClosesAt,
      resolvesAt: row.resolvesAt,
      firstTakerAt: opposite[0]?.createdAt ?? null,
    });
    const judge = judgeById.get(row.id);
    const revealed = stakesArePublic(row.status, row.settledOutcome);
    const named = stakers.filter((staker) => revealed || staker.id === viewerId);
    return {
      id: row.id,
      question: row.question,
      category: row.category,
      status: row.status,
      proposerName: nameOf(row.proposerName, row.proposerEmail),
      entryClosesAt: row.entryClosesAt.toISOString(),
      resolvesAt: row.resolvesAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      yesPool,
      noPool,
      stakers: named.map(({ id, name, side, amount }) => ({ id, name, side, amount })),
      stakerCount: stakers.length,
      youStaked: viewerId !== null && stakers.some((staker) => staker.id === viewerId),
      namesPublic: revealed,
      needsJudge: row.needsJudge && row.judgeStatus !== "accepted",
      hasTaker: opposite.length > 0,
      judgeName: judge && judge.status === "accepted" ? nameOf(judge.name, judge.email) : null,
      closesAt: closes.toISOString(),
    };
  });

  const periods = new Set<TimePeriod>(["This week", "This month", "Season-long", "Long-term"]);
  const visible = cards.filter((card) => card.status !== "cancelled" && (!period || !periods.has(period as TimePeriod) || card.category === period));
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
  } catch {
    return [];
  }
}

export async function loadBet(id: string, viewerId: string | null = null) {
  if (!(await databaseReady())) return null;
  try {
  await advanceDueMarkets(new Date());
  const db = getDb();
  const [market] = await db.select().from(markets).where(eq(markets.id, id)).limit(1);
  if (!market) return null;
  const stakeRows = await db
    .select({
      userId: stakes.userId,
      side: stakes.side,
      amount: stakes.amount,
      createdAt: stakes.createdAt,
      name: users.displayName,
      email: users.email,
    })
    .from(stakes)
    .innerJoin(users, eq(users.id, stakes.userId))
    .where(eq(stakes.marketId, id))
    .orderBy(asc(stakes.createdAt));
  const [proposer] = await db.select().from(users).where(eq(users.id, market.proposerId)).limit(1);
  const judge = market.judgeUserId
    ? (await db.select().from(users).where(eq(users.id, market.judgeUserId)).limit(1))[0]
    : null;
  const eventRows = await db
    .select({
      id: marketEvents.id,
      type: marketEvents.type,
      payload: marketEvents.payload,
      createdAt: marketEvents.createdAt,
      actorId: marketEvents.actorId,
      name: users.displayName,
      email: users.email,
    })
    .from(marketEvents)
    .leftJoin(users, eq(users.id, marketEvents.actorId))
    .where(eq(marketEvents.marketId, id))
    .orderBy(asc(marketEvents.createdAt));
  const commentRows = await db
    .select({
      id: comments.id,
      body: comments.body,
      createdAt: comments.createdAt,
      name: users.displayName,
      email: users.email,
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.userId))
    .where(eq(comments.marketId, id))
    .orderBy(asc(comments.createdAt));
  const voteRows = await db.select().from(votes).where(eq(votes.marketId, id));
  const rulingRows = await db.select().from(rulings).where(eq(rulings.marketId, id));
  const volunteers = await db
    .select({ id: users.id, name: users.displayName, email: users.email })
    .from(judgeVolunteers)
    .innerJoin(users, eq(users.id, judgeVolunteers.userId))
    .where(eq(judgeVolunteers.marketId, id));
  const payouts = await db
    .select({
      userId: ledgerEntries.userId,
      amount: ledgerEntries.amount,
      kind: ledgerEntries.kind,
      name: users.displayName,
      email: users.email,
    })
    .from(ledgerEntries)
    .innerJoin(users, eq(users.id, ledgerEntries.userId))
    .where(eq(ledgerEntries.marketId, id));
  const people = await db
    .select({ id: users.id, name: users.displayName, email: users.email })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .orderBy(asc(users.displayName));

  const grouped = new Map<string, { userId: string; name: string; side: Side; amount: number; firstAt: string }>();
  for (const stake of stakeRows) {
    const current = grouped.get(stake.userId);
    if (!current) {
      grouped.set(stake.userId, {
        userId: stake.userId,
        name: nameOf(stake.name, stake.email),
        side: stake.side as Side,
        amount: stake.amount,
        firstAt: stake.createdAt.toISOString(),
      });
    } else current.amount += stake.amount;
  }
  const positions = [...grouped.values()];
  const revealed = stakesArePublic(market.status, market.settledOutcome);
  const viewerIsTaker =
    positions
      .filter((position) => position.side !== market.proposerSide)
      .sort((a, b) => a.firstAt.localeCompare(b.firstAt))[0]?.userId === viewerId;
  let yesRunning = 0;
  let noRunning = 0;
  const odds = stakeRows.map((stake) => {
    if (stake.side === "yes") yesRunning += stake.amount;
    else noRunning += stake.amount;
    const total = yesRunning + noRunning;
    const self = viewerId !== null && stake.userId === viewerId;
    return {
      at: stake.createdAt.toISOString(),
      yesShare: total ? yesRunning / total : 0.5,
      name: revealed || self ? nameOf(stake.name, stake.email) : "Pool",
    };
  });
  const reactions = new Map<string, string>();
  for (const event of eventRows) {
    if (event.type === "reacted" && event.actorId && typeof event.payload?.emoji === "string") {
      reactions.set(event.actorId, event.payload.emoji);
    }
  }
  const reactionCounts: Record<string, number> = {};
  for (const emoji of reactions.values()) reactionCounts[emoji] = (reactionCounts[emoji] ?? 0) + 1;

  return {
    market: {
      ...market,
      proposerSide: market.proposerSide as Side,
      status: market.status as MarketStatus,
      settledOutcome: market.settledOutcome as Outcome | null,
      proposerName: proposer ? nameOf(proposer.displayName, proposer.email) : "Friend",
      judgeName: judge ? nameOf(judge.displayName, judge.email) : null,
    },
    sentiment: countSentimentVotes(
      voteRows.map((vote) => ({
        userId: vote.userId,
        choice: vote.choice as "yes" | "no" | "void" | "not_yet",
        at: vote.createdAt,
      })),
      new Set(positions.map((position) => position.userId)),
    ),
    yesPool: positions.filter((position) => position.side === "yes").reduce((sum, position) => sum + position.amount, 0),
    noPool: positions.filter((position) => position.side === "no").reduce((sum, position) => sum + position.amount, 0),
    stakerCount: positions.length,
    positions: positions.map((position) => {
      const visible = visibleStake(position, viewerId, revealed);
      return { ...position, ...visible, firstAt: revealed || visible.self ? position.firstAt : "" };
    }),
    revealed,
    viewerIsTaker,
    odds,
    events: eventRows.map((event) => {
      const actor = event.email ? nameOf(event.name, event.email) : "The clock";
      const redacted = redactAuditActor(
        { type: event.type, actorId: event.actorId, actor, payload: event.payload ?? {} },
        viewerId,
        revealed,
      );
      return {
        id: event.id,
        type: event.type,
        at: event.createdAt.toISOString(),
        actor: redacted.actor,
        payload: redacted.payload,
      };
    }),
    comments: commentRows.map((comment) => ({
      id: comment.id,
      body: comment.body,
      at: comment.createdAt.toISOString(),
      name: nameOf(comment.name, comment.email),
    })),
    voteRows: voteRows.map((vote) => ({
      choice: vote.choice,
      at: vote.createdAt.toISOString(),
    })),
    ruling: rulingRows[0]
      ? { outcome: rulingRows[0].outcome, explanation: rulingRows[0].explanation }
      : null,
    volunteers: volunteers.map((person) => ({ id: person.id, name: nameOf(person.name, person.email) })),
    payouts: payouts
      .filter((row) => row.kind === "payout" || row.kind === "refund")
      .filter((row) => revealed || row.userId === viewerId)
      .map((row) => ({
        name: nameOf(row.name, row.email),
        amount: row.amount,
        kind: row.kind,
      })),
    people: people.map((person) => ({ id: person.id, name: nameOf(person.name, person.email) })),
    positionsList: positions,
    reactionCounts,
  };
  } catch {
    return null;
  }
}

export async function loadSeasonChoices() {
  if (!(await databaseReady())) return [];
  try {
    const rows = await getDb().select().from(seasons).orderBy(desc(seasons.startsAt));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function loadSeasonBoard(seasonId?: string | null) {
  if (!(await databaseReady())) return null;
  try {
  await advanceDueMarkets(new Date());
  const db = getDb();
  const now = new Date();
  const seasonRows = await db.select().from(seasons).orderBy(desc(seasons.startsAt));
  const selected = seasonId ? seasonRows.find((row) => row.id === seasonId) ?? null : null;
  const memberRows = oneRowPerId(
    await db
      .select({ id: users.id, name: users.displayName, email: users.email, joinedAt: members.joinedAt })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId)),
  );
  const ledgerAll = await db.select().from(ledgerEntries).orderBy(asc(ledgerEntries.occurredAt));
  const ledger = selected
    ? ledgerAll.filter((entry) => entry.occurredAt >= selected.startsAt && entry.occurredAt < selected.endsAt)
    : ledgerAll;
  const stakeRows = await db
    .select({ userId: stakes.userId, marketId: stakes.marketId, amount: stakes.amount, side: stakes.side })
    .from(stakes)
    .innerJoin(markets, eq(markets.id, stakes.marketId));
  const marketRowsAll = await db.select().from(markets);
  const marketRows = selected ? marketRowsAll.filter((market) => market.seasonId === selected.id) : marketRowsAll;
  const earliest = Math.min(
    now.getTime(),
    ...memberRows.map((member) => member.joinedAt.getTime()),
    ...ledgerAll.map((entry) => entry.occurredAt.getTime()),
  );
  const origin = selected?.startsAt ?? new Date(earliest);
  const horizon = selected?.endsAt ?? now;
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const span = Math.max(horizon.getTime() - origin.getTime(), 0);
  const weekCount = Math.min(16, Math.max(1, Math.ceil(span / weekMs)));
  const weekEnds = Array.from({ length: weekCount }, (_, index) => new Date(origin.getTime() + (index + 1) * weekMs));
  const marks = [origin, ...weekEnds];
  const weekLabels = ["Start", ...weekEnds.map((_, index) => `W${index + 1}`)];
  const series = memberRows.map((member) => ({
    id: member.id,
    name: nameOf(member.name, member.email),
    points: marks.map((mark, index) => {
      const opens = index === 0 ? origin.getTime() : marks[index - 1].getTime();
      if (index > 0 && now.getTime() < opens) return null;
      const cutoff = Math.min(mark.getTime(), now.getTime());
      return ledger
        .filter((entry) => entry.userId === member.id && entry.occurredAt.getTime() <= cutoff)
        .reduce((sum, entry) => sum + entry.amount, 0);
    }),
  }));
  const bankrollOf = (userId: string) =>
    ledger.filter((entry) => entry.userId === userId && entry.occurredAt <= now).reduce((sum, entry) => sum + entry.amount, 0);
  const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const atRiskOf = (userId: string) => {
    const openIds = new Set(
      marketRows
        .filter((market) => ["open", "grace", "locked", "awaiting_result", "ruling"].includes(market.status))
        .map((market) => market.id),
    );
    return stakeRows
      .filter((stake) => stake.userId === userId && openIds.has(stake.marketId))
      .reduce((sum, stake) => sum + stake.amount, 0);
  };
  const standings = memberRows
    .map((member) => {
      const bankroll = bankrollOf(member.id);
      const atRisk = atRiskOf(member.id);
      const thisWeek = ledger
        .filter((entry) => entry.userId === member.id && entry.occurredAt >= weekStart && entry.occurredAt <= now)
        .reduce((sum, entry) => sum + entry.amount, 0);
      const mine = resultsFor(member.id, marketRows, stakeRows, ledgerAll);
      const record = recordLine(mine);
      return {
        id: member.id,
        name: nameOf(member.name, member.email),
        bankroll,
        atRisk,
        net: bankroll + atRisk,
        thisWeek,
        record: `${record.wins}-${record.losses}-${record.voids}`,
      };
    })
    .sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));
  const taken = marketRows.filter((market) => {
    const sides = new Set(stakeRows.filter((stake) => stake.marketId === market.id).map((stake) => stake.side));
    return sides.size > 1;
  }).length;
  const settled = marketRows.filter((market) => market.status === "settled");
  const disputed = marketRows.filter((market) => market.claimOpenAt || market.rulingMode === "community").length;
  const createdThisWeek = marketRows.filter((market) => market.createdAt >= weekStart).length;
  const active = new Set(
    stakeRows
      .filter((stake) => {
        const market = marketRows.find((row) => row.id === stake.marketId);
        return market && market.createdAt >= weekStart;
      })
      .map((stake) => stake.userId),
  ).size;
  return {
    seasons: seasonRows.map((season) => ({ id: season.id, name: season.name })),
    selectedId: selected?.id ?? null,
    title: selected?.name ?? "All-time",
    series,
    weeks: weekLabels,
    standings,
    metrics: {
      betsThisWeek: createdThisWeek,
      percentTaken: marketRows.length ? Math.round((taken / marketRows.length) * 100) : 0,
      percentDisputed: marketRows.length ? Math.round((disputed / marketRows.length) * 100) : 0,
      weeklyActive: active,
      settled: settled.length,
    },
    forfeit: selected?.forfeit ?? null,
    ended: Boolean(selected && selected.endsAt.getTime() <= now.getTime()),
  };
  } catch {
    return null;
  }
}

function resultsFor(
  userId: string,
  marketRows: (typeof markets.$inferSelect)[],
  stakeRows: { userId: string; marketId: string; amount: number; side: string }[],
  ledger: (typeof ledgerEntries.$inferSelect)[],
): UserBetResult[] {
  return marketRows
    .filter((market) => market.status === "settled" && market.settledOutcome)
    .map((market) => {
      const mine = stakeRows.filter((stake) => stake.marketId === market.id && stake.userId === userId);
      const stake = mine.reduce((sum, row) => sum + row.amount, 0);
      const payout = ledger
        .filter(
          (entry) =>
            entry.marketId === market.id &&
            entry.userId === userId &&
            (entry.kind === "payout" || entry.kind === "refund"),
        )
        .reduce((sum, entry) => sum + entry.amount, 0);
      return {
        marketId: market.id,
        question: market.question,
        outcome: market.settledOutcome as Outcome,
        side: (mine[0]?.side as Side | undefined) ?? null,
        stake,
        payout,
      };
    })
    .filter((row) => row.stake > 0);
}

export async function loadProfile(userId: string) {
  const board = await loadSeasonBoard();
  const db = getDb();
  const [person] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!person || !board) return null;
  const marketRows = await db.select().from(markets);
  const stakeRows = await db.select({
    userId: stakes.userId,
    marketId: stakes.marketId,
    amount: stakes.amount,
    side: stakes.side,
  }).from(stakes);
  const ledger = await db.select().from(ledgerEntries);
  const mine = resultsFor(userId, marketRows, stakeRows, ledger);
  const revealedMarkets = new Set(
    marketRows.filter((market) => stakesArePublic(market.status, market.settledOutcome)).map((market) => market.id),
  );
  const others = stakeRows
    .filter((stake) => stake.userId !== userId && revealedMarkets.has(stake.marketId))
    .map((stake) => ({
      userId: stake.userId,
      marketId: stake.marketId,
      side: stake.side as Side,
      stake: stake.amount,
    }));
  const names = await db.select({ id: users.id, name: users.displayName, email: users.email }).from(users);
  const nameById = new Map(names.map((row) => [row.id, nameOf(row.name, row.email)]));
  const rulingRows = await db.select().from(rulings).where(eq(rulings.judgeId, userId));
  const overturned = rulingRows.filter((ruling) => {
    const market = marketRows.find((row) => row.id === ruling.marketId);
    return market?.settledOutcome && market.settledOutcome !== ruling.outcome;
  }).length;
  return {
    name: nameOf(person.displayName, person.email),
    record: recordLine(mine),
    best: bestCall(mine),
    worst: worstBeat(mine),
    judge: { made: rulingRows.length, overturned },
    headToHead: headToHead(mine, others).map((row) => ({ ...row, name: nameById.get(row.otherUserId) ?? "Friend" })),
    settled: mine,
    spark: board.series.find((series) => series.id === userId)?.points ?? [],
  };
}

export async function loadArchive(seasonId?: string | null) {
  if (!(await databaseReady())) return { rows: [], seasons: [] as { id: string; name: string }[] };
  try {
  await advanceDueMarkets(new Date());
  const db = getDb();
  const seasonRows = await db.select({ id: seasons.id, name: seasons.name }).from(seasons).orderBy(desc(seasons.startsAt));
  const settledRows = await db.select().from(markets).where(eq(markets.status, "settled")).orderBy(desc(markets.resolvesAt));
  const rows = seasonId ? settledRows.filter((market) => market.seasonId === seasonId) : settledRows;
  const ledger = await db.select().from(ledgerEntries);
  const stakeRows = await db.select().from(stakes);
  return {
    seasons: seasonRows,
    rows: rows.map((market) => ({
      id: market.id,
      question: market.question,
      outcome: market.settledOutcome,
      resolvesAt: market.resolvesAt.toISOString(),
      lines: ledger
        .filter((entry) => entry.marketId === market.id && (entry.kind === "payout" || entry.kind === "refund"))
        .map((entry) => ({
          userId: entry.userId,
          amount: entry.amount,
          kind: entry.kind,
          stake: stakeRows
            .filter((stake) => stake.marketId === market.id && stake.userId === entry.userId)
            .reduce((sum, stake) => sum + stake.amount, 0),
        })),
    })),
  };
  } catch {
    return { rows: [], seasons: [] };
  }
}

export async function hasUnreadNotifications(userId: string): Promise<boolean> {
  if (!(await databaseReady())) return false;
  try {
    const db = getDb();
    const [row] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), sql`${notifications.readAt} is null`))
      .limit(1);
    return Boolean(row);
  } catch {
    return false;
  }
}

export async function loadNotifications(userId: string) {
  if (!(await databaseReady())) return [];
  const db = getDb();
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(30);
}

export async function loadMembers() {
  if (!(await databaseReady())) return [];
  const db = getDb();
  return db
    .select({ id: users.id, name: users.displayName, email: users.email, role: members.role })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .orderBy(asc(users.displayName));
}
