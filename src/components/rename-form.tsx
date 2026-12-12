"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { renameDisplayName } from "@/actions/auth";

export function RenameForm({ current, redirectTo }: { current: string; redirectTo?: string }) {
  const router = useRouter();
  const [name, setName] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <form
      className="mt-4 flex flex-col gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        setError(null);
        setMessage(null);
        const result = await renameDisplayName(name);
        if (result.error) setError(result.error);
        else if (redirectTo) router.push(redirectTo);
        else setMessage(result.message ?? "Name saved.");
      }}
    >
      <label className="field" htmlFor="rename">
        Display name
        <input id="rename" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
      </label>
      <button className="button w-fit" type="submit">Save name</button>
      {error ? <p role="alert" className="text-sm text-no">{error}</p> : null}
      {message ? <p role="status" className="text-sm text-pine">{message}</p> : null}
    </form>
  );
}
