// The checks the Edit-budget dialog runs when Save is pressed, before anything
// is sent. Each refusal names the one field that is wrong, so the dialog can
// put the cursor in it and say exactly what to fix there.
import { BUDGET_COPY } from "./budgetCopy";
import { formatMoney, inputDecimals, toMinorUnits } from "./formatMoney";
import type { BudgetRow } from "./useBudgetRows";

// The largest amount the server stores: domain.MaxAmountMinor. The server
// refuses above it too; checking here lets the message name the field and the
// figure instead of arriving as a generic error after the category writes
// have already run.
export const MAX_AMOUNT_MINOR = 100_000_000_000_000;

export const INCOME_FIELD_ID = "budget-modal-income";

export function capFieldId(rowKey: string): string {
  return `budget-cap-${rowKey}`;
}

export function nameFieldId(rowKey: string): string {
  return `budget-name-${rowKey}`;
}

// The field that is wrong (its DOM id) and what to tell the person about it.
type BudgetFieldError = { fieldId: string; message: string };

// What Save sends once every field has passed: income (null when left blank)
// and each row paired with the cap it will save.
export type ValidatedBudget = {
  expectedIncomeMinor: number | null;
  rowsWithCaps: { row: BudgetRow; capMinor: number }[];
};

type ParsedAmount =
  | { kind: "ok"; minor: number }
  | { kind: "notANumber" }
  | { kind: "negative" }
  | { kind: "tooLarge" };

// parseBudgetAmount says what kind of figure was typed. Blank reads as 0; the
// caller decides when blank means something else (income: none at all).
//
// toMinorUnits returns null both for "abc" and for a figure too long to hold
// exactly (past Number.MAX_SAFE_INTEGER once in cents), so a null alone cannot
// tell "type a number" from "that is too big". A null on something shaped like
// a plain number, with no more decimals than the currency allows, is the
// second. The negative check runs first because a huge negative figure is
// also null from toMinorUnits, and "can't be negative" is the true problem.
export function parseBudgetAmount(input: string, currency: string): ParsedAmount {
  // Blank is tested before commas are removed: a lone "," is a typo, and
  // reading it as blank would save a 0 nobody typed.
  if (input.trim() === "") return { kind: "ok", minor: 0 };
  const cleaned = input.trim().replace(/,/g, "");
  if (/^-\d+(\.\d+)?$/.test(cleaned)) return { kind: "negative" };

  const minor = toMinorUnits(cleaned, currency);
  if (minor !== null) {
    // Inclusive, as domain.CheckAmountWithinLimit is: the ceiling itself is
    // a valid amount.
    return minor > MAX_AMOUNT_MINOR ? { kind: "tooLarge" } : { kind: "ok", minor };
  }

  const plainNumber = /^\d+(?:\.(\d+))?$/.exec(cleaned);
  const decimalsTyped = plainNumber?.[1]?.length ?? 0;
  if (plainNumber && decimalsTyped <= inputDecimals(currency)) return { kind: "tooLarge" };
  return { kind: "notANumber" };
}

// validateBudgetInputs checks income first, then each row from the top; within
// a row, the name before the cap. It stops at the first problem, so the error
// always names the field nearest the top of the dialog.
//
// `symbol` is the currency's display symbol (S$), used only to print the
// ceiling in the too-large message.
export function validateBudgetInputs(
  incomeInput: string,
  rows: BudgetRow[],
  currency: string,
  symbol?: string,
): { ok: true; value: ValidatedBudget } | { ok: false; error: BudgetFieldError } {
  const tooLargeMessage = () => BUDGET_COPY.amountTooLarge(formatMoney(MAX_AMOUNT_MINOR, currency, symbol));
  const refuse = (fieldId: string, message: string) => ({ ok: false as const, error: { fieldId, message } });

  let expectedIncomeMinor: number | null = null;
  if (incomeInput.trim() !== "") {
    const income = parseBudgetAmount(incomeInput, currency);
    switch (income.kind) {
      case "ok":
        expectedIncomeMinor = income.minor;
        break;
      case "negative":
        return refuse(INCOME_FIELD_ID, BUDGET_COPY.incomeNegative);
      case "tooLarge":
        return refuse(INCOME_FIELD_ID, tooLargeMessage());
      case "notANumber":
        return refuse(INCOME_FIELD_ID, BUDGET_COPY.incomeNotANumber);
    }
  }

  const rowsWithCaps: ValidatedBudget["rowsWithCaps"] = [];
  for (const row of rows) {
    if (!row.name.trim()) return refuse(nameFieldId(row.key), BUDGET_COPY.categoryNeedsName);

    const cap = parseBudgetAmount(row.capInput, currency);
    switch (cap.kind) {
      case "ok":
        rowsWithCaps.push({ row, capMinor: cap.minor });
        break;
      case "negative":
        return refuse(capFieldId(row.key), BUDGET_COPY.capNegative(row.name));
      case "tooLarge":
        return refuse(capFieldId(row.key), tooLargeMessage());
      case "notANumber":
        return refuse(capFieldId(row.key), BUDGET_COPY.capNotANumber(row.name));
    }
  }

  return { ok: true, value: { expectedIncomeMinor, rowsWithCaps } };
}
