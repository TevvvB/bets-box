"use server";

import "server-only";
import { cookies, headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { isDevAuthEnabled, isSupabaseConfigured, siteOrigin } from "@/lib/env";
import { cleanDisplayName } from "@/lib/names";
import { createClient } from "@/lib/supabase/server";
import { DEV_USER_COOKIE, displayNameIsTaken, INVITE_COOKIE, NAME_COOKIE } from "@/server/session";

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
    return { error: "Google sign-in isn't available yet. Use the email link." };
  }
  const inviteCode = String(formData.get("inviteCode") ?? "").trim();
  const cookieStore = await cookies();
  if (inviteCode) cookieStore.set(INVITE_COOKIE, inviteCode, cookieOptions);
  const origin = siteOrigin(await headers());
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${origin}/auth/callback` },
    });
    if (error || !data.url) {
      return { error: "Google sign-in isn't available yet. Use the email link, or ask the league admin to turn on Google." };
    }
    redirect(data.url);
  } catch (error) {
    unstable_rethrow(error);
    return { error: "Google sign-in didn't finish. Try again, or use the email link." };
  }
}

export async function requestMagicLink(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = z.email().safeParse(String(formData.get("email") ?? "").trim());
  if (!parsed.success) return { error: "Enter a valid email address." };
  if (!isSupabaseConfigured()) {
    return {
      error:
        "Magic link isn't configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    };
  }

  const displayName = cleanDisplayName(String(formData.get("displayName") ?? ""));
  if (displayName && (await displayNameIsTaken(displayName, { email: parsed.data }))) {
    return { error: "That name is already taken. Pick another." };
  }
  const inviteCode = String(formData.get("inviteCode") ?? "").trim();
  const cookieStore = await cookies();
  if (displayName) cookieStore.set(NAME_COOKIE, displayName, cookieOptions);
  else cookieStore.delete(NAME_COOKIE);
  if (inviteCode) cookieStore.set(INVITE_COOKIE, inviteCode, cookieOptions);

  const origin = siteOrigin(await headers());
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) return { error: "Could not send the link. Try again in a minute." };
  return { message: "Check your email for a sign-in link. It expires shortly." };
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
