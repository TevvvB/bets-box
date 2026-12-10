import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { oneRowPerId } from "@/domain/rows";

describe("one person, one row", () => {
  it("drops join duplicates and keeps the first row", () => {
    const rows = oneRowPerId([
      { id: "rio", name: "Rio", bankroll: 1000 },
      { id: "rio", name: "Rio", bankroll: 1000 },
      { id: "ada", name: "Ada", bankroll: 1040 },
    ]);
    expect(rows.map((row) => row.id)).toEqual(["rio", "ada"]);
    expect(rows).toHaveLength(2);
  });

  it("allows one membership per user and one user per email", () => {
    const init = readFileSync("drizzle/migrations/0001_init.sql", "utf8").toLowerCase();
    const email = readFileSync("drizzle/migrations/0002_one_person_per_email.sql", "utf8").toLowerCase();
    expect(init).toContain("user_id uuid not null unique references public.users");
    expect(email).toContain("users_email_lower_idx");
    expect(email).toContain("lower(email)");
  });
});
