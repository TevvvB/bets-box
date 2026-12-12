import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { LoginForm } from "@/components/login-form";
import { RenameForm } from "@/components/rename-form";
import { oauthErrorMessage } from "@/domain/google-auth";
import { isDevAuthEnabled } from "@/lib/env";
import { getViewer } from "@/server/session";

export const metadata = { title: "Sign in" };

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; name?: string; notice?: string }>;
}) {
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 md:grid-cols-2 md:items-center">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Sign in</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">Sign in with Google.</h1>
        <p className="mt-3 max-w-md text-sm leading-6 text-muted">
          Friends join with the Google account they already use. An email link is still there if
          Google isn&apos;t available. The points never become money.
        </p>
      </div>
      <section className="rounded-3xl border border-line bg-paper-2 p-6">
        <Suspense fallback={<p className="text-sm text-muted">Loading sign-in…</p>}>
          <LoginPanel searchParams={searchParams} />
        </Suspense>
        {isDevAuthEnabled() ? (
          <p className="mt-4 text-sm">
            <Link href="/dev-login" className="font-semibold text-no underline">Local dev sign-in</Link>
            {" "}skips Google. It is not available in production.
          </p>
        ) : null}
      </section>
    </main>
  );
}

async function LoginPanel({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; name?: string; notice?: string }>;
}) {
  const { error, name, notice } = await searchParams;
  const viewer = name === "needed" ? await getViewer() : null;
  if (viewer?.displayName?.trim()) redirect("/");
  const initialError = error ? oauthErrorMessage(error) : undefined;
  return (
    <>
      {notice === "invite" ? (
        <p role="status" className="mb-4 text-sm text-no">That invite was missing or expired. Pick a name, then open a fresh invite to join.</p>
      ) : null}
      {viewer ? (
        <div>
          <h2 className="text-lg font-semibold">Choose a display name</h2>
          <p className="mt-1 text-sm text-muted">
            Google didn&apos;t give a name the league can use, or that name is already taken.
          </p>
          <RenameForm current="" redirectTo="/" />
        </div>
      ) : (
        <>
          <GoogleSignIn initialError={initialError} />
          <details className="mt-5">
            <summary className="cursor-pointer text-sm font-semibold text-muted">Email me a link instead</summary>
            <LoginForm />
          </details>
        </>
      )}
    </>
  );
}
