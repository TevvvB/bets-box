"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { filterFeed, type FeedSnapshotCard } from "@/domain/feed";
import { BetCard } from "./feed-card";

const TABS = [
  { id: "closing", label: "Closing soon" },
  { id: "hot", label: "Hot" },
  { id: "new", label: "New" },
  { id: "taker", label: "Needs a taker" },
  { id: "judge", label: "Needs a judge" },
];

const PERIODS = [
  { id: "", label: "All periods" },
  { id: "This week", label: "This week" },
  { id: "This month", label: "This month" },
  { id: "Season-long", label: "Season-long" },
  { id: "Long-term", label: "Long-term" },
];

let inflight: Promise<FeedSnapshotCard[]> | null = null;

function readUrl(): { tab: string; period: string } {
  const params = new URLSearchParams(window.location.search);
  const tab = params.get("tab") ?? "closing";
  return {
    tab: TABS.some((item) => item.id === tab) ? tab : "closing",
    period: params.get("period") ?? "",
  };
}

function writeUrl(tab: string, period: string) {
  const params = new URLSearchParams(window.location.search);
  if (tab && tab !== "closing") params.set("tab", tab);
  else params.delete("tab");
  if (period) params.set("period", period);
  else params.delete("period");
  const query = params.toString();
  window.history.replaceState(null, "", query ? `/?${query}` : "/");
}

async function refreshFeed(): Promise<FeedSnapshotCard[]> {
  if (inflight) return inflight;
  inflight = fetch("/api/feed", { cache: "no-store" })
    .then((response) => response.json())
    .then((body: { cards: FeedSnapshotCard[] }) => body.cards)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function FeedBoard({
  cards: initialCards,
  initialTab,
  initialPeriod,
  signedIn,
  bankroll = null,
}: {
  cards: FeedSnapshotCard[];
  initialTab: string;
  initialPeriod: string;
  signedIn: boolean;
  bankroll?: number | null;
}) {
  const [cards, setCards] = useState(initialCards);
  const [tab, setTab] = useState(TABS.some((item) => item.id === initialTab) ? initialTab : "closing");
  const [period, setPeriod] = useState(initialPeriod);
  const [listTab, setListTab] = useState(tab);
  const [listPeriod, setListPeriod] = useState(period);
  const [, startTransition] = useTransition();

  useEffect(() => {
    function onPop() {
      const next = readUrl();
      setTab(next.tab);
      setPeriod(next.period);
      startTransition(() => {
        setListTab(next.tab);
        setListPeriod(next.period);
      });
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    let stopped = false;
    async function pull() {
      if (document.visibilityState === "hidden") return;
      const next = await refreshFeed();
      if (!stopped) setCards(next);
    }
    const onFocus = () => void pull();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const timer = window.setInterval(() => void pull(), 15_000);
    return () => {
      stopped = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.clearInterval(timer);
    };
  }, [signedIn]);

  function chooseTab(next: string) {
    setTab(next);
    writeUrl(next, period);
    startTransition(() => setListTab(next));
  }

  function choosePeriod(next: string) {
    setPeriod(next);
    writeUrl(tab, next);
    startTransition(() => setListPeriod(next));
  }

  const shown = filterFeed(cards, listTab, listPeriod || null);

  return (
    <>
      <nav
        aria-label="Feed"
        className="flex w-full min-w-0 max-w-full snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain pb-1"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={item.id === tab ? "page" : undefined}
            onClick={() => chooseTab(item.id)}
            className={`link shrink-0 snap-start rounded-full px-3 py-1.5 text-sm font-medium ${
              item.id === tab ? "bg-ink text-paper" : "bg-paper-2 text-muted"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <nav aria-label="Period" className="flex w-full min-w-0 max-w-full snap-x snap-mandatory gap-2 overflow-x-auto pb-1">
        {PERIODS.map((item) => (
          <button
            key={item.id || "all"}
            type="button"
            aria-current={item.id === period ? "page" : undefined}
            onClick={() => choosePeriod(item.id)}
            className={`link shrink-0 snap-start rounded-full px-3 py-1.5 text-sm font-medium ${
              item.id === period ? "bg-ink text-paper" : "bg-paper-2 text-muted"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>
      {shown.length === 0 ? (
        <EmptyBoard signedIn={signedIn} leagueEmpty={cards.length === 0} />
      ) : (
        <div className="grid gap-4">
          {shown.map((card) => (
            <BetCard
              key={card.id}
              bet={card}
              signedIn={signedIn}
              bankroll={bankroll}
              onStaked={() => {
                void refreshFeed().then(setCards);
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}

function EmptyBoard({ signedIn, leagueEmpty }: { signedIn: boolean; leagueEmpty: boolean }) {
  if (!leagueEmpty) {
    return <p className="text-sm text-muted">Nothing in this view.</p>;
  }
  return (
    <section className="rounded-3xl border border-line bg-paper-2 p-6">
      <h2 className="text-xl font-semibold tracking-tight">The board is clear</h2>
      <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
        Blue is Yes, coral is No, and the split is the odds.
      </p>
      {signedIn ? (
        <Link href="/bets/new" className="button mt-4">Make the first bet</Link>
      ) : (
        <Link href="/login?next=/bets/new" className="button mt-4">Make a bet</Link>
      )}
    </section>
  );
}
