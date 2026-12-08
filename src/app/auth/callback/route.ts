import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { finalizeSignIn, INVITE_COOKIE, NAME_COOKIE } from "@/server/session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(new URL("/login?error=link", url.origin));
  }

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const supabase = await createClient();

  let failed = !code && !(tokenHash && type);
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    failed = Boolean(error);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as EmailOtpType,
    });
    failed = Boolean(error);
  }

  if (failed) return NextResponse.redirect(new URL("/login?error=link", url.origin));

  const { data } = await supabase.auth.getUser();
  const cookieStore = await cookies();
  const inviteCode = cookieStore.get(INVITE_COOKIE)?.value;
  const displayName = cookieStore.get(NAME_COOKIE)?.value ?? null;
  let notice = "";
  if (data.user) {
    const result = await finalizeSignIn(data.user, { inviteCode, displayName });
    if (result.invite === "invalid") notice = "?notice=invite";
  }
  cookieStore.delete(INVITE_COOKIE);
  cookieStore.delete(NAME_COOKIE);
  return NextResponse.redirect(new URL(`/${notice}`, url.origin));
}
