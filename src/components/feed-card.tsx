"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Side } from "@/domain/payout";
import { PoolBar, yesShare } from "./pool-bar";

export type FeedCard = {
  id: string;
  question: string;
  category: string | null;
  status: string;
  proposerName: string;
  yesPool: number;
  noPool: number;
  stakers: { id: string; name: string; side: Side; amount: number }[];
  stakerCount?: number;
  youStaked: boolean;
  namesPublic: boolean;
  needsJudge: boolean;
  judgeName: string | null;
};

export function BetCard({ bet }: { bet: FeedCard }) {
  const router = useRouter();
  const share = Math.round(yesShare(bet.yesPool, bet.noPool) * 100);
  const pool = bet.yesPool + bet.noPool;
  const count = bet.stakerCount ?? bet.stakers.length;
  const prefetch = () => {
    if (bet.id !== "preview") router.prefetch(`/bets/${bet.id}`);
  };
  const className = "link block rounded-3xl border border-line bg-paper-2 p-5 shadow-[0_16px_40px_-32px_rgba(26,23,20,0.9)]";
  const body = (
    <>
      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <span>{bet.category || "General"} · {bet.status.replaceAll("_", " ")}</span>
        <span>{bet.judgeName ? `Judge ${bet.judgeName}` : bet.needsJudge ? "Needs a judge" : "No judge"}</span>
      </div>
      <h2 className="mt-2 text-lg font-semibold tracking-tight">{bet.question}</h2>
      <p className="mt-1 text-sm text-muted">Proposed by {bet.proposerName}</p>
      <div className="mt-4">
        <PoolBar yes={bet.yesPool} no={bet.noPool} />
        <div className="mt-2 flex justify-between font-mono text-xs text-muted">
          <span>Yes {share}%</span>
          <span>{pool} pts · {count} {count === 1 ? "staker" : "stakers"}</span>
          <span>No {100 - share}%</span>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs text-muted">
        {bet.namesPublic
          ? bet.stakers.slice(0, 5).map((staker) => (
              <span
                key={staker.id}
                title={staker.name}
                className={`grid h-7 w-7 place-items-center rounded-full text-[10px] font-semibold text-paper ${staker.side === "yes" ? "bg-yes" : "bg-no"}`}
              >
                {staker.name.slice(0, 1).toUpperCase()}
              </span>
            ))
          : <span>{count} {count === 1 ? "staker" : "stakers"}{bet.youStaked ? " · you are in" : ""}. Names stay hidden until it settles.</span>}
      </div>
    </>
  );
  if (bet.id === "preview") return <article className={className}>{body}</article>;
  return (
    <Link
      href={`/bets/${bet.id}`}
      className={className}
      prefetch={false}
      onMouseEnter={prefetch}
      onFocus={prefetch}
      onTouchStart={prefetch}
    >
      {body}
    </Link>
  );
}
