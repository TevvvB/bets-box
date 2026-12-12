import { createHash, randomUUID } from "node:crypto";
import postgres from "postgres";
import { periodFor } from "../src/domain/period";
import { loadLocalEnv } from "./load-env.mjs";

loadLocalEnv();

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL");
  process.exit(1);
}

const sql = postgres(url, { max: 1 });

async function main() {
const hour = 60 * 60 * 1000;
const day = 24 * hour;
const now = new Date();

await sql`
  truncate table
    public.notifications,
    public.comments,
    public.votes,
    public.rulings,
    public.claims,
    public.judge_volunteers,
    public.market_events,
    public.stakes,
    public.ledger_entries,
    public.markets,
    public.invites,
    public.seasons,
    public.members,
    public.users
  restart identity cascade`;
await sql`delete from auth.users`;

const people = [
  { id: "00000000-0000-4000-8000-000000000001", email: "ada@example.com", name: "Ada", role: "admin" },
  { id: "00000000-0000-4000-8000-000000000002", email: "sam@example.com", name: "Sam", role: "member" },
  { id: "00000000-0000-4000-8000-000000000003", email: "noor@example.com", name: "Noor", role: "member" },
  { id: "00000000-0000-4000-8000-000000000004", email: "jules@example.com", name: "Jules", role: "member" },
  { id: "00000000-0000-4000-8000-000000000005", email: "priya@example.com", name: "Priya", role: "member" },
];

for (const person of people) {
  await sql`insert into auth.users (id, email) values (${person.id}, ${person.email}) on conflict (id) do nothing`;
  await sql`
    insert into public.users (id, email, display_name)
    values (${person.id}, ${person.email}, ${person.name})
    on conflict (id) do update set display_name = excluded.display_name, email = excluded.email`;
  await sql`
    insert into public.members (user_id, role, joined_at)
    values (${person.id}, ${person.role}, ${new Date(now.getTime() - 10 * day)})
    on conflict (user_id) do update set role = excluded.role`;
}

const active = await sql`
  select id from public.seasons
  where starts_at <= ${now} and ends_at > ${now}
  order by starts_at desc
  limit 1`;
let seasonId = active[0]?.id as string | undefined;
if (!seasonId) {
  seasonId = randomUUID();
  const start = new Date(now.getTime() - 2 * day);
  const end = new Date(start.getTime() + 56 * day);
  await sql`
    insert into public.seasons (id, name, starts_at, ends_at, forfeit, created_by)
    values (${seasonId}, 'Winter window', ${start}, ${end}, 'Buys the first round', ${people[0].id})`;
}
if (!seasonId) throw new Error("No season is running.");
const season = seasonId;
for (const person of people) {
  const key = `starting:${seasonId}:${person.id}`;
  await sql`
    insert into public.ledger_entries (user_id, season_id, amount, kind, idempotency_key, occurred_at)
    values (${person.id}, ${seasonId}, 1000, 'starting_bankroll', ${key}, ${new Date(now.getTime() - 2 * day)})
    on conflict (idempotency_key) do nothing`;
}

const inviteCode = "demo-join-invite";
const inviteHash = createHash("sha256").update(inviteCode).digest("hex");
await sql`
  insert into public.invites (code_hash, created_by, expires_at)
  values (${inviteHash}, ${people[0].id}, ${new Date(now.getTime() + 30 * day)})
  on conflict (code_hash) do nothing`;

const ada = people[0].id;
const sam = people[1].id;
const noor = people[2].id;
const jules = people[3].id;
const priya = people[4].id;

async function market(input: {
  id: string;
  proposer: string;
  question: string;
  category: string;
  side: "yes" | "no";
  entry: Date;
  resolve: Date;
  status: string;
  needsJudge?: boolean;
  judge?: string | null;
  judgeStatus?: string;
  rulingMode?: string | null;
  voteOpens?: Date | null;
  voteCloses?: Date | null;
  outcome?: string | null;
}) {
  const found = await sql`select 1 from public.markets where id = ${input.id}`;
  if (found.length > 0) return;
  const category = periodFor(new Date(now.getTime() - 3 * day), input.resolve);
  await sql`
    insert into public.markets (
      id, season_id, proposer_id, question, category, proposer_side,
      entry_closes_at, resolves_at, status, needs_judge, judge_user_id, judge_status,
      ruling_mode, vote_opens_at, vote_closes_at, settled_outcome, created_at
    ) values (
      ${input.id}, ${season}, ${input.proposer}, ${input.question}, ${category}, ${input.side},
      ${input.entry}, ${input.resolve}, ${input.status}, ${input.needsJudge ?? false},
      ${input.judge ?? null}, ${input.judgeStatus ?? "none"}, ${input.rulingMode ?? null},
      ${input.voteOpens ?? null}, ${input.voteCloses ?? null}, ${input.outcome ?? null},
      ${new Date(now.getTime() - 3 * day)}
    )`;
}

async function stake(marketId: string, userId: string, side: "yes" | "no", amount: number, at: Date) {
  const key = `seed-stake:${marketId}:${userId}:${amount}`;
  const existing = await sql`select 1 from public.ledger_entries where idempotency_key = ${key}`;
  if (existing.length > 0) return;
  await sql`
    insert into public.stakes (market_id, user_id, season_id, side, amount, created_at)
    values (${marketId}, ${userId}, ${season}, ${side}, ${amount}, ${at})`;
  await sql`
    insert into public.ledger_entries (user_id, season_id, market_id, amount, kind, idempotency_key, occurred_at)
    values (${userId}, ${season}, ${marketId}, ${-amount}, 'stake', ${key}, ${at})`;
}

const openTaker = "00000000-0000-4000-8000-000000000101";
const openBoth = "00000000-0000-4000-8000-000000000102";
const locked = "00000000-0000-4000-8000-000000000103";
const judgeBet = "00000000-0000-4000-8000-000000000104";
const voteOpen = "00000000-0000-4000-8000-000000000105";
const voteDue = "00000000-0000-4000-8000-000000000106";
const settled = "00000000-0000-4000-8000-000000000107";

await market({
  id: openTaker,
  proposer: sam,
  question: "Sam runs a sub-4:00 marathon by the end of the month",
  category: "Fitness",
  side: "yes",
  entry: new Date(now.getTime() + 6 * day),
  resolve: new Date(now.getTime() + 24 * day),
  status: "open",
  needsJudge: true,
});
await stake(openTaker, sam, "yes", 100, new Date(now.getTime() - 2 * hour));

await market({
  id: openBoth,
  proposer: noor,
  question: "Noor finishes the puzzle book before Sunday",
  category: "Home",
  side: "yes",
  entry: new Date(now.getTime() + 4 * day),
  resolve: new Date(now.getTime() + 12 * day),
  status: "open",
});
await stake(openBoth, noor, "yes", 80, new Date(now.getTime() - 5 * hour));
await stake(openBoth, jules, "no", 60, new Date(now.getTime() - 4 * hour));

await market({
  id: locked,
  proposer: priya,
  question: "Priya's sourdough wins the group taste test",
  category: "Food",
  side: "yes",
  entry: new Date(now.getTime() - 2 * day),
  resolve: new Date(now.getTime() + 5 * day),
  status: "locked",
});
await stake(locked, priya, "yes", 120, new Date(now.getTime() - 4 * day));
await stake(locked, sam, "no", 90, new Date(now.getTime() - 3 * day));

await market({
  id: judgeBet,
  proposer: jules,
  question: "Jules kept the group chat meme streak alive all week",
  category: "Chat",
  side: "yes",
  entry: new Date(now.getTime() - 3 * day),
  resolve: new Date(now.getTime() - 2 * hour),
  status: "ruling",
  judge: ada,
  judgeStatus: "accepted",
  rulingMode: "judge",
});
await stake(judgeBet, jules, "yes", 50, new Date(now.getTime() - 4 * day));
await stake(judgeBet, noor, "no", 70, new Date(now.getTime() - 3 * day));

const freshJudge = "00000000-0000-4000-8000-000000000108";
await market({
  id: freshJudge,
  proposer: priya,
  question: "Priya brought bagels on Friday",
  category: "Food",
  side: "yes",
  entry: new Date(now.getTime() - 5 * day),
  resolve: new Date(now.getTime() - 3 * hour),
  status: "ruling",
  judge: ada,
  judgeStatus: "accepted",
  rulingMode: "judge",
});
await stake(freshJudge, priya, "yes", 40, new Date(now.getTime() - 6 * day));
await stake(freshJudge, sam, "no", 50, new Date(now.getTime() - 5 * day));

const liveJudge = "00000000-0000-4000-8000-000000000109";
await market({
  id: liveJudge,
  proposer: jules,
  question: "Jules watered the office plant before noon",
  category: "Home",
  side: "yes",
  entry: new Date(now.getTime() - 4 * day),
  resolve: new Date(now.getTime() - hour),
  status: "ruling",
  judge: ada,
  judgeStatus: "accepted",
  rulingMode: "judge",
});
await stake(liveJudge, jules, "yes", 60, new Date(now.getTime() - 5 * day));
await stake(liveJudge, noor, "no", 40, new Date(now.getTime() - 4 * day));

const liveJudge2 = "00000000-0000-4000-8000-000000000110";
await market({
  id: liveJudge2,
  proposer: jules,
  question: "Sam sends the group photo before dinner",
  category: "Chat",
  side: "yes",
  entry: new Date(now.getTime() - 4 * day),
  resolve: new Date(now.getTime() - 90 * 60 * 1000),
  status: "ruling",
  judge: ada,
  judgeStatus: "accepted",
  rulingMode: "judge",
});
await stake(liveJudge2, jules, "yes", 45, new Date(now.getTime() - 5 * day));
await stake(liveJudge2, noor, "no", 55, new Date(now.getTime() - 4 * day));

const liveJudge3 = "00000000-0000-4000-8000-000000000111";
await market({
  id: liveJudge3,
  proposer: noor,
  question: "Noor picks the Friday movie",
  category: "Plans",
  side: "yes",
  entry: new Date(now.getTime() - 3 * day),
  resolve: new Date(now.getTime() - 40 * 60 * 1000),
  status: "ruling",
  judge: ada,
  judgeStatus: "accepted",
  rulingMode: "judge",
});
await stake(liveJudge3, noor, "yes", 35, new Date(now.getTime() - 4 * day));
await stake(liveJudge3, priya, "no", 25, new Date(now.getTime() - 3 * day));

await market({
  id: voteOpen,
  proposer: ada,
  question: "The group hike happens this Saturday",
  category: "Plans",
  side: "yes",
  entry: new Date(now.getTime() - 4 * day),
  resolve: new Date(now.getTime() - 1 * day),
  status: "ruling",
  rulingMode: "community",
  voteOpens: new Date(now.getTime() - 6 * hour),
  voteCloses: new Date(now.getTime() + 30 * hour),
});
await stake(voteOpen, ada, "yes", 40, new Date(now.getTime() - 5 * day));
await stake(voteOpen, priya, "no", 40, new Date(now.getTime() - 4 * day));
await sql`
  insert into public.votes (market_id, user_id, choice, created_at)
  select ${voteOpen}, ${sam}, 'yes', ${new Date(now.getTime() - hour)}
  where not exists (
    select 1 from public.votes where market_id = ${voteOpen} and user_id = ${sam}
  )`;

await market({
  id: voteDue,
  proposer: sam,
  question: "Sam's plant is still alive",
  category: "Home",
  side: "yes",
  entry: new Date(now.getTime() - 8 * day),
  resolve: new Date(now.getTime() - 2 * day),
  status: "ruling",
  rulingMode: "community",
  voteOpens: new Date(now.getTime() - 20 * hour),
  voteCloses: new Date(now.getTime() - hour),
});
await stake(voteDue, sam, "yes", 30, new Date(now.getTime() - 9 * day));
await stake(voteDue, jules, "no", 20, new Date(now.getTime() - 8 * day));
for (const [userId, choice] of [
  [ada, "yes"],
  [noor, "yes"],
  [priya, "yes"],
] as const) {
  await sql`
    insert into public.votes (market_id, user_id, choice, created_at)
    select ${voteDue}, ${userId}, ${choice}, ${new Date(now.getTime() - 2 * hour)}
    where not exists (
      select 1 from public.votes where market_id = ${voteDue} and user_id = ${userId}
    )`;
}

await market({
  id: settled,
  proposer: ada,
  question: "Ada called the coin-flip dinner spot",
  category: "Food",
  side: "yes",
  entry: new Date(now.getTime() - 12 * day),
  resolve: new Date(now.getTime() - 6 * day),
  status: "settled",
  outcome: "yes",
});
await stake(settled, ada, "yes", 100, new Date(now.getTime() - 12 * day));
await stake(settled, jules, "no", 80, new Date(now.getTime() - 11 * day));
await sql`
  insert into public.ledger_entries (user_id, season_id, market_id, amount, kind, idempotency_key, occurred_at)
  values (${ada}, ${season}, ${settled}, 180, 'payout', ${`payout:${settled}:${ada}:yes`}, ${new Date(now.getTime() - 6 * day)})
  on conflict (idempotency_key) do nothing`;

console.log(JSON.stringify({ seasonId, inviteCode, judgeBet, freshJudge, liveJudge, voteDue, openTaker }, null, 2));
await sql.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
