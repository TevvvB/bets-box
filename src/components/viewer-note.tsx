import Link from "next/link";
import { getViewer } from "@/server/session";

export async function ViewerNote({ notice }: { notice?: string }) {
  const viewer = await getViewer();

  if (notice === "invite") {
    return (
      <p role="status" className="rounded-2xl border border-line bg-paper-2 px-4 py-3 text-sm">
        That invite was missing, expired, or already used. You&apos;re signed in, and you still need
        a working invite to join the league.
      </p>
    );
  }

  if (!viewer) {
    return (
      <p className="text-sm text-muted">
        The board is for the group.{" "}
        <Link href="/login" className="link font-semibold text-ink underline">
          Sign in
        </Link>{" "}
        with an invite link.
      </p>
    );
  }

  if (!viewer.databaseConfigured || !viewer.schemaReady) {
    return (
      <p role="status" className="rounded-2xl border border-line bg-paper-2 px-4 py-3 text-sm">
        Signed in as {viewer.email}. The database isn&apos;t ready yet, so bankrolls can&apos;t load.
      </p>
    );
  }

  if (!viewer.role) {
    return (
      <p role="status" className="rounded-2xl border border-line bg-paper-2 px-4 py-3 text-sm">
        Signed in as {viewer.email}. This league is invite-only — open the link a friend sent you.
      </p>
    );
  }

  const name = viewer.displayName ?? viewer.email;
  const balance =
    viewer.bankroll === null
      ? "Bankroll isn't posted yet."
      : `${viewer.bankroll.toLocaleString("en-US")} pts${viewer.seasonName ? ` · ${viewer.seasonName}` : ""}.`;

  return (
    <p className="text-sm">
      <span className="font-semibold">{name}</span>
      <span className="text-muted"> · {balance}</span>
    </p>
  );
}
