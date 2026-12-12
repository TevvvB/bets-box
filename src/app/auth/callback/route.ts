import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { googleProfileName, inviteFromRoundTrip, needsDisplayNamePrompt } from "@/domain/google-auth";
import { isSupabaseConfigured } from "@/lib/env";
import { cleanDisplayName } from "@/lib/names";
import { createClient } from "@/lib/supabase/server";
import { finalizeSignIn, INVITE_COOKIE, NAME_COOKIE } from "@/server/session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(new URL("/login?error=link", url.origin));
  }
  if (url.searchParams.get("error")) {
    return NextResponse.redirect(new URL("/login?error=oauth", url.origin));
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
  const inviteCode = inviteFromRoundTrip(cookieStore.get(INVITE_COOKIE)?.value, url.searchParams.get("invite"));
  const typedName = cleanDisplayName(cookieStore.get(NAME_COOKIE)?.value ?? "");
  let notice = "";
  let needsName = false;
  if (data.user) {
    const displayName = typedName ?? googleProfileName(data.user.user_metadata as { full_name?: unknown; name?: unknown });
    const result = await finalizeSignIn(data.user, {
      inviteCode,
      displayName,
      fillEmptyName: !typedName,
    });
    if (result.invite === "invalid") notice = "notice=invite";
    needsName = needsDisplayNamePrompt(result);
  }
  cookieStore.delete(INVITE_COOKIE);
  cookieStore.delete(NAME_COOKIE);
  const query = [needsName ? "name=needed" : "", notice].filter(Boolean).join("&");
  const path = needsName ? `/login${query ? `?${query}` : ""}` : `/${notice ? `?${notice}` : ""}`;
  return NextResponse.redirect(new URL(path, url.origin));
}
