"use client";

import { useActionState } from "react";
import { requestMagicLink, type AuthFormState } from "@/actions/auth";

export function LoginForm({
  inviteCode,
  initialError,
}: {
  inviteCode?: string;
  initialError?: string;
}) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(requestMagicLink, {
    error: initialError,
  });

  return (
    <form action={action} className="mt-3 flex flex-col gap-3">
      {inviteCode ? <input type="hidden" name="inviteCode" value={inviteCode} /> : null}
      <label className="field" htmlFor="email">
        Email
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          inputMode="email"
          placeholder="you@example.com"
        />
      </label>
      <label className="field" htmlFor="displayName">
        What should we call you?
        <input
          id="displayName"
          name="displayName"
          type="text"
          autoComplete="nickname"
          maxLength={40}
          placeholder="Optional"
        />
      </label>
      <button className="button button-quiet w-full" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Email me a link"}
      </button>
      <p className="text-sm text-muted">Backup if Google isn&apos;t available. No password.</p>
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
    </form>
  );
}
