import Link from "next/link";
import { Suspense } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { LoginForm } from "@/components/login-form";
import { isDevAuthEnabled } from "@/lib/env";

export const metadata = { title: "You're invited" };

export default function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 md:grid-cols-2 md:items-center">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Invite</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">You&apos;re in the group.</h1>
        <p className="mt-3 max-w-md text-sm leading-6 text-muted">
          Sign in with Google in this browser. The invite stays attached to you, so a new account
          joins the league.
        </p>
      </div>
      <section className="rounded-3xl border border-line bg-paper-2 p-6">
        <Suspense fallback={<p className="text-sm text-muted">Loading the invite…</p>}>
          <InviteBody params={params} />
        </Suspense>
      </section>
    </main>
  );
}

async function InviteBody({ params }: { params: Promise<{ code: string }> }) {
  return (
    <>
      <InviteForm params={params} />
      {isDevAuthEnabled() ? <DevInvite params={params} /> : null}
    </>
  );
}

async function InviteForm({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <>
      <GoogleSignIn inviteCode={code} />
      <details className="mt-5">
        <summary className="cursor-pointer text-sm font-semibold text-muted">Email me a link instead</summary>
        <LoginForm inviteCode={code} />
      </details>
    </>
  );
}

async function DevInvite({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <p className="mt-4 text-sm">
      <Link href={`/dev-login?code=${encodeURIComponent(code)}`} className="font-semibold text-no underline">
        Join with local dev sign-in
      </Link>
    </p>
  );
}
