import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/actions/auth";
import { formatPoints } from "@/lib/names";
import { getViewer } from "@/server/session";
import { Mark } from "./mark";

export function SiteHeader() {
  return (
    <header className="border-b border-line bg-paper/90 backdrop-blur">
      <div className="flex h-1" aria-hidden="true">
        <div className="h-full w-1/2 bg-yes" />
        <div className="h-full w-1/2 bg-no" />
      </div>
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="link flex items-center gap-2 font-semibold tracking-tight">
          <Mark />
          Bets Box
        </Link>
        <nav aria-label="Primary" className="flex flex-wrap items-center gap-3 text-sm">
          <Link href="/" className="link font-medium">
            Feed
          </Link>
          <Suspense fallback={<Link href="/login" className="link font-medium">Sign in</Link>}>
            <AuthLinks />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

async function AuthLinks() {
  const viewer = await getViewer();
  if (!viewer) {
    return (
      <Link href="/login" className="link font-medium">
        Sign in
      </Link>
    );
  }

  const label = viewer.displayName ?? viewer.email;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {viewer.role === "admin" ? (
        <Link href="/admin" className="link font-medium">
          Desk
        </Link>
      ) : null}
      <span className="text-muted">{label}</span>
      {viewer.bankroll !== null ? (
        <span className="rounded-full bg-ink px-2.5 py-1 font-mono text-xs text-paper">
          {formatPoints(viewer.bankroll)}
        </span>
      ) : null}
      <form action={signOut}>
        <button type="submit" className="button button-quiet px-3 py-1">
          Sign out
        </button>
      </form>
    </div>
  );
}
