# Bets Box

A points-only betting league for a friend group. No real money. Milestone 1 is the invite, magic-link sign-in, the ledger, seasons, and the Monday allowance. The betting board itself is the empty shell you see after login.

Rules and the state machine live in [SPEC.md](SPEC.md). Every number in the PRD's decided-rules table is a named constant in `src/domain/rules.ts`.

## What runs without a database

`npm install` and `npm run dev` render the feed, the login form, and an invite page. Google sign-in, the email-link backup, creating a season, and posting points need the env vars below.

`npm test` does not need Postgres. It checks the state machine, parimutuel payout, stake caps, and the allowance calendar.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Next.js dev server |
| `npm test` | The 18 rule tests |
| `npm run build` | Production build |
| `npm run db:migrate` | Apply `drizzle/migrations` to `DIRECT_URL` or `DATABASE_URL` |
| `npm run allowance` | Post any starting bankrolls and Monday grants that are due |

## Environment

Copy `.env.example` to `.env`.

| Variable | Required to | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Google sign-in and email links | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Google sign-in and email links | Public |
| `DATABASE_URL` | ledger, seasons, invites | Server only. Role must bypass RLS. On Vercel use the Supabase pooler (port 6543). The app sets `prepare: false` |
| `DIRECT_URL` | migrations, optional | Direct Postgres URL (port 5432) when `DATABASE_URL` is a transaction pooler. `db:migrate` prefers this |
| `CRON_SECRET` | allowance and lifecycle crons | `Authorization: Bearer <secret>` on `GET /api/cron/allowance` and `GET /api/cron/step` |
| `NEXT_PUBLIC_SITE_URL` | magic-link redirect | No trailing slash, e.g. `https://bets.example.com` |
| `BOOTSTRAP_ADMIN_EMAILS` | first admin | Comma-separated. First sign-in with no membership becomes admin |
| `SUPABASE_SERVICE_ROLE_KEY` | later admin APIs | Provision it now. M1 does not read it. Never send it to the browser |

## Local Supabase

This app does not ship a running database. The Supabase CLI local stack needs Docker.

```bash
npx supabase init
npx supabase start
npx supabase status
npm run db:migrate
npm run dev
```

`supabase status` prints the API URL, anon key, and database URL to copy into `.env`. Add `http://localhost:3000/auth/callback` to the auth redirect allow list. Magic-link mail shows up in the local Inbucket UI from that same status output.

There is no password form. Friends sign in with Google. An email link is the backup.

## What the owner has to provision

1. **Supabase project** (or the local CLI stack).
   - Enable the Google provider (client ID and secret stay in Supabase, not in this repo) and email magic links as a backup.
   - Auth → URL configuration → add `http://localhost:3000/auth/callback` and `https://<your-domain>/auth/callback`.
   - Copy the project URL, anon key, service role key, and both database URLs (pooler and direct).
2. **Run the migration** against the direct database URL: `npm run db:migrate`. That creates the tables, RLS, the append-only ledger, and the `bankrolls` view.
3. **Vercel project** linked to this repo. Set every variable in `.env.example`.
   - `DATABASE_URL`: transaction pooler.
   - `DIRECT_URL`: direct connection, used when you migrate from a machine, not from the Vercel function.
   - `NEXT_PUBLIC_SITE_URL`: the production origin.
   - `CRON_SECRET`: a long random string. Vercel Cron sends it as a bearer token.
   - `BOOTSTRAP_ADMIN_EMAILS`: your email.
4. **Deploy.** `vercel.json` calls `/api/cron/allowance` once a day at 10:15 UTC, which is after Monday 00:00 in both EST and EDT. The job is idempotent, so the other six days insert nothing. Hobby plans cannot run a per-minute cron, so the lifecycle clock is `scripts/supabase-cron.sql`: after the site has a URL, run that SQL in Supabase so pg_cron calls `GET /api/cron/step` every minute with the same bearer token.
5. **Sign in once** with the bootstrap email. You become the admin. Open `/admin`, create an invite link, and create the season. The start time is read as America/New_York. The season lasts 8 weeks. Each member gets 1,000 pts, then +100 on later Mondays.

## Time

Season boundaries and the Monday allowance use `America/New_York`. Bet windows in the state machine are elapsed durations (7 days, 24 hours, 1 hour, 72 hours, 48 hours). Instants are stored as `timestamptz`.

## Milestone 1 scope

Included: invite link, Google sign-in, email-link backup, Drizzle schema and SQL migration with RLS, seasons, append-only ledger, bankroll view, allowance job, nav, and an empty feed.

`/dev-login` exists only when `NODE_ENV` is not `production`. A production build returns 404 for it and does not read seeded rows. The first sign-in by an address in `BOOTSTRAP_ADMIN_EMAILS` becomes the league admin and can open the first season and invite from `/admin`.
