"use server";

import "server-only";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { isDevAuthEnabled, isSupabaseConfigured, siteOrigin } from "@/lib/env";
import { cleanDisplayName } from "@/lib/names";
import { createClient } from "@/lib/supabase/server";
import { DEV_USER_COOKIE, INVITE_COOKIE, NAME_COOKIE } from "@/server/session";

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

export async function signOut(): Promise<void> {
  const cookieStore = await cookies();
  if (isDevAuthEnabled()) cookieStore.delete(DEV_USER_COOKIE);
  if (!isSupabaseConfigured()) return;
  const supabase = await createClient();
  await supabase.auth.signOut();
}
