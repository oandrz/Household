import { describe, expect, it } from "vitest";
import type { BudgetPreset } from "./budgetPresetSchemas";
import { resolveTemplatePrefill, type BudgetModalSources } from "./budgetModalPrefill";
import { familyOfFourTemplate, fiftyThirtyTwentyTemplate } from "./budgetTemplates";
import type { Category } from "./transactionSchemas";

const categories: Category[] = [
  { id: "c-groceries", name: "Groceries", kind: "expense" },
  { id: "c-dining", name: "Dining out", kind: "expense" },
];

const julyBudget: NonNullable<BudgetModalSources["budget"]> = {
  expectedIncomeMinor: 900000,
  lines: [{ categoryId: "c-groceries", capMinor: 80000 }],
};

const juneBudget: NonNullable<BudgetModalSources["budget"]> = {
  expectedIncomeMinor: 850000,
  lines: [{ categoryId: "c-dining", capMinor: 45000 }],
};

// The include-archived roster: the two live categories plus one the household
// archived after the saved budget below was written.
const allCategories: NonNullable<BudgetModalSources["allCategories"]> = [
  { id: "c-groceries", name: "Groceries", kind: "expense", archived: false },
  { id: "c-dining", name: "Dining out", kind: "expense", archived: false },
  { id: "c-pets", name: "Pets", kind: "expense", archived: true },
];

const emptyMonth: BudgetModalSources = { categories, allCategories, budget: null, prevMonthBudget: null };

function savedBudget(lines: BudgetPreset["lines"]): BudgetPreset {
  return {
    id: "preset-1",
    name: "Normal month",
    expectedIncomeMinor: 900000,
    lines,
    categoryCount: lines.length,
    totalMinor: lines.reduce((sum, line) => sum + line.capMinor, 0),
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  };
}

describe("resolveTemplatePrefill", () => {
  it("opens a blank budget with no prefill and no income prompt", () => {
    expect(resolveTemplatePrefill("blank", emptyMonth)).toEqual({
      prefill: null,
      awaitingIncome: false,
      missingHeading: "template",
      filledFrom: null,
    });
  });

  it("prefills Family of four from the household's live categories", () => {
    expect(resolveTemplatePrefill("familyOfFour", emptyMonth)).toEqual({
      prefill: familyOfFourTemplate(categories),
      awaitingIncome: false,
      missingHeading: "template",
      filledFrom: null,
    });
  });

  it("opens 50/30/20 waiting for an income, since its lines depend on one", () => {
    expect(resolveTemplatePrefill("fiftyThirtyTwenty", emptyMonth)).toEqual({
      prefill: fiftyThirtyTwentyTemplate(categories, 0),
      awaitingIncome: true,
      missingHeading: "template",
      filledFrom: null,
    });
  });

  it("edits this month's saved budget, and opens nothing when there is none", () => {
    expect(resolveTemplatePrefill("editBudget", { ...emptyMonth, budget: julyBudget })).toEqual({
      prefill: { expectedIncomeMinor: 900000, lines: julyBudget.lines, missing: [] },
      awaitingIncome: false,
      missingHeading: "template",
      filledFrom: null,
    });
    expect(resolveTemplatePrefill("editBudget", emptyMonth)).toBeNull();
  });

  it("imports last month's caps and income, and opens nothing when last month has no budget", () => {
    expect(
      resolveTemplatePrefill("importLastMonth", { ...emptyMonth, prevMonthBudget: juneBudget }),
    ).toEqual({
      prefill: { expectedIncomeMinor: 850000, lines: juneBudget.lines, missing: [] },
      awaitingIncome: false,
      missingHeading: "template",
      filledFrom: null,
    });
    expect(resolveTemplatePrefill("importLastMonth", emptyMonth)).toBeNull();
  });

  describe("a saved budget", () => {
    it("loads a saved budget's income and caps", () => {
      const preset = savedBudget([
        { categoryId: "c-groceries", capMinor: 80000 },
        { categoryId: "c-dining", capMinor: 45000 },
      ]);

      const state = resolveTemplatePrefill({ kind: "savedBudget", preset }, emptyMonth);

      expect(state?.prefill?.expectedIncomeMinor).toBe(900000);
      expect(state?.prefill?.lines).toEqual(preset.lines);
      expect(state?.prefill?.missing).toEqual([]);
      expect(state?.awaitingIncome).toBe(false);
      // The dialog names the saved budget it was filled from.
      expect(state?.filledFrom).toBe(preset.name);
    });

    it("drops a line whose category was archived since and lists it by name", () => {
      const preset = savedBudget([
        { categoryId: "c-groceries", capMinor: 80000 },
        { categoryId: "c-pets", capMinor: 5000 },
      ]);

      const state = resolveTemplatePrefill({ kind: "savedBudget", preset }, emptyMonth);

      expect(state?.prefill?.lines).toEqual([{ categoryId: "c-groceries", capMinor: 80000 }]);
      expect(state?.prefill?.missing).toEqual(["Pets"]);
      expect(state?.missingHeading).toBe("archivedSinceSaved");
    });

    it("drops a line whose category no longer exists at all, without listing it", () => {
      const preset = savedBudget([
        { categoryId: "c-groceries", capMinor: 80000 },
        { categoryId: "c-unknown", capMinor: 12000 },
      ]);

      const state = resolveTemplatePrefill({ kind: "savedBudget", preset }, emptyMonth);

      expect(state?.prefill?.lines).toEqual([{ categoryId: "c-groceries", capMinor: 80000 }]);
      expect(state?.prefill?.missing).toEqual([]);
      expect(state?.prefill?.missingCapMinor).toEqual({});
    });

    // BudgetPage passes null both while the roster loads and when it failed.
    // Falling back to the active list would make every archived line look
    // unknown, and it would vanish with no notice.
    it("returns null for a saved budget until the include-archived roster has loaded", () => {
      const preset = savedBudget([{ categoryId: "c-pets", capMinor: 5000 }]);

      expect(
        resolveTemplatePrefill({ kind: "savedBudget", preset }, { ...emptyMonth, allCategories: null }),
      ).toBeNull();
    });

    it("keeps the saved cap for an archived-since line", () => {
      const preset = savedBudget([{ categoryId: "c-pets", capMinor: 5000 }]);

      const state = resolveTemplatePrefill({ kind: "savedBudget", preset }, emptyMonth);

      expect(state?.prefill?.missingCapMinor).toEqual({ Pets: 5000 });
    });
  });
});
