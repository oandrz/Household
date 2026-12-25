// Fetch orchestration for the Budget screen, kept in a hook from day one
// (spec decision 11) rather than inline in BudgetPage.tsx -- the same shape
// warning TransactionsPage.tsx's 500 lines left behind. Built on TanStack
// Query, the same house pattern useTransactions.ts/useAccounts.ts use --
// useTransactions.ts's own `useTransactions(filters)` is already a
// month-parameterized, single-consumer `useQuery` (its `filters.month`
// plays the exact role this hook's `month` argument does), so there was no
// real precedent for a hand-rolled `useState`/`useEffect` pair here. Using
// `useQuery` instead of one is what gives this hook something a manual
// fetch/reload loop had to hand-wave: `["budget", month]` as the cache key
// makes it structurally impossible for a month switch to show one month's
// figures under another month's label (the very race a bare `data` slot
// shared across months invites). Category writes live in useCategoryWrites.ts,
// which refreshes every month's key.
import { type QueryFilters, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiFetch, fetchAndParse } from "../../api/client";
import { goalsQueryKey } from "./useGoals";
import {
  budgetMonthResponseSchema,
  categorySchema,
  putBudgetResponseSchema,
  type BudgetMonthResponse,
} from "./budgetSchemas";

export type SaveBudgetBody = {
  expectedIncomeMinor: number | null;
  lines: { categoryId: string; capMinor: number }[];
};

// What PATCH /budgets/{month} changes: only what is named here. A cap or an
// income left out keeps its value, so two owners saving different caps at the
// same time both keep theirs.
export type MergeBudgetBody = {
  expectedIncomeMinor?: number;
  clearExpectedIncome?: true;
  caps?: { categoryId: string; capMinor: number }[];
  clearCaps?: string[];
};

// How both writes to a month's budget are sent.
const MONTH_WRITE_OPTIONS = {
  // Writes with the same scope run one at a time, in the order they were made,
  // whichever field or dialog each came from. Side by side, an older reply
  // could land last and put an old amount back on screen, or a template could
  // overtake a cap typed just before it.
  scope: { id: "budget-merge" },
  // The default holds a write until the browser is back online: nothing is
  // said, and whoever waits for it waits for ever. Sent anyway, it fails at
  // once and is reported like any other refusal.
  networkMode: "always",
} as const;

// The month travels with the write. Read from the hook instead, a write still
// waiting its turn when the page moved to another month would go into that one.
type MonthWrite<Body> = { month: string; body: Body };

function budgetQueryKey(month: string) {
  return ["budget", month] as const;
}

// GET /api/v1/categories?includeArchived=true's shape. Parsed with
// budgetSchemas.ts's categorySchema, never transactionSchemas.ts's: that one
// has no `archived` field, and zod would silently strip it.
const categoriesWithArchivedResponseSchema = z.object({
  categories: z.array(categorySchema),
});

// useAllCategories reads the household's whole category roster, archived
// rows included. It is the one place that can name an archived category, or
// tell one archived since a save apart from one that no longer exists.
// BudgetPage, BudgetModal, TemplatesModal and CategoryPicker call it and share
// one fetch through the key.
//
// It returns the query itself, not a resolved list, because its callers
// handle a failure differently: BudgetModal falls back to the active list so
// it can still open, BudgetPage passes null so a saved budget's archived
// lines are never mistaken for unknown ones, and CategoryPicker says so and
// offers nothing to create.
//
// The key is not categoriesQueryKey() but starts with ["categories"], so
// invalidateQueries({ queryKey: categoriesQueryKey() }) refreshes it through
// TanStack Query's prefix match. Don't make that invalidation `exact: true`:
// this roster would then go stale after every category write.
export function useAllCategories() {
  return useQuery({
    queryKey: ["categories", { includeArchived: true }] as const,
    queryFn: async () =>
      (await fetchAndParse(categoriesWithArchivedResponseSchema, "/api/v1/categories?includeArchived=true"))
        .categories,
  });
}

async function fetchBudgetMonth(month: string): Promise<BudgetMonthResponse> {
  return fetchAndParse(budgetMonthResponseSchema, `/api/v1/budgets/${encodeURIComponent(month)}`);
}

