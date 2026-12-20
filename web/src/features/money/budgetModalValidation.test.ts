import { describe, expect, it } from "vitest";
import {
  INCOME_FIELD_ID,
  MAX_AMOUNT_MINOR,
  capFieldId,
  nameFieldId,
  parseBudgetAmount,
  validateBudgetInputs,
} from "./budgetModalValidation";
import type { BudgetRow } from "./useBudgetRows";

const SYMBOL = "S$";
const CEILING_MESSAGE = "The most a cap can be is S$1,000,000,000,000.00.";

function row(overrides: Partial<{ key: string; name: string; capInput: string }> = {}): BudgetRow {
  const key = overrides.key ?? "cat-1";
  const name = overrides.name ?? "Groceries";
  return {
    key,
    name,
    originalName: name,
    capInput: overrides.capInput ?? "100",
    archived: false,
    queuedArchive: false,
    action: null,
    categoryId: key,
  };
}

function expectFieldError(
  result: ReturnType<typeof validateBudgetInputs>,
  fieldId: string,
  message: string,
) {
  expect(result).toEqual({ ok: false, error: { fieldId, message } });
}

describe("validateBudgetInputs", () => {
  it("asks for a number when a cap is not one", () => {
    const result = validateBudgetInputs("", [row({ capInput: "abc" })], "SGD", SYMBOL);
    expectFieldError(result, capFieldId("cat-1"), 'Enter a cap for "Groceries" as a number, or leave it blank for 0.');
  });

  it("says a cap can't be negative", () => {
    const result = validateBudgetInputs("", [row({ capInput: "-50" })], "SGD", SYMBOL);
    expectFieldError(result, capFieldId("cat-1"), `A cap can't be negative. Check "Groceries".`);
  });

  it("names the ceiling when a cap is one cent above it", () => {
    const result = validateBudgetInputs("", [row({ capInput: "1000000000000.01" })], "SGD", SYMBOL);
    expectFieldError(result, capFieldId("cat-1"), CEILING_MESSAGE);
  });

  it("names the ceiling when a cap is too long for the browser to hold exactly", () => {
    const result = validateBudgetInputs("", [row({ capInput: "99999999999999999" })], "SGD", SYMBOL);
    expectFieldError(result, capFieldId("cat-1"), CEILING_MESSAGE);
  });

  it("says a huge negative cap is negative, not too large", () => {
    const result = validateBudgetInputs("", [row({ capInput: "-99999999999999999" })], "SGD", SYMBOL);
    expectFieldError(result, capFieldId("cat-1"), `A cap can't be negative. Check "Groceries".`);
  });

  it("points at the name field when a category has no name", () => {
    const result = validateBudgetInputs("", [row({ name: "   ", capInput: "abc" })], "SGD", SYMBOL);
    expectFieldError(result, nameFieldId("cat-1"), "Every category needs a name.");
  });

  it("asks for a number when income is not one", () => {
    const result = validateBudgetInputs("abc", [row()], "SGD", SYMBOL);
    expectFieldError(result, INCOME_FIELD_ID, "Enter income as a number, or leave it blank.");
  });

  it("says expected income can't be negative", () => {
    const result = validateBudgetInputs("-1", [row()], "SGD", SYMBOL);
    expectFieldError(result, INCOME_FIELD_ID, "Expected income can't be negative.");
  });

  it("names the ceiling when income is above it", () => {
    const result = validateBudgetInputs("1000000000000.01", [row()], "SGD", SYMBOL);
    expectFieldError(result, INCOME_FIELD_ID, CEILING_MESSAGE);
  });

  it("checks income before any row", () => {
    const result = validateBudgetInputs("-1", [row({ capInput: "abc" })], "SGD", SYMBOL);
    expectFieldError(result, INCOME_FIELD_ID, "Expected income can't be negative.");
  });

  it("names the first bad row when two rows are bad", () => {
    const result = validateBudgetInputs(
      "",
      [
        row({ key: "cat-1", name: "Groceries", capInput: "100" }),
        row({ key: "cat-2", name: "Dining out", capInput: "-5" }),
        row({ key: "cat-3", name: "Transport", capInput: "abc" }),
      ],
      "SGD",
      SYMBOL,
    );
    expectFieldError(result, capFieldId("cat-2"), `A cap can't be negative. Check "Dining out".`);
  });

  it("treats a blank cap as 0 and a blank income as no income", () => {
    const groceries = row({ capInput: "  " });
    const result = validateBudgetInputs("", [groceries], "SGD", SYMBOL);
    expect(result).toEqual({
      ok: true,
      value: { expectedIncomeMinor: null, rowsWithCaps: [{ row: groceries, capMinor: 0 }] },
    });
  });

  it("accepts a cap of exactly the ceiling", () => {
    const groceries = row({ capInput: "1000000000000" });
    const result = validateBudgetInputs("5000", [groceries], "SGD", SYMBOL);
    expect(result).toEqual({
      ok: true,
      value: { expectedIncomeMinor: 500000, rowsWithCaps: [{ row: groceries, capMinor: MAX_AMOUNT_MINOR }] },
    });
  });

  it("asks for a number when a cap is only a comma, rather than saving it as 0", () => {
    const result = validateBudgetInputs("", [row({ capInput: "," })], "SGD", SYMBOL);
    expectFieldError(result, capFieldId("cat-1"), 'Enter a cap for "Groceries" as a number, or leave it blank for 0.');
  });

  it("asks for a number when income is only a comma, rather than saving it as 0", () => {
    const result = validateBudgetInputs(",", [row()], "SGD", SYMBOL);
    expectFieldError(result, INCOME_FIELD_ID, "Enter income as a number, or leave it blank.");
  });

  it("asks for a number when a cap has more decimals than the currency allows", () => {
    const result = validateBudgetInputs("", [row({ capInput: "12.345" })], "SGD", SYMBOL);
    expectFieldError(result, capFieldId("cat-1"), 'Enter a cap for "Groceries" as a number, or leave it blank for 0.');
  });
});

describe("parseBudgetAmount", () => {
  it("reads a figure with thousands separators", () => {
    expect(parseBudgetAmount("1,234.50", "SGD")).toEqual({ kind: "ok", minor: 123450 });
  });

  it("treats a too-long whole number in a no-decimal currency as too large, not as a typo", () => {
    expect(parseBudgetAmount("99999999999999999", "IDR")).toEqual({ kind: "tooLarge" });
  });

  it("treats a decimal point in a no-decimal currency as not a number", () => {
    expect(parseBudgetAmount("99999999999999999.5", "IDR")).toEqual({ kind: "notANumber" });
  });
});
