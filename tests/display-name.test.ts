import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { displayNameKey } from "@/lib/names";

describe("unique display names", () => {
  it("compares trimmed names without case", () => {
    expect(displayNameKey("  Ada  ")).toBe("ada");
    expect(displayNameKey("ADA")).toBe(displayNameKey("ada"));
  });

  it("suffixes duplicates before the unique index", () => {
    const sql = readFileSync("drizzle/migrations/0003_unique_display_names.sql", "utf8").toLowerCase();
    expect(sql).toContain("lower(trim(display_name))");
    expect(sql).toContain("users_display_name_lower_idx");
    expect(sql).toContain("row_number()");
  });
});