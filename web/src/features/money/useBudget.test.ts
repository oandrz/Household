import { createElement } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubFetchRoutes } from "../../test/fetchStub";
import { budgetHistoryResponseSchema, categoryResponseSchema } from "./budgetSchemas";
import { useBudget } from "./useBudget";
import { useGoals } from "./useGoals";

const julyResponse = {
  currency: "SGD",
  month: "2026-07",
  budget: { expectedIncomeMinor: 500000, lines: [{ categoryId: "cat-1", capMinor: 20000 }] },
  categories: [
    {
      categoryId: "cat-1",
      name: "Groceries",
      archived: false,
      capMinor: 20000,
      hasCap: true,
      spentMinor: 15000,
      over: false,
    },
  ],
  budgetedMinor: 20000,
  spentMinor: 15000,
  remainingMinor: 5000,
  percentUsed: 75,
  percentOk: true,
  daysLeft: 5,
  dailyPaceMinor: 1000,
  dailyPaceOk: true,
  byPerson: [{ membershipId: "member-1", name: "Andreas", spentMinor: 15000 }],
  excludedNoRate: 0,
  overCount: 0,
  copyableMonth: null,
  editable: true,
  uncategorisedCount: 0,
  uncategorisedSpentMinor: 0,
  rolledOverAt: null,
  rolloverGoalId: null,
  rolloverAmountMinor: null,
};

// A second, distinguishable body -- proving a write actually re-GETs
// rather than a naive test passing against stubFetchRoutes' "same response
// forever" default for a route registered once.
const julyResponseAfterSave = {
  ...julyResponse,
  budget: { expectedIncomeMinor: 600000, lines: [{ categoryId: "cat-1", capMinor: 25000 }] },
  budgetedMinor: 25000,
};

