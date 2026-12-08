import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ALLOWANCE_HOUR,
  ALLOWANCE_MINUTE,
  ALLOWANCE_WEEKDAY,
  JUDGE_FEE_RATE,
  JUDGE_RULING_DEADLINE_HOURS,
  JUDGE_VETO_LIMIT,
  JUDGE_VETO_WINDOW_HOURS,
  LAST_PLACE_FORFEIT_SET_BY,
  LATE_RAISE_CUTOFF_MS,
  MAX_STAKE_NET_WORTH_FRACTION,
  MIN_STAKE_PTS,
  PLAYOFF_WEEK_ENABLED_DEFAULT,
  POST_FIRST_TAKER_JOIN_WINDOW_HOURS,
  SEASON_LENGTH_WEEKS,
  SENTIMENT_MIN_COUNTED_VOTES,
  SENTIMENT_VOTE_HOURS,
  STARTING_BANKROLL_PTS,
  TIME_ZONE,
  UNANSWERED_GRACE_DAYS,
  WEEKLY_ALLOWANCE_PTS,
} from "@/domain/rules";

const TABLES = [
  "users",
  "members",
  "seasons",
  "invites",
  "ledger_entries",
  "markets",
  "stakes",
  "claims",
  "judge_volunteers",
  "votes",
  "rulings",
  "comments",
  "market_events",
  "notifications",
];

describe("decided rules", () => {
  it("keeps the PRD numbers and the schema contract", () => {
    expect(TIME_ZONE).toBe("America/New_York");
    expect(SEASON_LENGTH_WEEKS).toBe(8);
    expect(STARTING_BANKROLL_PTS).toBe(1000);
    expect(WEEKLY_ALLOWANCE_PTS).toBe(100);
    expect(ALLOWANCE_WEEKDAY).toBe(1);
    expect(ALLOWANCE_HOUR).toBe(0);
    expect(ALLOWANCE_MINUTE).toBe(0);
    expect(MAX_STAKE_NET_WORTH_FRACTION).toBe(0.25);
    expect(MIN_STAKE_PTS).toBe(10);
    expect(LATE_RAISE_CUTOFF_MS).toBe(60 * 60 * 1000);
    expect(POST_FIRST_TAKER_JOIN_WINDOW_HOURS).toBe(24);
    expect(UNANSWERED_GRACE_DAYS).toBe(7);
    expect(JUDGE_FEE_RATE).toBe(0);
    expect(PLAYOFF_WEEK_ENABLED_DEFAULT).toBe(false);
    expect(JUDGE_VETO_LIMIT).toBe(1);
    expect(JUDGE_VETO_WINDOW_HOURS).toBe(24);
    expect(JUDGE_RULING_DEADLINE_HOURS).toBe(72);
    expect(SENTIMENT_VOTE_HOURS).toBe(48);
    expect(SENTIMENT_MIN_COUNTED_VOTES).toBe(3);
    expect(LAST_PLACE_FORFEIT_SET_BY).toBe("admin");

    const sql = readFileSync("drizzle/migrations/0001_init.sql", "utf8").toLowerCase();
    for (const table of TABLES) {
      expect(sql).toContain(`create table public.${table}`);
      expect(sql).toContain(`alter table public.${table} enable row level security`);
    }
    expect(sql).toContain("create view public.bankrolls");
    expect(sql).toContain("ledger_entries_append_only");
    expect(sql).toContain("before update or delete on public.ledger_entries");
    expect(sql).toContain("default 1000");
    expect(sql).toContain("default 100");
    expect(sql).not.toMatch(/\nbankroll\s+(integer|int|bigint)\b/);
  });
});
