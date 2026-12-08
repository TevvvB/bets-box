/** Decided rules from the PRD. Do not change a number without asking. */

export const TIME_ZONE = "America/New_York" as const;

export const SEASON_LENGTH_WEEKS = 8;
export const STARTING_BANKROLL_PTS = 1000;
export const WEEKLY_ALLOWANCE_PTS = 100;
/** Monday, matching `Date.getUTCDay()` with Sunday = 0. */
export const ALLOWANCE_WEEKDAY = 1;
export const ALLOWANCE_HOUR = 0;
export const ALLOWANCE_MINUTE = 0;

export const MAX_STAKE_NET_WORTH_FRACTION = 0.25;
export const MIN_STAKE_PTS = 10;

/** Raises close this long before staking closes. New joins stay open until the close. */
export const LATE_RAISE_CUTOFF_MS = 60 * 60 * 1000;

/** No taker by entry close: this long of grace, or until resolution, whichever is sooner. */
export const UNANSWERED_GRACE_DAYS = 7;

/** After the first taker, either side can still join for this long, capped by resolution. */
export const POST_FIRST_TAKER_JOIN_WINDOW_HOURS = 24;

/** Reputation only. A 2% fee is possible later and must not be charged now. */
export const JUDGE_FEE_RATE = 0;

export const PLAYOFF_WEEK_ENABLED_DEFAULT = false;

export const JUDGE_VETO_LIMIT = 1;
export const JUDGE_VETO_WINDOW_HOURS = 24;

/** Hours after the resolution date for an accepted judge to rule. */
export const JUDGE_RULING_DEADLINE_HOURS = 72;

export const SENTIMENT_VOTE_HOURS = 48;
export const SENTIMENT_MIN_COUNTED_VOTES = 3;

export const LAST_PLACE_FORFEIT_SET_BY = "admin" as const;

export const RULES = Object.freeze({
  TIME_ZONE,
  SEASON_LENGTH_WEEKS,
  STARTING_BANKROLL_PTS,
  WEEKLY_ALLOWANCE_PTS,
  ALLOWANCE_WEEKDAY,
  ALLOWANCE_HOUR,
  ALLOWANCE_MINUTE,
  MAX_STAKE_NET_WORTH_FRACTION,
  MIN_STAKE_PTS,
  LATE_RAISE_CUTOFF_MS,
  UNANSWERED_GRACE_DAYS,
  POST_FIRST_TAKER_JOIN_WINDOW_HOURS,
  JUDGE_FEE_RATE,
  PLAYOFF_WEEK_ENABLED_DEFAULT,
  JUDGE_VETO_LIMIT,
  JUDGE_VETO_WINDOW_HOURS,
  JUDGE_RULING_DEADLINE_HOURS,
  SENTIMENT_VOTE_HOURS,
  SENTIMENT_MIN_COUNTED_VOTES,
  LAST_PLACE_FORFEIT_SET_BY,
});
