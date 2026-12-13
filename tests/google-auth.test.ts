import { describe, expect, it } from "vitest";
import {
  googleProfileName,
  inviteFromRoundTrip,
  nameToStore,
  needsDisplayNamePrompt,
  oauthErrorMessage,
  safeNextPath,
} from "@/domain/google-auth";
import { siteOrigin } from "@/lib/env";

describe("Google sign-in", () => {
  it("reads the Google profile name and ignores a blank one", () => {
    expect(googleProfileName({ full_name: "  Tevan B  " })).toBe("Tevan B");
    expect(googleProfileName({ name: "Sam" })).toBe("Sam");
    expect(googleProfileName({ full_name: "   " })).toBeNull();
    expect(googleProfileName(null)).toBeNull();
  });

  it("keeps the invite from the cookie, then the query string", () => {
    expect(inviteFromRoundTrip("from-cookie", "from-query")).toBe("from-cookie");
    expect(inviteFromRoundTrip(undefined, "from-query")).toBe("from-query");
    expect(inviteFromRoundTrip("  ", null)).toBeUndefined();
  });

  it("stores a free Google name, and skips one that is empty, taken, or would replace a league name", () => {
    expect(nameToStore({ proposed: "Tevan B", existing: null, taken: false, fillEmptyOnly: true })).toBe("Tevan B");
    expect(nameToStore({ proposed: null, existing: null, taken: false, fillEmptyOnly: true })).toBeNull();
    expect(nameToStore({ proposed: "Tevan B", existing: null, taken: true, fillEmptyOnly: true })).toBeNull();
    expect(nameToStore({ proposed: "Tevan B", existing: "Rio", taken: false, fillEmptyOnly: true })).toBeNull();
    expect(nameToStore({ proposed: "Rio", existing: "Sam", taken: false, fillEmptyOnly: false })).toBe("Rio");
  });

  it("asks for another name only when the account still has none", () => {
    expect(needsDisplayNamePrompt({ hasDisplayName: false })).toBe(true);
    expect(needsDisplayNamePrompt({ hasDisplayName: true })).toBe(false);
  });

  it("keeps an in-app next path and drops an off-site one", () => {
    expect(safeNextPath("/bets/new")).toBe("/bets/new");
    expect(safeNextPath("/bets/abc?x=1")).toBe("/bets/abc?x=1");
    expect(safeNextPath("https://evil.example")).toBeNull();
    expect(safeNextPath("//evil.example")).toBeNull();
  });

  it("turns a provider failure into a friendly login message", () => {
    expect(oauthErrorMessage("oauth")).toBe("Google sign-in didn't finish. Try again.");
    expect(oauthErrorMessage("link")).toBe("Google sign-in didn't finish. Try again.");
  });

  it("sends the OAuth callback to NEXT_PUBLIC_SITE_URL, then the request origin", () => {
    const previous = process.env.NEXT_PUBLIC_SITE_URL;
    const headers = new Headers({ host: "localhost:3000", "x-forwarded-proto": "http" });
    try {
      process.env.NEXT_PUBLIC_SITE_URL = "https://bets-box.vercel.app/";
      expect(`${siteOrigin(headers)}/auth/callback`).toBe("https://bets-box.vercel.app/auth/callback");
      delete process.env.NEXT_PUBLIC_SITE_URL;
      expect(`${siteOrigin(headers)}/auth/callback`).toBe("http://localhost:3000/auth/callback");
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = previous;
    }
  });
});
