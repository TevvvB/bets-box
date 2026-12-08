import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { loadLocalEnv } from "./load-env.mjs";

loadLocalEnv();

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL (or DIRECT_URL) before migrating.");
  process.exit(1);
}

const sql = postgres(url, { max: 1 });

await sql.unsafe(`
  create table if not exists public.schema_migrations (
    filename text primary key,
    applied_at timestamptz not null default now()
  )
`);

const files = readdirSync("drizzle/migrations")
  .filter((name) => name.endsWith(".sql"))
  .sort();

for (const file of files) {
  const done = await sql`select 1 from public.schema_migrations where filename = ${file}`;
  if (done.length > 0) {
    console.log(`skip ${file}`);
    continue;
  }
  const body = readFileSync(`drizzle/migrations/${file}`, "utf8");
  await sql.begin(async (tx) => {
    await tx.unsafe(body);
    await tx`insert into public.schema_migrations (filename) values (${file})`;
  });
  console.log(`applied ${file}`);
}

await sql.end();
