import { Suspense } from "react";
import { FeedBoard } from "@/components/feed-board";
import { ViewerNote } from "@/components/viewer-note";
import { loadFeedSnapshot } from "@/server/board";
import { getViewer } from "@/server/session";

export default function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; tab?: string; period?: string }>;
}) {
  return (
    <main id="feed" className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6 overflow-x-hidden px-4 py-8">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">The board</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Open bets</h1>
      </div>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-3xl bg-line" />}>
        <FeedBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function FeedBody({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; tab?: string; period?: string }>;
}) {
  const { notice, tab, period } = await searchParams;
  const viewer = await getViewer();
  const cards = viewer?.role ? await loadFeedSnapshot(viewer.id) : [];
  return (
    <>
      <ViewerNote notice={notice} />
      <FeedBoard
        cards={cards}
        initialTab={tab ?? "closing"}
        initialPeriod={period ?? ""}
        signedIn={Boolean(viewer?.role)}
        bankroll={viewer?.bankroll ?? null}
      />
    </>
  );
}
