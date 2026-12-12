import { inArray } from "drizzle-orm";
import { coveredGrantKeys, planMemberGrants, type LedgerDraft } from "@/domain/grants";
import type { DbTx } from "@/db/client";
import { withTransaction } from "@/db/client";
import { ledgerEntries, members } from "@/db/schema";

async function insertDrafts(tx: DbTx, drafts: LedgerDraft[]): Promise<number> {
  if (drafts.length === 0) return 0;
  const inserted = await tx
    .insert(ledgerEntries)
    .values(
      drafts.map((draft) => ({
        userId: draft.userId,
        seasonId: draft.seasonId,
        amount: draft.amount,
        kind: draft.kind,
        idempotencyKey: draft.idempotencyKey,
        occurredAt: draft.occurredAt,
      })),
    )
    .onConflictDoNothing({ target: ledgerEntries.idempotencyKey })
    .returning({ id: ledgerEntries.id });
  return inserted.length;
}

async function applyGrants(tx: DbTx, now: Date): Promise<{ inserted: number }> {
  const memberRows = await tx.select().from(members);
  const existing = await tx
    .select({
      userId: ledgerEntries.userId,
      kind: ledgerEntries.kind,
      occurredAt: ledgerEntries.occurredAt,
      idempotencyKey: ledgerEntries.idempotencyKey,
    })
    .from(ledgerEntries)
    .where(inArray(ledgerEntries.kind, ["starting_bankroll", "weekly_allowance"]));
  const drafts = planMemberGrants({
    members: memberRows.map((member) => ({ userId: member.userId, joinedAt: member.joinedAt })),
    existingKeys: coveredGrantKeys(existing),
    now,
  });
  return { inserted: await insertDrafts(tx, drafts) };
}

export async function postDueGrants(now: Date, tx?: DbTx): Promise<{ inserted: number }> {
  if (tx) return applyGrants(tx, now);
  return withTransaction((inner) => applyGrants(inner, now));
}
