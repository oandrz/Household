// hasPendingCategoryChange decides whether "Save as a named budget…" may run.
// Each kind of waiting category change is pinned on its own, so dropping any
// one of them from the rule turns a test red.
import { describe, expect, it } from "vitest";
import { hasPendingCategoryChange, type BudgetRow } from "./useBudgetRows";

function savedRow(overrides: Partial<Extract<BudgetRow, { action: "restore" | null }>> = {}): BudgetRow {
  return {
    key: "cat-1",
    categoryId: "cat-1",
    name: "Groceries",
    originalName: "Groceries",
    capInput: "800.00",
    archived: false,
    queuedArchive: false,
    action: null,
    ...overrides,
  };
}

describe("hasPendingCategoryChange", () => {
  it("is false when only caps have changed", () => {
    expect(hasPendingCategoryChange([savedRow({ capInput: "950" })])).toBe(false);
  });

  it("is true for a category waiting to be created", () => {
    const created: BudgetRow = {
      key: "new-1",
      categoryId: null,
      name: "Rent",
      originalName: "",
      capInput: "",
      archived: false,
      queuedArchive: false,
      action: "create",
    };
    expect(hasPendingCategoryChange([savedRow(), created])).toBe(true);
  });

  it("is true for a category waiting to be restored", () => {
    expect(hasPendingCategoryChange([savedRow({ archived: true, action: "restore" })])).toBe(true);
  });

  it("is true for a category waiting to be archived", () => {
    expect(hasPendingCategoryChange([savedRow({ queuedArchive: true })])).toBe(true);
  });

  it("is true for a category waiting to be renamed", () => {
    expect(hasPendingCategoryChange([savedRow({ name: "Food" })])).toBe(true);
  });

  it("ignores spaces around a name that is otherwise unchanged", () => {
    expect(hasPendingCategoryChange([savedRow({ name: "  Groceries " })])).toBe(false);
  });
});
