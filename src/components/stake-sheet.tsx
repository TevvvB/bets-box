"use client";

import Link from "next/link";
import { useState } from "react";
import { placeStake } from "@/actions/bets";
import type { Side } from "@/domain/payout";
import { formatPoints } from "@/lib/names";

const PRESETS = [10, 25, 50, 100];

export function StakeSheet({
  marketId,
  question,
  open,
  onClose,
  signedIn,
  bankroll,
  yourStake,
  onStaked,
}: {
  marketId: string;
  question: string;
  open: boolean;
  onClose: () => void;
  signedIn: boolean;
  bankroll: number | null;
  yourStake: { side: Side; amount: number } | null;
  onStaked: () => void;
}) {
  const [side, setSide] = useState<Side>(yourStake?.side ?? "yes");
  const [amount, setAmount] = useState(10);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (!open) return null;
  const raising = Boolean(yourStake);
  const chosen = raising ? yourStake!.side : side;
  const next = `/bets/${marketId}`;

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" className="absolute inset-0 bg-ink/40" aria-label="Close stake sheet" onClick={onClose} />
      <div
        role="dialog"
        aria-label={raising ? "Raise your stake" : "Bet"}
        className="absolute inset-x-0 bottom-0 rounded-t-3xl border border-line bg-paper-2 px-4 pt-3 shadow-xl md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-full md:max-w-md md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl"
        style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line md:hidden" />
        <h2 className="text-lg font-semibold">{raising ? "Raise" : "Bet"}</h2>
        <p className="mt-1 line-clamp-2 text-sm text-muted">{question}</p>
        <p className="mt-2 font-mono text-sm">{bankroll === null ? "Sign in to see your bankroll." : `${formatPoints(bankroll)} in your bankroll`}</p>
        {raising ? (
          <p className="mt-3 text-sm">Adding to your {chosen} stake of {yourStake?.amount} pts.</p>
        ) : (
          <div className="mt-3 flex gap-2">
            <button type="button" className={`button ${chosen === "yes" ? "" : "button-quiet"}`} onClick={() => setSide("yes")}>Yes</button>
            <button type="button" className={`button ${chosen === "no" ? "" : "button-quiet"}`} onClick={() => setSide("no")}>No</button>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`button ${amount === preset && custom === "" ? "" : "button-quiet"} px-3 py-1`}
              onClick={() => {
                setAmount(preset);
                setCustom("");
              }}
            >
              {preset}
            </button>
          ))}
        </div>
        <label className="field mt-3" htmlFor={`custom-${marketId}`}>
          Custom amount
          <input
            id={`custom-${marketId}`}
            inputMode="numeric"
            value={custom}
            onChange={(event) => {
              setCustom(event.target.value);
              const parsed = Number(event.target.value);
              if (Number.isInteger(parsed)) setAmount(parsed);
            }}
          />
        </label>
        {error ? <p role="alert" className="mt-2 text-sm text-no">{error}</p> : null}
        {message ? <p role="status" className="mt-2 text-sm text-pine">{message}</p> : null}
        {signedIn ? (
          <button
            type="button"
            className="button mt-4 w-full"
            disabled={pending}
            onClick={() => {
              setPending(true);
              setError(null);
              void placeStake(marketId, amount, chosen).then((result) => {
                setPending(false);
                if (result.error) setError(result.error);
                else {
                  setMessage(result.message ?? "Stake posted.");
                  onStaked();
                }
              });
            }}
          >
            {pending ? "Posting…" : raising ? "Raise stake" : "Place stake"}
          </button>
        ) : (
          <Link href={`/login?next=${encodeURIComponent(next)}`} className="button mt-4 w-full">
            Continue with Google
          </Link>
        )}
      </div>
    </div>
  );
}
