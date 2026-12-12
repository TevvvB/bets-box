"use server";

import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { REACTION_EMOJIS, type ReactionEmoji } from "@/domain/profile-stats";
import type { Outcome, Side } from "@/domain/payout";
import { evaluateStake } from "@/domain/stake";
import { joinsAreOpen, joinSideAllowed, raisesAreOpen, type MarketSnapshot } from "@/domain/step";
import { periodFor } from "@/domain/period";
import { activeSeason, zonedLocalInputToUtc } from "@/domain/time";
import { withTransaction } from "@/db/client";
import {
  bankrolls,
  claims,
  comments,
  judgeVolunteers,
  ledgerEntries,
  marketEvents,
  markets,
  notifications,
  pointsAtRisk,
  rulings,
  seasons,
  stakes,
  users,
  votes,
} from "@/db/schema";
import { cleanDisplayName } from "@/lib/names";
import { advanceMarket, applyEvent } from "@/server/lifecycle";
import { getViewer } from "@/server/session";

export type ActionState = { error?: string; message?: string; id?: string };

async function memberId() {
  const viewer = await getViewer();
  if (!viewer?.role) return { error: "Sign in as a league member first." as const, viewer: null };
  return { error: null, viewer };
}

function refresh(id?: string) {
  revalidatePath("/");
  revalidatePath("/season");
  revalidatePath("/archive");
  if (id) revalidatePath(`/bets/${id}`);
}

export async function createBet(input: {
  question: string;
  category?: string;
  side: Side;
  entryLocal: string;
  resolveLocal: string;
  stake: number;
  judgeUserId: string;
  needsJudge: boolean;
}): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  const question = input.question.trim();
  if (question.length < 8 || question.length > 500) {
    return { error: "Ask the bet in 8 to 500 characters." };
  }
  let entryClosesAt: Date;
  let resolvesAt: Date;
  try {
    entryClosesAt = zonedLocalInputToUtc(input.entryLocal);
    resolvesAt = zonedLocalInputToUtc(input.resolveLocal);
  } catch {
    return { error: "Set both dates on the timeline." };
  }
  if (resolvesAt.getTime() <= entryClosesAt.getTime()) {
    return { error: "Resolution has to be after entry closes." };
  }
  if (entryClosesAt.getTime() <= Date.now()) {
    return { error: "Entry close has to be in the future." };
  }

  try {
    const id = await withTransaction(async (tx) => {
      const seasonRows = await tx.select().from(seasons);
      const season = activeSeason(seasonRows, new Date());
      if (!season) throw new Error("No season is running.");
      if (resolvesAt.getTime() > season.endsAt.getTime()) {
        throw new Error("Resolution has to fall inside the season.");
      }
      const category = periodFor(new Date(), resolvesAt);
      const [balance] = await tx
        .select({ bankroll: bankrolls.bankroll })
        .from(bankrolls)
        .where(and(eq(bankrolls.userId, gate.viewer.id), eq(bankrolls.seasonId, season.id)))
        .limit(1);
      const [risk] = await tx
        .select({ atRisk: pointsAtRisk.atRisk })
        .from(pointsAtRisk)
        .where(and(eq(pointsAtRisk.userId, gate.viewer.id), eq(pointsAtRisk.seasonId, season.id)))
        .limit(1);
      const decision = evaluateStake({
        bankrollPts: balance?.bankroll ?? 0,
        atRiskPts: risk?.atRisk ?? 0,
        existingOnBetPts: 0,
        amountPts: input.stake,
        action: "join",
        joinsOpen: true,
        raisesOpen: true,
      });
      if (!decision.ok) throw new Error(stakeMessage(decision.reason, decision.capPts));
      if (input.judgeUserId === gate.viewer.id) throw new Error("You can't judge your own bet.");

      const [created] = await tx
        .insert(markets)
        .values({
          seasonId: season.id,
          proposerId: gate.viewer.id,
          question,
          category,
          proposerSide: input.side,
          entryClosesAt,
          resolvesAt,
          status: "open",
          needsJudge: input.needsJudge,
          judgeUserId: input.judgeUserId || null,
          judgeStatus: input.judgeUserId ? "invited" : "none",
        })
        .returning({ id: markets.id });
      const [stake] = await tx
        .insert(stakes)
        .values({
          marketId: created.id,
          userId: gate.viewer.id,
          seasonId: season.id,
          side: input.side,
          amount: input.stake,
        })
        .returning({ id: stakes.id });
      await tx.insert(ledgerEntries).values({
        userId: gate.viewer.id,
        seasonId: season.id,
        marketId: created.id,
        amount: -input.stake,
        kind: "stake",
        idempotencyKey: `stake:${stake.id}`,
        occurredAt: new Date(),
      });
      await tx.insert(marketEvents).values({
        marketId: created.id,
        actorId: gate.viewer.id,
        type: "created",
        payload: { side: input.side },
      });
      if (input.judgeUserId) {
        await tx.insert(marketEvents).values({
          marketId: created.id,
          actorId: gate.viewer.id,
          type: "judge_invited",
          payload: { judgeUserId: input.judgeUserId },
        });
        await tx.insert(notifications).values({
          userId: input.judgeUserId,
          marketId: created.id,
          kind: "judge_invited",
          payload: { question },
        });
      }
      return created.id;
    });
    refresh(id);
    return { id, message: "The bet is on the board." };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not create the bet." };
  }
}

