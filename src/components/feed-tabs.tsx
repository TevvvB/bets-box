"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

const TABS = [
  { id: "closing", label: "Closing soon", href: "/" },
  { id: "hot", label: "Hot", href: "/?tab=hot" },
  { id: "new", label: "New", href: "/?tab=new" },
  { id: "taker", label: "Needs a taker", href: "/?tab=taker" },
  { id: "judge", label: "Needs a judge", href: "/?tab=judge" },
];

export function FeedTabs() {
  const params = useSearchParams();
  const current = params.get("tab") ?? "closing";
  const selected = TABS.some((tab) => tab.id === current) ? current : "closing";

  return (
    <nav
      aria-label="Feed"
      className="flex w-full min-w-0 max-w-full snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain pb-1"
    >
      {TABS.map((tab) => {
        const active = tab.id === selected;
        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`link shrink-0 snap-start rounded-full px-3 py-1.5 text-sm font-medium ${
              active ? "bg-ink text-paper" : "bg-paper-2 text-muted"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

const PERIODS = [
  { id: "", label: "All periods" },
  { id: "This week", label: "This week" },
  { id: "This month", label: "This month" },
  { id: "Season-long", label: "Season-long" },
  { id: "Long-term", label: "Long-term" },
];

export function PeriodFilters() {
  const params = useSearchParams();
  const tab = params.get("tab");
  const current = params.get("period") ?? "";

  return (
    <nav aria-label="Period" className="flex w-full min-w-0 max-w-full snap-x snap-mandatory gap-2 overflow-x-auto pb-1">
      {PERIODS.map((period) => {
        const query = new URLSearchParams();
        if (tab) query.set("tab", tab);
        if (period.id) query.set("period", period.id);
        const href = query.size ? `/?${query.toString()}` : "/";
        const active = current === period.id;
        return (
          <Link
            key={period.id || "all"}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`link shrink-0 snap-start rounded-full px-3 py-1.5 text-sm font-medium ${active ? "bg-ink text-paper" : "bg-paper-2 text-muted"}`}
          >
            {period.label}
          </Link>
        );
      })}
    </nav>
  );
}
