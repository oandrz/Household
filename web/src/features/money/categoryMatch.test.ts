import { describe, expect, it } from "vitest";
import type { Category } from "./budgetSchemas";
import { matchCategories } from "./categoryMatch";

function category(overrides: Partial<Category> & Pick<Category, "id" | "name">): Category {
  return { kind: "expense", archived: false, ...overrides };
}

const GROCERIES = category({ id: "cat-groceries", name: "Groceries" });
const RENT = category({ id: "cat-rent", name: "Rent" });
const PET_FOOD = category({ id: "cat-pet", name: "Pet food", archived: true });
const SALARY = category({ id: "cat-salary", name: "Salary", kind: "income" });
const ALL = [GROCERIES, RENT, PET_FOOD, SALARY];

describe("matchCategories", () => {
  it("lists every live category of the kind, and no action, when nothing is typed", () => {
    expect(matchCategories(ALL, "expense", "")).toEqual({ options: [GROCERIES, RENT], action: null });
    expect(matchCategories(ALL, "income", "")).toEqual({ options: [SALARY], action: null });
  });

  it("treats blank spaces as nothing typed", () => {
    expect(matchCategories(ALL, "expense", "   ")).toEqual({ options: [GROCERIES, RENT], action: null });
  });

  it("offers to create a name that only part of a category matches", () => {
    expect(matchCategories(ALL, "expense", "gro")).toEqual({
      options: [GROCERIES],
      action: { kind: "create", name: "gro" },
    });
  });

  it("trims the name it offers to create", () => {
    expect(matchCategories(ALL, "expense", "  Toys ").action).toEqual({ kind: "create", name: "Toys" });
  });

  it("offers no action for a name that exists, ignoring capitals and outer spaces", () => {
    expect(matchCategories(ALL, "expense", " groceries ")).toEqual({ options: [GROCERIES], action: null });
  });

  it("offers to restore an archived category with that name, and never lists it", () => {
    expect(matchCategories(ALL, "expense", "pet food")).toEqual({
      options: [],
      action: { kind: "restore", category: PET_FOOD },
    });
  });

  it.each([
    ["live", false],
    ["archived", true],
  ])("reports a clash when a %s category of the other kind has the name", (_state, archived) => {
    const gifts = category({ id: "cat-gifts", name: "Gifts", archived });

    expect(matchCategories([gifts, SALARY], "income", "gifts")).toEqual({
      options: [],
      action: { kind: "clash", category: gifts },
    });
  });

  // Households made before names were compared ignoring capitals can hold both.
  it("prefers this kind's own category over one of the other kind with the same name", () => {
    const incomeGifts = category({ id: "cat-gifts-in", name: "gifts", kind: "income" });
    const expenseGifts = category({ id: "cat-gifts-out", name: "Gifts" });

    expect(matchCategories([expenseGifts, incomeGifts], "income", "Gifts")).toEqual({
      options: [incomeGifts],
      action: null,
    });
  });
});
