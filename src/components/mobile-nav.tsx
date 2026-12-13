"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { signOut } from "@/actions/auth";

export type MobileNavProps = {
  signedIn: boolean;
  name: string | null;
  profileHref: string | null;
  canBet: boolean;
  isAdmin: boolean;
  unread: boolean;
  devAuth: boolean;
};

export function MobileNav(props: MobileNavProps) {
  const path = usePathname();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const open = menuPath === path;

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuPath(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const feed = path === "/" || (path.startsWith("/bets/") && path !== "/bets/new");
  const season = path.startsWith("/season");
  const betting = path === "/bets/new";
  const alerts = path.startsWith("/notifications");
  const me = open || path.startsWith("/profile") || path.startsWith("/archive") || path.startsWith("/admin");

  return (
    <>
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="mx-auto grid h-16 max-w-lg grid-cols-5 items-end px-1 pb-1">
          <Tab href="/" label="Feed" active={feed}>
            <FeedIcon />
          </Tab>
          <Tab href="/season" label="Season" active={season}>
            <SeasonIcon />
          </Tab>
          <li className="flex justify-center">
            {props.canBet ? (
              <Link href="/bets/new" className={centerClass(betting)} aria-current={betting ? "page" : undefined}>
                <PlusIcon />
                <span className="text-[10px] font-semibold leading-none">New bet</span>
              </Link>
            ) : (
              <Link href="/login?next=/bets/new" className={centerClass(false)} aria-label="Make a bet">
                <PlusIcon />
                <span className="text-[10px] font-semibold leading-none">Bet</span>
              </Link>
            )}
          </li>
          <Tab href="/notifications" label={props.unread ? "Alerts, unread" : "Alerts"} active={alerts}>
            <span className="relative">
              <BellIcon />
              {props.unread ? <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-no" aria-hidden="true" /> : null}
            </span>
          </Tab>
          <li className="flex justify-center">
            <button
              type="button"
              className={tabClass(me)}
              aria-expanded={open}
              aria-haspopup="dialog"
              onClick={() => setMenuPath(open ? null : path)}
            >
              <PersonIcon />
              <span className="text-[10px] font-semibold leading-none">Me</span>
            </button>
          </li>
        </ul>
      </nav>
      {open ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <button type="button" className="absolute inset-0 bg-ink/40" aria-label="Close menu" onClick={() => setMenuPath(null)} />
          <div
            role="dialog"
            aria-label="Your account"
            className="absolute inset-x-0 bottom-0 rounded-t-3xl border border-line bg-paper-2 px-4 pt-3 shadow-xl"
            style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
            {props.name ? <p className="text-sm font-semibold">{props.name}</p> : <p className="text-sm font-semibold">Bets Box</p>}
            <ul className="mt-3 flex flex-col gap-1 text-sm">
              {props.profileHref ? (
                <li><SheetLink href={props.profileHref}>Profile</SheetLink></li>
              ) : null}
              <li><SheetLink href="/archive">Archive</SheetLink></li>
              {props.isAdmin ? <li><SheetLink href="/admin">Desk</SheetLink></li> : null}
              {!props.signedIn ? <li><SheetLink href="/login">Sign in</SheetLink></li> : null}
              {!props.signedIn && props.devAuth ? <li><SheetLink href="/dev-login">Local dev sign-in</SheetLink></li> : null}
            </ul>
            {props.signedIn ? (
              <form action={signOut} className="mt-3">
                <button type="submit" className="button button-quiet w-full">Sign out</button>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}

function Tab({
  href,
  label,
  active,
  children,
}: {
  href: string;
  label: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <li className="flex justify-center">
      <Link href={href} className={tabClass(active)} aria-current={active ? "page" : undefined} aria-label={label}>
        {children}
        <span className="max-w-full truncate text-[10px] font-semibold leading-none">{label.replace(", unread", "")}</span>
      </Link>
    </li>
  );
}

function SheetLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="block rounded-2xl px-3 py-3 font-medium hover:bg-paper">
      {children}
    </Link>
  );
}

function tabClass(active: boolean) {
  return `flex min-h-12 min-w-14 flex-col items-center justify-end gap-1 px-1 pb-0.5 ${active ? "text-ink" : "text-muted"}`;
}

function centerClass(active: boolean) {
  return `flex h-14 w-14 -translate-y-3 flex-col items-center justify-center gap-0.5 rounded-full bg-ink text-paper shadow-md ${active ? "ring-2 ring-yes ring-offset-2 ring-offset-paper" : ""}`;
}

function FeedIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="4" width="18" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="3" y="14" width="18" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function SeasonIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 16l5-5 3.5 3.5L20 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 7h6v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M10 18a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5.5 19.5c1.2-3 3.4-4.5 6.5-4.5s5.3 1.5 6.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
