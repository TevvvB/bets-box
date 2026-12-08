export function BetTimeline({
  createdAt,
  entryClosesAt,
  resolvesAt,
  now,
}: {
  createdAt: string;
  entryClosesAt: string;
  resolvesAt: string;
  now: string;
}) {
  const start = new Date(createdAt).getTime();
  const end = new Date(resolvesAt).getTime();
  const span = Math.max(end - start, 1);
  const mark = (instant: string) => `${((new Date(instant).getTime() - start) / span) * 100}%`;
  const today = Math.min(100, Math.max(0, ((new Date(now).getTime() - start) / span) * 100));
  return (
    <div>
      <div className="relative h-2 rounded-full bg-line">
        <span className="absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-ink" style={{ left: "0%" }} title="Created" />
        <span className="absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-yes" style={{ left: mark(entryClosesAt) }} title="Entry closes" />
        <span className="absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-no" style={{ left: "100%" }} title="Resolves" />
        <span className="absolute -top-4 font-mono text-[10px] text-muted" style={{ left: `${today}%` }}>
          Today
        </span>
      </div>
      <div className="mt-3 flex justify-between text-xs text-muted">
        <span>Created</span>
        <span>Entry closes</span>
        <span>Resolves</span>
      </div>
    </div>
  );
}
