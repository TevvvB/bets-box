import { Suspense } from "react";
import Link from "next/link";
import { AllowanceForm, InviteForm, SeasonForm } from "@/components/admin-forms";
import { formatPoints } from "@/lib/names";
import { TIME_ZONE } from "@/domain/rules";
import { formatNewYorkDate, seasonEndsAt } from "@/domain/time";
import { formatInTimeZone } from "date-fns-tz";
import { loadDesk } from "@/server/desk";

export const metadata = { title: "League desk" };

export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-8">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Admin</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">League desk</h1>
      </div>
      <Suspense fallback={<p className="text-sm text-muted">Opening the desk…</p>}>
        <Desk />
      </Suspense>
    </main>
  );
}

async function Desk() {
  const { viewer, seasons, balances, schemaReady } = await loadDesk();

  if (!viewer) {
    return (
      <p className="text-sm">
        <Link href="/login" className="link font-semibold underline">
          Sign in
        </Link>{" "}
        with the admin email.
      </p>
    );
  }

  if (!viewer.databaseConfigured || !schemaReady) {
    return (
      <p role="status" className="max-w-xl text-sm leading-6">
        Signed in as {viewer.email}. Set <code>DATABASE_URL</code> and run{" "}
        <code>npm run db:migrate</code> before creating a season.
      </p>
    );
  }

  if (viewer.role !== "admin") {
    return <p className="text-sm">This desk is for the league admin. You&apos;re in as a member.</p>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-3xl border border-line bg-paper-2 p-5">
        <h2 className="text-lg font-semibold">Invite</h2>
        <div className="mt-4">
          <InviteForm />
        </div>
      </section>
      <section className="rounded-3xl border border-line bg-paper-2 p-5">
        <h2 className="text-lg font-semibold">Season</h2>
        <div className="mt-4">
          <SeasonForm
            defaultStart={formatInTimeZone(new Date(), TIME_ZONE, "yyyy-MM-dd'T'HH:mm")}
            defaultEnd={formatInTimeZone(seasonEndsAt(new Date()), TIME_ZONE, "yyyy-MM-dd'T'HH:mm")}
          />
        </div>
      </section>
      <section className="rounded-3xl border border-line bg-paper-2 p-5 lg:col-span-2">
        <h2 className="text-lg font-semibold">Allowance</h2>
        <div className="mt-4">
          <AllowanceForm />
        </div>
        {seasons.length === 0 ? (
          <p className="mt-6 text-sm text-muted">No seasons yet.</p>
        ) : (
          <ul className="mt-6 flex flex-col gap-2 text-sm">
            {seasons.map((season) => (
              <li key={season.id}>
                <span className="font-semibold">{season.name}</span>
                <span className="text-muted">
                  {" "}
                  · {formatNewYorkDate(season.startsAt)} to {formatNewYorkDate(season.endsAt)}
                  {season.forfeit ? ` · forfeit: ${season.forfeit}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
        {balances.length > 0 ? (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Bankrolls from the ledger view</caption>
              <thead>
                <tr className="text-muted">
                  <th className="py-2 pr-4 font-medium">Player</th>
                  <th className="py-2 font-medium">Bankroll</th>
                </tr>
              </thead>
              <tbody>
                {balances.map((row) => (
                  <tr key={row.email} className="border-t border-line">
                    <td className="py-2 pr-4">{row.displayName ?? row.email}</td>
                    <td className="py-2 font-mono">{formatPoints(row.bankroll)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  );
}
