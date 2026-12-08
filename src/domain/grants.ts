import { bankrollFromLedger } from "./bankroll";
import {
  STARTING_BANKROLL_PTS,
  WEEKLY_ALLOWANCE_PTS,
} from "./rules";
import { dueAllowanceMondays, formatNewYorkDate } from "./time";

export type LedgerKind = "starting_bankroll" | "weekly_allowance" | "stake" | "refund" | "payout";

export type LedgerDraft = {
  userId: string;
  seasonId: string;
  amount: number;
  kind: "starting_bankroll" | "weekly_allowance";
  idempotencyKey: string;
  occurredAt: Date;
};

export function startingBankrollIdempotencyKey(seasonId: string, userId: string): string {
  return `starting:${seasonId}:${userId}`;
}

export function allowanceIdempotencyKey(
  seasonId: string,
  userId: string,
  monday: Date,
): string {
  return `allowance:${seasonId}:${userId}:${formatNewYorkDate(monday)}`;
}

export function planSeasonGrants(input: {
  season: { id: string; startsAt: Date; endsAt: Date };
  members: { userId: string; joinedAt: Date }[];
  existingKeys: ReadonlySet<string>;
  now: Date;
}): LedgerDraft[] {
  const { season, now } = input;
  if (now.getTime() < season.startsAt.getTime() || now.getTime() >= season.endsAt.getTime()) {
    return [];
  }

  const drafts: LedgerDraft[] = [];
  for (const member of input.members) {
    if (member.joinedAt.getTime() > now.getTime()) continue;
    if (member.joinedAt.getTime() >= season.endsAt.getTime()) continue;

    const startKey = startingBankrollIdempotencyKey(season.id, member.userId);
    if (!input.existingKeys.has(startKey)) {
      const occurredAt =
        member.joinedAt.getTime() > season.startsAt.getTime()
          ? member.joinedAt
          : season.startsAt;
      drafts.push({
        userId: member.userId,
        seasonId: season.id,
        amount: STARTING_BANKROLL_PTS,
        kind: "starting_bankroll",
        idempotencyKey: startKey,
        occurredAt,
      });
    }

    for (const monday of dueAllowanceMondays(season, now, member.joinedAt)) {
      const key = allowanceIdempotencyKey(season.id, member.userId, monday);
      if (input.existingKeys.has(key)) continue;
      drafts.push({
        userId: member.userId,
        seasonId: season.id,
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
