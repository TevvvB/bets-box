import { execSync } from "node:child_process";
import postgres from "postgres";

const adminUrl = "postgresql://betsbox:betsbox@127.0.0.1:5432/postgres";
const databaseUrl = "postgresql://betsbox:betsbox@127.0.0.1:5432/betsbox_e2e";
const adminId = "00000000-0000-4000-8000-0000000000a1";

export default async function globalSetup() {
  const admin = postgres(adminUrl, { max: 1 });
  await admin.unsafe(`
    select pg_terminate_backend(pid)
    from pg_stat_activity
    where datname = 'betsbox_e2e' and pid <> pg_backend_pid()
  `);
  await admin.unsafe("drop database if exists betsbox_e2e");
  await admin.unsafe("create database betsbox_e2e");
  await admin.end();

  execSync("node scripts/migrate.mjs", {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "inherit",
  });

  const db = postgres(databaseUrl, { max: 1 });
  await db`insert into auth.users (id, email) values (${adminId}, ${"ada@e2e.betsbox.test"})`;
  await db`update public.users set display_name = ${"Ada"} where id = ${adminId}`;
  await db`insert into public.members (user_id, role) values (${adminId}, ${"admin"})`;
  await db`
    insert into public.ledger_entries (user_id, amount, kind, idempotency_key, occurred_at)
    values (${adminId}, 1000, 'starting_bankroll', ${"starting:" + adminId}, now())
  `;
  await db.end();
}
