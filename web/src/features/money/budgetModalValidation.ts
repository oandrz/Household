// The checks the Edit-budget dialog runs when Save is pressed, before anything
// is sent. Each refusal names the one field that is wrong, so the dialog can
// put the cursor in it and say exactly what to fix there.
import { MAX_AMOUNT_MINOR, parseBudgetAmount } from "./budgetAmount";
import { BUDGET_COPY } from "./budgetCopy";
import { formatMoney } from "./formatMoney";
import type { BudgetRow } from "./useBudgetRows";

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
  const income = parseBudgetAmount(incomeInput, currency);
  switch (income.kind) {
    case "blank":
      break;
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

  const rowsWithCaps: ValidatedBudget["rowsWithCaps"] = [];
  for (const row of rows) {
    if (!row.name.trim()) return refuse(nameFieldId(row.key), BUDGET_COPY.categoryNeedsName);

    const cap = parseBudgetAmount(row.capInput, currency);
    switch (cap.kind) {
      // This dialog saves a line for every row it shows, so blank is a cap of 0.
      case "blank":
        rowsWithCaps.push({ row, capMinor: 0 });
        break;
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
