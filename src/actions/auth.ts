"use server";

import "server-only";
import { cookies, headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { safeNextPath } from "@/domain/google-auth";
import { isDevAuthEnabled, isSupabaseConfigured, siteOrigin } from "@/lib/env";
import { cleanDisplayName } from "@/lib/names";
import { createClient } from "@/lib/supabase/server";
import { DEV_USER_COOKIE, displayNameIsTaken, INVITE_COOKIE, NEXT_COOKIE } from "@/server/session";

export type AuthFormState = {
  error?: string;
  message?: string;
};

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60,
};

export async function signInWithGoogle(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  if (!isSupabaseConfigured()) {
    return { error: "Google sign-in isn't available yet. Ask the league admin to turn on Google." };
  }
  const inviteCode = String(formData.get("inviteCode") ?? "").trim();
  const nextPath = safeNextPath(String(formData.get("next") ?? ""));
  const cookieStore = await cookies();
  if (inviteCode) cookieStore.set(INVITE_COOKIE, inviteCode, cookieOptions);
  if (nextPath) cookieStore.set(NEXT_COOKIE, nextPath, cookieOptions);
  else cookieStore.delete(NEXT_COOKIE);
  // siteOrigin prefers NEXT_PUBLIC_SITE_URL, then the request origin.
  const redirectTo = `${siteOrigin(await headers())}/auth/callback`;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (error || !data.url) {
      return { error: "Google sign-in isn't available yet. Ask the league admin to turn on Google." };
    }
    redirect(data.url);
  } catch (error) {
    unstable_rethrow(error);
    return { error: "Google sign-in didn't finish. Try again." };
  }
}

export async function renameDisplayName(name: string): Promise<AuthFormState> {
  const { getViewer } = await import("@/server/session");
  const { getDb } = await import("@/db/client");
  const { users } = await import("@/db/schema");
  const { eq } = await import("drizzle-orm");
  const viewer = await getViewer();
  if (!viewer) return { error: "Sign in first." };
  const cleaned = cleanDisplayName(name);
  if (!cleaned) return { error: "Use a name, up to 40 characters." };
  if (await displayNameIsTaken(cleaned, { userId: viewer.id })) {
    return { error: "That name is already taken. Pick another." };
  }
  await getDb().update(users).set({ displayName: cleaned }).where(eq(users.id, viewer.id));
  const { revalidatePath } = await import("next/cache");
  revalidatePath("/");
  revalidatePath(`/profile/${viewer.id}`);
  return { message: "Name saved." };
}

export async function signOut(): Promise<void> {
  const cookieStore = await cookies();
  if (isDevAuthEnabled()) cookieStore.delete(DEV_USER_COOKIE);
  if (!isSupabaseConfigured()) return;
  const supabase = await createClient();
  await supabase.auth.signOut();
}
