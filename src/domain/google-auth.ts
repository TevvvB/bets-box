import { cleanDisplayName } from "@/lib/names";

/** Google puts the person's name on `full_name`, sometimes only on `name`. */
export function googleProfileName(metadata: { full_name?: unknown; name?: unknown } | null | undefined): string | null {
  const raw = metadata?.full_name ?? metadata?.name;
  if (typeof raw !== "string") return null;
  return cleanDisplayName(raw);
}

/** Cookie wins. The query string is the backup if the browser drops the cookie. */
export function inviteFromRoundTrip(cookie: string | undefined, query: string | null): string | undefined {
  const value = (cookie || query || "").trim();
  return value || undefined;
}

/**
 * Google's name is a default. A name the person typed still replaces the old one.
 * A taken name is never stored. An existing league name stays when this is only a default.
 */
export function nameToStore(input: {
  proposed: string | null;
  existing: string | null | undefined;
  taken: boolean;
  fillEmptyOnly: boolean;
}): string | null {
  if (!input.proposed || input.taken) return null;
  if (input.fillEmptyOnly && input.existing?.trim()) return null;
  return input.proposed;
}

/** Ask only when the account still has no league name (empty, or the default was taken). */
export function needsDisplayNamePrompt(input: { hasDisplayName: boolean }): boolean {
  return !input.hasDisplayName;
}

export function oauthErrorMessage(_code?: string | null): string {
  return "Google sign-in didn't finish. Try again.";
}

/** Only same-site paths. Blocks protocol-relative and off-site redirects. */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value) return null;
  const path = value.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("://") || path.includes("\\")) return null;
  return path;
}