export async function placeStake(marketId: string, amount: number, side: Side): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  try {
    await withTransaction(async (tx) => {
      await advanceMarket(marketId, new Date(), tx);
      const [market] = await tx.select().from(markets).where(eq(markets.id, marketId)).limit(1);
      if (!market) throw new Error("That bet is gone.");
      const existing = await tx
        .select({ side: stakes.side, amount: stakes.amount, createdAt: stakes.createdAt })
        .from(stakes)
        .where(and(eq(stakes.marketId, marketId), eq(stakes.userId, gate.viewer.id)));
      const existingTotal = existing.reduce((sum, row) => sum + row.amount, 0);
      const snapshot = {
        status: market.status,
        entryClosesAt: market.entryClosesAt,
        resolvesAt: market.resolvesAt,
        proposerSide: market.proposerSide,
        hasTaker: false,
        firstTakerAt: null as Date | null,
        proposerCancelSigned: false,
        takerCancelSigned: false,
        judge: { status: "none" as const },
        vetoesUsed: market.vetoesUsed,
        claimFiledAt: market.claimOpenAt,
        rulingMode: market.rulingMode,
        voteOpensAt: market.voteOpensAt,
        voteClosesAt: market.voteClosesAt,
        countedVotes: { yes: 0, no: 0, void: 0, notYet: 0 },
        settledOutcome: market.settledOutcome,
      } as MarketSnapshot;
      const all = await tx
        .select({ userId: stakes.userId, side: stakes.side, createdAt: stakes.createdAt })
        .from(stakes)
        .where(eq(stakes.marketId, marketId));
      const opposite = all
        .filter((row) => row.side !== market.proposerSide)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      snapshot.hasTaker = opposite.length > 0;
      snapshot.firstTakerAt = opposite[0]?.createdAt ?? null;
      const action = existingTotal > 0 ? "raise" : "join";
      const chosen = existingTotal > 0 ? (existing[0].side as Side) : side;
      if (action === "join" && !joinSideAllowed(snapshot, chosen)) {
        throw new Error("During the grace window only the other side can take the bet.");
      }
      if (market.judgeUserId === gate.viewer.id && (market.judgeStatus === "invited" || market.judgeStatus === "accepted")) {
        throw new Error("The judge can't stake on this bet.");
      }
      const seasonRows = await tx.select().from(seasons);
      const season = activeSeason(seasonRows, new Date());
      if (!season) throw new Error("No season is running.");
      const [balance] = await tx
        .select({ bankroll: bankrolls.bankroll })
        .from(bankrolls)
        .where(and(eq(bankrolls.userId, gate.viewer.id), eq(bankrolls.seasonId, season.id)))
        .limit(1);
      const [risk] = await tx
        .select({ atRisk: pointsAtRisk.atRisk })
        .from(pointsAtRisk)
        .where(and(eq(pointsAtRisk.userId, gate.viewer.id), eq(pointsAtRisk.seasonId, season.id)))
        .limit(1);
      const decision = evaluateStake({
        bankrollPts: balance?.bankroll ?? 0,
        atRiskPts: risk?.atRisk ?? 0,
        existingOnBetPts: existingTotal,
        amountPts: amount,
        action,
        joinsOpen: joinsAreOpen(snapshot, new Date()),
        raisesOpen: raisesAreOpen(snapshot, new Date()),
      });
      if (!decision.ok) throw new Error(stakeMessage(decision.reason, decision.capPts));
      const [stake] = await tx
        .insert(stakes)
        .values({
          marketId,
          userId: gate.viewer.id,
          seasonId: season.id,
          side: chosen,
          amount,
        })
        .returning({ id: stakes.id });
      await tx.insert(ledgerEntries).values({
        userId: gate.viewer.id,
        seasonId: season.id,
        marketId,
        amount: -amount,
        kind: "stake",
        idempotencyKey: `stake:${stake.id}`,
        occurredAt: new Date(),
      });
      await tx.insert(marketEvents).values({
        marketId,
        actorId: gate.viewer.id,
        type: action === "raise" ? "raised" : "staked",
        payload: { amount, side: chosen },
      });
      await advanceMarket(marketId, new Date(), tx);
    });
    refresh(marketId);
    return { message: "Stake posted. It can't be pulled back." };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not stake." };
  }
}