// Shifts a "YYYY-MM" string back one whole month, built the same way
// BudgetPage.tsx's own shiftMonth is -- through Date's (year, monthIndex, 1)
// constructor, so day-31-doesn't-exist-next-month is never an edge this has
// to handle. Kept private to this file rather than importing BudgetPage.tsx's
// copy: that function lives in the component, which this hook must not
// depend on.
function previousMonth(month: string): string {
  const [year, monthNum] = month.split("-").map(Number);
  const shifted = new Date(year, monthNum - 2, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, "0")}`;
}

// useBudget(month) loads the whole Budget screen for one month and exposes
// the month's own writes. `save` and `rollOver` invalidate the month's query on
// success, because their replies lack the figures the server works out (spent,
// remaining, percent used, over count...) and deriving them here would
// duplicate BudgetService.Month. `merge` is answered with the whole month, so
// it stores that instead.
// `enabled` exists for Overview, which renders for every member but may only
// read a budget for an owner (GET /budgets/{month} is requireCapability(money)
// AND requireOwner). A caller cannot skip the hook -- that breaks the rules of
// hooks -- and passing a fake month would both fire a doomed request and cache
// a failure under a key nobody meant to write. Defaults to true, so BudgetPage
// is unaffected.
export function useBudget(month: string, options: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient();
  const enabled = options.enabled ?? true;

  const query = useQuery({
    queryKey: budgetQueryKey(month),
    queryFn: () => fetchBudgetMonth(month),
    enabled,
  });

  // Backs the empty state's "Import last month" card (Task 13), which only
  // renders when the previous month actually has a budget to copy. Keyed
  // through the same `budgetQueryKey` this hook already uses for `month`
  // itself -- Task 15's month picker will land on this exact key when the
  // household clicks back a month, so this fetch's cache entry is already
  // warm by the time that happens, not a second query keyed differently
  // for the same data.
  //
  // Gated on the current month being unbudgeted (`enabled` below) rather
  // than firing unconditionally: a month that already has its own budget
  // never shows the Import card, so there is nothing for this to answer
  // yet -- no point spending a request every month switch to find out.
  const prevMonth = previousMonth(month);
  const prevMonthQuery = useQuery({
    queryKey: budgetQueryKey(prevMonth),
    queryFn: () => fetchBudgetMonth(prevMonth),
    enabled: enabled && query.data?.budget === null,
  });

  // What every write to a month's budget makes stale. Every month, not only
  // the one written: which month another can copy depends on which months have
  // caps. History lists those months under a key of its own, which the
  // ["budget"] prefix does not reach.
  // `monthFilter` narrows which months; the default is all of them.
  function refreshMonths(monthFilter: Pick<QueryFilters, "predicate"> = {}) {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ["budget"], ...monthFilter }),
      queryClient.invalidateQueries({ queryKey: ["budget-history"] }),
    ]);
  }

  const saveMutation = useMutation({
    ...MONTH_WRITE_OPTIONS,
    mutationFn: async ({ month: savedMonth, body }: MonthWrite<SaveBudgetBody>) => {
      const raw = await apiFetch<unknown>(`/api/v1/budgets/${encodeURIComponent(savedMonth)}`, {
        method: "PUT",
        body: JSON.stringify(body),
      });
      // Parsed even though `save` reloads the month rather than reading
      // this value itself: a wire drift on PUT's own response shape would
      // otherwise never be caught by anything, since nothing else in this
      // hook touches putBudgetResponseSchema.
      return putBudgetResponseSchema.parse(raw);
    },
    onSuccess: () => refreshMonths(),
  });

  // Changes only what it names, unlike `save`, which replaces the whole month.
  const mergeMutation = useMutation({
    ...MONTH_WRITE_OPTIONS,
    mutationFn: ({ month: savedMonth, body }: MonthWrite<MergeBudgetBody>) =>
      fetchAndParse(budgetMonthResponseSchema, `/api/v1/budgets/${encodeURIComponent(savedMonth)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: async (saved, { month: savedMonth }) => {
      // The reply is the whole month, so it is shown as it is, with no GET.
      // A GET already on its way may have been answered before this save, and
      // would put the old amount back.
      await queryClient.cancelQueries({ queryKey: budgetQueryKey(savedMonth) });
      queryClient.setQueryData(budgetQueryKey(savedMonth), saved);
      // Every month but this one, which the reply has just brought up to date.
      // Not awaited: the next save waits for this function to finish.
      void refreshMonths({ predicate: ({ queryKey }) => queryKey[1] !== savedMonth });
    },
  });

  // Task 15: moves a closed month's unspent budget into a goal, as one
  // contribution -- the manual half of the design's "Roll unspent into
  // savings" toggle (BudgetService.RollOver's own doc comment: nothing here
  // runs on a clock). The response carries the written contribution, but
  // this discards it and refetches instead: the month's own
  // rolledOverAt/rolloverGoalId stamp and the target goal's own
  // contributedMinor/percent/status both live in GETs this hook and
  // useGoals.ts already own, not in this response.
  const rollOverMutation = useMutation({
    mutationFn: async (goalId: string) => {
      await apiFetch<unknown>(`/api/v1/budgets/${encodeURIComponent(month)}/rollover`, {
        method: "POST",
        body: JSON.stringify({ goalId }),
      });
    },
    // A successful move changes two screens at once: this month's own stamp
    // (so BudgetRolloverCard.tsx swaps from the offer to the destination
    // sentence) and the target goal's own figures on the Goals screen --
    // both goalsQueryKey variants, the same useGoals.ts invalidateGoals
    // shape, so the write is visible whether or not "Show archived" happens
    // to be on there.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: budgetQueryKey(month) }),
        queryClient.invalidateQueries({ queryKey: goalsQueryKey(false) }),
        queryClient.invalidateQueries({ queryKey: goalsQueryKey(true) }),
      ]),
    // A refusal can still mean the server's own truth moved out from under
    // this tab: ROLLOVER_ALREADY_DONE (409) is exactly "another tab already
    // rolled this month over," which this tab's own cached month (still
    // showing no stamp, still offering the button) does not yet know.
    // Invalidating here is what lets BudgetRolloverCard.tsx swap to the real
    // destination sentence once this resolves, instead of leaving a stale,
    // still-clickable button sitting on top of a month that is already done
    // -- the caller's own catch block is what shows the refusal's message
    // inline in the meantime.
    onError: () => queryClient.invalidateQueries({ queryKey: budgetQueryKey(month) }),
  });

  return {
    data: query.data,
    // v5's `isLoading` is `isPending && isFetching` -- true only while the
    // first fetch for this `queryKey` is in flight and no cached value
    // exists yet, the same "nothing to show yet" moment the old manual
    // `loading` state tracked. A background refetch after invalidation
    // does not flip this back to true (`isFetching` would, `isLoading`
    // deliberately doesn't), so the screen doesn't blank out on every save.
    loading: query.isLoading,
    error: query.error,
    // The month string BudgetPage.tsx's "Import last month" card needs for
    // its own label ("Copy June's caps") -- computed once here rather than
    // twice, since this hook already has to know it to build the query key
    // above.
    prevMonth,
    // `undefined` while the query hasn't resolved (or was never enabled --
    // the current month already has a budget, so nothing to answer);
    // `true`/`false` once it has. BudgetPage.tsx only renders the Import
    // card once this is exactly `true`, never on the `undefined`
    // "don't know yet" state, so the card can't flash in and then vanish.
    prevMonthHasBudget: prevMonthQuery.data ? prevMonthQuery.data.budget !== null : undefined,
    // The previous month's actual saved budget, for the Import card's
    // prefill -- distinct from `prevMonthHasBudget` (a plain boolean the
    // card's own visibility check reads) because building that prefill
    // needs the real lines and income, not just whether they exist.
    prevMonthBudget: prevMonthQuery.data?.budget ?? null,
    reload: async () => {
      await query.refetch();
    },
    save: async (body: SaveBudgetBody) => {
      await saveMutation.mutateAsync({ month, body });
    },
    // Resolves once the month's cached copy holds the change; throws a refusal.
    merge: async (body: MergeBudgetBody): Promise<void> => {
      await mergeMutation.mutateAsync({ month, body });
    },
    rollOver: async (goalId: string) => {
      await rollOverMutation.mutateAsync(goalId);
    },
  };
}
