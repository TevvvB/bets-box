import Link from "next/link";
import { Suspense } from "react";
import { SeasonRace } from "@/components/charts";
import { loadSeasonBoard } from "@/server/board";
import { getViewer } from "@/server/session";

export const metadata = { title: "Season" };

export default function SeasonPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      <Suspense fallback={<p>Loading standings…</p>}>
        <SeasonBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SeasonBody({ searchParams }: { searchParams: Promise<{ season?: string }> }) {
  const { season } = await searchParams;
  const viewer = await getViewer();
  if (!viewer?.role) return <p><Link href="/login" className="underline">Sign in</Link> to see the race.</p>;
  const board = await loadSeasonBoard(season);
  if (!board) return <p>Standings are not available yet.</p>;
  const leader = board.standings[0];
  const last = board.standings[board.standings.length - 1];
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">Standings</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{board.title}</h1>
        {board.seasons.length > 0 ? (
          <nav aria-label="Season" className="mt-3 flex flex-wrap gap-2 text-sm">
            <Link href="/season" className={`rounded-full px-3 py-1 ${board.selectedId ? "bg-paper-2" : "bg-ink text-paper"}`}>All-time</Link>
            {board.seasons.map((item) => (
              <Link
                key={item.id}
                href={`/season?season=${item.id}`}
                className={`rounded-full px-3 py-1 ${board.selectedId === item.id ? "bg-ink text-paper" : "bg-paper-2"}`}
              >
                {item.name}
              </Link>
            ))}
          </nav>
        ) : (
          <p className="mt-2 text-sm text-muted">No season tag yet. This is the bankroll so far.</p>
        )}
        {board.ended && leader ? (
          <p className="mt-2 text-sm">Leader in this window: {leader.name}. {last && board.forfeit ? `Last place ${last.name} — ${board.forfeit}` : null}</p>
        ) : null}
      </div>
      <SeasonRace series={board.series} weeks={board.weeks} />
      <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <div><dt className="text-muted">Bets this week</dt><dd className="text-xl font-semibold">{board.metrics.betsThisWeek}</dd></div>
        <div><dt className="text-muted">Taken</dt><dd className="text-xl font-semibold">{board.metrics.percentTaken}%</dd></div>
        <div><dt className="text-muted">Disputed</dt><dd className="text-xl font-semibold">{board.metrics.percentDisputed}%</dd></div>
        <div><dt className="text-muted">Active friends</dt><dd className="text-xl font-semibold">{board.metrics.weeklyActive}</dd></div>
      </dl>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Standings</caption>
        <thead>
          <tr className="text-muted">
            <th className="py-2">#</th>
            <th>Player</th>
            <th>Bankroll</th>
            <th>This week</th>
            <th>Record</th>
          </tr>
        </thead>
        <tbody>
          {board.standings.map((row, index) => (
            <tr key={row.id} className="border-t border-line">
              <td className="py-2">{index + 1}</td>
              <td><Link href={`/profile/${row.id}`} className="underline">{row.name}</Link></td>
              <td className="font-mono">{row.bankroll}</td>
              <td className="font-mono">{row.thisWeek}</td>
              <td className="font-mono">{row.record}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
