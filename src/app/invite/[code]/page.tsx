import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";

export const metadata = { title: "You're invited" };

export default function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 md:grid-cols-2 md:items-center">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Invite</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">You&apos;re in the group.</h1>
        <p className="mt-3 max-w-md text-sm leading-6 text-muted">
          Join the league with the email you actually read. The link in that email has to be opened
          in this browser, so the invite stays attached to you.
        </p>
      </div>
      <section className="rounded-3xl border border-line bg-paper-2 p-6">
        <Suspense fallback={<p className="text-sm text-muted">Loading the invite…</p>}>
          <InviteForm params={params} />
        </Suspense>
      </section>
    </main>
  );
}

async function InviteForm({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <LoginForm inviteCode={code} />;
}
