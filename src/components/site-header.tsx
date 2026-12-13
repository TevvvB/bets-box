import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/actions/auth";
import { isDevAuthEnabled } from "@/lib/env";
import { formatPoints } from "@/lib/names";
import { hasUnreadNotifications } from "@/server/board";
import { getViewer, type Viewer } from "@/server/session";
import { Mark } from "./mark";
import { MobileNav } from "./mobile-nav";

export function SiteHeader() {
  return (
    <Suspense
      fallback={
        <header className="border-b border-line bg-paper/90 pt-[env(safe-area-inset-top)] backdrop-blur md:pt-0">
          <Stripe />
          <HeaderFallback />
        </header>
      }
    >
      <HeaderBars />
    </Suspense>
  );
}

function Stripe() {
  return (
    <div className="flex h-1" aria-hidden="true">
      <div className="h-full w-1/2 bg-yes" />
      <div className="h-full w-1/2 bg-no" />
    </div>
  );
}

function HeaderFallback() {
  return (
    <div className="mx-auto flex h-12 w-full max-w-5xl items-center px-4 md:h-auto md:py-3">
      <Link href="/" className="link flex items-center gap-2 font-semibold tracking-tight">
        <Mark className="h-6 w-6 md:h-8 md:w-8" />
        Bets Box
      </Link>
    </div>
  );
}

async function HeaderBars() {
  const viewer = await getViewer();
  const unread = viewer ? await hasUnreadNotifications(viewer.id) : false;
  const label = viewer ? viewer.displayName ?? viewer.email : null;
  return (
    <>
      <header className="border-b border-line bg-paper/90 pt-[env(safe-area-inset-top)] backdrop-blur md:pt-0">
        <Stripe />
      <div className="mx-auto hidden w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 md:flex">
        <Link href="/" className="link flex items-center gap-2 font-semibold tracking-tight">
          <Mark />
          Bets Box
        </Link>
        <nav aria-label="Primary" className="flex flex-wrap items-center gap-3 text-sm">
          <Link href="/" className="link font-medium">Feed</Link>
          <Link href="/season" className="link font-medium">Season</Link>
          <Link href="/archive" className="link font-medium">Archive</Link>
          <DesktopAuth viewer={viewer} label={label} />
        </nav>
      </div>
      <div className="flex h-12 items-center justify-between gap-3 px-4 md:hidden">
        <Link href="/" className="link flex min-w-0 items-center gap-2 font-semibold tracking-tight">
          <Mark className="h-6 w-6 shrink-0" />
          <span className="truncate">Bets Box</span>
        </Link>
        {viewer && viewer.bankroll !== null ? (
          <span className="shrink-0 rounded-full bg-ink px-2.5 py-1 font-mono text-xs text-paper">
            {formatPoints(viewer.bankroll)}
          </span>
        ) : (
          <Link href="/login" className="shrink-0 text-sm text-muted">Sign in</Link>
        )}
      </div>
      </header>
      <MobileNav
        signedIn={Boolean(viewer)}
        name={label}
        profileHref={viewer ? `/profile/${viewer.id}` : null}
        canBet={Boolean(viewer?.role)}
        isAdmin={viewer?.role === "admin"}
        unread={unread}
        devAuth={isDevAuthEnabled()}
      />
    </>
  );
}

function DesktopAuth({ viewer, label }: { viewer: Viewer | null; label: string | null }) {
  if (!viewer) {
    return (
      <>
        <Link href="/login?next=/bets/new" className="button px-4 py-2">Make a bet</Link>
        <Link href="/login" className="text-sm text-muted">Sign in</Link>
        {isDevAuthEnabled() ? <Link href="/dev-login" className="text-sm text-no">Dev</Link> : null}
      </>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href="/notifications" className="link font-medium">Alerts</Link>
      {viewer.role ? <Link href="/bets/new" className="button px-4 py-2">New bet</Link> : null}
      {viewer.role === "admin" ? <Link href="/admin" className="link font-medium">Desk</Link> : null}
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