export async function signCancel(marketId: string): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  const [market] = await (await import("@/db/client")).getDb().select().from(markets).where(eq(markets.id, marketId)).limit(1);
  if (!market) return { error: "That bet is gone." };
  const by = market.proposerId === gate.viewer.id ? "proposer" : "taker";
  await applyEvent(marketId, { type: "cancel_signed", by }, { actorId: gate.viewer.id });
  refresh(marketId);
  return { message: by === "proposer" ? "You signed the cancellation." : "You signed as the taker." };
}

export async function fileClaim(marketId: string, body: string): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  const evidence = body.trim();
  if (evidence.length < 1 || evidence.length > 4000) return { error: "Add the evidence, up to 4000 characters." };
  try {
    await withTransaction(async (tx) => {
      await tx.insert(claims).values({ marketId, userId: gate.viewer.id, body: evidence });
      const result = await applyEvent(marketId, { type: "claim_filed", at: new Date() }, { tx, actorId: gate.viewer.id });
      if (!result || result.market.claimFiledAt === null && result.transitions.length === 0) {
        throw new Error("A claim can only be filed once the bet is locked.");
      }
    });
    refresh(marketId);
    return { message: "Claim filed." };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not file the claim." };
  }
}

export async function inviteJudge(marketId: string, judgeUserId: string): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  if (judgeUserId === gate.viewer.id) return { error: "Pick someone else to judge." };
  await applyEvent(marketId, { type: "judge_invited", at: new Date() }, { actorId: gate.viewer.id, judgeUserId });
  await (await import("@/db/client")).getDb().insert(notifications).values({
    userId: judgeUserId,
    marketId,
    kind: "judge_invited",
    payload: {},
  });
  refresh(marketId);
  return { message: "Judge invited." };
}

export async function volunteerJudge(marketId: string): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  try {
    await withTransaction(async (tx) => {
      const existing = await tx
        .select({ id: stakes.id })
        .from(stakes)
        .where(and(eq(stakes.marketId, marketId), eq(stakes.userId, gate.viewer.id)))
        .limit(1);
      if (existing.length > 0) throw new Error("Stakers can't volunteer to judge this bet.");
      await tx.insert(judgeVolunteers).values({ marketId, userId: gate.viewer.id });
      await tx.insert(marketEvents).values({
        marketId,
        actorId: gate.viewer.id,
        type: "judge_volunteered",
        payload: {},
      });
    });
    refresh(marketId);
    return { message: "You're on the volunteer list." };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not volunteer." };
  }
}

export async function acceptJudge(marketId: string): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  await applyEvent(marketId, { type: "judge_accepted" }, { actorId: gate.viewer.id });
  await (await import("@/db/client")).getDb().insert(marketEvents).values({
    marketId,
    actorId: gate.viewer.id,
    type: "judge_accepted",
    payload: {},
  });
  refresh(marketId);
  return { message: "You accepted the judge seat." };
}

export async function declineJudge(marketId: string): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  await applyEvent(marketId, { type: "judge_declined" }, { actorId: gate.viewer.id });
  refresh(marketId);
  return { message: "You declined. The bet can fall back to a community vote." };
}

export async function vetoJudge(marketId: string): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  const result = await applyEvent(marketId, { type: "judge_vetoed" }, { actorId: gate.viewer.id });
  refresh(marketId);
  if (result?.market.judge.status !== "vetoed") {
    return { error: "The taker can veto once, within 24 hours of taking the bet." };
  }
  return { message: "Judge vetoed." };
}

export async function submitRuling(marketId: string, outcome: Outcome, explanation: string): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  const text = explanation.trim();
  if (text.length < 1 || text.length > 4000) return { error: "Explain the ruling." };
  try {
    await withTransaction(async (tx) => {
      const [market] = await tx.select().from(markets).where(eq(markets.id, marketId)).limit(1);
      if (!market || market.judgeUserId !== gate.viewer.id || market.judgeStatus !== "accepted") {
        throw new Error("Only the accepted judge can rule.");
      }
      const result = await applyEvent(marketId, { type: "judge_ruled", outcome }, { tx, actorId: gate.viewer.id });
      if (result?.market.settledOutcome !== outcome) throw new Error("You can't rule this bet right now.");
      await tx.insert(rulings).values({
        marketId,
        judgeId: gate.viewer.id,
        outcome,
        explanation: text,
      });
    });
    refresh(marketId);
    return { message: `Ruled ${outcome}.` };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not rule." };
  }
}

