import { createElement } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { stubFetchRoutes } from "../../test/fetchStub";
import { useBudget } from "./useBudget";
import { useAddMissingCaps, useUpcomingMonths, wasRefused } from "./useMissingCaps";

const ADD_URL = "/api/v1/budgets/missing-caps";
const UPCOMING_URL = "/api/v1/budgets/upcoming";
const BODY = { months: ["2027-01"], caps: [{ categoryId: "pets", capMinor: 8000 }] };

function render<Result>(hook: () => Result) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { queryClient, wrapper, ...renderHook(hook, { wrapper }) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useAddMissingCaps", () => {
  function seeded() {
    const view = render(() => useAddMissingCaps());
    view.queryClient.setQueryData(["budget", "2027-01"], {});
    view.queryClient.setQueryData(["budget-history", 6], {});
    const isStale = (key: unknown[]) => view.queryClient.getQueryState(key)?.isInvalidated;
    return { ...view, isStale };
  }

  it("sends the months and caps, answers what was added, and marks every month and History stale", async () => {
    const sent: unknown[] = [];
    const added = [{ month: "2027-01", categoryIds: ["pets"] }];
    stubFetchRoutes({ [`POST ${ADD_URL}`]: { status: 200, body: { added }, capture: (body) => sent.push(body) } });
    const { result, isStale } = seeded();

    await expect(act(() => result.current(BODY))).resolves.toEqual(added);

    expect(sent).toEqual([BODY]);
    expect(isStale(["budget", "2027-01"])).toBe(true);
    expect(isStale(["budget-history", 6])).toBe(true);
  });

  // A request that is not answered may have been saved all the same.
  it("marks them stale after a failure too, and throws it", async () => {
    stubFetchRoutes({ [`POST ${ADD_URL}`]: { status: 502, body: {} } });
    const { result, isStale } = seeded();

    await act(() => expect(result.current(BODY)).rejects.toBeInstanceOf(ApiError));

    expect(isStale(["budget", "2027-01"])).toBe(true);
    expect(isStale(["budget-history", 6])).toBe(true);
  });

  it("waits for a cap that is still being saved", async () => {
    const calls: { url: string; answer: () => Promise<void> }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (url: string, init?: RequestInit) =>
          new Promise<Response>((resolve) => {
            if (!init?.method) return;
            calls.push({
              url,
              answer: () => act(async () => resolve(new Response("{}", { status: 400 }))),
            });
          }),
      ),
    );
    const { result } = render(() => ({ month: useBudget("2027-01"), add: useAddMissingCaps() }));

    await act(async () => {
      result.current.month.merge({ caps: BODY.caps }).catch(() => {});
      result.current.add(BODY).catch(() => {});
    });
    expect(calls.map((call) => call.url)).toEqual(["/api/v1/budgets/2027-01"]);

    await calls[0].answer();
    await waitFor(() => expect(calls.map((call) => call.url)).toEqual(["/api/v1/budgets/2027-01", ADD_URL]));
    await calls[1].answer();
  });
});

describe("useUpcomingMonths", () => {
  it("asks again each time, never showing an old list", async () => {
    const month = (name: string) => ({ month: name, cappedCategoryIds: [] });
    const fetchMock = stubFetchRoutes({
      [`GET ${UPCOMING_URL}`]: [
        { status: 200, body: { months: [month("2027-01")] } },
        { status: 200, body: { months: [month("2027-02")] } },
      ],
    });
    const first = render(() => useUpcomingMonths());
    await waitFor(() => expect(first.result.current.data).toEqual([month("2027-01")]));
    first.unmount();
    // The query is dropped on the next turn of the event loop.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    const second = renderHook(() => useUpcomingMonths(), { wrapper: first.wrapper });
    expect(second.result.current.data).toBeUndefined();
    await waitFor(() => expect(second.result.current.data).toEqual([month("2027-02")]));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("wasRefused", () => {
  it("is true only when the server itself said no", () => {
    expect(wasRefused(new ApiError(422, "AMOUNT_TOO_LARGE", "Too large."))).toBe(true);
    expect(wasRefused(new ApiError(502, "UNKNOWN", "Bad gateway."))).toBe(false);
    expect(wasRefused(new DOMException("gave up", "AbortError"))).toBe(false);
    expect(wasRefused(new TypeError("Failed to fetch"))).toBe(false);
  });
});
