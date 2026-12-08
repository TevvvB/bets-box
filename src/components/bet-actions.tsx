"use client";

import { useState } from "react";
import {
  acceptJudge,
  castVote,
  declineJudge,
  fileClaim,
  inviteJudge,
  placeStake,
  postComment,
  reactToBet,
  signCancel,
  submitRuling,
  vetoJudge,
  volunteerJudge,
} from "@/actions/bets";
import type { Outcome, Side } from "@/domain/payout";
import { REACTION_EMOJIS } from "@/domain/profile-stats";

export function StakeForm({
  marketId,
  side,
  raising,
  canYes,
  canNo,
}: {
  marketId: string;
  side: Side | null;
  raising: boolean;
  canYes: boolean;
  canNo: boolean;
}) {
  const [chosen, setChosen] = useState<Side>(side ?? "yes");
  const [amount, setAmount] = useState(10);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-3"
      action={async () => {
        setError(null);
        const result = await placeStake(marketId, amount, raising ? (side ?? chosen) : chosen);
        if (result.error) setError(result.error);
        else setMessage(result.message ?? "Staked.");
      }}
    >
      {raising ? (
        <p className="text-sm">Adding to your {side} stake. Stakes cannot be withdrawn.</p>
      ) : (
        <div className="flex gap-2">
          <button type="button" className={`button ${chosen === "yes" ? "" : "button-quiet"}`} disabled={!canYes} onClick={() => setChosen("yes")}>Yes</button>
          <button type="button" className={`button ${chosen === "no" ? "" : "button-quiet"}`} disabled={!canNo} onClick={() => setChosen("no")}>No</button>
        </div>
      )}
      <label className="field" htmlFor="stake-amount">
        Amount
        <input id="stake-amount" type="number" min={10} step={10} value={amount} onChange={(event) => setAmount(Number(event.target.value))} />
      </label>
      <button className="button w-fit" type="submit">{raising ? "Raise stake" : "Take a side"}</button>
      {error ? <p role="alert" className="text-sm text-no">{error}</p> : null}
      {message ? <p role="status" className="text-sm text-pine">{message}</p> : null}
    </form>
  );
}

export function SimpleButton({
  label,
  action,
}: {
  label: string;
  action: () => Promise<{ error?: string; message?: string }>;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <div>
      <button
        type="button"
        className="button button-quiet"
        onClick={async () => {
          const result = await action();
          setText(result.error ?? result.message ?? null);
        }}
      >
        {label}
      </button>
      {text ? <p className="mt-2 text-sm">{text}</p> : null}
    </div>
  );
}

export function ClaimForm({ marketId }: { marketId: string }) {
  const [body, setBody] = useState("");
  const [text, setText] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-2"
      action={async () => {
        const result = await fileClaim(marketId, body);
        setText(result.error ?? result.message ?? null);
      }}
    >
      <label className="field" htmlFor="evidence">
        Evidence
        <textarea id="evidence" value={body} onChange={(event) => setBody(event.target.value)} rows={3} />
      </label>
      <button className="button w-fit" type="submit">File a claim</button>
      {text ? <p className="text-sm">{text}</p> : null}
    </form>
  );
}

export function RulingForm({ marketId }: { marketId: string }) {
  const [outcome, setOutcome] = useState<Outcome>("yes");
  const [explanation, setExplanation] = useState("");
  const [text, setText] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-2"
      action={async () => {
        const result = await submitRuling(marketId, outcome, explanation);
        setText(result.error ?? result.message ?? null);
      }}
    >
      <div className="flex gap-2">
        {(["yes", "no", "void"] as const).map((choice) => (
          <button key={choice} type="button" className={`button ${outcome === choice ? "" : "button-quiet"}`} onClick={() => setOutcome(choice)}>
            {choice}
          </button>
        ))}
      </div>
      <label className="field" htmlFor="explanation">
        Explanation
        <textarea id="explanation" value={explanation} onChange={(event) => setExplanation(event.target.value)} rows={3} />
      </label>
      <button className="button w-fit" type="submit">Rule</button>
      {text ? <p className="text-sm">{text}</p> : null}
    </form>
  );
}

export function VoteForm({ marketId, allowNotYet }: { marketId: string; allowNotYet: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const choices = allowNotYet ? (["yes", "no", "void", "not_yet"] as const) : (["yes", "no", "void"] as const);
  return (
    <div className="flex flex-wrap gap-2">
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          className="button button-quiet"
          onClick={async () => {
            const result = await castVote(marketId, choice);
            setText(result.error ?? result.message ?? null);
          }}
        >
          {choice.replace("_", " ")}
        </button>
      ))}
      {text ? <p className="w-full text-sm">{text}</p> : null}
    </div>
  );
}

export function CommentForm({ marketId }: { marketId: string }) {
  const [body, setBody] = useState("");
  const [text, setText] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-2"
      action={async () => {
        const result = await postComment(marketId, body);
        setText(result.error ?? result.message ?? null);
        if (!result.error) setBody("");
      }}
    >
      <label className="field" htmlFor="comment">
        Comment
        <textarea id="comment" value={body} onChange={(event) => setBody(event.target.value)} rows={2} />
      </label>
      <button className="button w-fit" type="submit">Post</button>
      {text ? <p className="text-sm">{text}</p> : null}
    </form>
  );
}

export function ReactionRow({ marketId, counts }: { marketId: string; counts: Record<string, number> }) {
  return (
    <div className="flex gap-2">
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          className="button button-quiet"
          onClick={() => void reactToBet(marketId, emoji)}
        >
          {emoji} {counts[emoji] ?? 0}
        </button>
      ))}
    </div>
  );
}

export function JudgeInvite({ marketId, people }: { marketId: string; people: { id: string; name: string }[] }) {
  const [judgeUserId, setJudgeUserId] = useState(people[0]?.id ?? "");
  const [text, setText] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-2"
      action={async () => {
        const result = await inviteJudge(marketId, judgeUserId);
        setText(result.error ?? result.message ?? null);
      }}
    >
      <label className="field" htmlFor="pick-judge">
        Invite a judge
        <select id="pick-judge" value={judgeUserId} onChange={(event) => setJudgeUserId(event.target.value)} className="rounded-xl border border-line bg-paper-2 px-3 py-2">
          {people.map((person) => (
            <option key={person.id} value={person.id}>{person.name}</option>
          ))}
        </select>
      </label>
      <button className="button w-fit" type="submit">Invite</button>
      {text ? <p className="text-sm">{text}</p> : null}
    </form>
  );
}

export function CancelButton({ marketId }: { marketId: string }) {
  return <SimpleButton label="Sign cancellation" action={() => signCancel(marketId)} />;
}

export function AcceptJudgeButton({ marketId }: { marketId: string }) {
  return <SimpleButton label="Accept judge seat" action={() => acceptJudge(marketId)} />;
}

export function DeclineJudgeButton({ marketId }: { marketId: string }) {
  return <SimpleButton label="Decline" action={() => declineJudge(marketId)} />;
}

export function VetoJudgeButton({ marketId }: { marketId: string }) {
  return <SimpleButton label="Veto the judge" action={() => vetoJudge(marketId)} />;
}

export function VolunteerButton({ marketId }: { marketId: string }) {
  return <SimpleButton label="Volunteer to judge" action={() => volunteerJudge(marketId)} />;
}