export async function castVote(marketId: string, choice: "yes" | "no" | "void" | "not_yet"): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  try {
    await withTransaction(async (tx) => {
      const [market] = await tx.select().from(markets).where(eq(markets.id, marketId)).limit(1);
      if (!market || market.rulingMode !== "community" || market.status !== "ruling") {
        throw new Error("The community vote isn't open.");
      }
      await tx.insert(votes).values({ marketId, userId: gate.viewer.id, choice });
      await tx.insert(marketEvents).values({
        marketId,
        actorId: gate.viewer.id,
        type: "vote_cast",
        payload: { choice },
      });
      await advanceMarket(marketId, new Date(), tx);
    });
    refresh(marketId);
    return { message: "Vote recorded. Only people who haven't staked are counted." };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not vote." };
  }
}

export async function postComment(marketId: string, body: string): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  const text = body.trim();
  if (text.length < 1 || text.length > 2000) return { error: "Write a comment, up to 2000 characters." };
  const db = (await import("@/db/client")).getDb();
  await db.insert(comments).values({ marketId, userId: gate.viewer.id, body: text });
  await db.insert(marketEvents).values({
    marketId,
    actorId: gate.viewer.id,
    type: "commented",
    payload: {},
  });
  refresh(marketId);
  return { message: "Posted." };
}

export async function reactToBet(marketId: string, emoji: ReactionEmoji): Promise<ActionState> {
  const gate = await memberId();
  if (!gate.viewer) return { error: gate.error ?? "Sign in first." };
  if (!REACTION_EMOJIS.includes(emoji)) return { error: "That reaction isn't on the board." };
  const db = (await import("@/db/client")).getDb();
  await db.insert(marketEvents).values({
    marketId,
    actorId: gate.viewer.id,
    type: "reacted",
    payload: { emoji },
  });
  refresh(marketId);
  return { message: "Reaction posted." };
}

export async function markNotificationsRead(): Promise<void> {
  const gate = await memberId();
  if (!gate.viewer) return;
  const db = (await import("@/db/client")).getDb();
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, gate.viewer.id), sql`${notifications.readAt} is null`));
  revalidatePath("/");
}

function stakeMessage(reason: string, cap: number): string {
  if (reason === "below_minimum") return "The minimum stake is 10.";
  if (reason === "exceeds_cap") return `That would pass your cap of ${cap} on this bet.`;
  if (reason === "exceeds_bankroll") return "You can only stake what's in your bankroll.";
  if (reason === "raises_closed") return "Raises closed an hour before staking closes.";
  if (reason === "joins_closed") return "Staking is closed.";
  return "That stake isn't allowed.";
}

export async function devSignIn(userId: string): Promise<ActionState> {
  const { isDevAuthEnabled } = await import("@/lib/env");
  if (!isDevAuthEnabled()) return { error: "Dev sign-in is disabled in production." };
  const { cookies } = await import("next/headers");
  const { DEV_USER_COOKIE, loadViewerById } = await import("@/server/session");
  const viewer = await loadViewerById(userId);
  if (!viewer?.role) return { error: "That person isn't in the league." };
  (await cookies()).set(DEV_USER_COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: false,
  });
  refresh();
  return { message: `Signed in as ${viewer.displayName ?? viewer.email}.` };
}

export async function devJoin(inviteCode: string, email: string, displayName: string): Promise<ActionState> {
  const { isDevAuthEnabled } = await import("@/lib/env");
  if (!isDevAuthEnabled()) return { error: "Dev sign-in is disabled in production." };
  const { z } = await import("zod");
  const parsed = z.email().safeParse(email.trim());
  if (!parsed.success) return { error: "Enter a valid email." };
  const name = cleanDisplayName(displayName);
  if (!name) return { error: "Add a display name, up to 40 characters." };
  const { randomUUID } = await import("node:crypto");
  const { getDb } = await import("@/db/client");
  const { finalizeSignIn, displayNameIsTaken, DEV_USER_COOKIE } = await import("@/server/session");
  const { cookies } = await import("next/headers");
  const normalized = parsed.data.toLowerCase();
  const db = getDb();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${normalized}`)
    .limit(1);
  if (await displayNameIsTaken(name, { userId: existing?.id, email: normalized })) {
    return { error: "That name is already taken. Pick another." };
  }
  const id = existing?.id ?? randomUUID();
  if (!existing) {
    await db.execute(sql`insert into auth.users (id, email) values (${id}, ${normalized}) on conflict (id) do nothing`);
  }
  const result = await finalizeSignIn({ id, email: normalized }, { inviteCode: inviteCode.trim(), displayName: name });
  if (result.nameTaken) return { error: "That name is already taken. Pick another." };
  if (result.invite === "invalid" || (!existing && result.invite !== "joined")) {
    return { error: "That invite isn't valid." };
  }
  (await cookies()).set(DEV_USER_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", secure: false });
  refresh();
  return { id, message: `Joined as ${name}.` };
}
