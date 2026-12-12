import Link from "next/link";
import { Suspense } from "react";
import { Sparkline } from "@/components/charts";
import { RenameForm } from "@/components/rename-form";
import { loadProfile } from "@/server/board";
import { getViewer } from "@/server/session";

export default function ProfilePage({ params }: { params: Promise<{ userId: string }> }) {
  return (
    <Suspense fallback={<main className="px-4 py-8">Loading profile…</main>}>
      <Profile params={params} />
    </Suspense>
  );
}

async function Profile({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const [profile, viewer] = await Promise.all([loadProfile(userId), getViewer()]);
  if (!profile) return <main className="px-4 py-8">No profile.</main>;
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Profile</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{profile.name}</h1>
        <p className="mt-1 font-mono text-sm">{profile.record.wins}-{profile.record.losses}-{profile.record.voids}</p>
        <Sparkline points={profile.spark} />
        {viewer?.id === userId ? <RenameForm current={profile.name} /> : null}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <article className="rounded-3xl border border-line bg-paper-2 p-4">
          <h2 className="font-semibold">Best call</h2>
          <p className="mt-1 text-sm">{profile.best ? `${profile.best.question} · +${profile.best.profit}` : "No winning bet yet."}</p>
        </article>
        <article className="rounded-3xl border border-line bg-paper-2 p-4">
          <h2 className="font-semibold">Worst beat</h2>
          <p className="mt-1 text-sm">{profile.worst ? `${profile.worst.question} · lost ${profile.worst.profit}` : "No losing bet yet."}</p>
        </article>
      </div>
      <section>
        <h2 className="text-lg font-semibold">Judge record</h2>
        <p className="text-sm text-muted">{profile.judge.made} rulings · {profile.judge.overturned} overturned</p>
      </section>
      <section>
        <h2 className="text-lg font-semibold">Head to head</h2>
        <ul className="mt-2 text-sm">
          {profile.headToHead.length === 0 ? <li>No opposite-side bets yet.</li> : null}
          {profile.headToHead.map((row) => (
            <li key={row.otherUserId}>{row.name}: {row.wins}-{row.losses}, net {row.net}</li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-semibold">Settled bets</h2>
        <ul className="mt-2 text-sm">
          {profile.settled.map((bet) => (
            <li key={bet.marketId}>
              <Link href={`/bets/${bet.marketId}`} className="underline">{bet.question}</Link>
              {" "}· stake {bet.stake} · payout {bet.payout}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
