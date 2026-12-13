import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BetTimeline } from "@/components/bet-timeline";
import {
  AcceptJudgeButton,
  CancelButton,
  ClaimForm,
  CommentForm,
  DeclineJudgeButton,
  JudgeInvite,
  ReactionRow,
  RulingForm,
  StakeForm,
  VetoJudgeButton,
  VolunteerButton,
  VoteForm,
} from "@/components/bet-actions";
import { LiveRefresh } from "@/components/live-refresh";
import { OddsHistory } from "@/components/charts";
import { PayoutSlider } from "@/components/payout-slider";
import { PoolBar } from "@/components/pool-bar";
import { SentimentBar } from "@/components/sentiment-bar";
import { StakeBubbles } from "@/components/stake-bubbles";
import { stakeCapPts } from "@/domain/stake";
import { loadBet } from "@/server/board";
import { getViewer } from "@/server/session";

export default function BetPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main className="px-4 py-8">Loading the bet…</main>}>
      <BetDetail params={params} />
    </Suspense>
  );
}

async function BetDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getViewer();
  const bet = await loadBet(id, viewer?.id ?? null);
  if (!bet) notFound();
  const yes = bet.yesPool;
  const no = bet.noPool;
  const share = Math.round((yes + no === 0 ? 0.5 : yes / (yes + no)) * 100);
  const mine = bet.positions.find((position) => position.self);
  const tallies = bet.sentiment;
  const cap = stakeCapPts((viewer?.bankroll ?? 0) + (mine?.amount ?? 0));
  const maxAdd = Math.max(0, Math.min(viewer?.bankroll ?? 0, cap - (mine?.amount ?? 0)));
  const early = bet.market.claimOpenAt && bet.market.voteClosesAt && bet.market.voteClosesAt < bet.market.resolvesAt;
  const isProposer = viewer?.id === bet.market.proposerId;
  const isTaker = bet.viewerIsTaker;
  const isJudge = viewer?.id === bet.market.judgeUserId;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <LiveRefresh />
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">
          {bet.market.category || "General"} · {bet.market.status.replaceAll("_", " ")}
          {bet.market.judgeName ? ` · Judge ${bet.market.judgeName}` : ""}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{bet.market.question}</h1>
        <p className="mt-1 text-sm text-muted">Proposed by {bet.market.proposerName}</p>
      </div>
      {viewer?.role && (bet.market.status === "open" || bet.market.status === "grace") ? (
        <section className="rounded-3xl border border-line bg-paper-2 p-5">
          <h2 className="text-lg font-semibold">Your stake</h2>
          <p className="mt-1 font-mono text-sm text-muted">{viewer.bankroll === null ? "" : `${viewer.bankroll.toLocaleString("en-US")} pts in your bankroll`}</p>
          <div className="mt-3">
            <StakeForm
              marketId={id}
              side={mine?.side ?? null}
              raising={Boolean(mine)}
              canYes={!mine || mine.side === "yes"}
              canNo={!mine || mine.side === "no"}
            />
          </div>
        </section>
      ) : !viewer?.role && (bet.market.status === "open" || bet.market.status === "grace") ? (
        <Link href={`/login?next=${encodeURIComponent(`/bets/${id}`)}`} className="button w-full">Bet on this</Link>
      ) : null}
      <section className="rounded-3xl border border-line bg-paper-2 p-5">
        <div className="flex items-end justify-between">
          <p className="font-mono text-4xl font-semibold text-yes">{share}%</p>
          <p className="font-mono text-4xl font-semibold text-no">{100 - share}%</p>
        </div>
        <PoolBar yes={yes} no={no} tall />
        <p className="mt-2 text-sm text-muted">
          Pool {yes + no} pts · {bet.stakerCount} {bet.stakerCount === 1 ? "staker" : "stakers"}.
          {bet.revealed ? " Stakes are public." : " Names and amounts stay hidden until it settles."}
        </p>
      </section>
      <StakeBubbles
        stakes={bet.positions.flatMap((position) => {
          if (position.side && position.amount !== null && position.name) {
            if (!position.self && !bet.revealed) return [];
            return [{ userId: position.userId || "you", name: position.self ? "You" : position.name, amount: position.amount, side: position.side }];
          }
          return [];
        })}
        hiddenCount={bet.revealed ? 0 : bet.stakerCount - (mine ? 1 : 0)}
      />
      <BetTimeline
        createdAt={bet.market.createdAt.toISOString()}
        entryClosesAt={bet.market.entryClosesAt.toISOString()}
        resolvesAt={bet.market.resolvesAt.toISOString()}
        now={new Date().toISOString()}
      />
      {viewer?.role && (bet.market.status === "open" || bet.market.status === "grace") ? (
        <PayoutSlider
          yesPool={yes}
          noPool={no}
          side={mine?.side ?? bet.market.proposerSide}
          existing={mine?.amount ?? 0}
          maxAdd={maxAdd}
        />
      ) : null}
      {bet.odds.length > 1 ? (
        <section>
          <h2 className="text-lg font-semibold">Odds history</h2>
          <OddsHistory points={bet.odds} />
        </section>
      ) : null}
      {bet.market.status === "ruling" && bet.market.rulingMode === "community" ? (
        <section className="rounded-3xl border border-line bg-paper-2 p-5">
          <h2 className="text-lg font-semibold">Community vote</h2>
          <div className="mt-3">
            <SentimentBar yes={tallies.yes} no={tallies.no} voidVotes={tallies.void} />
          </div>
          <p className="mt-2 text-sm text-muted">Stakers can vote, but only non-stakers count. Need at least 3.</p>
          {viewer?.role ? <div className="mt-3"><VoteForm marketId={id} allowNotYet={Boolean(early)} /></div> : null}
        </section>
      ) : null}
      {bet.ruling ? (
        <section className="rounded-3xl border border-line bg-paper-2 p-5">
          <h2 className="text-lg font-semibold">Ruling: {bet.ruling.outcome}</h2>
          <p className="mt-2 text-sm">{bet.ruling.explanation}</p>
        </section>
      ) : null}
      {viewer?.role && isJudge && bet.market.status === "ruling" && bet.market.rulingMode === "judge" ? (
        <section className="rounded-3xl border border-line bg-paper-2 p-5">
          <h2 className="text-lg font-semibold">Your ruling</h2>
          <RulingForm marketId={id} />
        </section>
      ) : null}
      {viewer?.role ? (
        <section className="grid gap-4 md:grid-cols-2">
          {bet.market.status === "locked" ? <ClaimForm marketId={id} /> : null}
          {(isProposer || isTaker) && ["open", "grace", "locked"].includes(bet.market.status) ? (
            <CancelButton marketId={id} />
          ) : null}
          {isJudge && bet.market.judgeStatus === "invited" ? (
            <>
              <AcceptJudgeButton marketId={id} />
              <DeclineJudgeButton marketId={id} />
            </>
          ) : null}
          {isTaker ? <VetoJudgeButton marketId={id} /> : null}
          {!mine && !isJudge && (bet.market.status === "open" || bet.market.status === "grace") ? (
            <VolunteerButton marketId={id} />
          ) : null}
          {isProposer ? <JudgeInvite marketId={id} people={bet.people.filter((person) => person.id !== viewer.id)} /> : null}
        </section>
      ) : (
        <p className="text-sm"><Link href="/login" className="underline">Sign in</Link> to stake or vote.</p>
      )}
      <ReactionRow marketId={id} counts={bet.reactionCounts} />
      {bet.payouts.length > 0 ? (
        <section>
          <h2 className="text-lg font-semibold">Payout math</h2>
          <ul className="mt-2 text-sm">
            {bet.payouts.map((line) => (
              <li key={`${line.name}-${line.kind}`}>{line.name}: {line.kind} {line.amount}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h2 className="text-lg font-semibold">Comments</h2>
        <ul className="mt-2 flex flex-col gap-2 text-sm">
          {bet.comments.map((comment) => (
            <li key={comment.id}><span className="font-semibold">{comment.name}.</span> {comment.body}</li>
          ))}
        </ul>
        {viewer?.role ? <div className="mt-3"><CommentForm marketId={id} /></div> : null}
      </section>
      <section>
        <h2 className="text-lg font-semibold">Audit log</h2>
        <ol className="mt-2 flex flex-col gap-1 text-sm text-muted">
          {bet.events.map((event) => (
            <li key={event.id}>{event.at.slice(0, 16).replace("T", " ")} · {event.actor} · {event.type}</li>
          ))}
        </ol>
      </section>
    </main>
  );
}
