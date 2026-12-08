import { Suspense } from "react";
import { FeedTabs } from "@/components/feed-tabs";
import { ViewerNote } from "@/components/viewer-note";

export default function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  return (
    <main id="feed" className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">The board</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Open bets</h1>
        </div>
        <Suspense fallback={<div className="h-9" />}>
          <FeedTabs />
        </Suspense>
        <Suspense fallback={<p className="text-sm text-muted">Checking your seat…</p>}>
          <FeedNote searchParams={searchParams} />
        </Suspense>
      </div>
      <EmptyBoard />
    </main>
  );
}

async function FeedNote({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const { notice } = await searchParams;
  return <ViewerNote notice={notice} />;
}

function EmptyBoard() {
  return (
    <section className="rounded-3xl border border-line bg-paper-2 p-6 shadow-[0_20px_50px_-36px_rgba(26,23,20,0.8)]">
      <h2 className="text-xl font-semibold tracking-tight">The board is clear</h2>
      <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
        When a bet is proposed it lands here as one pool bar. Blue is Yes, coral is No, and the split
        is the odds. Stakes move the bar. Nothing here pays real money.
      </p>
      <div className="mt-6 max-w-md">
        <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
          <div className="w-[53%] bg-yes" />
          <div className="w-[47%] bg-no" />
        </div>
        <p className="mt-2 font-mono text-xs text-muted">Sample split · not a live bet</p>
      </div>
    </section>
  );
}
