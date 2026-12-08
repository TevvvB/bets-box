"use client";

import { useActionState } from "react";
import { createInvite, createSeason, runAllowanceNow, type FormState } from "@/actions/league";

const empty: FormState = {};

export function InviteForm() {
  const [state, action, pending] = useActionState(createInvite, empty);
  return (
    <form action={action} className="flex flex-col gap-3">
      <button className="button w-fit" type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create invite link"}
      </button>
      <p className="text-sm text-muted">30 days, unlimited uses, points only.</p>
      {state.url ? (
        <label className="field">
          Invite link
          <input readOnly value={state.url} aria-label="Invite link" />
        </label>
      ) : null}
      <FormFeedback state={state} />
    </form>
  );
}

export function SeasonForm() {
  const [state, action, pending] = useActionState(createSeason, empty);
  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="field" htmlFor="season-name">
        Season name
        <input id="season-name" name="name" required maxLength={80} placeholder="Spring window" />
      </label>
      <label className="field" htmlFor="starts-at">
        Starts (America/New_York)
        <input id="starts-at" name="startsAt" type="datetime-local" required />
      </label>
      <label className="field" htmlFor="forfeit">
        Last-place forfeit
        <textarea id="forfeit" name="forfeit" maxLength={200} rows={2} placeholder="Optional" />
      </label>
      <p className="text-sm text-muted">
        Eight weeks from that moment. Everyone starts at 1,000 pts. +100 every Monday after the open.
      </p>
      <button className="button w-fit" type="submit" disabled={pending}>
        {pending ? "Saving…" : "Open the season"}
      </button>
      <FormFeedback state={state} />
    </form>
  );
}

export function AllowanceForm() {
  const [state, action, pending] = useActionState(runAllowanceNow, empty);
  return (
    <form action={action} className="flex flex-col gap-3">
      <button className="button button-quiet w-fit" type="submit" disabled={pending}>
        {pending ? "Posting…" : "Post due grants"}
      </button>
      <p className="text-sm text-muted">
        Same job as the Monday cron. Running it twice does not pay twice.
      </p>
      <FormFeedback state={state} />
    </form>
  );
}

function FormFeedback({ state }: { state: FormState }) {
  return (
    <>
      {state.error ? (
        <p role="alert" className="text-sm text-no">
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p role="status" className="text-sm text-pine">
          {state.message}
        </p>
      ) : null}
    </>
  );
}
