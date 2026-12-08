"use server";

import "server-only";
import { headers } from "next/headers";
import {
  PLAYOFF_WEEK_ENABLED_DEFAULT,
  STARTING_BANKROLL_PTS,
  WEEKLY_ALLOWANCE_PTS,
} from "@/domain/rules";
import { formatNewYorkDate, seasonEndsAt, zonedLocalInputToUtc } from "@/domain/time";
import { withTransaction } from "@/db/client";
import { invites, seasons } from "@/db/schema";
import { isDatabaseConfigured, siteOrigin } from "@/lib/env";
import { postDueGrants } from "@/server/grants";
import { getViewer, inviteExpiry, newInviteCode, hashInviteCode } from "@/server/session";

export type FormState = { error?: string; message?: string; url?: string };

async function requireAdmin() {
  const viewer = await getViewer();
  if (!viewer) return { error: "Sign in first." as const, viewer: null };
  if (!viewer.databaseConfigured || !isDatabaseConfigured()) {
    return { error: "Connect DATABASE_URL and run the migration first." as const, viewer: null };
  }
  if (!viewer.schemaReady) {
    return { error: "The database schema isn't migrated yet. Run npm run db:migrate." as const, viewer: null };
  }
  if (viewer.role !== "admin") return { error: "Only a league admin can do that." as const, viewer: null };
  return { error: null, viewer };
}

export async function createInvite(_prev: FormState, _formData: FormData): Promise<FormState> {
  const gate = await requireAdmin();
  if (gate.error || !gate.viewer) return { error: gate.error ?? "Sign in first." };

  const code = newInviteCode();
  const adminId = gate.viewer.id;
  try {
    await withTransaction(async (tx) => {
      await tx.insert(invites).values({
        codeHash: hashInviteCode(code),
        createdBy: adminId,
        expiresAt: inviteExpiry(),
      });
    });
  } catch {
    return { error: "Could not save the invite. Check the database and try again." };
  }

  const origin = siteOrigin(await headers());
  return {
    url: `${origin}/invite/${code}`,
    message: "Share this link once. It expires in 30 days.",
  };
}

export async function createSeason(_prev: FormState, formData: FormData): Promise<FormState> {
  const gate = await requireAdmin();
  if (gate.error || !gate.viewer) return { error: gate.error ?? "Sign in first." };

  const name = String(formData.get("name") ?? "").trim();
  const startsAtLocal = String(formData.get("startsAt") ?? "");
  const forfeit = String(formData.get("forfeit") ?? "").trim();
  if (name.length < 1 || name.length > 80) return { error: "Give the season a name, up to 80 characters." };
  if (forfeit.length > 200) return { error: "Keep the forfeit under 200 characters." };

  let startsAt: Date;
  try {
    startsAt = zonedLocalInputToUtc(startsAtLocal);
  } catch {
    return { error: "Choose a start date and time." };
  }
  const endsAt = seasonEndsAt(startsAt);
  const adminId = gate.viewer.id;

  let inserted: { grants: number };
  try {
    inserted = await withTransaction(async (tx) => {
      await tx.insert(seasons).values({
        name,
        startsAt,
        endsAt,
        startingBankroll: STARTING_BANKROLL_PTS,
        weeklyAllowance: WEEKLY_ALLOWANCE_PTS,
        forfeit: forfeit || null,
        playoffWeekEnabled: PLAYOFF_WEEK_ENABLED_DEFAULT,
        createdBy: adminId,
      });
      const grants = await postDueGrants(new Date(), tx);
      return { grants: grants.inserted };
    });
  } catch {
    return { error: "Could not create the season. Check the database and try again." };
  }

  return {
    message: `${name} runs until ${formatNewYorkDate(endsAt)} in New York. Posted ${inserted.grants} ledger ${inserted.grants === 1 ? "row" : "rows"}.`,
  };
}

export async function runAllowanceNow(_prev: FormState, _formData: FormData): Promise<FormState> {
  const gate = await requireAdmin();
  if (gate.error) return { error: gate.error };
  try {
    const result = await postDueGrants(new Date());
    return {
      message:
        result.inserted === 0
          ? "No grants were due. Mondays that were already posted stay put."
          : `Posted ${result.inserted} ledger ${result.inserted === 1 ? "row" : "rows"}.`,
    };
  } catch {
    return { error: "Could not post grants. Check the database and try again." };
  }
}

