import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { devJoin, devSignIn } from "@/actions/bets";
import { safeNextPath } from "@/domain/google-auth";
import { isDevAuthEnabled } from "@/lib/env";
import { loadMembers } from "@/server/board";

export const metadata = { title: "Local dev sign-in" };

export default function DevLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; error?: string; next?: string }>;
}) {
  return (
    <Suspense fallback={<main className="px-4 py-8">Loading local sign-in…</main>}>
      <DevLogin searchParams={searchParams} />
    </Suspense>
  );
}

async function DevLogin({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; error?: string; next?: string }>;
}) {
  await connection();
  if (!isDevAuthEnabled()) notFound();
  const { code, error, next } = await searchParams;
  const dest = safeNextPath(next) ?? "/";
  const people = await loadMembers();
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-8">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-no">Local only</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Dev sign-in</h1>
        <p className="mt-2 text-sm text-muted">
          This page does not exist in production. It skips magic-link email so the league can be clicked through on this machine.
        </p>
        {error ? <p role="alert" className="mt-2 text-sm text-no">{error === "1" ? "That invite did not work. Check the code and try again." : error}</p> : null}
      </div>
      <section className="rounded-3xl border border-line bg-paper-2 p-4">
        <h2 className="font-semibold">Friends already in</h2>
        <ul className="mt-3 flex flex-col gap-2">
          {people.map((person) => (
            <li key={person.id}>
              <form
                action={async () => {
                  "use server";
                  await devSignIn(person.id);
                  redirect(dest);
                }}
              >
                <button className="button button-quiet w-full" type="submit">
                  {person.name ?? person.email}
                </button>
              </form>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-3xl border border-line bg-paper-2 p-4">
        <h2 className="font-semibold">Join with an invite</h2>
        <form
          className="mt-3 flex flex-col gap-3"
          action={async (formData) => {
            "use server";
            const result = await devJoin(
              String(formData.get("code") ?? ""),
              String(formData.get("email") ?? ""),
              String(formData.get("name") ?? ""),
            );
            if (result.error) {
              const back = new URLSearchParams();
              const inviteCode = String(formData.get("code") ?? "");
              if (inviteCode) back.set("code", inviteCode);
              back.set("error", result.error);
              if (dest !== "/") back.set("next", dest);
              redirect(`/dev-login?${back.toString()}`);
            }
            redirect(dest);
          }}
        >
          <label className="field" htmlFor="code">
            Invite code
            <input id="code" name="code" defaultValue={code ?? ""} required />
          </label>
          <label className="field" htmlFor="email">
            Email
            <input id="email" name="email" type="email" required />
          </label>
          <label className="field" htmlFor="name">
            Name
            <input id="name" name="name" required maxLength={40} />
          </label>
          <button className="button w-fit" type="submit">Join</button>
        </form>
      </section>
    </main>
  );
}
