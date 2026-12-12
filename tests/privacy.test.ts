import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { redactAuditActor, stakesArePublic, visibleStake } from "@/domain/privacy";

describe("anonymous stakes", () => {
  const stake = { userId: "sam", name: "Sam", side: "yes" as const, amount: 80 };

  it("hides another person's side and amount until settlement", () => {
    expect(stakesArePublic("open", null)).toBe(false);
    expect(stakesArePublic("ruling", null)).toBe(false);
    expect(visibleStake(stake, "ada", false)).toEqual({
      userId: "",
      name: "Anonymous",
      side: null,
      amount: null,
      self: false,
    });
  });

  it("lets the staker see their own position, and everyone see it after settlement or void", () => {
    expect(visibleStake(stake, "sam", false).amount).toBe(80);
    expect(stakesArePublic("settled", "yes")).toBe(true);
    expect(stakesArePublic("cancelled", null)).toBe(true);
    expect(stakesArePublic("ruling", "void")).toBe(true);
    expect(visibleStake(stake, "ada", true).name).toBe("Sam");
  });

  it("strips stake amounts from the audit log for everyone else", () => {
    expect(
      redactAuditActor(
        { type: "raised", actorId: "sam", actor: "Sam", payload: { amount: 20 } },
        "ada",
        false,
      ),
    ).toEqual({ actor: "A staker", payload: {} });
    expect(
      redactAuditActor(
        { type: "created", actorId: "sam", actor: "Sam", payload: { stake: 80, side: "yes" } },
        "ada",
        false,
      ).payload,
    ).toEqual({ side: "yes" });
  });

  it("locks stake rows in RLS unless they are yours or the market is finished", () => {
    const sql = readFileSync("drizzle/migrations/0004_private_stakes.sql", "utf8").toLowerCase();
    expect(sql).toContain("user_id = auth.uid()");
    expect(sql).toContain("settled");
    expect(sql).toContain("void");
  });
});
