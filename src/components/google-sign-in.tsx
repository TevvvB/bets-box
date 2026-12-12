"use client";

import { useActionState } from "react";
import { signInWithGoogle, type AuthFormState } from "@/actions/auth";

export function GoogleSignIn({ inviteCode, initialError }: { inviteCode?: string; initialError?: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signInWithGoogle, {
    error: initialError,
  });

  return (
    <form action={action} className="flex flex-col gap-3">
      {inviteCode ? <input type="hidden" name="inviteCode" value={inviteCode} /> : null}
      <button className="button w-full py-3 text-base" type="submit" disabled={pending}>
        {pending ? "Opening Google…" : "Sign in with Google"}
      </button>
      {state.error ? <p role="alert" className="text-sm text-no">{state.error}</p> : null}
    </form>
  );
}
