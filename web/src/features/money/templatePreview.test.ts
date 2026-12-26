import { describe, expect, it } from "vitest";
import type { BudgetPreset } from "./budgetPresetSchemas";
import type { Category } from "./budgetSchemas";
import { liveTotals, previewTemplate, type TemplateChoice } from "./templatePreview";

function category(id: string, name: string, overrides: Partial<Category> = {}): Category {
  return { id, name, kind: "expense", archived: false, ...overrides };
}

const GROCERIES = category("cat-groceries", "Groceries");
const TRANSPORT = category("cat-transport", "Transport");
const PETS = category("cat-pets", "Pet food", { archived: true });

// Every category the built-in templates name.
const ALL_BUILT_IN: Category[] = [
  GROCERIES,
  category("cat-dining", "Dining out"),
  category("cat-kids", "Kids & school"),
  category("cat-insurance", "Insurance"),
  category("cat-utilities", "Utilities"),
  TRANSPORT,
  category("cat-petrol", "Petrol"),
  category("cat-household", "Household"),
  category("cat-giving", "Giving"),
  category("cat-fun", "Fun & hobbies"),
];

function preset(overrides: Partial<BudgetPreset> = {}): BudgetPreset {
  return {
    id: "preset-normal",
    name: "Normal month",
    expectedIncomeMinor: null,
    lines: [
      { categoryId: GROCERIES.id, capMinor: 90000 },
      { categoryId: PETS.id, capMinor: 5000 },
      { categoryId: TRANSPORT.id, capMinor: 0 },
    ],
    categoryCount: 3,
    totalMinor: 95000,
    createdAt: "2026-11-01T09:00:00Z",
    updatedAt: "2026-11-01T09:00:00Z",
    ...overrides,
  };
}

const FAMILY: TemplateChoice = { kind: "familyOfFour" };
const FIFTY_THIRTY_TWENTY: TemplateChoice = { kind: "fiftyThirtyTwenty" };

function saved(overrides: Partial<BudgetPreset> = {}): TemplateChoice {
  return { kind: "saved", preset: preset(overrides) };
}

function sum(caps: { capMinor: number }[]): number {
  return caps.reduce((total, cap) => total + cap.capMinor, 0);
}

function names(caps: { name: string }[]): string[] {
  return caps.map((cap) => cap.name);
}

function without(name: string): Category[] {
  return ALL_BUILT_IN.filter((c) => c.name !== name);
}

describe("previewTemplate: expected income", () => {
  it("keeps the month's income when the template has none", () => {
    const preview = previewTemplate(FAMILY, ALL_BUILT_IN, 800000);

    expect(preview.expectedIncomeMinor).toBe(800000);
    expect(preview.incomeChange).toBeNull();
  });

  it("says what a template with another income changes it from and to", () => {
    const preview = previewTemplate(saved({ expectedIncomeMinor: 950000 }), [GROCERIES], 800000);

    expect(preview.expectedIncomeMinor).toBe(950000);
    expect(preview.incomeChange).toEqual({ fromMinor: 800000, toMinor: 950000 });
  });

  it("reports no change when the template's income is the month's own", () => {
    expect(previewTemplate(saved({ expectedIncomeMinor: 800000 }), [GROCERIES], 800000).incomeChange).toBeNull();
  });

  it("reports no change when the month had no income to change", () => {
    const preview = previewTemplate(saved({ expectedIncomeMinor: 950000 }), [GROCERIES], null);

    expect(preview.expectedIncomeMinor).toBe(950000);
    expect(preview.incomeChange).toBeNull();
  });
});

describe("previewTemplate: 50 / 30 / 20", () => {
  // An income of 0 leaves as little to split as none at all.
  it.each([null, 0])("needs an income and has no caps when the month's income is %s", (income) => {
    const preview = previewTemplate(FIFTY_THIRTY_TWENTY, ALL_BUILT_IN, income);

    expect(preview.needsIncome).toBe(true);
    expect(preview.lines).toEqual([]);
    expect(preview.toAdd).toEqual([]);
  });

  it("splits the month's income, leaving at least 20% unbudgeted", () => {
    const preview = previewTemplate(FIFTY_THIRTY_TWENTY, ALL_BUILT_IN, 800000);

    expect(preview.needsIncome).toBe(false);
    expect(preview.expectedIncomeMinor).toBe(800000);
    expect(preview.lines).toHaveLength(10);
    expect(sum(preview.lines)).toBeLessThanOrEqual(640000);
    // Flooring loses less than one minor unit a line, so it is close to 80%.
    expect(sum(preview.lines)).toBeGreaterThan(640000 - 10);
  });

  it("is the only template that ever needs an income", () => {
    expect(previewTemplate(FAMILY, ALL_BUILT_IN, null).needsIncome).toBe(false);
    expect(previewTemplate(saved(), [GROCERIES], null).needsIncome).toBe(false);
  });
});

