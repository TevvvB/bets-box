import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Database = PostgresJsDatabase<typeof schema>;
type Sql = ReturnType<typeof postgres>;

const globalForDb = globalThis as unknown as { betsBoxSql?: Sql };

export function getDb(): Database {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = globalForDb.betsBoxSql ?? postgres(url, { max: 1, prepare: false });
  globalForDb.betsBoxSql = sql;
  return drizzle(sql, { schema });
}

export async function closeDb(): Promise<void> {
  if (!globalForDb.betsBoxSql) return;
  await globalForDb.betsBoxSql.end({ timeout: 5 });
  globalForDb.betsBoxSql = undefined;
}

export type DbTx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function withTransaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
  return getDb().transaction(fn);
}
