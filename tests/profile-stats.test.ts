import { describe, expect, it } from "vitest";
import { bestCall, headToHead, recordLine, worstBeat } from "@/domain/profile-stats";
import type { UserBetResult } from "@/domain/profile-stats";

const results: UserBetResult[] = [
  { marketId: "m1", question: "Marathon", outcome: "yes", side: "yes", stake: 100, payout: 180 },
  { marketId: "m2", question: "Puzzle", outcome: "no", side: "yes", stake: 40, payout: 0 },
  { marketId: "m3", question: "Rain", outcome: "void", side: "no", stake: 20, payout: 20 },
];

describe("profile record", () => {
  it("picks the best call, the worst beat, and opposite-side head-to-head", () => {
    expect(recordLine(results)).toEqual({ wins: 1, losses: 1, voids: 1 });
    expect(bestCall(results)).toEqual({ marketId: "m1", question: "Marathon", profit: 80 });
    expect(worstBeat(results)).toEqual({ marketId: "m2", question: "Puzzle", profit: 40 });
    expect(
      headToHead(results, [
        { userId: "jules", marketId: "m1", side: "no", stake: 80 },
        { userId: "jules", marketId: "m2", side: "no", stake: 50 },
        { userId: "sam", marketId: "m1", side: "yes", stake: 10 },
      ]),
    ).toEqual([{ otherUserId: "jules", wins: 1, losses: 1, net: 40 }]);
  });
});
