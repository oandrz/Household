import type { BudgetMonthResponse } from "./budgetSchemas";

// Whether a month has any cap at all. `month.budget` is not the answer: a row
// exists once someone types only an income, or clears every cap again, and
// neither leaves a cap behind. A cap of 0 ("spend nothing") is a cap, which is
// why this reads `hasCap` and never `capMinor > 0`.
export function monthHasCaps(month: Pick<BudgetMonthResponse, "categories">): boolean {
  return month.categories.some((line) => line.hasCap);
}
