# Bets Box spec

This is the hand-off spec rebuilt from the PRD. Numbers in the decided-rules table are copied exactly. Where the PRD is silent, the choice is listed under [Resolved interpretations](#resolved-interpretations) and again under [Open questions](#open-questions). Do not change a rules-table number without asking.

Points only. No real money, no cash-out, no payments.

## Stack

| Layer | Choice |
| --- | --- |
| App | Next.js (App Router) + TypeScript + Tailwind, React Server Components |
| Hosting | Vercel. PWA: web manifest, 192/512 icons, service worker, `standalone` display |
| Data | Supabase Postgres. Drizzle is the query layer. SQL migrations are the schema source |
| Auth | Supabase Google sign-in. No passwords, no email link |
| Writes | Server actions and route handlers call Drizzle inside a transaction. `DATABASE_URL` is the Postgres role that bypasses RLS (Supabase `postgres` user). Server actions are the authorization boundary |
| Reads from the client | Supabase anon key, PostgREST, and Realtime, constrained by RLS |
| Time | Every season boundary, Monday allowance, and bet deadline is interpreted in `America/New_York`. Instants are stored as `timestamptz` |
| Jobs | Vercel Cron calls `GET /api/cron/allowance` once a day. The handler is idempotent. The once-a-minute deadline job is `GET /api/cron/step`, scheduled by Supabase pg_cron because Hobby cron cannot run every minute |
| Charts (later) | visx for odds history, season race, and sparklines. d3-force for stake bubbles. Motion for the pool bar |

M1 runs with env placeholders. Auth and the ledger need a Supabase project (hosted, or the Supabase CLI local stack, which needs Docker). Unit tests do not need a database.

## Seasons

A season is an optional tag: a name, a start, and an end. It does not own anyone's points. Overlapping seasons are allowed. A bet has at most one season tag, and "No season" is a valid choice. If the resolution date falls inside one or more seasons, the create form preselects the one that started most recently. The person can pick another season or clear the tag.

Bankroll is continuous per member. Joining posts 1,000 points. Every Monday 00:00 America/New_York after that join posts +100. Neither grant needs a season. The keys are `starting:<user>` and `allowance:<user>:<New York date>`. Older rows used a season id in the key. The ledger is append-only, so those rows stay, and a later grant treats them as already paid.

A resolution inside the New York week of creation is **This week**. Later in that month is **This month**. After that month, a tagged bet is **Season-long** and an untagged bet is **Long-term**. A bet resolving 2027-03-31 can be created with no season.

Standings, the race, and the archive open on all-time. When seasons exist, a selector filters the race and standings to ledger rows inside that date range, and the archive to bets carrying that tag. The race still draws when no season exists.

## Rules as constants

Defined in `src/domain/rules.ts` and re-exported as the frozen object `RULES`.

| PRD rule | Constant | Value |
| --- | --- | --- |
| Time zone for seasons, Mondays, and deadlines | `TIME_ZONE` | `"America/New_York"` |
| Season length | `SEASON_LENGTH_WEEKS` | `8` |
| Starting bankroll | `STARTING_BANKROLL_PTS` | `1000` |
| Weekly allowance | `WEEKLY_ALLOWANCE_PTS` | `100` |
| Allowance weekday | `ALLOWANCE_WEEKDAY` | `1` (Monday) |
| Allowance clock | `ALLOWANCE_HOUR`, `ALLOWANCE_MINUTE` | `0`, `0` |
| Max stake per bet | `MAX_STAKE_NET_WORTH_FRACTION` | `0.25` |
| Minimum stake | `MIN_STAKE_PTS` | `10` |
| Late-raise sniping | `LATE_RAISE_CUTOFF_MS` | `3600000` (1 hour) |
| Grace-window joins | `POST_FIRST_TAKER_JOIN_WINDOW_HOURS` | `24` |
| Unanswered-bet grace (lifecycle, not the 24h row) | `UNANSWERED_GRACE_DAYS` | `7` |
| Judge reward | `JUDGE_FEE_RATE` | `0` (a 2% fee can be added later; do not skim) |
| Playoff week | `PLAYOFF_WEEK_ENABLED_DEFAULT` | `false` |
| Judge veto | `JUDGE_VETO_LIMIT`, `JUDGE_VETO_WINDOW_HOURS` | `1`, `24` |
| Judge deadline | `JUDGE_RULING_DEADLINE_HOURS` | `72` |
| Sentiment vote length | `SENTIMENT_VOTE_HOURS` | `48` |
| Sentiment quorum | `SENTIMENT_MIN_COUNTED_VOTES` | `3` |
| Last-place forfeit | `LAST_PLACE_FORFEIT_SET_BY` | `"admin"` |

`UNANSWERED_GRACE_DAYS` is the lifecycle sentence "7-day grace window", distinct from the rules-table row "Grace window joins" (24 hours after the first taker).

## Concepts

- **Bankroll** is the sum of append-only `ledger_entries` for a user and season, counting rows whose `occurred_at` is at or before `now()`. It is the view `bankrolls`. It is never a column.
- **At risk** is the sum of stake rows on markets still in `open`, `grace`, `locked`, `awaiting_result`, or `ruling`, charged to that season. After the season ends, stakes whose market resolves after `seasons.ends_at` drop out of at-risk (the stake has left this season). View: `points_at_risk`.
- **Net worth** is bankroll plus at risk. View: `net_worth`. Standings rank by net worth.
- **Stake cap** for one bet is `floor(net_worth * 0.25)` at the moment of the stake. The user's existing stake on that bet counts inside at risk, so the cap does not grow just because they staked. Each new stake row is at least 10, must fit in liquid bankroll, and must keep the bet total at or under the cap.
- **Roles** on a bet are the view `market_roles`, not a stored role on the user. Proposer is `markets.proposer_id`. Taker is the earliest stake on the opposite side. Backers share the proposer's side. Opposers are everyone else on the other side. Judge is `judge_user_id` while `judge_status = 'accepted'`. Everyone else is a spectator and has no row in the view.
- A judge who is `invited` or `accepted` cannot stake. A declined or vetoed judge can.

## Staking clock

Let `entry` be `entry_closes_at` and `resolution` be `resolves_at`.

- No taker yet: staking closes at `min(entry + 7 days, resolution)`. From `entry` until that instant the status is `grace`, and only the opposite side may join.
- After the first taker at time `taker`: staking closes at `min(max(entry, taker + 24h), resolution)`. Joins stay open until that instant. If the taker arrives near entry close, the 24h window extends past entry close, and never past resolution.
- Raises close at staking close minus 1 hour. A new join is still allowed until staking close. Windows shorter than an hour simply have no legal raise.
- Grace and the 24h window are elapsed durations (`7 * 24h`, `24h`, `1h`), not calendar-midnight hops. Season length and Monday allowance use the New York civil calendar.

## State machine

`step(market, now, event)` in `src/domain/step.ts` is the only place a bet changes status. It is pure: it clones the snapshot, returns the next snapshot, the effects, and the statuses it passed through. Callers persist that result in the same transaction as the append-only rows.

A `tick` applies every time-based transition that is already due, so a one-minute scheduler does not need a second pass to leave `awaiting_result`.

### Snapshot

`status` is `open | grace | locked | awaiting_result | ruling | settled | cancelled`.

Also: `entryClosesAt`, `resolvesAt`, `proposerSide` (`yes | no`), `hasTaker`, `firstTakerAt`, `proposerCancelSigned`, `takerCancelSigned`, `judge` (`none | invited | accepted | declined | vetoed`), `vetoesUsed`, `claimFiledAt`, `rulingMode` (`judge | community | null`), `voteOpensAt`, `voteClosesAt`, `countedVotes` (`yes`, `no`, `void`, `notYet`), `settledOutcome`.

`countedVotes` must already exclude stakers and must already be the latest vote per user. `countSentimentVotes` does that.

### Events

| Event | When it applies |
| --- | --- |
| `tick` | Always, except `settled` and `cancelled` ignore it |
| `taker_joined` | `open` or `grace`, no taker yet, and the instant is before staking close and before resolution |
| `judge_invited` | `open` or `grace`, seat empty or previously declined/vetoed, and the invite is before entry close |
| `judge_accepted` | Status is `invited`, and now is before entry close |
| `judge_declined` | Status is `invited` or `accepted` |
| `judge_vetoed` | Taker's window: `vetoesUsed < 1`, within 24h of `firstTakerAt`, judge is invited or accepted, market is `open`, `grace`, or `locked` |
| `cancel_signed` | `open`, `grace`, or `locked`. Taker signature requires a taker |
| `claim_filed` | `locked`, and no claim is already open |
| `judge_ruled` | `ruling` in judge mode, judge accepted, and now is before `resolvesAt + 72h` |
| `votes_updated` | `ruling` in community mode, and now is before the vote closes |

An illegal event returns the original snapshot and does nothing.

### Transitions

| From | Guard | To | Effect |
| --- | --- | --- | --- |
| `open`, `grace`, `locked` | Proposer and taker have both signed, and there is a taker | `cancelled` | `refund_all` |
| `open`, `grace` | No taker, and now ≥ `min(entry + 7d, resolution)` | `cancelled` | `refund_all` |
| `open` | No taker, entry has passed, grace has not ended | `grace` | |
| `grace` | Taker has joined and staking is still open | `open` | |
| `open`, `grace` | Taker exists and now ≥ staking close, resolution still ahead, no claim | `locked` | `odds_locked` |
| `open`, `grace`, `locked` | Taker exists and (now ≥ resolution or a claim is open) | `awaiting_result`, then immediately `ruling` | `odds_locked` if staking just closed. Judge mode if an accepted judge is still inside 72h of resolution; otherwise a community vote |
| `ruling` (judge) | Judge declined, vetoed, never accepted, or now ≥ resolution + 72h | `ruling` (community) | `vote_opened`, closes 48h later |
| `ruling` (judge) | `judge_ruled` yes, no, or void | `settled` | `payout` |
| `ruling` (community) | Vote window elapsed. ≥ 3 counted votes and a single leader | `settled` | `payout` of that outcome |
| `ruling` (community) | Vote window elapsed. Fewer than 3 counted votes, or a tie | `settled` | `payout` void (refund) |
| `ruling` (community) | Vote closes before resolution, the claim was early, and `not_yet` is the sole majority | `locked` | Claim cursor cleared. A later claim can reopen a vote |
| `settled`, `cancelled` | Any | same | none |

Community-vote choices are yes, no, and void. `not_yet` is counted only when the vote closes before the resolution date. Staker votes never count. The latest vote per user is the one that counts. Judge fee is zero, so a payout is the full parimutuel share.

`not_yet` cannot win after the resolution date, because sending the bet back to `locked` would immediately reopen a decision.

## Payout

`settlePool(positions, outcome)` in `src/domain/payout.ts`.

- Positions are one row per user per side (multiple stake rows are summed first; the earliest timestamp is kept).
- `void`, or a yes/no with nobody on that side: refund each position its stake. Kind `refund`.
- Otherwise the pool is every stake. Each winner gets `floor(pool * theirStake / winningStakeTotal)`. The leftover points go to the winner with the largest stake. Ties break to the earliest `firstStakedAt`, then `userId` ascending.
- The winner's ledger credit is their share of the whole pool (stake plus profit). The original stake was already debited. Losers get no credit.
- The sum of payout lines equals the pool.

Settlement writes `payout` or `refund` ledger rows in the season that contains `resolves_at` when that season exists. The stake debit stays in the season that was active when the stake was placed. That is how a future leaves one season and pays out in another.

## Stake check

`evaluateStake` order:

1. Raise while raises are closed, or join while joins are closed.
2. Amount is not an integer, or is under 10.
3. Existing stake on this bet plus the amount is over `floor(netWorth * 0.25)`.
4. Amount is over liquid bankroll.

`atRisk` passed in must already include this bet's open stake.

## Seasons and the allowance

- `ends_at` is the same New York civil time, 8 weeks after `starts_at` (`seasonEndsAt`). This follows the wall clock across DST, so it is not always `56 * 24` hours.
- Creating a season does not accept a bankroll, a length, or an allowance. Those columns are filled from the constants. `playoff_week_enabled` is stored and false. `forfeit` is optional text the admin sets; nothing enforces it.
- One starting-bankroll row per member: amount `1000`, kind `starting_bankroll`, idempotency key `starting:{seasonId}:{userId}`, `occurred_at` = the later of season start and the member's join time.
- Allowance rows: amount `100`, kind `weekly_allowance`, key `allowance:{seasonId}:{userId}:{yyyy-MM-dd}` where the date is the Monday in New York. A Monday qualifies when it is strictly after `starts_at`, strictly before `ends_at`, at or before `now`, and at or after the member joined. The opening Monday is the 1,000, not an extra 100.
- Grants are posted only while `starts_at ≤ now < ends_at`. The unique key plus `on conflict do nothing` makes a repeated run a no-op.
- A member who joins mid-season gets a starting bankroll and later Mondays only. Missed Mondays are not backfilled.
- The daily cron (10:15 UTC) is after Monday 00:00 New York in both EST and EDT. Other days insert nothing.

## Schema

All public tables have RLS enabled. `anon` and `authenticated` do not exist on a blank Postgres; the migration creates them if missing and does not replace Supabase's roles. `auth.uid()` is created only when the function is absent, so a hosted project keeps Supabase's implementation. It reads `request.jwt.claim.sub`.

Append-only tables reject `UPDATE` and `DELETE` with a trigger, including for the table owner: `ledger_entries`, `stakes`, `claims`, `judge_volunteers`, `votes`, `rulings`, `comments`, `market_events`.

`invites` is not in the PRD table list. It exists so a shareable link can join the single community without putting a raw token in a row that members can select.

### `users`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid pk | Same as `auth.users.id` |
| `email` | text not null | |
| `display_name` | text null | 1–40 chars when set |
| `avatar_url` | text null | |
| `created_at` | timestamptz | default `now()` |

RLS: select self or any member. Insert and update only `id = auth.uid()`. No delete. A trigger on `auth.users` inserts the profile when the migration role is allowed to; sign-in also upserts it.

### `members`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid pk | |
| `user_id` | uuid unique → users | One community at launch |
| `role` | text | `admin` or `member` |
| `joined_at` | timestamptz | |

RLS: select self or any member. Update role only for an admin. No client insert and no delete. Joining is a server action using the bypass connection, after a valid invite or a bootstrap email.

### `seasons`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid pk | |
| `name` | text | 1–80 |
| `starts_at`, `ends_at` | timestamptz | `ends_at > starts_at` |
| `starting_bankroll` | int | default 1000 |
| `weekly_allowance` | int | default 100 |
| `forfeit` | text null | admin-set |
| `playoff_week_enabled` | boolean | default false |
| `created_by` | uuid → users | |
| `created_at` | timestamptz | |

RLS: members select. Admins insert and update. No delete.

### `invites`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid pk | |
| `code_hash` | text unique | SHA-256 of the token. The raw token is shown once |
| `created_by` | uuid → users | |
| `expires_at` | timestamptz null | |
| `max_uses` | int null | null means no cap |
| `use_count` | int | default 0 |
| `created_at` | timestamptz | |

RLS: admins select, insert, and update. No delete. The hash is not world-readable.

### `markets`

Terms (question, category, dates, proposer, proposer side) plus the state cursor `step` persists: `status`, `judge_user_id`, `judge_status`, `needs_judge`, `ruling_mode`, `vote_opens_at`, `vote_closes_at`, `claim_open_at`, `settled_outcome`, `vetoes_used`, `created_at`.

`claim_open_at` is the cursor. The `claims` table is the append-only evidence. `not_yet` nulls the cursor and leaves the claim row in place.

Checks: status list, side, judge status, ruling mode, settled outcome, `resolves_at > entry_closes_at`, question length 1–500 (cap chosen here, not in the PRD).

RLS: members select. A member may insert with `proposer_id = auth.uid()`. Proposer or admin may update. No delete. The state machine, not the policy, freezes terms once someone else has staked.

### `ledger_entries`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid pk | |
| `user_id`, `season_id` | uuid | |
| `market_id` | uuid null | |
| `amount` | int | not zero |
| `kind` | text | `starting_bankroll`, `weekly_allowance`, `stake`, `refund`, `payout` |
| `idempotency_key` | text unique | |
| `occurred_at`, `created_at` | timestamptz | |

RLS: members select. No insert, update, or delete for `authenticated`. Append-only trigger.

### `stakes`

Append-only. `market_id`, `user_id`, `season_id` (the season charged), `side`, `amount` (check `>= 10`), `created_at`. A trigger rejects a second side for the same user and market, a stake by the invited or accepted judge, and a proposer stake on the wrong side.

RLS: members select. Insert only `user_id = auth.uid()` as a member. No update or delete.

### `claims`

Append-only. `market_id`, `user_id`, `body` (1–4000), `created_at`.

RLS: members select. Insert only as a member who already has a stake on that market, `user_id = auth.uid()`.

### `judge_volunteers`

Append-only. Unique `(market_id, user_id)`.

RLS: members select. Insert only as a member with no stake on that market.

### `votes`

Append-only. `choice` in `yes`, `no`, `void`, `not_yet`. Not unique, so a changed mind is a new row. Latest per user counts.

RLS: members select. Insert only `user_id = auth.uid()`. No update or delete. Whether the vote counts is application logic.

### `rulings`

Append-only. `outcome` in `yes`, `no`, `void`. `explanation` required (1–4000). The first ruling is the one `step` applies.

RLS: members select. Insert only when `judge_id = auth.uid()` and that user is the accepted judge of the market.

### `comments`

Append-only. `body` 1–2000.

RLS: members select. Insert own comments as a member.

### `market_events`

Append-only audit. `actor_id` null for the scheduler. `type` text. `payload` jsonb.

Event types: `created`, `staked`, `raised`, `grace_started`, `locked`, `claim_filed`, `claim_returned`, `judge_invited`, `judge_volunteered`, `judge_accepted`, `judge_declined`, `judge_vetoed`, `cancel_signed`, `vote_opened`, `vote_cast`, `ruled`, `settled`, `cancelled`, `commented`.

Cancel signatures are events, not columns. The taker and the first-taker instant are derived from stakes.

RLS: members select. No client writes.

### `notifications`

`user_id`, `market_id` null, `kind`, `payload`, `read_at` null, `created_at`. Kinds used later: `allowance`, `closing`, `needs_taker`, `judge_invited`, `ruling`, `settled`.

RLS: select and update (`read_at`) only the owner. No client insert. No delete.

### Views

- `bankrolls(user_id, season_id, bankroll)` — `sum(amount)` of ledger rows with `occurred_at <= now()`.
- `points_at_risk(user_id, season_id, at_risk)` — open stakes charged to the season, dropped after season end when the market resolves later.
- `net_worth(user_id, season_id, bankroll, at_risk, net_worth)` — full outer join of the two.
- `market_roles(market_id, user_id, role, side, amount)` — proposer, taker, backer, opposer, and accepted judge.

Views are `security_invoker`, so underlying RLS applies. Realtime publication, when present, includes `markets`, `stakes`, `votes`, `comments`, and `notifications`.

## Server actions

M1 actions live in `src/actions`. Later actions are specified so M2–M4 do not invent a second API. Every write runs in `withTransaction`. Each action checks the session, then membership or admin, and returns a result object instead of throwing for expected failures.

| Action | Milestone | Who | What |
| --- | --- | --- | --- |
| `signInWithGoogle` | M1 | public | Google OAuth. The invite code goes into a short-lived httpOnly cookie that survives the round trip |
| `signOut` | M1 | session | Clears the Supabase session |
| `createInvite` | M1 | admin | Stores the hash, returns the `/invite/{token}` URL once. Default expiry 30 days, unlimited uses |
| `createSeason` | M1 | admin | Name, New York start, optional forfeit. Length and points come from constants. Posts any grants already due |
| `runAllowanceNow` | M1 | admin | Same function as the cron, for a local run |
| `createMarket` | M2 | member | Question, New York dates, side, opening stake, optional judge. Opening stake uses `evaluateStake` |
| `placeStake` | M2 | member | Join or raise. Ledger debit and stake row in one transaction. Rejects cap, minimum, bankroll, clock, judge, and wrong side |
| `inviteJudge` / `volunteerJudge` / `acceptJudge` / `declineJudge` / `vetoJudge` | M4 | as the role | Persist the row, call `step`, write `market_events` |
| `signCancellation` | M3 | proposer or taker | |
| `fileClaim` | M4 | staker, market `locked` | |
| `castVote` | M4 | member | Append a vote. Settlement ignores stakers |
| `submitRuling` | M4 | accepted judge | |
| `postComment` | M2 | member | |
| `markNotificationRead` | M6 | owner | |

Sign-in completion (callback route, not a form action) upserts `users`, promotes `BOOTSTRAP_ADMIN_EMAILS` to admin when they have no membership, consumes an invite cookie, and posts due grants.

The cron route `GET /api/cron/allowance` requires `Authorization: Bearer $CRON_SECRET`.

## Routes

| Route | Milestone | Page |
| --- | --- | --- |
| `/` | M1 | Feed shell. Tabs are links. The board is empty |
| `/login` | M1 | Google sign-in |
| `/invite/[code]` | M1 | Invite landing, then the same Google sign-in |
| `/auth/callback` | M1 | Exchange the Google OAuth code |
| `/admin` | M1 | Invite, season, allowance, bankroll table |
| `/api/cron/allowance` | M1 | Idempotent grants |
| `/bets/new` | M2 | Three steps: question, dates, stake and judge |
| `/bets/[id]` | M2 | Pool bar, odds, chips, timeline, payout slider |
| `/api/cron/step` | M3 | Once a minute, load due markets, call `step` |
| `/season` | M5 | Race chart and standings |
| `/profile/[userId]` | M5 | Record, judge record, head-to-head |
| `/archive` | M5 | Settled bets and the payout math |

Feed tabs, default first: Closing soon, Hot, New, Needs a taker, Needs a judge. M1 does not filter bets; the links only mark the shell.

## Visualization components

Not built in M1.

| Component | Library | Milestone | Shows |
| --- | --- | --- | --- |
| `PoolBar` | Motion | M2 | Yes blue `#1f4bff`, No coral `#ef5b4c`, width is the stake split, spring on change |
| `OddsTicker` | Motion | M2 | Implied probability, large numerals |
| `StakeBubbles` | d3-force | M2 | One chip per staker, area from stake |
| `PayoutPreview` | none | M2 | Slider over the user's cap. Preview uses the same `settlePool` math |
| `BetTimeline` | none | M2 | Created, today, entry close, resolution |
| `SentimentBar` | Motion | M4 | Same shape as the pool bar for yes / no / void |
| `OddsHistory` | visx | M5 | Step chart of the Yes share, one dot per stake |
| `SeasonRace` | visx | M5 | Bankroll by week |
| `StandingsTable` | none | M5 | Rank, player, bankroll, this week, record |
| `Sparkline` | visx | M5 | Profile form |

## Milestones

### M1 — this build

- Invite URL and Google sign-in, with no password field and no email link.
- SQL migration: every public table has RLS, ledger and stakes are append-only, `bankrolls` is a view.
- Seasons are 8 New York weeks, starting bankroll 1,000.
- Allowance job posts +100 on qualifying Mondays and does nothing the second time.
- Tests in this spec pass. `next build` passes.
- Shell: nav, feed tabs, empty board, login and invite pages.

### M2

- Create a bet in three steps with a live card preview.
- Stakes persist only when `evaluateStake` and the clock agree. Failures are visible on the form.
- Feed tabs return the right subsets. Closing soon is the default sort.
- Bet page shows the pool bar, stake bubbles, and payout preview.
- Realtime subscription moves the bar when someone else stakes.

### M3

- Minute cron calls `step` for markets whose entry, grace, or resolution has passed.
- No taker: grace, then refund.
- Both sides: lock, odds frozen.
- Mutual cancel refunds everyone.
- Ledger refunds use idempotency keys so a repeated cron does not double-pay.

### M4

- Judge invite, volunteer, accept before entry close, one veto inside 24h, decline.
- 72h after resolution with no ruling opens the community vote.
- Claim plus evidence. 48h vote, non-stakers only, quorum 3, tie or short vote voids, early `not_yet` returns to locked.
- Settlement writes parimutuel payouts through `settlePool`.

### M5

- Season race and odds history in visx. Standings use `net_worth`.
- Profile: record, best call, worst beat, judge record (rulings and overturns), head-to-head.
- Archive shows settled bets and the payout lines.
- `market_events` is readable on the bet.

### M6

- Web push for closing, judge, and settlement notifications.
- Motion on the pool bar and tickers.
- Record bets per week, percent taken, days to settle, percent disputed, weekly active members.
- First season can be created from `/admin` and left to run.

## Tests to write first

These are the eighteen cases in `tests/`. They cover the pure rules. M1 implements the functions, so the cases pass before the betting UI exists.

1. **Decided-rule constants and the schema contract.** Every constant matches the table above. The migration enables RLS on every public table, defines `bankrolls` as a view, makes the ledger append-only, and does not store a `bankroll` column.
2. **Season length and starting bankroll.** Eight New York weeks from Monday 2026-01-05 00:00. One 1,000 starting row. `bankrollFromLedger` is the sum, not a stored field.
3. **Monday allowance clock.** Qualifying Mondays are 00:00 America/New_York, skip the opening Monday, stop at season end, and the 2026-03-09 Monday is 04:00 UTC (EDT).
4. **Allowance idempotency and late joiners.** Planning twice with the first keys yields nothing. A member who joins Tuesday 2026-02-03 misses earlier Mondays.
5. **Entry close with no taker enters grace.** `step` does not mutate its input.
6. **Seven-day grace with no taker cancels and refunds.**
7. **Resolution sooner than seven days cancels the grace window.**
8. **Both sides lock when staking closes.**
9. **A locked market at resolution enters awaiting result, then ruling.**
10. **An accepted judge's ruling settles yes, no, or void.**
11. **Judge decline, veto, an unaccepted invite, or 72h of silence opens a 48h community vote.** A veto after 24h does not apply.
12. **Sentiment majority.** At least three counted non-staker votes. The latest vote per user counts. Staker votes do not.
13. **Tie or fewer than three counted votes settles void.**
14. **Early `not_yet` majority returns the bet to locked** and clears the claim cursor. A later tick before resolution stays locked.
15. **Mutual cancel.** Both signatures refund from open and from locked. One signature does not.
16. **Parimutuel leftover.** Rounding remainder goes to the largest winning stake; equal stakes break to the earliest.
17. **Void refunds every stake** and pays no profit.
18. **Stake limits and the late-raise clock.** Cap is 25% of net worth with `floor`. Under 10 is rejected. Over liquid bankroll is rejected. Raises close one hour before staking close; joins stay open; a taker inside the last half hour extends joins 24h; during grace only the opposite side may join.

## Resolved interpretations

- Monday 00:00 New York. The season's opening Monday pays 1,000, not 1,100.
- Mid-season joiners get 1,000 at join and future Mondays only.
- Staking close is the formula in [Staking clock](#staking-clock).
- Each stake row, including a raise, is at least 10.
- Cap uses `floor`. Payouts use `floor`, then the leftover goes to one winner.
- Leftover tie-break: largest stake, then earliest stake, then `userId`.
- "Goes quiet for 72h" is the ruling deadline after resolution. An invite that is still unaccepted at decision time is not a judge. Decline and veto fall straight through to the community vote.
- Mutual cancel is allowed in `open`, `grace`, and `locked` only.
- Points are integers.
- One community. `members.role` is `admin` or `member`.
- `not_yet` is available only when the vote closes before resolution.
- Playoff week is stored and unused while the default is false.
- Futures: the stake debit uses the season active at stake time. The payout uses the season that contains resolution.

## Record, reactions, and categories

The PRD names these and does not define them. The app uses these readings:

- **Best call:** among settled Yes/No bets the person staked on the winning side, the one with the largest profit. Profit is the payout credit minus the stake that already left the bankroll.
- **Worst beat:** among settled Yes/No bets they got wrong, the one where they lost the largest stake.
- **Record:** wins, losses, and voids on settled bets they staked. A void is a void result. A win is their side matching Yes or No.
- **Head-to-head:** settled Yes/No bets where the two people staked opposite sides. Wins and losses are from the profile person's point of view. Net is the sum of their profit on those bets.
- **Judge record:** rulings they wrote. A ruling is overturned only when the market's settled outcome differs from that ruling. A judge ruling settles the bet immediately, so overturned stays zero unless a later path changes the outcome.
- **Reactions:** 👍, 🔥, and 😬. They are append-only `market_events` of type `reacted`. The latest reaction per person counts. They are not votes.
- **Categories:** a time period derived from the resolution date and the creation time, in America/New_York. **This week** ends the next Monday 00:00 after the week of creation (weeks start Monday). **This month** is later in that calendar month. **Season-long** is after that month and must still fall on or before the season end. The create flow shows the period; it is not a free-text topic.

Local dev sign-in exists only when `NODE_ENV` is not `production`. It is a cookie for this machine so the league can be used without a Google round trip. Production returns 404 for `/dev-login`.

The bet page refreshes every 4 seconds. That is the live update when no Supabase realtime project is configured.

The season race plots each bankroll at the season start and at the end of each week. The week in progress uses the ledger as of now, so the line is visible before the first Monday. Later weeks stay empty until they start.

Browser push: `public/sw.js` shows a notification when a push message arrives. This repo does not ship VAPID keys, so nothing is sent to a push service. Judge invites and settlements write in-app alerts. The alerts page can ask this device for notification permission and show the latest alert locally.

Stakes are anonymous until the market is settled, cancelled, or void. Until then, only the staker sees their own side and amount. Everyone else sees the pool totals per side, the number of stakers, and who proposed the bet. Bubbles, card avatars, payout lines, the audit log, and profile stats (best call, worst beat, head-to-head) follow that rule. The database enforces it for the Supabase role with row policies on stakes, stake ledger lines, and stake events. Settlement or void reveals the names and amounts.

Display names are unique in the league after trim, compared case-insensitively.

## Roadmap

Not built. Later ideas:

- Notifications when a window is about to close, and when you won or lost.
- A points buy-in and a place to record the punishments the group agrees on.
- Buckets for recurring bets, such as "Tevan being late".
- Submitting a bet and getting reminders by text.
- More than one group per person.
- Community bets that anyone can join, not only the league.

## Open questions

The PRD does not say:

- Whether a season that starts Monday 00:00 should also pay +100 that minute. Spec says no.
- Whether mid-season joiners should receive back allowances. Spec says no.
- Whether "24h after the first taker" replaces entry close or extends it. Spec extends entry close when the taker arrives late, and keeps entry close when the taker arrives early.
- How to split a rounding leftover when two winners have the same stake. Spec uses the earliest stake, then user id.
- Whether a raise under 10 is allowed if the position is already at least 10. Spec says every row is at least 10.
- Whether the hero card's "300 pt cap" is a different rule. It matches 25% of a 1,200 net worth, so the rules table wins.
- What "best call", "worst beat", and head-to-head mean exactly. Resolved below.
- Reactions are mentioned and have no table. Resolved below.
- Whether categories are free text. Resolved: they are This week, This month, or Season-long.
- Whether more than one season can be active. Spec allows it; the cron grants each season that contains `now`.
- What to do with a payout if no season contains the resolution instant.
- Which season a void refund of a future is credited to. Spec uses the resolution season.
- Whether the forfeit is only text. Spec stores text and does not enforce it.
- Invite lifetime and use cap. Spec defaults to 30 days and unlimited uses.
- The Google return has to land in the browser that holds the invite cookie. `redirectTo` is `${NEXT_PUBLIC_SITE_URL}/auth/callback` when that variable is set, otherwise the request origin.
- Question length cap of 500, display name cap of 40, and comment caps are local limits.
- Sign-in is Google only. The Google client ID and secret live in Supabase, not in this repo.
