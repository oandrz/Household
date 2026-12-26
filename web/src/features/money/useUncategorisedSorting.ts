// What the "Sort these" dialog shows, and what happens when a category is
// picked: each row is saved on its own, straight away.
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { apiErrorMessage } from "../../api/errorMessage";
import { BUDGET_COPY } from "./budgetCopy";
import type { Transaction } from "./transactionSchemas";
import { useAllCategories } from "./useBudget";
import { invalidateLedger, useCategoriseTransaction, useUncategorisedExpenses } from "./useTransactions";

const COPY = BUDGET_COPY.sortUncategorised;

type Choice =
  | { kind: "saving"; categoryId: string }
  | { kind: "saved" }
  // isGone: it was deleted meanwhile, so picking again cannot help.
  | { kind: "refused"; reason: string; isGone: boolean };

export type SortRow = {
  expense: Transaction;
  choice?: Exclude<Choice, { kind: "saved" }>;
  // How the refresh this row asked for is going.
  refresh?: "running" | "failed";
};

// "failed" is said only when there is no row to show.
export type SortStatus = "loading" | "failed" | "allSorted" | "ready";

export function useUncategorisedSorting(month: string) {
  const queryClient = useQueryClient();
  const list = useUncategorisedExpenses(month);
  const categories = useAllCategories();
  const categorise = useCategoriseTransaction();

  const [choices, setChoices] = useState<ReadonlyMap<string, Choice>>(new Map());
  // Beside `choices`, because a second press can come before it is redrawn.
  const taken = useRef(new Set<string>());
  // The row that asked for the list to be read again, and whether that failed.
  const [refresh, setRefresh] = useState<{ id: string; hasFailed: boolean } | null>(null);
  const isRefreshing = useRef(false);

  // By id, because an expense whose date was changed while the pages were
  // being read can be on two of them. A saved row is left out by its choice,
  // not by the list: the list may have been asked for before the save.
  const expenses = new Map(list.data?.pages.flatMap((page) => page.transactions).map((each) => [each.id, each]));
  const rows: SortRow[] = [...expenses.values()].flatMap((expense) => {
    const choice = choices.get(expense.id);
    if (choice?.kind === "saved") return [];
    if (refresh?.id !== expense.id) return [{ expense, choice }];
    return [{ expense, choice, refresh: refresh.hasFailed ? "failed" : "running" }];
  });

  // The rows on screen have run out, but the server has more.
  const mustLoadMore = rows.length === 0 && list.hasNextPage && !list.isFetching && !list.isError;
  const { fetchNextPage } = list;
  useEffect(() => {
    if (mustLoadMore) void fetchNextPage();
  }, [mustLoadMore, fetchNextPage]);

  function status(): SortStatus {
    if (!categories.data) return categories.isError ? "failed" : "loading";
    if (rows.length > 0) return "ready";
    if (list.isFetching || mustLoadMore) return "loading";
    return list.isError ? "failed" : "allSorted";
  }

  function setChoice(id: string, choice: Choice) {
    setChoices((now) => new Map(now).set(id, choice));
  }

  async function pick(id: string, categoryId: string) {
    if (taken.current.has(id)) return;
    taken.current.add(id);
    setChoice(id, { kind: "saving", categoryId });
    try {
      await categorise.mutateAsync({ id, categoryId });
      setChoice(id, { kind: "saved" });
    } catch (err) {
      taken.current.delete(id);
      const isGone = err instanceof ApiError && err.status === 404;
      const reason = isGone ? COPY.noLongerThere : apiErrorMessage(err, COPY.saveError);
      setChoice(id, { kind: "refused", reason, isGone });
    }
  }

  // For a row whose expense was deleted meanwhile.
  async function refreshFrom(id: string) {
    // One read serves every row that asks. The last one says how it goes.
    setRefresh({ id, hasFailed: false });
    if (isRefreshing.current) return;
    isRefreshing.current = true;
    // A read that is already out is dropped, because it can be from before the
    // expense was deleted.
    const read = list.refetch();
    // The figures on the page behind still count it too.
    void invalidateLedger(queryClient);
    const { isError } = await read;
    isRefreshing.current = false;
    setRefresh((now) => (now && isError ? { ...now, hasFailed: true } : null));
  }

  return {
    rows,
    status: status(),
    failure: categories.data ? COPY.loadError : BUDGET_COPY.categoryPicker.loadError,
    hasMore: list.hasNextPage,
    // Asking for more would drop the refresh without a word, so it waits.
    isLoadingMore: list.isFetchingNextPage || refresh?.hasFailed === false,
    // A failed read is not said while there are rows to work on, unless it is
    // the one that was asked for.
    hasLoadMoreFailed: list.isFetchNextPageError && !list.isFetching,
    pick,
    loadMore: () => {
      if (!list.isFetchingNextPage && !isRefreshing.current) void fetchNextPage();
    },
    tryAgain: () => void (categories.data ? list.refetch() : categories.refetch()),
    refreshFrom,
  };
}
