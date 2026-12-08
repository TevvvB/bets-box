"use client";

import { useMemo, useState } from "react";
import { settlePool, type Side } from "@/domain/payout";

export function PayoutSlider({
  positions,
  side,
  existing,
  maxAdd,
}: {
  positions: { userId: string; name: string; side: Side; amount: number }[];
  side: Side;
  existing: number;
  maxAdd: number;
}) {
  const [extra, setExtra] = useState(Math.min(10, maxAdd));
  const preview = useMemo(() => {
    const rows = positions.map((position) => ({
      userId: position.userId,
      side: position.side,
      amount: position.amount + (position.side === side && position.userId === "me" ? 0 : 0),
      firstStakedAt: new Date(0),
    }));
    const mine = rows.find((row) => row.userId === "me" && row.side === side);
    if (mine) mine.amount += extra;
    else rows.push({ userId: "me", side, amount: existing + extra, firstStakedAt: new Date(0) });
    const lines = settlePool(rows, side);
    const mineLine = lines.find((line) => line.userId === "me");
    const stake = existing + extra;
    const back = mineLine?.amount ?? 0;
    return { back, profit: back - stake, multiple: stake ? back / stake : 0, pool: rows.reduce((sum, row) => sum + row.amount, 0) };
  }, [positions, side, existing, extra]);

  if (maxAdd < 10) {
    return <p className="text-sm text-muted">No room left under your cap or bankroll.</p>;
  }

  return (
    <div>
      <label className="field" htmlFor="payout-extra">
        If you add {extra} pts and {side === "yes" ? "Yes" : "No"} wins
        <input
          id="payout-extra"
          type="range"
          min={10}
          max={maxAdd}
          step={10}
          value={extra}
          onChange={(event) => setExtra(Number(event.target.value))}
        />
      </label>
      <p className="mt-2 font-mono text-sm">
        You get back {preview.back}. Profit {preview.profit >= 0 ? "+" : ""}
        {preview.profit}. Multiplier {preview.multiple.toFixed(2)}x. Pool {preview.pool}.
      </p>
    </div>
  );
}
