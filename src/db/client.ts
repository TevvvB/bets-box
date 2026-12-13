import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Database = PostgresJsDatabase<typeof schema>;
type Sql = ReturnType<typeof postgres>;

const globalForDb = globalThis as unknown as { betsBoxSql?: Sql; betsBoxDb?: Database };

/** One pooled client per process. max 1 matches the Supabase transaction pooler. */
export function getDb(): Database {
  if (globalForDb.betsBoxDb) return globalForDb.betsBoxDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = globalForDb.betsBoxSql ?? postgres(url, { max: 1, prepare: false, idle_timeout: 20 });
  globalForDb.betsBoxSql = sql;
  globalForDb.betsBoxDb = drizzle(sql, { schema });
  return globalForDb.betsBoxDb;
}

export async function closeDb(): Promise<void> {
  if (!globalForDb.betsBoxSql) return;
  await globalForDb.betsBoxSql.end({ timeout: 5 });
  globalForDb.betsBoxSql = undefined;
  globalForDb.betsBoxDb = undefined;
}

export type DbTx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function withTransaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
  return getDb().transaction(fn);
}
