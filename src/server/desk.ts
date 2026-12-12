import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bankrolls, seasons, users } from "@/db/schema";
import { isDatabaseConfigured } from "@/lib/env";
import { getViewer, type Viewer } from "@/server/session";

export type DeskBalance = {
  displayName: string | null;
  email: string;
  bankroll: number;
};

export async function loadDesk(): Promise<{
  viewer: Viewer | null;
  seasons: (typeof seasons.$inferSelect)[];
  balances: DeskBalance[];
  schemaReady: boolean;
}> {
  const viewer = await getViewer();
  if (!viewer || !isDatabaseConfigured() || !viewer.schemaReady) {
    return { viewer, seasons: [], balances: [], schemaReady: viewer?.schemaReady ?? false };
  }
  try {
    const db = getDb();
    const seasonRows = await db.select().from(seasons).orderBy(asc(seasons.startsAt));
    const balances = await db
      .select({
        displayName: users.displayName,
        email: users.email,
        bankroll: bankrolls.bankroll,
      })
      .from(bankrolls)
      .innerJoin(users, eq(users.id, bankrolls.userId))
      .orderBy(asc(users.email));
    return { viewer, seasons: seasonRows, balances, schemaReady: true };
  } catch {
    return { viewer, seasons: [], balances: [], schemaReady: false };
  }
}
