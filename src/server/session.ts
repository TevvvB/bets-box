import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { nameToStore } from "@/domain/google-auth";
import { activeSeason } from "@/domain/time";
import type { DbTx } from "@/db/client";
import { withTransaction } from "@/db/client";
import { getDb } from "@/db/client";
import { bankrolls, invites, members, seasons, users } from "@/db/schema";
import { bootstrapAdminEmails, isDatabaseConfigured, isDevAuthEnabled, isSupabaseConfigured } from "@/lib/env";
import { cleanDisplayName, displayNameKey } from "@/lib/names";
import { createClient } from "@/lib/supabase/server";
import { postDueGrants } from "@/server/grants";

export const INVITE_COOKIE = "bb_invite";
export const NAME_COOKIE = "bb_display_name";
export const DEV_USER_COOKIE = "bb_dev_user";

const INVITE_DAYS = 30;

export type Viewer = {
  id: string;
  email: string;
  displayName: string | null;
  role: "admin" | "member" | null;
  bankroll: number | null;
  seasonName: string | null;
  databaseConfigured: boolean;
  schemaReady: boolean;
};

export function hashInviteCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export function newInviteCode(): string {
  return randomBytes(18).toString("base64url");
}

export async function loadViewerById(userId: string): Promise<Viewer | null> {
  try {
    const db = getDb();
    const [profile] = await db
      .select({
        email: users.email,
        displayName: users.displayName,
        role: members.role,
      })
      .from(users)
      .leftJoin(members, eq(members.userId, users.id))
      .where(eq(users.id, userId))
      .limit(1);
    if (!profile) return null;
    const seasonRows = await db.select().from(seasons);
    const current = activeSeason(seasonRows, new Date());
    let bankroll: number | null = null;
    if (current && profile.role) {
      const [balance] = await db
        .select({ bankroll: bankrolls.bankroll })
        .from(bankrolls)
        .where(and(eq(bankrolls.userId, userId), eq(bankrolls.seasonId, current.id)))
        .limit(1);
      bankroll = balance?.bankroll ?? 0;
    }
    return {
      id: userId,
      email: profile.email,
      displayName: profile.displayName,
      role: profile.role ?? null,
      bankroll,
      seasonName: current?.name ?? null,
      databaseConfigured: true,
      schemaReady: true,
    };
  } catch {
    return null;
  }
}

export async function getViewer(): Promise<Viewer | null> {
  const cookieStore = await cookies();
  if (isDevAuthEnabled() && isDatabaseConfigured()) {
    const devId = cookieStore.get(DEV_USER_COOKIE)?.value;
    if (devId) {
      const devViewer = await loadViewerById(devId);
      if (devViewer) return devViewer;
    }
  }
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user?.email) return null;
    const base = {
      id: user.id,
      email: user.email,
      displayName: null as string | null,
      role: null as Viewer["role"],
      bankroll: null as number | null,
      seasonName: null as string | null,
    };
    if (!isDatabaseConfigured()) {
      return { ...base, databaseConfigured: false, schemaReady: false };
    }

    try {
      const db = getDb();
      const [profile] = await db
        .select({
          displayName: users.displayName,
          role: members.role,
        })
        .from(users)
        .leftJoin(members, eq(members.userId, users.id))
        .where(eq(users.id, user.id))
        .limit(1);

      const seasonRows = await db.select().from(seasons);
      const current = activeSeason(seasonRows, new Date());
      let bankroll: number | null = null;
      if (current && profile?.role) {
        const [balance] = await db
          .select({ bankroll: bankrolls.bankroll })
          .from(bankrolls)
          .where(and(eq(bankrolls.userId, user.id), eq(bankrolls.seasonId, current.id)))
          .limit(1);
        bankroll = balance?.bankroll ?? 0;
      }

      return {
        ...base,
        displayName: profile?.displayName ?? null,
        role: profile?.role ?? null,
        bankroll,
        seasonName: current?.name ?? null,
        databaseConfigured: true,
        schemaReady: true,
      };
    } catch {
      return { ...base, databaseConfigured: true, schemaReady: false };
    }
  } catch {
    return null;
  }
}

