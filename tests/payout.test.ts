import { describe, expect, it } from "vitest";
import { settlePool } from "@/domain/payout";

const t1 = new Date("2026-01-01T00:00:00.000Z");
const t2 = new Date("2026-01-02T00:00:00.000Z");
const t3 = new Date("2026-01-03T00:00:00.000Z");

describe("parimutuel payout", () => {
  it("gives rounding leftovers to the largest winning stake", () => {
    const uneven = settlePool(
      [
        { userId: "a", side: "no", amount: 10, firstStakedAt: t1 },
        { userId: "b", side: "no", amount: 30, firstStakedAt: t2 },
        { userId: "c", side: "yes", amount: 61, firstStakedAt: t1 },
      ],
      "no",
    );
    expect(uneven).toEqual([
      { userId: "a", amount: 25, kind: "payout" },
      { userId: "b", amount: 76, kind: "payout" },
    ]);
    expect(uneven.reduce((sum, line) => sum + line.amount, 0)).toBe(101);

    const tied = settlePool(
      [
        { userId: "a", side: "yes", amount: 10, firstStakedAt: t2 },
        { userId: "b", side: "yes", amount: 10, firstStakedAt: t1 },
        { userId: "c", side: "yes", amount: 10, firstStakedAt: t3 },
        { userId: "d", side: "no", amount: 1, firstStakedAt: t1 },
      ],
      "yes",
    );
    expect(tied.find((line) => line.userId === "b")?.amount).toBe(11);
    expect(tied.filter((line) => line.userId !== "b").every((line) => line.amount === 10)).toBe(
      true,
    );
    expect(tied.reduce((sum, line) => sum + line.amount, 0)).toBe(31);
  });

  it("refunds every stake on a void and pays no profit", () => {
    const lines = settlePool(
      [
        { userId: "a", side: "yes", amount: 40, firstStakedAt: t1 },
        { userId: "b", side: "no", amount: 25, firstStakedAt: t2 },
      ],
      "void",
    );
    expect(lines).toEqual([
      { userId: "a", amount: 40, kind: "refund" },
      { userId: "b", amount: 25, kind: "refund" },
    ]);
    expect(lines.reduce((sum, line) => sum + line.amount, 0)).toBe(65);
  });
});
