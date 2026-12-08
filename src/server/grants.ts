import { eq } from "drizzle-orm";
import { planSeasonGrants, type LedgerDraft } from "@/domain/grants";
import type { DbTx } from "@/db/client";
import { withTransaction } from "@/db/client";
import { ledgerEntries, members, seasons } from "@/db/schema";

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
  const seasonRows = await tx.select().from(seasons);
  const memberRows = await tx.select().from(members);
  let inserted = 0;
  for (const season of seasonRows) {
    const existing = await tx
      .select({ key: ledgerEntries.idempotencyKey })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.seasonId, season.id));
    const drafts = planSeasonGrants({
      season: { id: season.id, startsAt: season.startsAt, endsAt: season.endsAt },
      members: memberRows.map((member) => ({
        userId: member.userId,
        joinedAt: member.joinedAt,
      })),
      existingKeys: new Set(existing.map((row) => row.key)),
      now,
    });
    inserted += await insertDrafts(tx, drafts);
  }
  return { inserted };
}

export async function postDueGrants(now: Date, tx?: DbTx): Promise<{ inserted: number }> {
  if (tx) return applyGrants(tx, now);
  return withTransaction((inner) => applyGrants(inner, now));
}
