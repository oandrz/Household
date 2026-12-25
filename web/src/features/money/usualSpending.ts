// What pressing "Use my usual spending" changes in a month.
import type { BudgetMonthResponse } from "./budgetSchemas";
import type { MergeBudgetBody } from "./useBudget";

// The usual amount as the cap of every category still in use that has none. It
// only fills gaps: a cap `target` already has is kept, because someone chose
// it. Answers null when there is no cap to set.
export function usualSpendingBody(
  suggestions: ReadonlyMap<string, number>,
  target: BudgetMonthResponse,
): MergeBudgetBody | null {
  const caps = target.categories.flatMap(({ categoryId, archived, hasCap }) => {
    const capMinor = suggestions.get(categoryId);
    return archived || hasCap || capMinor === undefined ? [] : [{ categoryId, capMinor }];
  });
  return caps.length > 0 ? { caps } : null;
}
