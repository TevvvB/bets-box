"use client";

import { useActionState } from "react";
import { signInWithGoogle, type AuthFormState } from "@/actions/auth";

export function GoogleSignIn({
  inviteCode,
  initialError,
  next,
  label = "Continue with Google",
}: {
  inviteCode?: string;
  initialError?: string;
  next?: string | null;
  label?: string;
}) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signInWithGoogle, {
    error: initialError,
  });

  return (
    <form action={action} className="flex flex-col gap-3">
      {inviteCode ? <input type="hidden" name="inviteCode" value={inviteCode} /> : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <button className="button w-full py-3 text-base" type="submit" disabled={pending}>
        {pending ? "Opening Google…" : label}
      </button>
      {state.error ? <p role="alert" className="text-sm text-no">{state.error}</p> : null}
    </form>
  );
}
