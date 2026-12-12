"use client";

import { useState } from "react";
import type { Side } from "@/domain/payout";

export function PayoutSlider({
  yesPool,
  noPool,
  side,
  existing,
  maxAdd,
}: {
  yesPool: number;
  noPool: number;
  side: Side;
  existing: number;
  maxAdd: number;
}) {
  const [extra, setExtra] = useState(Math.min(10, Math.max(10, maxAdd)));
  if (maxAdd < 10) {
    return <p className="text-sm text-muted">No room left under your cap or bankroll.</p>;
  }
  const mine = existing + extra;
  const yes = side === "yes" ? yesPool - existing + mine : yesPool;
  const no = side === "no" ? noPool - existing + mine : noPool;
  const pool = yes + no;
  const winning = side === "yes" ? yes : no;
  const back = winning > 0 ? Math.floor((pool * mine) / winning) : 0;
  const profit = back - mine;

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
        You get back {back}. Profit {profit >= 0 ? "+" : ""}
        {profit}. Multiplier {mine ? (back / mine).toFixed(2) : "0.00"}x. Pool {pool}.
      </p>
    </div>
  );
}
