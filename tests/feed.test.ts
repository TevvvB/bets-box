import { describe, expect, it } from "vitest";
import { filterFeed, presentFeedCard, type FeedSnapshotCard } from "@/domain/feed";

const hidden = presentFeedCard({
  id: "m1",
  question: "Sherman is cuffed within Q1 2027",
  category: "Long-term",
  status: "open",
  proposerName: "Ada",
  yesPool: 180,
  noPool: 40,
  stakers: [
    { id: "ada", name: "Ada", side: "yes", amount: 100 },
    { id: "blair", name: "Blair", side: "yes", amount: 80 },
    { id: "dee", name: "Dee", side: "no", amount: 40 },
  ],
  namesPublic: false,
  viewerId: "blair",
  needsJudge: true,
  hasTaker: true,
  judgeName: null,
  closesAt: "2026-12-20T00:00:00.000Z",
  createdAt: "2026-12-12T00:00:00.000Z",
});

describe("feed snapshot", () => {
  it("keeps pool totals and hides everyone else's stake", () => {
    expect(hidden.yesPool).toBe(180);
    expect(hidden.noPool).toBe(40);
    expect(hidden.stakerCount).toBe(3);
    expect(hidden.youStaked).toBe(true);
    expect(hidden.stakers).toEqual([{ id: "blair", name: "Blair", side: "yes", amount: 80 }]);
    const leaked = JSON.stringify(hidden);
    expect(leaked).not.toContain("Dee");
    expect(leaked).not.toContain('"amount":40');
    expect(leaked).not.toContain('"amount":100');
  });

  it("sorts and filters tabs without another server read", () => {
    const cards: FeedSnapshotCard[] = [
      { ...hidden, id: "late", closesAt: "2026-12-22T00:00:00.000Z", hasTaker: true, needsJudge: false },
      { ...hidden, id: "soon", closesAt: "2026-12-13T00:00:00.000Z", hasTaker: false, needsJudge: false, status: "open" },
      { ...hidden, id: "judge", closesAt: "2026-12-18T00:00:00.000Z", needsJudge: true, status: "locked" },
      { ...hidden, id: "old", category: "This week", createdAt: "2026-12-01T00:00:00.000Z", yesPool: 10, noPool: 0, needsJudge: false },
    ];
    expect(filterFeed(cards, "closing", null).map((card) => card.id)).toEqual(["soon", "judge", "old", "late"]);
    expect(filterFeed(cards, "taker", null).map((card) => card.id)).toEqual(["soon"]);
    expect(filterFeed(cards, "judge", null).map((card) => card.id)).toEqual(["judge"]);
    expect(filterFeed(cards, "hot", null)[0]?.id).toBe("late");
    expect(filterFeed(cards, "new", "This week").map((card) => card.id)).toEqual(["old"]);
  });
});
