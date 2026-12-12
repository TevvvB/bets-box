import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { googleProfileName, inviteFromRoundTrip, needsDisplayNamePrompt } from "@/domain/google-auth";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { finalizeSignIn, INVITE_COOKIE } from "@/server/session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!isSupabaseConfigured() || url.searchParams.get("error")) {
    return NextResponse.redirect(new URL("/login?error=oauth", url.origin));
  }

  const code = url.searchParams.get("code");
  const supabase = await createClient();
  const failed = !code || Boolean((await supabase.auth.exchangeCodeForSession(code)).error);
  if (failed) return NextResponse.redirect(new URL("/login?error=oauth", url.origin));

  const { data } = await supabase.auth.getUser();
  const cookieStore = await cookies();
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
  const query = [needsName ? "name=needed" : "", notice].filter(Boolean).join("&");
  const path = needsName ? `/login${query ? `?${query}` : ""}` : `/${notice ? `?${notice}` : ""}`;
  return NextResponse.redirect(new URL(path, url.origin));
}