describe("previewTemplate: a built-in template's categories", () => {
  it("lists one the household does not have under toAdd, with its cap", () => {
    const preview = previewTemplate(FAMILY, without("Groceries"), null);

    expect(preview.toAdd).toEqual([{ name: "Groceries", capMinor: 80000 }]);
    expect(names(preview.lines)).not.toContain("Groceries");
    expect(preview.lines).toHaveLength(9);
  });

  it("lists an archived one under toRestore, and nowhere else", () => {
    const preview = previewTemplate(FAMILY, [...without("Groceries"), { ...GROCERIES, archived: true }], null);

    expect(preview.toRestore).toEqual([{ categoryId: GROCERIES.id, name: "Groceries", capMinor: 80000 }]);
    expect(preview.toAdd).toEqual([]);
    expect(names(preview.lines)).not.toContain("Groceries");
  });

  it("matches names ignoring capitals, and shows the household's own spelling", () => {
    const preview = previewTemplate(FAMILY, [...without("Groceries"), { ...GROCERIES, name: "GROCERIES" }], null);

    expect(preview.lines).toContainEqual({ categoryId: GROCERIES.id, name: "GROCERIES", capMinor: 80000 });
    expect(preview.toAdd).toEqual([]);
  });

  it("uses the live category when an archived one has the same name", () => {
    const archivedTwin = category("cat-old", "groceries", { archived: true });
    const preview = previewTemplate(FAMILY, [archivedTwin, ...ALL_BUILT_IN], null);

    expect(preview.lines).toContainEqual({ categoryId: GROCERIES.id, name: "Groceries", capMinor: 80000 });
    expect(preview.toRestore).toEqual([]);
  });

  // Caps are for spending, and the server would refuse a second category of
  // that name, so it can be neither used nor added.
  it.each([false, true])("lists one whose name an income category holds under nameClashes (archived: %s)", (archived) => {
    const income = { ...GROCERIES, kind: "income" as const, archived };
    const preview = previewTemplate(FAMILY, [...without("Groceries"), income], null);

    expect(preview.nameClashes).toEqual([{ name: "Groceries", kind: "income", capMinor: 80000 }]);
    expect(preview.toAdd).toEqual([]);
    expect(preview.toRestore).toEqual([]);
    expect(preview.lines).toHaveLength(9);
  });
});

describe("previewTemplate: a saved template's categories", () => {
  it("caps the live ones, a cap of 0 included, and offers to restore the archived ones", () => {
    const preview = previewTemplate(saved(), [GROCERIES, TRANSPORT, PETS], null);

    expect(preview.lines).toEqual([
      { categoryId: GROCERIES.id, name: "Groceries", capMinor: 90000 },
      { categoryId: TRANSPORT.id, name: "Transport", capMinor: 0 },
    ]);
    expect(preview.toRestore).toEqual([{ categoryId: PETS.id, name: "Pet food", capMinor: 5000 }]);
    expect(preview.toAdd).toEqual([]);
  });

  // The server keeps the lines in no order a person would recognise.
  it("lists the caps in the household's own category order", () => {
    const preview = previewTemplate(saved(), [TRANSPORT, PETS, GROCERIES], null);

    expect(names(preview.lines)).toEqual(["Transport", "Groceries"]);
  });

  it("leaves out a category the household does not hold, since there is no name to show", () => {
    const preview = previewTemplate(saved(), [GROCERIES], null);

    expect(names(preview.lines)).toEqual(["Groceries"]);
    expect(preview.toRestore).toEqual([]);
  });
});

describe("liveTotals", () => {
  it("leaves out archived categories", () => {
    expect(liveTotals(preset(), [GROCERIES, TRANSPORT, PETS])).toEqual({ categoryCount: 2, totalMinor: 90000 });
  });
});
