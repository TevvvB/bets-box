import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";
import { isDevAuthEnabled } from "@/lib/env";

export const metadata = { title: "Sign in" };

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 md:grid-cols-2 md:items-center">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Sign in</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">A link, not a password.</h1>
        <p className="mt-3 max-w-md text-sm leading-6 text-muted">
          Bets Box is a friends&apos; league. We email you a magic link. There is no password to
          set, and the points never become money.
        </p>
      </div>
      <section className="rounded-3xl border border-line bg-paper-2 p-6">
        <Suspense fallback={<LoginForm />}>
          <LoginWithNotice searchParams={searchParams} />
        </Suspense>
        {isDevAuthEnabled() ? (
          <p className="mt-4 text-sm">
            <Link href="/dev-login" className="font-semibold text-no underline">Local dev sign-in</Link>
            {" "}skips email. It is not available in production.
          </p>
        ) : null}
      </section>
    </main>
  );
}

async function LoginWithNotice({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const initialError =
    error === "link" ? "That sign-in link expired or was already used. Request a new one." : undefined;
  return <LoginForm initialError={initialError} />;
}
