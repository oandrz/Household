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
import { copyMonthBody } from "./copyMonth";
import { goalsQueryKey } from "./useGoals";
import { usualSpendingBody } from "./usualSpending";
import {
  budgetMonthResponseSchema,
  categorySchema,
  putBudgetResponseSchema,
  type BudgetMonthResponse,
} from "./budgetSchemas";

// What a template puts in a month: every cap the month will have, and an
// income. An income of null means the template has none, and the month keeps
// its own.
type TemplateContents = {
  incomeMinor: number | null;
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

// How every write to a month's budget is sent.
export const MONTH_WRITE_OPTIONS = {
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

const GIVE_UP_AFTER_MS = 30_000;

// Ends a turn in the queue that the server is not answering. The writes behind
// it, and every link on the page, wait for that turn, and a browser alone can
// wait for minutes. It fails like a lost connection does.
//
// The server may have saved it all the same. Sending it again does no harm:
// every write here says what the amounts should be, not how to change them.
export async function withinTimeLimit<Reply>(send: (signal: AbortSignal) => Promise<Reply>): Promise<Reply> {
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), GIVE_UP_AFTER_MS);
  try {
    return await send(giveUp.signal);
  } finally {
    clearTimeout(timer);
  }
}

// `readBody` answers null when there is nothing left to fill in.
type MonthFill = { month: string; readBody(signal: AbortSignal): Promise<MergeBudgetBody | null> };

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
// BudgetSheet, TemplatesModal and CategoryPicker call it and share one fetch
// through the key.
//
// It returns the query itself, not a resolved list, because its callers
// handle a failure differently: BudgetSheet still shows the month and offers
// to try again, TemplatesModal shows no preview, and CategoryPicker offers
// nothing to create.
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

function fetchMonth(month: string, signal?: AbortSignal): Promise<BudgetMonthResponse> {
  return fetchAndParse(budgetMonthResponseSchema, `/api/v1/budgets/${encodeURIComponent(month)}`, { signal });
}

function patchMonth(month: string, body: MergeBudgetBody, signal: AbortSignal): Promise<BudgetMonthResponse> {
  return fetchAndParse(budgetMonthResponseSchema, `/api/v1/budgets/${encodeURIComponent(month)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
    signal,
  });
}

// useBudget(month) loads the whole Budget screen for one month and exposes
// the month's own writes. `applyTemplate` and `rollOver` invalidate the month's
// query on success, because their replies lack the figures the server works out (spent,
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

  const query = useQuery({ queryKey: budgetQueryKey(month), queryFn: () => fetchMonth(month), enabled });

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

  // PUT replaces the whole month, so an income the template does not have has
  // to be sent back as it is. It is read once this write's turn has come: the
  // one on screen would undo an income saved since, here or by another owner.
  const templateMutation = useMutation({
    ...MONTH_WRITE_OPTIONS,
    mutationFn: ({ month: intoMonth, body: { incomeMinor, lines } }: MonthWrite<TemplateContents>) =>
      withinTimeLimit(async (signal) => {
        const expectedIncomeMinor =
          incomeMinor ?? (await fetchMonth(intoMonth, signal)).budget?.expectedIncomeMinor ?? null;
        // Parsed, although the month is read again instead of using it:
        // nothing else would notice this reply changing shape.
        return fetchAndParse(putBudgetResponseSchema, `/api/v1/budgets/${encodeURIComponent(intoMonth)}`, {
          method: "PUT",
          body: JSON.stringify({ expectedIncomeMinor, lines }),
          signal,
        });
      }),
  });

  // The reply to a write is the whole month, so it is shown as it is, with no
  // GET. A GET already on its way may have been answered before this save, and
  // would put the old amount back.
  async function showSaved(savedMonth: string, saved: BudgetMonthResponse) {
    await queryClient.cancelQueries({ queryKey: budgetQueryKey(savedMonth) });
    queryClient.setQueryData(budgetQueryKey(savedMonth), saved);
    // Every month but this one, which the reply has just brought up to date.
    // Not awaited: the next save waits for this function to finish.
    void refreshMonths({ predicate: ({ queryKey }) => queryKey[1] !== savedMonth });
  }

  // Changes only what it names, unlike a template, which replaces the month.
  const mergeMutation = useMutation({
    ...MONTH_WRITE_OPTIONS,
    mutationFn: ({ month: savedMonth, body }: MonthWrite<MergeBudgetBody>) =>
      withinTimeLimit((signal) => patchMonth(savedMonth, body, signal)),
    onSuccess: (saved, { month: savedMonth }) => showSaved(savedMonth, saved),
  });

  // Fills in a month from what `readBody` answers, or leaves it alone when that
  // is null. The month had no caps when the button was pressed, but may have
  // some by the time its turn comes.
  //
  // readBody must read the month afresh. It is called once its turn in the
  // queue has come, not before joining it: read earlier, a cap saved meanwhile
  // would be missing, and this would write over it. It must not call `merge`:
  // that would wait for a turn that comes after this one.
  const fillMutation = useMutation({
    ...MONTH_WRITE_OPTIONS,
    mutationFn: ({ month: intoMonth, readBody }: MonthFill) =>
      withinTimeLimit(async (signal) => {
        const body = await readBody(signal);
        return body && patchMonth(intoMonth, body, signal);
      }),
    // Nothing to fill in can mean it was done on another device.
    onSuccess: (saved, { month: intoMonth }) =>
      saved ? showSaved(intoMonth, saved) : void refreshMonths(),
  });

  // Moves a closed month's unspent budget into a goal, as one contribution, and
  // only when someone presses the button. The reply is not used: what changed
  // on the month (its rollover stamp) and on the goal (its total) is read again
  // instead, so each figure still comes from the one place that works it out.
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
    reload: async () => {
      await query.refetch();
    },
    // Replaces the month's caps with a template's. Resolves once the month on
    // screen has been read again. The next write does not wait for that, so it
    // is not part of the mutation.
    applyTemplate: async (body: TemplateContents): Promise<void> => {
      await templateMutation.mutateAsync({ month, body });
      await refreshMonths();
    },
    // Resolves once the month's cached copy holds the change; throws a refusal.
    merge: async (body: MergeBudgetBody): Promise<void> => {
      await mergeMutation.mutateAsync({ month, body });
    },
    // Fills this month from an earlier one, once, because someone asked for it.
    // Answers false, having changed nothing, when there is nothing to copy.
    copyFrom: async (sourceMonth: string): Promise<boolean> => {
      const readBody = async (signal: AbortSignal) => {
        const [source, target] = await Promise.all([fetchMonth(sourceMonth, signal), fetchMonth(month, signal)]);
        return copyMonthBody(source, target);
      };
      return (await fillMutation.mutateAsync({ month, readBody })) !== null;
    },
    // The same, from what is usually spent: useBudgetSuggestions' answer.
    fillFromUsual: async (suggestions: ReadonlyMap<string, number>): Promise<boolean> => {
      const readBody = async (signal: AbortSignal) => usualSpendingBody(suggestions, await fetchMonth(month, signal));
      return (await fillMutation.mutateAsync({ month, readBody })) !== null;
    },
    rollOver: async (goalId: string) => {
      await rollOverMutation.mutateAsync(goalId);
    },
  };
}
