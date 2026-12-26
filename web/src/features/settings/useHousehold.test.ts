import { createElement } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubFetchRoutes } from "../../test/fetchStub";
import { useUpdateHousehold } from "./useHousehold";

// Every budget answer is in the primary currency.
const BUDGET_KEYS = [
  ["budget", "2026-06"],
  ["budget", "2026-07"],
  ["budget-history", 6],
  ["budget-suggestions", "2026-07"],
  ["budget-presets"],
];

afterEach(() => vi.unstubAllGlobals());

describe("useUpdateHousehold", () => {
  // Settings tells people to check their caps after this change. An old
  // answer would show those caps in the currency they just left.
  it("changing the primary currency refreshes everything Budget shows", async () => {
    stubFetchRoutes({
      "PATCH /api/v1/household": {
        status: 200,
        body: {
          id: "household-1",
          name: "The Tans",
          familyName: "Tan",
          primaryCurrency: "IDR",
          secondaryCurrency: "USD",
          showSecondaryCurrency: false,
          fxRateMode: "mid_market",
          timezone: "Asia/Singapore",
        },
      },
    });
    const queryClient = new QueryClient();
    for (const key of BUDGET_KEYS) queryClient.setQueryData(key, {});
    const { result } = renderHook(() => useUpdateHousehold(), {
      wrapper: ({ children }) => createElement(QueryClientProvider, { client: queryClient }, children),
    });

    await act(async () => {
      await result.current.mutateAsync({ primaryCurrency: "IDR" });
    });

    expect(BUDGET_KEYS.filter((key) => queryClient.getQueryState(key)?.isInvalidated)).toEqual(BUDGET_KEYS);
  });
});
