// What the household usually spends on each category, offered as a cap. An
// offer only: reading it stores nothing.
import { useQuery } from "@tanstack/react-query";
import { fetchAndParse } from "../../api/client";
import { budgetSuggestionsResponseSchema, type BudgetSuggestionsResponse } from "./budgetSchemas";

const NONE: ReadonlyMap<string, number> = new Map();

// Outside the hook, so the map is only built again when the answer changes.
function capByCategory({ suggestions }: BudgetSuggestionsResponse): ReadonlyMap<string, number> {
  return new Map(suggestions.map(({ categoryId, capMinor }) => [categoryId, capMinor]));
}

// Category id to cap in minor units. Empty while loading, and also when the
// request fails: the budget works without these, so a failure is not worth a
// message. An answer can be older than the month on screen, so whoever uses it
// must leave out categories archived since.
export function useBudgetSuggestions(month: string): ReadonlyMap<string, number> {
  const query = useQuery({
    queryKey: ["budget-suggestions", month] as const,
    queryFn: () =>
      fetchAndParse(budgetSuggestionsResponseSchema, `/api/v1/budgets/${encodeURIComponent(month)}/suggestions`),
    select: capByCategory,
  });
  return query.data ?? NONE;
}