// A fresh QueryClient per test, `retry: false` so a stubbed 500 surfaces on
// `.error` immediately instead of the hook waiting out react-query's
// default retry backoff -- the same convention router.test.tsx's
// `renderApp` and useTransactions.ts's callers already use. useBudget is
// built on `useQuery`/`useMutation` (Task 11 fix round: it started as a
// hand-rolled `useState`/`useEffect` pair, converted to match the house
// precedent useTransactions.ts's own month-parameterized `useQuery` sets),
// so every render here needs a real QueryClientProvider in scope, not just
// the fetch stub.
function renderUseBudget(month: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderHook(() => useBudget(month), {
    wrapper: ({ children }) => createElement(QueryClientProvider, { client: queryClient }, children),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useBudget", () => {
  it("GETs the given month on mount", async () => {
    stubFetchRoutes({
      "GET /api/v1/budgets/2026-07": { status: 200, body: julyResponse },
    });

    const { result } = renderUseBudget("2026-07");

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBeNull();
    expect(result.current.data?.month).toBe("2026-07");
    expect(result.current.data?.budgetedMinor).toBe(20000);
  });

  // Task 9's empty state: no budget row for the month, but real spend
  // figures still computed. `data.budget` has to come through as the literal
  // `null` zod parsed it as, not `undefined` (which `?.` alone wouldn't
  // distinguish from "hasn't loaded yet") and not coerced into an empty
  // object.
  it("exposes `budget: null` for the empty state without losing the real spend figures", async () => {
    stubFetchRoutes({
      "GET /api/v1/budgets/2026-08": {
        status: 200,
        body: {
          ...julyResponse,
          month: "2026-08",
          budget: null,
        },
      },
    });

    const { result } = renderUseBudget("2026-08");
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBeNull();
    expect(result.current.data?.budget).toBeNull();
    // The empty state still carries real spend -- BudgetService.Month
    // computes these regardless of whether a budget row exists.
    expect(result.current.data?.spentMinor).toBe(15000);
    expect(result.current.data?.budgetedMinor).toBe(20000);
  });

  it("applyTemplate PUTs the template's income and caps, then re-GETs the month", async () => {
    let putBody: unknown;
    stubFetchRoutes({
      "GET /api/v1/budgets/2026-07": [
        { status: 200, body: julyResponse },
        { status: 200, body: julyResponseAfterSave },
      ],
      "PUT /api/v1/budgets/2026-07": {
        status: 200,
        body: { budget: julyResponseAfterSave.budget },
        capture: (body) => {
          putBody = body;
        },
      },
    });

    const { result } = renderUseBudget("2026-07");
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.applyTemplate({
        incomeMinor: 600000,
        lines: [{ categoryId: "cat-1", capMinor: 25000 }],
      });
    });

    expect(putBody).toEqual({
      expectedIncomeMinor: 600000,
      lines: [{ categoryId: "cat-1", capMinor: 25000 }],
    });
    // The re-GET's second response, not the first -- proves it actually
    // invalidated and refetched rather than the hook still showing whatever
    // GET returned on mount. A `waitFor`, not a synchronous assertion right
    // after `act`: `mutateAsync` resolving only guarantees
    // `invalidateQueries`'s refetch has been *dispatched*, not that the
    // query observer's `useSyncExternalStore` re-render has been flushed to
    // this render's `result.current` yet (react-query's notifyManager
    // batches that notification on its own microtask, one hop later than
    // `act`'s single flush pass covers) -- the same reason this codebase's
    // other invalidateQueries-driven UI tests (FinancesPage.test.tsx's
    // archive-button ones) assert through `waitFor` rather than immediately
    // after the triggering event.
    await waitFor(() => expect(result.current.data?.budgetedMinor).toBe(25000));
  });

  // A saved month changes more than its own screen: a later month may now copy
  // it, and History lists it.
  it("applyTemplate refreshes every cached month and the history list", async () => {
    stubFetchRoutes({
      "GET /api/v1/budgets/2026-07": { status: 200, body: julyResponse },
      "PUT /api/v1/budgets/2026-07": { status: 200, body: { budget: julyResponse.budget } },
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const otherScreens = [["budget", "2026-08"], ["budget", "2026-06"], ["budget-history", 6]];
    for (const key of otherScreens) queryClient.setQueryData(key, {});
    const { result } = renderHook(() => useBudget("2026-07"), {
      wrapper: ({ children }) => createElement(QueryClientProvider, { client: queryClient }, children),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.applyTemplate({ incomeMinor: null, lines: [] }));

    const stale = otherScreens.filter((key) => queryClient.getQueryState(key)?.isInvalidated);
    expect(stale).toEqual(otherScreens);
  });

  describe("merge", () => {
    const MONTH_URL = "/api/v1/budgets/2026-07";
    const withIncome = (expectedIncomeMinor: number) => ({
      ...julyResponse,
      budget: { ...julyResponse.budget, expectedIncomeMinor },
    });

    // A fetch whose answers the test gives one by one. stubFetchRoutes answers
    // at once, so it cannot show which request was waiting for which.
    function stubHeldFetch() {
      const calls: { request: string; body: unknown; answer: (body: unknown) => Promise<void> }[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (url: string, init?: RequestInit) =>
            new Promise<Response>((resolve, reject) => {
              // As the browser does: giving up on a request ends it.
              init?.signal?.addEventListener("abort", () => reject(init.signal?.reason as Error));
              calls.push({
                request: `${init?.method ?? "GET"} ${url}`,
                body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
                answer: (body) => act(async () => resolve(new Response(JSON.stringify(body), { status: 200 }))),
              });
            }),
        ),
      );
      return calls;
    }

    // The month is already on screen and fresh, so the only requests are the
    // ones each test makes.
    function renderLoadedMonth() {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
      queryClient.setQueryData(["budget", "2026-07"], julyResponse);
      queryClient.setQueryData(["budget", "2026-08"], { ...julyResponse, month: "2026-08" });
      const hook = renderHook(({ month }) => useBudget(month), {
        initialProps: { month: "2026-07" },
        wrapper: ({ children }) => createElement(QueryClientProvider, { client: queryClient }, children),
      });
      return { queryClient, ...hook };
    }

    it("sends a second change only once the first has been answered", async () => {
      const calls = stubHeldFetch();
      const { result } = renderLoadedMonth();

      let both!: Promise<unknown>;
      await act(async () => {
        both = Promise.all([
          result.current.merge({ expectedIncomeMinor: 600000 }),
          result.current.merge({ caps: [{ categoryId: "cat-1", capMinor: 900 }] }),
        ]);
      });
      expect(calls.map(({ request, body }) => ({ request, body }))).toEqual([
        { request: `PATCH ${MONTH_URL}`, body: { expectedIncomeMinor: 600000 } },
      ]);

      await calls[0].answer(withIncome(600000));
      expect(calls).toHaveLength(2);
      expect(calls[1].body).toEqual({ caps: [{ categoryId: "cat-1", capMinor: 900 }] });
      await calls[1].answer(withIncome(600000));
      await both;
    });

    it("shows the reply as the month, with no second GET", async () => {
      const fetchMock = stubFetchRoutes({ "PATCH /api/v1/budgets/2026-07": { status: 200, body: withIncome(600000) } });
      const { result } = renderLoadedMonth();

      await act(() => result.current.merge({ expectedIncomeMinor: 600000 }));

      await waitFor(() => expect(result.current.data?.budget?.expectedIncomeMinor).toBe(600000));
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("marks every other month and the history list stale, but not the month it has just been given", async () => {
      stubFetchRoutes({ "PATCH /api/v1/budgets/2026-07": { status: 200, body: withIncome(600000) } });
      const { result, queryClient } = renderLoadedMonth();
      queryClient.setQueryData(["budget-history", 6], {});

      await act(() => result.current.merge({ expectedIncomeMinor: 600000 }));

      const isStale = (key: unknown[]) => queryClient.getQueryState(key)?.isInvalidated;
      expect(isStale(["budget", "2026-08"])).toBe(true);
      expect(isStale(["budget-history", 6])).toBe(true);
      expect(isStale(["budget", "2026-07"])).toBe(false);
    });

    it("is not overwritten by a GET that was already on its way", async () => {
      const calls = stubHeldFetch();
      const { result } = renderLoadedMonth();
      await act(async () => {
        void result.current.reload();
      });
      let saved!: Promise<void>;
      await act(async () => {
        saved = result.current.merge({ expectedIncomeMinor: 600000 });
      });
      expect(calls.map((call) => call.request)).toEqual([`GET ${MONTH_URL}`, `PATCH ${MONTH_URL}`]);

      await calls[1].answer(withIncome(600000));
      await saved;
      await calls[0].answer(julyResponse);

      await waitFor(() => expect(result.current.data?.budget?.expectedIncomeMinor).toBe(600000));
    });

    // Leaving a field by pressing the month arrow saves and changes month in
    // the same moment.
    it("saves into the month it was called for, even if the page moves on while it waits", async () => {
      const calls = stubHeldFetch();
      const { result, rerender, queryClient } = renderLoadedMonth();
      let both!: Promise<unknown>;
      await act(async () => {
        both = Promise.all([
          result.current.merge({ expectedIncomeMinor: 600000 }),
          result.current.merge({ expectedIncomeMinor: 700000 }),
        ]);
      });
      rerender({ month: "2026-08" });

      // The page is on August now, so each save also makes it ask for August
      // again. Only the PATCHes matter here.
      const patches = () => calls.filter((call) => call.request.startsWith("PATCH"));
      await patches()[0].answer(withIncome(600000));
      await patches()[1].answer(withIncome(700000));
      await both;

      expect(patches().map((call) => call.request)).toEqual([`PATCH ${MONTH_URL}`, `PATCH ${MONTH_URL}`]);
      expect(queryClient.getQueryData(["budget", "2026-07"])).toEqual(withIncome(700000));
      expect(queryClient.getQueryData(["budget", "2026-08"])).toMatchObject({ month: "2026-08" });
    });

    // A template replaces the whole month. Overtaking a cap typed just before
    // it, that cap would land on top of the template.
    it("makes a template wait its turn, and saves it into the month it was called for", async () => {
      const calls = stubHeldFetch();
      const { result, rerender } = renderLoadedMonth();
      let both!: Promise<unknown>;
      await act(async () => {
        both = Promise.all([
          result.current.merge({ expectedIncomeMinor: 600000 }),
          result.current.applyTemplate({ incomeMinor: 700000, lines: [] }),
        ]);
      });
      expect(calls.map((call) => call.request)).toEqual([`PATCH ${MONTH_URL}`]);
      rerender({ month: "2026-08" });

      await calls[0].answer(withIncome(600000));
      const writes = () => calls.filter((call) => !call.request.startsWith("GET"));
      expect(writes().map((call) => call.request)).toEqual([`PATCH ${MONTH_URL}`, `PUT ${MONTH_URL}`]);
      await writes()[1].answer({ budget: { expectedIncomeMinor: 700000, lines: [] } });
      // The save ends once the month on screen has been read again.
      await calls.findLast((call) => call.request.startsWith("GET"))!.answer({ ...julyResponse, month: "2026-08" });
      await both;
    });

    // TanStack's default is to hold a write until the browser is back online,
    // which says nothing to the person and never settles.
    it("fails at once while offline, for a change and for a template", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
      const { result } = renderLoadedMonth();
      onlineManager.setOnline(false);
      try {
        await act(async () => {
          await expect(result.current.merge({ expectedIncomeMinor: 600000 })).rejects.toThrow("Failed to fetch");
          await expect(result.current.applyTemplate({ incomeMinor: null, lines: [] })).rejects.toThrow("Failed to fetch");
        });
      } finally {
        onlineManager.setOnline(true);
      }
    });

    it("throws a refusal to its caller, and still sends the change waiting behind it", async () => {
      stubFetchRoutes({
        "PATCH /api/v1/budgets/2026-07": [
          { status: 422, body: { error: { code: "INVALID", message: "The server said no." } } },
          { status: 200, body: withIncome(700000) },
        ],
      });
      const { result } = renderLoadedMonth();
      await act(async () => {
        const refused = result.current.merge({ expectedIncomeMinor: 600000 });
        const accepted = result.current.merge({ expectedIncomeMinor: 700000 });
        await expect(refused).rejects.toThrow("The server said no.");
        await accepted;
      });
      await waitFor(() => expect(result.current.data?.budget?.expectedIncomeMinor).toBe(700000));
    });

    // A template replaces the income too. Sending back the one that was on
    // screen would undo an income saved since, here or on another device.
    it("keeps the income the month has when a template with none gets its turn", async () => {
      const calls = stubHeldFetch();
      const { result } = renderLoadedMonth();
      let both!: Promise<unknown>;
      await act(async () => {
        both = Promise.all([
          result.current.merge({ expectedIncomeMinor: 600000 }),
          result.current.applyTemplate({ incomeMinor: null, lines: [{ categoryId: "cat-1", capMinor: 900 }] }),
        ]);
      });
      expect(calls.map((call) => call.request)).toEqual([`PATCH ${MONTH_URL}`]);

      await calls[0].answer(withIncome(600000));
      expect(calls.map((call) => call.request)).toEqual([`PATCH ${MONTH_URL}`, `GET ${MONTH_URL}`]);
      await calls[1].answer(withIncome(600000));
      expect(calls[2]).toMatchObject({
        request: `PUT ${MONTH_URL}`,
        body: { expectedIncomeMinor: 600000, lines: [{ categoryId: "cat-1", capMinor: 900 }] },
      });
      await calls[2].answer({ budget: { expectedIncomeMinor: 600000, lines: [] } });
      await calls[3].answer(withIncome(600000));
      await both;
    });

    // They run one at a time, and every link on the page waits for them.
    describe("when the server does not answer", () => {
      const suggestions = new Map([["cat-2", 900]]);
      const uncapped = { ...julyResponse.categories[0], categoryId: "cat-2", hasCap: false };
      type Budget = ReturnType<typeof useBudget>;
      // How many requests are answered before the one that is not.
      it.each<[string, (budget: Budget) => Promise<unknown>, number]>([
        ["a change", (b) => b.merge({ expectedIncomeMinor: 600000 }), 0],
        ["the month a fill reads", (b) => b.fillFromUsual(suggestions), 0],
        ["a fill", (b) => b.fillFromUsual(suggestions), 1],
        ["the month a template reads", (b) => b.applyTemplate({ incomeMinor: null, lines: [] }), 0],
        ["a template", (b) => b.applyTemplate({ incomeMinor: null, lines: [] }), 1],
      ])("gives up on %s after 30 seconds, and sends the next change", async (_, write, answered) => {
        vi.useFakeTimers();
        try {
          const calls = stubHeldFetch();
          const { result } = renderLoadedMonth();
          const refused = vi.fn();
          await act(async () => {
            write(result.current).catch(refused);
            void result.current.merge({ expectedIncomeMinor: 700000 });
          });
          for (let i = 0; i < answered; i++) {
            await calls[i].answer({ ...julyResponse, categories: [...julyResponse.categories, uncapped] });
          }
          const stalled = calls.length;

          await act(() => vi.advanceTimersByTimeAsync(29_000));
          expect(refused).not.toHaveBeenCalled();
          expect(calls).toHaveLength(stalled);
          await act(() => vi.advanceTimersByTimeAsync(1_000));
          expect(refused).toHaveBeenCalledTimes(1);
          expect(calls[stalled]).toMatchObject({
            request: `PATCH ${MONTH_URL}`,
            body: { expectedIncomeMinor: 700000 },
          });
        } finally {
          vi.useRealTimers();
        }
      });
    });

    it("lets the next change go while the month is read again after a template", async () => {
      const calls = stubHeldFetch();
      const { result } = renderLoadedMonth();
      await act(async () => {
        void result.current.applyTemplate({ incomeMinor: 700000, lines: [] });
        void result.current.merge({ expectedIncomeMinor: 800000 });
      });
      await calls[0].answer({ budget: { expectedIncomeMinor: 700000, lines: [] } });
      expect(calls.map((call) => call.request).slice(1).sort()).toEqual([`GET ${MONTH_URL}`, `PATCH ${MONTH_URL}`]);
    });
  });

  it("surfaces a fetch failure as `error`, not a thrown exception", async () => {
    stubFetchRoutes({
      "GET /api/v1/budgets/2026-07": {
        status: 500,
        body: { error: { code: "INTERNAL", message: "Something broke." } },
      },
    });

    const { result } = renderUseBudget("2026-07");
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).not.toBeNull();
    expect(result.current.data).toBeUndefined();
  });

  // Task 15: rollOver POSTs {goalId} to the month's own rollover route, then
  // re-GETs both this month (so BudgetRolloverCard.tsx can see the stamp)
  // and /goals (so the target goal's own contributedMinor/percent/status
  // move on the Goals screen) -- proven the same way "save PUTs the exact
  // body then re-GETs the month" is: a second, distinguishable body for
  // each re-GET. useGoals() is mounted alongside useBudget() in the same
  // QueryClient here specifically so there is an active observer for
  // /goals to refetch through -- react-query's default
  // `refetchType: "active"` only refetches a query invalidateQueries finds
  // someone is actually watching, and nothing else in this test file would
  // be.
  it("rollOver POSTs {goalId} then re-GETs both the month and /goals", async () => {
    let postBody: unknown;
    const julyResponseRolledOver = {
      ...julyResponse,
      rolledOverAt: "2026-07-31T00:00:00Z",
      rolloverGoalId: "goal-1",
      rolloverAmountMinor: 5000,
    };
    const emptySummary = {
      plannedMonthlyTotalMinor: 0,
      actualThisMonthMinor: 0,
      onTrackCount: 0,
      datedCount: 0,
      noDateCount: 0,
      excludedNoRate: 0,
      nextGoal: null,
    };
    const goalsBefore = { currency: "SGD", goals: [], summary: emptySummary };
    const goalsAfter = {
      currency: "SGD",
      goals: [
        {
          id: "goal-1",
          name: "Bali trip",
          targetMinor: 400000,
          currency: "SGD",
          targetMonth: null,
          plannedMonthlyMinor: 0,
          contributedMinor: 5000,
          percent: 1,
          status: "on_track",
          requiredMonthlyMinor: 0,
          requiredMonthlyOk: false,
          archivedAt: null,
        },
      ],
      summary: emptySummary,
    };
    stubFetchRoutes({
      "GET /api/v1/budgets/2026-07": [
        { status: 200, body: julyResponse },
        { status: 200, body: julyResponseRolledOver },
      ],
      "GET /api/v1/goals": [
        { status: 200, body: goalsBefore },
        { status: 200, body: goalsAfter },
      ],
      "POST /api/v1/budgets/2026-07/rollover": {
        status: 200,
        body: {
          contribution: {
            id: "contribution-1",
            amountMinor: 5000,
            occurredOn: "2026-07-31",
            note: "",
            source: "budget_rollover",
            sourceBudgetMonth: "2026-07",
          },
        },
        capture: (body) => {
          postBody = body;
        },
      },
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () => ({ budget: useBudget("2026-07"), goals: useGoals() }),
      { wrapper: ({ children }) => createElement(QueryClientProvider, { client: queryClient }, children) },
    );
    await waitFor(() => expect(result.current.budget.loading).toBe(false));
    await waitFor(() => expect(result.current.goals.loading).toBe(false));

    await act(async () => {
      await result.current.budget.rollOver("goal-1");
    });

    expect(postBody).toEqual({ goalId: "goal-1" });
    // The month re-GET's second, stamped response -- proves rollOver
    // actually invalidated and refetched this month rather than the hook
    // still showing whatever GET returned on mount.
    await waitFor(() => expect(result.current.budget.data?.rolloverGoalId).toBe("goal-1"));
    // /goals re-GET's second, populated response -- proves the same write
    // reaches the Goals screen's own query, not just this month's.
    await waitFor(() => expect(result.current.goals.data?.goals).toHaveLength(1));
  });
});

// budgetHistoryResponseSchema and categoryResponseSchema aren't parsed by
// useBudget itself (useBudgetHistory.ts and useCategoryWrites.ts do that).
// Parsing a realistic wire body here pins the two schemas against the
// server's own response shapes.
describe("budgetSchemas", () => {
  it("parses a GET /budgets/history month row", () => {
    const parsed = budgetHistoryResponseSchema.parse({
      months: [
        { month: "2026-07", budgetedMinor: 50000, spentMinor: 42000, closed: false },
        { month: "2026-06", budgetedMinor: 50000, spentMinor: 61000, closed: true },
      ],
    });
    expect(parsed.months).toHaveLength(2);
    expect(parsed.months[1]).toEqual({
      month: "2026-06",
      budgetedMinor: 50000,
      spentMinor: 61000,
      closed: true,
    });
  });

  it("parses a category write's {category} response", () => {
    const parsed = categoryResponseSchema.parse({
      category: { id: "cat-1", name: "Groceries", kind: "expense", archived: false },
    });
    expect(parsed.category).toEqual({
      id: "cat-1",
      name: "Groceries",
      kind: "expense",
      archived: false,
    });
  });
});
