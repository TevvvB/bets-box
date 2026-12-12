import { describe, expect, it } from "vitest";
import {
  googleProfileName,
  inviteFromRoundTrip,
  nameToStore,
  needsDisplayNamePrompt,
  oauthErrorMessage,
} from "@/domain/google-auth";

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

  it("turns a provider failure into a friendly login message", () => {
    expect(oauthErrorMessage("oauth")).toMatch(/Google sign-in didn't finish/);
    expect(oauthErrorMessage("link")).toMatch(/expired/);
  });
});
