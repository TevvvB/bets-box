import Link from "next/link";
import { Suspense } from "react";
import { BetCard } from "@/components/feed-card";
import { FeedTabs, PeriodFilters } from "@/components/feed-tabs";
import { ViewerNote } from "@/components/viewer-note";
import { loadFeed } from "@/server/board";
import { getViewer } from "@/server/session";

export default function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; tab?: string }>;
}) {
  return (
    <main id="feed" className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6 overflow-x-hidden px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">The board</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Open bets</h1>
        </div>
        <Suspense fallback={null}>
          <NewBetLink />
        </Suspense>
      </div>
      <Suspense fallback={<div className="h-9" />}>
        <FeedTabs />
      </Suspense>
      <Suspense fallback={null}>
        <PeriodFilters />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted">Checking your seat…</p>}>
        <FeedBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NewBetLink() {
  const viewer = await getViewer();
  if (!viewer?.role) return null;
  return (
    <div className="hidden md:block">
      <Link href="/bets/new" className="button">
        New bet
      </Link>
    </div>
  );
}

async function FeedBody({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; tab?: string; period?: string }>;
}) {
  const { notice, tab, period } = await searchParams;
  const viewer = await getViewer();
  return (
    <>
      <ViewerNote notice={notice} />
      {viewer?.role ? <FeedList tab={tab ?? "closing"} viewerId={viewer.id} period={period ?? null} /> : <EmptyBoard />}
    </>
  );
}

async function FeedList({ tab, viewerId, period }: { tab: string; viewerId: string; period: string | null }) {
  const cards = await loadFeed(tab, viewerId, period);
  if (cards.length === 0) return <EmptyBoard />;
  return (
    <div className="grid gap-4">
      {cards.map((card) => (
        <BetCard key={card.id} bet={card} />
      ))}
    </div>
  );
}

function EmptyBoard() {
  return (
    <section className="rounded-3xl border border-line bg-paper-2 p-6">
      <h2 className="text-xl font-semibold tracking-tight">The board is clear</h2>
      <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
        When a bet is proposed it lands here as one pool bar. Blue is Yes, coral is No, and the split is the odds.
      </p>
    </section>
  );
}