export type InviteResult = "none" | "joined" | "invalid";

export async function displayNameIsTaken(name: string, except?: { userId?: string; email?: string }): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const key = displayNameKey(name);
  if (!key) return false;
  const db = getDb();
  const rows = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(sql`lower(trim(${users.displayName})) = ${key}`);
  return rows.some((row) => row.id !== except?.userId && row.email.toLowerCase() !== except?.email?.toLowerCase());
}

export async function finalizeSignIn(
  user: { id: string; email?: string | null },
  options: { inviteCode?: string; displayName?: string | null; fillEmptyName?: boolean },
): Promise<{ invite: InviteResult; nameTaken: boolean; hasDisplayName: boolean }> {
  const email = user.email;
  if (!email) return { invite: "none", nameTaken: false, hasDisplayName: false };
  if (!isDatabaseConfigured()) {
    return { invite: options.inviteCode ? "invalid" : "none", nameTaken: false, hasDisplayName: false };
  }

  const displayName = options.displayName ? cleanDisplayName(options.displayName) : null;
  const now = new Date();

  return withTransaction(async (tx) => {
    const [current] = await tx
      .select({ displayName: users.displayName })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    const key = displayName ? displayNameKey(displayName) : "";
    const owners = key
      ? await tx
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(trim(${users.displayName})) = ${key}`)
      : [];
    const nameTaken = owners.some((owner) => owner.id !== user.id);
    const storedName = nameToStore({
      proposed: displayName,
      existing: current?.displayName,
      taken: nameTaken,
      fillEmptyOnly: Boolean(options.fillEmptyName),
    });
    await tx
      .insert(users)
      .values({ id: user.id, email, ...(storedName ? { displayName: storedName } : {}) })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email,
          ...(storedName ? { displayName: storedName } : {}),
        },
      });

    const [existing] = await tx
      .select({ role: members.role })
      .from(members)
      .where(eq(members.userId, user.id))
      .limit(1);

    if (!existing && bootstrapAdminEmails().includes(email.toLowerCase())) {
      await tx.insert(members).values({ userId: user.id, role: "admin", joinedAt: now });
    }

    let invite: InviteResult = "none";
    const [membership] = await tx
      .select({ userId: members.userId })
      .from(members)
      .where(eq(members.userId, user.id))
      .limit(1);

    if (!membership && options.inviteCode) {
      const consumed = await consumeInvite(tx, options.inviteCode, now);
      if (consumed) {
        await tx.insert(members).values({ userId: user.id, role: "member", joinedAt: now });
        invite = "joined";
      } else {
        invite = "invalid";
      }
    }

    await postDueGrants(now, tx);
    const [stored] = await tx
      .select({ displayName: users.displayName })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    return { invite, nameTaken, hasDisplayName: Boolean(stored?.displayName?.trim()) };
  });
}

async function consumeInvite(tx: DbTx, code: string, now: Date): Promise<boolean> {
  const [invite] = await tx
    .select({ id: invites.id })
    .from(invites)
    .where(eq(invites.codeHash, hashInviteCode(code)))
    .limit(1);
  if (!invite) return false;

  const consumed = await tx
    .update(invites)
    .set({ useCount: sql`${invites.useCount} + 1` })
    .where(
      and(
        eq(invites.id, invite.id),
        or(isNull(invites.maxUses), lt(invites.useCount, invites.maxUses)),
        or(isNull(invites.expiresAt), gt(invites.expiresAt, now)),
      ),
    )
    .returning({ id: invites.id });
  return consumed.length > 0;
}

export function inviteExpiry(from = new Date()): Date {
  return new Date(from.getTime() + INVITE_DAYS * 24 * 60 * 60 * 1000);
}
