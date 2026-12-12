import { bankrollFromLedger } from "./bankroll";
import { STARTING_BANKROLL_PTS, WEEKLY_ALLOWANCE_PTS } from "./rules";
import { formatNewYorkDate, memberAllowanceMondays } from "./time";

export type LedgerKind = "starting_bankroll" | "weekly_allowance" | "stake" | "refund" | "payout";

export type LedgerDraft = {
  userId: string;
  seasonId: null;
  amount: number;
  kind: "starting_bankroll" | "weekly_allowance";
  idempotencyKey: string;
  occurredAt: Date;
};

export type ExistingGrant = {
  userId: string;
  kind: string;
  occurredAt: Date;
  idempotencyKey: string;
};

export function startingBankrollIdempotencyKey(userId: string): string {
  return `starting:${userId}`;
}

export function allowanceIdempotencyKey(userId: string, monday: Date): string {
  return `allowance:${userId}:${formatNewYorkDate(monday)}`;
}

/**
 * Old rows used `starting:<season>:<user>` and `allowance:<season>:<user>:<date>`.
 * The ledger is append-only, so those rows stay. Treat them as already paid.
 */
export function coveredGrantKeys(rows: ExistingGrant[]): Set<string> {
  const keys = new Set<string>();
  for (const row of rows) {
    keys.add(row.idempotencyKey);
    if (row.kind === "starting_bankroll") keys.add(startingBankrollIdempotencyKey(row.userId));
    if (row.kind === "weekly_allowance") keys.add(allowanceIdempotencyKey(row.userId, row.occurredAt));
  }
  return keys;
}

/** 1,000 when a member joins, then +100 every Monday, with or without a season. */
export function planMemberGrants(input: {
  members: { userId: string; joinedAt: Date }[];
  existingKeys: ReadonlySet<string>;
  now: Date;
}): LedgerDraft[] {
  const drafts: LedgerDraft[] = [];
  for (const member of input.members) {
    if (member.joinedAt.getTime() > input.now.getTime()) continue;
    const startKey = startingBankrollIdempotencyKey(member.userId);
    if (!input.existingKeys.has(startKey)) {
      drafts.push({
        userId: member.userId,
        seasonId: null,
        amount: STARTING_BANKROLL_PTS,
        kind: "starting_bankroll",
        idempotencyKey: startKey,
        occurredAt: member.joinedAt,
      });
    }
    for (const monday of memberAllowanceMondays(member.joinedAt, input.now)) {
      const key = allowanceIdempotencyKey(member.userId, monday);
      if (input.existingKeys.has(key)) continue;
      drafts.push({
        userId: member.userId,
        seasonId: null,
        amount: WEEKLY_ALLOWANCE_PTS,
        kind: "weekly_allowance",
        idempotencyKey: key,
        occurredAt: monday,
      });
    }
  }
  return drafts.sort((a, b) => {
    const time = a.occurredAt.getTime() - b.occurredAt.getTime();
    if (time !== 0) return time;
    return a.idempotencyKey.localeCompare(b.idempotencyKey);
  });
}

export function bankrollAfterGrants(drafts: LedgerDraft[]): number {
  return bankrollFromLedger(drafts);
}
