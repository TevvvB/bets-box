"use client";

import { useMemo, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import { createBet } from "@/actions/bets";
import type { Side } from "@/domain/payout";
import { periodFor, suggestSeasonId } from "@/domain/period";
import { zonedLocalInputToUtc } from "@/domain/time";
import { BetCard } from "./feed-card";

const SPAN_HOURS = 24 * 30;

function shift(hours: number) {
  return formatLocal(new Date(Date.now() + hours * 60 * 60 * 1000));
}

function formatLocal(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function hoursFromNow(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 24;
  return (parsed.getTime() - Date.now()) / (60 * 60 * 1000);
}

function DragTimeline({
  entryLocal,
  resolveLocal,
  onEntry,
  onResolve,
}: {
  entryLocal: string;
  resolveLocal: string;
  onEntry: (value: string) => void;
  onResolve: (value: string) => void;
}) {
  const entryHours = Math.min(SPAN_HOURS - 2, Math.max(1, hoursFromNow(entryLocal)));
  const resolveHours = Math.min(SPAN_HOURS, Math.max(entryHours + 1, hoursFromNow(resolveLocal)));

  function move(which: "entry" | "resolve", clientX: number, track: HTMLElement) {
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const hours = Math.max(1, ratio * SPAN_HOURS);
    if (which === "entry") onEntry(formatLocal(new Date(Date.now() + Math.min(hours, resolveHours - 1) * 60 * 60 * 1000)));
    else onResolve(formatLocal(new Date(Date.now() + Math.max(hours, entryHours + 1) * 60 * 60 * 1000)));
  }

  function start(which: "entry" | "resolve", event: ReactPointerEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    const track = button.parentElement;
    if (!track) return;
    button.setPointerCapture(event.pointerId);
    const drag = (point: PointerEvent) => move(which, point.clientX, track);
    const stop = () => {
      button.removeEventListener("pointermove", drag);
      button.removeEventListener("pointerup", stop);
    };
    button.addEventListener("pointermove", drag);
    button.addEventListener("pointerup", stop);
    move(which, event.clientX, track);
  }

  return (
    <div className="relative mt-6 h-12">
      <div className="absolute top-4 h-2 w-full rounded-full bg-line" />
      <button
        type="button"
        aria-label="Drag entry close"
        className="absolute top-2 h-6 w-6 -translate-x-1/2 rounded-full bg-yes"
        style={{ left: `${(entryHours / SPAN_HOURS) * 100}%` }}
        onPointerDown={(event) => start("entry", event)}
      />
      <button
        type="button"
        aria-label="Drag resolution"
        className="absolute top-2 h-6 w-6 -translate-x-1/2 rounded-full bg-no"
        style={{ left: `${(resolveHours / SPAN_HOURS) * 100}%` }}
        onPointerDown={(event) => start("resolve", event)}
      />
      <span className="absolute top-9 text-xs text-muted">Now</span>
      <span className="absolute top-9 text-xs text-yes" style={{ left: `${(entryHours / SPAN_HOURS) * 100}%` }}>Entry</span>
      <span className="absolute right-0 top-9 text-xs text-no">Resolves</span>
    </div>
  );
}

export function CreateBetWizard({
  people,
  seasons,
}: {
  people: { id: string; name: string }[];
  seasons: { id: string; name: string; startsAt: string; endsAt: string }[];
}) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [question, setQuestion] = useState("");
  const [side, setSide] = useState<Side>("yes");
  const [entryLocal, setEntryLocal] = useState(shift(24 * 5));
  const [resolveLocal, setResolveLocal] = useState(shift(24 * 21));
  const [stake, setStake] = useState(100);
  const [judgeUserId, setJudgeUserId] = useState("");
  const [needsJudge, setNeedsJudge] = useState(false);
  const [seasonTouched, setSeasonTouched] = useState(false);
  const [seasonPicked, setSeasonPicked] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const suggestedSeason = useMemo(() => {
    try {
      return suggestSeasonId(
        seasons.map((season) => ({
          id: season.id,
          startsAt: new Date(season.startsAt),
          endsAt: new Date(season.endsAt),
        })),
        zonedLocalInputToUtc(resolveLocal),
      );
    } catch {
      return null;
    }
  }, [resolveLocal, seasons]);
  const seasonId = seasonTouched ? seasonPicked : (suggestedSeason ?? "");

  const period = useMemo(() => {
    try {
      return periodFor(new Date(), zonedLocalInputToUtc(resolveLocal), { taggedSeason: Boolean(seasonId) });
    } catch {
      return "Long-term" as const;
    }
  }, [resolveLocal, seasonId]);

  const preview = useMemo(
    () => ({
      id: "preview",
      question: question || "Your bet shows up here",
      category: period,
      status: "open" as const,
      proposerName: "You",
      entryClosesAt: new Date().toISOString(),
      resolvesAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      yesPool: side === "yes" ? stake : 0,
      noPool: side === "no" ? stake : 0,
      stakers: [{ id: "you", name: "You", side, amount: stake }],
      stakerCount: 1,
      youStaked: true,
      namesPublic: true,
      needsJudge,
      hasTaker: false,
      judgeName: people.find((person) => person.id === judgeUserId)?.name ?? null,
      closesAt: new Date().toISOString(),
    }),
    [question, period, side, stake, needsJudge, judgeUserId, people],
  );

  async function submit() {
    setPending(true);
    setError(null);
    const result = await createBet({
      question,
      side,
      entryLocal,
      resolveLocal,
      stake,
      judgeUserId,
      needsJudge,
      seasonId: seasonId || null,
    });
    setPending(false);
    if (result.error || !result.id) {
      setError(result.error ?? "Could not create the bet.");
      return;
    }
    router.push(`/bets/${result.id}`);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="rounded-3xl border border-line bg-paper-2 p-5">
        <p className="font-mono text-xs text-muted">Step {step} of 3</p>
        {step === 1 ? (
          <div className="mt-4 flex flex-col gap-3">
            <label className="field" htmlFor="question">
              The question
              <textarea id="question" value={question} onChange={(event) => setQuestion(event.target.value)} rows={3} />
            </label>
            <p className="text-sm text-muted">
              This week and This month come from the resolution date. Later bets are Long-term, or Season-long when you tag a season. No season is required.
            </p>
          </div>
        ) : null}
        {step === 2 ? (
          <div className="mt-4">
            <p className="text-sm text-muted">Drag the two dates, or type them. Times are America/New_York. This bet is <span className="font-semibold text-ink">{period}</span>.</p>
            <label className="field mt-3" htmlFor="season">
              Season tag
              <select
                id="season"
                value={seasonId}
                onChange={(event) => {
                  setSeasonTouched(true);
                  setSeasonPicked(event.target.value);
                }}
                className="rounded-xl border border-line bg-paper-2 px-3 py-2"
              >
                <option value="">No season</option>
                {seasons.map((season) => (
                  <option key={season.id} value={season.id}>{season.name}</option>
                ))}
              </select>
            </label>
            <label className="field mt-3" htmlFor="entry">
              Entry closes
              <input id="entry" type="datetime-local" value={entryLocal} onChange={(event) => setEntryLocal(event.target.value)} />
            </label>
            <label className="field mt-3" htmlFor="resolve">
              Resolves
              <input id="resolve" type="datetime-local" value={resolveLocal} onChange={(event) => setResolveLocal(event.target.value)} />
            </label>
            <DragTimeline
              entryLocal={entryLocal}
              resolveLocal={resolveLocal}
              onEntry={setEntryLocal}
              onResolve={setResolveLocal}
            />
          </div>
        ) : null}
        {step === 3 ? (
          <div className="mt-4 flex flex-col gap-3">
            <fieldset>
              <legend className="text-sm font-semibold">Your side</legend>
              <div className="mt-2 flex gap-2">
                {(["yes", "no"] as const).map((choice) => (
                  <button key={choice} type="button" className={`button ${side === choice ? "" : "button-quiet"}`} onClick={() => setSide(choice)}>
                    {choice === "yes" ? "Yes" : "No"}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="field" htmlFor="stake">
              Opening stake
              <input id="stake" type="number" min={10} step={10} value={stake} onChange={(event) => setStake(Number(event.target.value))} />
            </label>
            <label className="field" htmlFor="judge">
              Invite a judge
              <select id="judge" value={judgeUserId} onChange={(event) => setJudgeUserId(event.target.value)} className="rounded-xl border border-line bg-paper-2 px-3 py-2">
                <option value="">No judge yet</option>
                {people.map((person) => (
                  <option key={person.id} value={person.id}>{person.name}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={needsJudge} onChange={(event) => setNeedsJudge(event.target.checked)} />
              Tag this bet as needing a judge
            </label>
          </div>
        ) : null}
        {error ? <p role="alert" className="mt-3 text-sm text-no">{error}</p> : null}
        <div className="mt-5 flex gap-2">
          {step > 1 ? <button type="button" className="button button-quiet" onClick={() => setStep(step - 1)}>Back</button> : null}
          {step < 3 ? <button type="button" className="button" onClick={() => setStep(step + 1)}>Continue</button> : null}
          {step === 3 ? <button type="button" className="button" disabled={pending} onClick={() => void submit()}>{pending ? "Posting…" : "Post the bet"}</button> : null}
        </div>
      </section>
      <BetCard bet={preview} />
    </div>
  );
}
