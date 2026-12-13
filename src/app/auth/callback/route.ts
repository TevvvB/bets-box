import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { googleProfileName, inviteFromRoundTrip, needsDisplayNamePrompt, safeNextPath } from "@/domain/google-auth";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { finalizeSignIn, INVITE_COOKIE, NEXT_COOKIE } from "@/server/session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const cookieStore = await cookies();
  const nextPath = safeNextPath(cookieStore.get(NEXT_COOKIE)?.value);
  if (!isSupabaseConfigured() || url.searchParams.get("error")) {
    const back = new URL("/login", url.origin);
    back.searchParams.set("error", "oauth");
    if (nextPath) back.searchParams.set("next", nextPath);
    return NextResponse.redirect(back);
  }

  const code = url.searchParams.get("code");
  const supabase = await createClient();
  const failed = !code || Boolean((await supabase.auth.exchangeCodeForSession(code)).error);
  if (failed) {
    const back = new URL("/login", url.origin);
    back.searchParams.set("error", "oauth");
    if (nextPath) back.searchParams.set("next", nextPath);
    return NextResponse.redirect(back);
  }

  const { data } = await supabase.auth.getUser();
  const inviteCode = inviteFromRoundTrip(cookieStore.get(INVITE_COOKIE)?.value, url.searchParams.get("invite"));
  let notice = "";
  let needsName = false;
  if (data.user) {
    const displayName = googleProfileName(data.user.user_metadata as { full_name?: unknown; name?: unknown });
    const result = await finalizeSignIn(data.user, {
      inviteCode,
      displayName,
      fillEmptyName: true,
    });
    if (result.invite === "invalid") notice = "notice=invite";
    needsName = needsDisplayNamePrompt(result);
  }
  cookieStore.delete(INVITE_COOKIE);
  cookieStore.delete(NEXT_COOKIE);
  if (needsName) {
    const back = new URL("/login", url.origin);
    back.searchParams.set("name", "needed");
    if (notice) back.searchParams.set("notice", "invite");
    if (nextPath) back.searchParams.set("next", nextPath);
    return NextResponse.redirect(back);
  }
  const dest = new URL(nextPath ?? "/", url.origin);
  if (!nextPath && notice) dest.searchParams.set("notice", "invite");
  return NextResponse.redirect(dest);
}
