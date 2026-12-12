import Link from "next/link";
import { Suspense } from "react";
import { loadArchive, loadMembers } from "@/server/board";

export const metadata = { title: "Archive" };

export default function ArchivePage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  return (
    <Suspense fallback={<main className="px-4 py-8">Loading the archive…</main>}>
      <Archive searchParams={searchParams} />
    </Suspense>
  );
}

async function Archive({ searchParams }: { searchParams: Promise<{ season?: string }> }) {
  const { season } = await searchParams;
  const [{ rows, seasons }, people] = await Promise.all([loadArchive(season), loadMembers()]);
  const names = new Map(people.map((person) => [person.id, person.name ?? person.email]));
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">Archive</h1>
      <p className="text-sm text-muted">All settled bets. A season tag narrows the list.</p>
      {seasons.length > 0 ? (
        <nav aria-label="Archive season" className="flex flex-wrap gap-2 text-sm">
          <Link href="/archive" className={`rounded-full px-3 py-1 ${season ? "bg-paper-2" : "bg-ink text-paper"}`}>All-time</Link>
          {seasons.map((item) => (
            <Link
              key={item.id}
              href={`/archive?season=${item.id}`}
              className={`rounded-full px-3 py-1 ${season === item.id ? "bg-ink text-paper" : "bg-paper-2"}`}
            >
              {item.name}
            </Link>
          ))}
        </nav>
      ) : null}
      {rows.length === 0 ? <p className="text-sm text-muted">Nothing has settled yet.</p> : null}
      {rows.map((row) => (
        <article key={row.id} className="rounded-3xl border border-line bg-paper-2 p-4">
          <h2 className="font-semibold"><Link href={`/bets/${row.id}`} className="underline">{row.question}</Link></h2>
          <p className="text-sm text-muted">Settled {row.outcome}</p>
          <ul className="mt-2 font-mono text-sm">
            {row.lines.map((line) => (
              <li key={`${line.userId}-${line.kind}`}>
                {names.get(line.userId) ?? "Friend"} staked {line.stake}, {line.kind} {line.amount}
                {line.stake ? ` · ${line.kind === "payout" ? (line.amount / line.stake).toFixed(2) : "1.00"}x` : ""}
              </li>
            ))}
          </ul>
        </article>
      ))}
    </main>
  );
}
