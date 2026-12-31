import { describe, expect, it } from "vitest";
import { MAX_AMOUNT_MINOR } from "./budgetAmount";
import type { BudgetPreset } from "./budgetPresetSchemas";
import type { Category } from "./budgetSchemas";
import { draftOf, isUnchanged, newCaps, readDraft } from "./templateDraft";

function category(id: string, overrides: Partial<Category> = {}): Category {
  return { id, name: id, kind: "expense", archived: false, ...overrides };
}

const ALL = [category("groceries"), category("transport"), category("pets", { archived: true }), category("gym")];

const PRESET: BudgetPreset = {
  id: "preset-1",
  name: "Normal month",
  expectedIncomeMinor: 950000,
  lines: [
    { categoryId: "pets", capMinor: 5000 },
    { categoryId: "transport", capMinor: 0 },
    { categoryId: "groceries", capMinor: 80000 },
  ],
  categoryCount: 3,
  totalMinor: 85000,
  createdAt: "2026-11-01T09:00:00Z",
  updatedAt: "2026-11-01T09:00:00Z",
};

describe("draftOf", () => {
  it("lists the caps in the household's own order, archived categories included", () => {
    expect(draftOf(PRESET, ALL, "SGD")).toEqual({
      incomeText: "9500.00",
      rows: [
        { categoryId: "groceries", text: "800.00" },
        { categoryId: "transport", text: "0.00" },
        { categoryId: "pets", text: "50.00" },
      ],
    });
  });

  it("keeps a cap whose category is not in the list yet, at the end", () => {
    const withoutTransport = ALL.filter(({ id }) => id !== "transport");
    expect(draftOf(PRESET, withoutTransport, "SGD").rows).toEqual([
      { categoryId: "groceries", text: "800.00" },
      { categoryId: "pets", text: "50.00" },
      { categoryId: "transport", text: "0.00" },
    ]);
  });

  it("writes whole numbers in a currency with no cents, and nothing for no income", () => {
    const draft = draftOf({ ...PRESET, expectedIncomeMinor: null }, ALL, "IDR");
    expect(draft.incomeText).toBe("");
    expect(draft.rows[0].text).toBe("800");
  });
});

describe("readDraft", () => {
  const withCap = (text: string, currency = "SGD") =>
    readDraft({ incomeText: "", rows: [{ categoryId: "groceries", text }] }, currency);

  it("reads commas, a cap of 0, and a blank income as none", () => {
    expect(withCap("1,200.50")).toEqual({
      ok: true,
      contents: { expectedIncomeMinor: null, lines: [{ categoryId: "groceries", capMinor: 120050 }] },
    });
    expect(withCap("0")).toMatchObject({ ok: true, contents: { lines: [{ capMinor: 0 }] } });
  });

  it.each([
    ["", "blank", "SGD"],
    ["abc", "notANumber", "SGD"],
    ["-5", "negative", "SGD"],
    [String(MAX_AMOUNT_MINOR), "tooLarge", "SGD"],
    ["1.5", "notANumber", "IDR"],
  ])("refuses a cap of %j as %s in %3$s", (text, problem, currency) => {
    expect(withCap(text, currency)).toEqual({ ok: false, income: null, caps: new Map([["groceries", problem]]) });
  });

  it("reports every bad field, not only the first", () => {
    const read = readDraft(
      {
        incomeText: "lots",
        rows: [
          { categoryId: "groceries", text: "" },
          { categoryId: "gym", text: "-1" },
        ],
      },
      "SGD",
    );
    expect(read).toEqual({
      ok: false,
      income: "notANumber",
      caps: new Map([
        ["groceries", "blank"],
        ["gym", "negative"],
      ]),
    });
  });
});

const contents = { expectedIncomeMinor: PRESET.expectedIncomeMinor, lines: PRESET.lines };

describe("isUnchanged", () => {
  it("ignores the order of the caps", () => {
    expect(isUnchanged(PRESET, { ...contents, lines: [...PRESET.lines].reverse() })).toBe(true);
  });

  it("tells no income from an income of 0", () => {
    const noIncome = { ...PRESET, expectedIncomeMinor: null };
    expect(isUnchanged(noIncome, { ...contents, expectedIncomeMinor: 0 })).toBe(false);
  });

  it("sees a changed cap, a removed one and a swapped one", () => {
    const [pets, transport, groceries] = PRESET.lines;
    expect(isUnchanged(PRESET, { ...contents, lines: [pets, transport, { ...groceries, capMinor: 1 }] })).toBe(false);
    expect(isUnchanged(PRESET, { ...contents, lines: [pets, transport] })).toBe(false);
    expect(isUnchanged(PRESET, { ...contents, lines: [pets, transport, { categoryId: "gym", capMinor: 80000 }] })).toBe(
      false,
    );
  });
});

describe("newCaps", () => {
  it("is only the categories the template did not cap before", () => {
    const gym = { categoryId: "gym", capMinor: 3000 };
    expect(newCaps(PRESET, { ...contents, lines: [...PRESET.lines, gym] })).toEqual([gym]);
  });

  it("leaves out a changed cap, and one removed and added back", () => {
    const lines = PRESET.lines.map((line) => ({ ...line, capMinor: line.capMinor + 1 })).reverse();
    expect(newCaps(PRESET, { ...contents, lines })).toEqual([]);
  });
});
