// What pressing "Copy May" changes in the month it copies into.
import type { BudgetMonthResponse } from "./budgetSchemas";
import type { MergeBudgetBody } from "./useBudget";

// The earlier month's caps on categories still in use, and its income. It only
// fills gaps: an income or a cap `target` already has is kept, because someone
// chose it for this month. Answers null when there is no cap to copy.
export function copyMonthBody(source: BudgetMonthResponse, target: BudgetMonthResponse): MergeBudgetBody | null {
  const alreadyCapped = new Set(target.categories.filter((line) => line.hasCap).map((line) => line.categoryId));
  const caps = source.categories
    .filter((line) => line.hasCap && !line.archived && !alreadyCapped.has(line.categoryId))
    .map(({ categoryId, capMinor }) => ({ categoryId, capMinor }));
  if (caps.length === 0) return null;

  const incomeMinor = source.budget?.expectedIncomeMinor ?? null;
  const hasIncome = (target.budget?.expectedIncomeMinor ?? null) !== null;
  return hasIncome || incomeMinor === null ? { caps } : { caps, expectedIncomeMinor: incomeMinor };
}
