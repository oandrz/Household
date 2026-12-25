import { createElement } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useUndoPayment } from "./useBills";
import { toQueryString, useUpdateTransaction } from "./useTransactions";

afterEach(() => vi.unstubAllGlobals());

describe("toQueryString", () => {
  it("returns an empty string when no filter is set", () => {
    // Not "?" -- a bare "?" would still be a truthy suffix on the fetch path
    // and is the kind of thing a naive `params.toString()` join can produce.
    expect(toQueryString({})).toBe("");
  });

  it("omits an absent filter rather than sending it empty or as 'undefined'", () => {
    // Only `month` is set. A looser implementation (e.g. always calling
    // params.set for every key) would emit `?kind=undefined&account_id=...`.
    // `kind` is never validated server-side, so the literal string
    // "undefined" would become a real filter matching nothing -- a silently
    // empty ledger indistinguishable from end-of-history. `account_id`
    // fares differently but no better: "undefined" is not empty, so it skips
    // parseTransactionFilter's absent-filter check and fails isValidUUID
    // instead, turning a UI bug into a 422 INVALID_ACCOUNT_FILTER.
    expect(toQueryString({ month: "2026-07" })).toBe("?month=2026-07");
  });

  // "" and undefined are different filters, and only the server can tell
  // them apart from what arrives. An absent month means "no preference", which
  // parseTransactionFilter answers for the current month; the household
  // asking for every month has to say so, and `month=all` is how. Sent as an
  // absent parameter instead, the widening would silently resolve back to the
  // current month while the control showed itself cleared.
  it("sends a deliberately cleared month as month=all", () => {
    expect(toQueryString({ month: "" })).toBe("?month=all");
  });

  it("sends no month at all when none was chosen", () => {
    expect(toQueryString({ kind: "expense" })).toBe("?kind=expense");
  });

  it("maps every filter to the server's snake_case query param", () => {
    const query = toQueryString({
      kind: "expense",
      accountId: "acc-1",
      categoryId: "cat-1",
      paidBy: "member-1",
      month: "2026-07",
      cursor: "2026-07-01:tx-1",
    });
    const params = new URLSearchParams(query);
    expect(params.get("kind")).toBe("expense");
    expect(params.get("account_id")).toBe("acc-1");
    expect(params.get("category_id")).toBe("cat-1");
    expect(params.get("paid_by")).toBe("member-1");
    expect(params.get("month")).toBe("2026-07");
    expect(params.get("cursor")).toBe("2026-07-01:tx-1");
  });
});

// The figures on these screens are worked out from the ledger, wherever it was
// changed from. The client has the app's own staleTime, so without being told,
// a screen opened a moment later would show the old ones.
describe("a change to the ledger", () => {
  const TRANSACTION = {
    id: "tx-1",
    kind: "expense",
    occurredOn: "2026-07-12",
    description: "Coffee",
    categoryId: null,
    categoryName: null,
    paidByMembershipId: null,
    paidByName: null,
    fromAccountId: "acc-1",
    fromAccountName: "Current",
    toAccountId: null,
    toAccountName: null,
    amount: { amountMinor: 900, currency: "SGD" },
    receivedAmount: null,
    beforeFromAccountOpeningBalance: false,
    beforeToAccountOpeningBalance: null,
  };
  const BUILT_FROM_THE_LEDGER = [
    ["budget", "2026-07"],
    ["budget-suggestions", "2026-07"],
    ["budget-history", 6],
    ["uncategorised-expenses", "2026-07"],
  ];

  function renderChange<Change>(useChange: () => Change) {
    const reads = vi.fn();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
    const { result } = renderHook(
      () => {
        for (const queryKey of BUILT_FROM_THE_LEDGER) {
          // The list never changes, so the hooks run in the same order.
          // eslint-disable-next-line react-hooks/rules-of-hooks
          useQuery({ queryKey, queryFn: () => (reads(queryKey[0]), 1) });
        }
        return useChange();
      },
      { wrapper: ({ children }) => createElement(QueryClientProvider, { client: queryClient }, children) },
    );
    return { result, reads };
  }

  it("made on the Transactions page has Budget and its suggestions read again", async () => {
    const { result, reads } = renderChange(() => useUpdateTransaction());
    await waitFor(() => expect(reads).toHaveBeenCalledTimes(4));
    reads.mockClear();
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(TRANSACTION), { status: 200 }));
    await act(async () => void (await result.current.mutateAsync({ id: "tx-1", body: { amountMinor: 900 } })));
    expect(reads.mock.calls.flat().sort()).toEqual(BUILT_FROM_THE_LEDGER.map(([name]) => name).sort());
  });

  it("made by taking back a bill payment has them read again too", async () => {
    const { result, reads } = renderChange(() => useUndoPayment());
    await waitFor(() => expect(reads).toHaveBeenCalledTimes(4));
    reads.mockClear();
    vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
    await act(async () => void (await result.current.mutateAsync({ billId: "bill-1", paymentId: "payment-1" })));
    expect(reads.mock.calls.flat().sort()).toEqual(BUILT_FROM_THE_LEDGER.map(([name]) => name).sort());
  });
});
