// Fix round 1, Finding 4: every other test in this codebase mounts a
// throwaway single-route harness (renderWithRouter), which exercises
// individual components but never the real route tree -- RequireAuth's
// redirect, RequireCapability's redirect, the splat routes, and the
// /sign-in -> / redirect (the actual navigation bug this task found and
// fixed) all shipped with no automated coverage over the real routing
// wiring, only a manual browser walkthrough. This mounts `routeTree` itself
// (exported from ./router alongside the `router` singleton, specifically so
// a test can build its own instance with a fresh memory history and
// QueryClient rather than sharing the app's one registered router).
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setUnauthorizedHandler } from "../api/client";
import { createAppQueryClient } from "../api/queryClient";
import { createUnauthorizedHandler } from "../api/unauthorizedRedirect";
import type { InvitePreview, Me } from "../features/auth/schemas";
import { stubFetchRoutes } from "../test/fetchStub";
import { cashflowSearch, routeTree } from "./router";

function meFixture(overrides: Partial<Me> = {}): Me {
  return {
    user: {
      id: "user-1",
      email: "andreas@hearth.family",
      displayName: "Andreas",
      avatarInitial: "A",
    },
    household: {
      id: "household-1",
      name: "Andreas & Christine",
      familyName: "Oentoro",
      primaryCurrency: "SGD",
      showSecondaryCurrency: false,
      secondaryCurrency: "",
      fxRateMode: "static",
      timezone: "Asia/Singapore",
    },
    membership: {
      id: "membership-1",
      householdId: "household-1",
      userId: "user-1",
      role: "owner",
      capabilities: ["calendar", "chores", "money", "marriage"],
    },
    capabilities: ["calendar", "chores", "money", "marriage"],
    spaces: [],
    isPlatformAdmin: false,
    passwordResetUntil: null,
    features: {},
    ...overrides,
  };
}

const NO_SESSION = {
  status: 401,
  body: { error: { code: "UNAUTHENTICATED", message: "Sign in required." } },
};

// RetrosPage mounts AgreementsToDiscuss unconditionally (Task 16), which fires
// this GET on every render of that page below. Nothing parked, so the block
// renders nothing -- AgreementsToDiscuss.test.tsx owns the assertions about
// it. Wrapped in its envelope, like every other agreements fixture.
const NO_AGREEMENTS = {
  status: 200,
  body: {
    agreements: {
      locked: false, owners: [], version: 1, updatedAt: null,
      sections: [], proposals: [], history: [],
    },
  },
};

function invitePreviewFixture(overrides: Partial<InvitePreview> = {}): InvitePreview {
  return {
    householdName: "Andreas & Christine",
    inviterName: "Andreas",
    name: "Christine",
    role: "owner",
    capabilities: ["calendar", "chores", "money", "marriage"],
    ...overrides,
  };
}

// renderApp wires setUnauthorizedHandler with the *real* factory
// (createUnauthorizedHandler), against this test's own router and
// QueryClient, exactly as main.tsx wires it against the app's singletons.
// Fix round 4 wired apiFetch's 401 reaction, but every test that exercised
// it installed a stub handler instead of this one, and every test in this
// file predates the handler entirely -- the one seam that regression
// introduced was the only seam nothing here exercised. Wiring the real
// handler into this harness is what makes
// "does not bounce the invite screen off an expected GET /auth/me 401"
// below an actual regression test, not a hand check of the underlying
// logic in isolation.
//
// queryClient defaults to one that refetches on every mount, which keeps the
// older tests below simple. A test about what the cache keeps must pass
// createAppQueryClient() instead: with the app's 30-second staleTime a
// cached answer is shown without a refetch, and that is the only setting
// under which stale data from a previous person can appear at all.
function renderApp(
  initialPath: string,
  queryClient: QueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
) {
  const testRouter = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  setUnauthorizedHandler(createUnauthorizedHandler(testRouter, queryClient));
  return {
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={testRouter} />
      </QueryClientProvider>,
    ),
    router: testRouter,
    queryClient,
  };
}

afterEach(() => {
  // setUnauthorizedHandler is module-level state in client.ts -- a handler
  // built against one test's throwaway router/QueryClient must not survive
  // into the next test, where it would hold a reference to an unmounted
  // router.
  setUnauthorizedHandler(null);
  // Real timers regardless of how the Budget test's own vi.useFakeTimers()
  // above finished -- a thrown assertion partway through would otherwise
  // leave every later test in this file running against a frozen clock.
  vi.useRealTimers();
});

describe("the real route tree", () => {
  it("redirects an unauthenticated visit to / to /sign-in", async () => {
    stubFetchRoutes({ "GET /api/v1/auth/me": NO_SESSION });

    const { router } = renderApp("/");

    await waitFor(() => expect(router.state.location.pathname).toBe("/sign-in"));
    expect(await screen.findByText("Welcome back.")).toBeInTheDocument();
  });

  // A household over its request allowance, or a request that ran out of
  // time, gets a sentence written for people. The first call a page makes
  // is ['me'], so this screen is where a person meets it.
  it.each([
    [429, "RATE_LIMITED", "This household is sending too many requests. Wait a few seconds and try again."],
    [503, "TIMEOUT", "Hearth took too long to answer. Try again in a moment."],
  ])("shows the server's own words when loading the account answers %i", async (status, code, message) => {
    stubFetchRoutes({ "GET /api/v1/auth/me": { status, body: { error: { code, message } } } });

    renderApp("/");

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/Something went wrong loading your account/)).not.toBeInTheDocument();
  });

  // ['me'] refetches in the background (on window focus once stale, and
  // after settings changes). A refusal then must not swap a working app,
  // and any form open in it, for the error screen: the data already shown
  // is still the right person's.
  it("keeps the app on screen when a background refresh of the account is refused", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": [
        { status: 200, body: meFixture() },
        {
          status: 429,
          body: { error: { code: "RATE_LIMITED", message: "This household is sending too many requests. Wait a few seconds and try again." } },
        },
      ],
    });

    const { queryClient } = renderApp("/", createAppQueryClient());
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();

    await queryClient.refetchQueries({ queryKey: ["me"] });
    await waitFor(() => expect(queryClient.getQueryState(["me"])?.status).toBe("error"));

    expect(screen.getByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    expect(screen.queryByText(/sending too many requests/)).not.toBeInTheDocument();
  });

  it("keeps the general message when loading the account fails for another reason", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": {
        status: 500,
        body: { error: { code: "INTERNAL", message: "Something went wrong. Please try again, or quote this reference if it keeps happening." } },
      },
    });

    renderApp("/");

    expect(await screen.findByText("Something went wrong loading your account. Please try again.")).toBeInTheDocument();
  });

  // Sign-out used to reach /sign-in by a detour: the cache kept the old
  // ['me'], so /sign-in believed someone was still signed in and sent the
  // tab back to a signed-in page, and only the 401 that followed cleared the
  // cache and returned it. The cache was emptied by that accident, not by a
  // rule. This pins the rule: one navigation, straight to /sign-in, and
  // nothing the previous person loaded left behind.
  it("signs out straight to /sign-in and forgets what the previous person loaded", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      "GET /api/v1/currencies": {
        status: 200,
        body: { currencies: [{ code: "SGD", symbol: "S$", name: "Singapore dollar" }] },
      },
      "GET /api/v1/categories": { status: 200, body: { categories: [] } },
      "GET /api/v1/household/members": { status: 200, body: [] },
      "GET /api/v1/accounts": { status: 200, body: { accounts: [] } },
      "GET /api/v1/transactions": {
        status: 200,
        body: {
          transactions: [],
          nextCursor: null,
          summary: { currency: "SGD", month: "2026-07", count: 0, spentMinor: 0, excludedNoRate: [] },
        },
      },
    });

    const { router, queryClient } = renderApp("/money/transactions", createAppQueryClient());
    expect(await screen.findByText("All transactions")).toBeInTheDocument();
    const keysWithData = () =>
      queryClient
        .getQueryCache()
        .getAll()
        .filter((query) => query.state.data !== undefined)
        .map((query) => String(query.queryKey[0]));
    // The signed-in screen has loaded several things besides ['me'].
    await waitFor(() => expect(keysWithData().length).toBeGreaterThan(1));

    // From here the session is gone: the server refuses every ['me'] check.
    // A second stub, not a queued response on the first: this client
    // refetches ['me'] whenever a screen mounts, so "the Nth answer" is not
    // a point in time.
    stubFetchRoutes({
      "POST /api/v1/auth/sign-out": { status: 204, body: undefined },
      "GET /api/v1/auth/me": NO_SESSION,
    });

    const visited: string[] = [];
    const stop = router.subscribe("onResolved", (event) => {
      visited.push(event.toLocation.pathname);
    });

    fireEvent.click(screen.getByRole("button", { name: /sign out/i }));

    expect(await screen.findByText("Welcome back.")).toBeInTheDocument();
    stop();
    expect(visited).toEqual(["/sign-in"]);
    expect(keysWithData()).toEqual([]);
  });

  // The other half of the same rule. Storing the new person must be seen by
  // the sign-in route, which is what sends a signed-in tab into the app: a
  // cache emptied the wrong way leaves that route subscribed to a query that
  // no longer exists, and the tab stays on the sign-in form after a
  // successful sign-in.
  it("enters the app after a sign-in on /sign-in", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": [NO_SESSION, { status: 200, body: meFixture() }],
      "POST /api/v1/auth/sign-in": { status: 200, body: meFixture() },
    });

    const { router } = renderApp("/sign-in", createAppQueryClient());
    expect(await screen.findByText("Welcome back.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "andreas@hearth.family" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "a long enough password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  it("redirects a signed-in visit to /sign-in to /", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
    });

    const { router } = renderApp("/sign-in");

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    // The <h1>, not a bare text match: the sidebar carries its own
    // "Overview" link, so an unscoped query for that word matches two
    // elements and throws. What this pins is unchanged -- that the
    // redirect landed on / and / rendered its own page.
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  // Pins router.tsx's header comment: rootRoute's notFoundComponent sits
  // above authenticatedRoute/shellRoute in this tree, so a deleted space's
  // URL with genuinely no route anywhere in the tree falls through to it
  // rather than redirecting anywhere -- unlike every route still in the
  // tree, which either mounts or bounces to /sign-in or /. Task 10 gave
  // Marriage's own "/marriage" a real matching route (marriageGuardRoute),
  // so it no longer demonstrates this -- /family/calendar does instead:
  // Family's own placeholder was deleted in the same commit as Marriage's
  // (110ab0a) and nothing has rebuilt it. No session is stubbed at all
  // here, deliberately: if RequireAuth ran for this path the way it does
  // for every real route, an unauthenticated visit would redirect to
  // /sign-in and this test would time out waiting for a pathname that never
  // arrives. That it doesn't redirect is exactly the second consequence the
  // comment calls out, and the one most likely to surprise someone who
  // moves notFoundComponent under the shell later.
  it("leaves a deleted space's URL on the not-found page instead of redirecting", async () => {
    stubFetchRoutes({ "GET /api/v1/auth/me": NO_SESSION });

    const { router } = renderApp("/family/calendar");

    expect(await screen.findByText("Page not found.")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/family/calendar");
  });

  // Task 17: /money/transactions has to sit under moneyGuardRoute, not hung
  // off the shell beside it -- otherwise a member without the money
  // capability reaches a ledger because the guard that would have refused
  // them never ran. If the route were hung directly off shellRoute instead
  // (a literal path always wins over moneySplatRoute's "$" catch-all, so
  // that wrong wiring would still be the one TanStack Router picks),
  // RequireCapability would never run at all: TransactionsPage would mount
  // unconditionally, hit this test's deliberately-thin stub set (no
  // /api/v1/transactions, /accounts, etc.), its queries would error, and
  // router.state.location.pathname would still read "/money/transactions"
  // when the waitFor below times out -- a real failure, not a passthrough.
  //
  // On its own, though, this test is not proof the dedicated route exists at
  // all: today, before Step 3 adds it, "/money/transactions" already falls
  // through to moneySplatRoute (also a child of moneyGuardRoute), which is
  // gated by the exact same RequireCapability parent and therefore redirects
  // identically. That is what the next test, the one asserting a caller *with*
  // money capability actually reaches TransactionsPage rather than the Money
  // placeholder, is for -- it is the one that genuinely fails until Step 3.
  it("redirects a member without the money capability away from /money/transactions", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": {
        status: 200,
        body: meFixture({
          membership: {
            id: "membership-2",
            householdId: "household-1",
            userId: "user-2",
            role: "limited",
            capabilities: ["calendar", "chores"],
          },
          capabilities: ["calendar", "chores"],
        }),
      },
    });

    const { router } = renderApp("/money/transactions");

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    // The <h1>, not a bare text match: the sidebar carries its own
    // "Overview" link, so an unscoped query for that word matches two
    // elements and throws. What this pins is unchanged -- that the
    // redirect landed on / and / rendered its own page.
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  // The positive counterpart the test above needs: a caller who *does* carry
  // the money capability must actually land on TransactionsPage at
  // /money/transactions, not the Money slice's own placeholder -- today (and
  // until Step 3 adds moneyTransactionsRoute) that path falls through to
  // moneySplatRoute's "Arriving in slice 2" placeholder instead, so this is
  // the one of the pair that genuinely fails before the route exists.
  it("mounts the Transactions page at /money/transactions for a caller who has the money capability", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      "GET /api/v1/currencies": {
        status: 200,
        body: { currencies: [{ code: "SGD", symbol: "S$", name: "Singapore dollar" }] },
      },
      "GET /api/v1/categories": { status: 200, body: { categories: [] } },
      "GET /api/v1/household/members": { status: 200, body: [] },
      "GET /api/v1/accounts": { status: 200, body: { accounts: [] } },
      "GET /api/v1/transactions": {
        status: 200,
        body: {
          transactions: [],
          nextCursor: null,
          summary: { currency: "SGD", month: "2026-07", count: 0, spentMinor: 0, excludedNoRate: [] },
        },
      },
    });

    const { router } = renderApp("/money/transactions");

    expect(await screen.findByText("All transactions")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/money/transactions");
  });

  // The Cashflow month drill-down links here. The month is where the filter
  // starts, so the first list request must already name it.
  describe("/money/transactions?month=", () => {
    function stubLedger(listKey: string) {
      const fetchMock = stubFetchRoutes({
        "GET /api/v1/auth/me": { status: 200, body: meFixture() },
        "GET /api/v1/currencies": {
          status: 200,
          body: { currencies: [{ code: "SGD", symbol: "S$", name: "Singapore dollar" }] },
        },
        "GET /api/v1/categories": { status: 200, body: { categories: [] } },
        "GET /api/v1/household/members": { status: 200, body: [] },
        "GET /api/v1/accounts": { status: 200, body: { accounts: [] } },
        [listKey]: {
          status: 200,
          body: {
            transactions: [],
            nextCursor: null,
            summary: { currency: "SGD", month: "2026-08", count: 0, spentMinor: 0, excludedNoRate: [] },
          },
        },
      });
      return fetchMock;
    }

    it("opens the ledger filtered to the month in the URL", async () => {
      const fetchMock = stubLedger("GET /api/v1/transactions?month=2026-08");

      renderApp("/money/transactions?month=2026-08");

      expect(await screen.findByLabelText(/month/i)).toHaveValue("2026-08");
      const urls = fetchMock.mock.calls.map(([input]) => String(input));
      expect(urls).toContain("/api/v1/transactions?month=2026-08");
    });

    it("ignores a malformed month in the URL", async () => {
      // Only the month-less list route is registered: a request that kept the
      // bad month would hit the stub's loud "no stub registered" error.
      const fetchMock = stubLedger("GET /api/v1/transactions");

      renderApp("/money/transactions?month=2026-8");

      expect(await screen.findByLabelText(/month/i)).toHaveValue("2026-08");
      const urls = fetchMock.mock.calls.map(([input]) => String(input));
      expect(urls).toContain("/api/v1/transactions");
      expect(urls.some((url) => url.includes("month="))).toBe(false);
    });
  });

  // Task 11's analogue of the transactions redirect above: moneyBudgetRoute
  // has to sit under moneyGuardRoute too, for the same reason -- a member
  // without money must never reach the Budget screen.
  it("redirects a member without the money capability away from /money/budget", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": {
        status: 200,
        body: meFixture({
          membership: {
            id: "membership-2",
            householdId: "household-1",
            userId: "user-2",
            role: "limited",
            capabilities: ["calendar", "chores"],
          },
          capabilities: ["calendar", "chores"],
        }),
      },
    });

    const { router } = renderApp("/money/budget");

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    // The <h1>, not a bare text match: the sidebar carries its own
    // "Overview" link, so an unscoped query for that word matches two
    // elements and throws. What this pins is unchanged -- that the
    // redirect landed on / and / rendered its own page.
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  // The positive counterpart the redirect test above needs -- and the one
  // that actually proves moneyBudgetRoute exists. Without it, the redirect
  // test alone would still pass with no dedicated route at all: /money/budget
  // falls through to moneySplatRoute, a sibling under the exact same
  // RequireCapability parent, which redirects identically. This is the test
  // that fails until moneyBudgetRoute is added to addChildren.
  it("mounts the Budget page at /money/budget for a caller who has the money capability", async () => {
    // The route opens on the household's current month, so `Date` is faked
    // (`Date` only, so timers stay real) to pin which month is requested.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-07-15T12:00:00Z"));
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      "GET /api/v1/currencies": {
        status: 200,
        body: { currencies: [{ code: "SGD", symbol: "S$", name: "Singapore dollar" }] },
      },
      "GET /api/v1/budgets/2026-07": {
        status: 200,
        body: {
          currency: "SGD",
          month: "2026-07",
          budget: null,
          categories: [],
          budgetedMinor: 0,
          spentMinor: 0,
          remainingMinor: 0,
          percentUsed: 0,
          percentOk: false,
          daysLeft: 13,
          dailyPaceMinor: 0,
          dailyPaceOk: false,
          byPerson: [],
          excludedNoRate: 0,
          overCount: 0,
          copyableMonth: null,
          editable: true,
          uncategorisedCount: 0,
          uncategorisedSpentMinor: 0,
          rolledOverAt: null,
          rolloverGoalId: null,
          rolloverAmountMinor: null,
        },
      },
    });

    const { router } = renderApp("/money/budget");

    expect(await screen.findByTestId("budget-page")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/money/budget");
    // Real timers restored in this file's shared afterEach below.
  });

  // The month is in the address, so Back, a reload and a shared link all land on
  // the same month.
  describe("/money/budget?month=", () => {
    const ORIGINAL_TZ = process.env.TZ;
    afterEach(() => {
      if (ORIGINAL_TZ === undefined) delete process.env.TZ;
      else process.env.TZ = ORIGINAL_TZ;
    });

    // 23:00 UTC on 30 September: 16:00 that day in Los Angeles, where the
    // browser is, and 07:00 on 1 October in Singapore, where the household is.
    // No budget is registered: which month is asked for is the whole test. The
    // page asks for more than one thing about it.
    async function monthsAskedFor(path: string) {
      process.env.TZ = "America/Los_Angeles";
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-09-30T23:00:00Z"));
      const fetchMock = stubFetchRoutes({ "GET /api/v1/auth/me": { status: 200, body: meFixture() } });
      renderApp(path);
      await screen.findByTestId("budget-load-error");
      const months = fetchMock.mock.calls.flatMap(([input]) => /^\/api\/v1\/budgets\/([^/]+)/.exec(String(input))?.[1] ?? []);
      return [...new Set(months)];
    }

    it("opens the month in the address", async () => {
      expect(await monthsAskedFor("/money/budget?month=2026-05")).toEqual(["2026-05"]);
    });

    it.each(["", "?month=nonsense", "?month=2026-5", "?month=2026-13"])(
      "opens the household's current month for %j, whatever zone the browser is in",
      async (search) => {
        expect(await monthsAskedFor(`/money/budget${search}`)).toEqual(["2026-10"]);
      },
    );
  });

  // Task 11's own analogue of the transactions/budget redirect tests above:
  // moneyGoalsRoute has to sit under moneyGuardRoute too, for the same
  // reason -- a member without money must never reach the Goals screen. On
  // its own this test cannot prove the dedicated route exists (before
  // moneyGoalsRoute existed at all, "/money/goals" already fell through to
  // moneySplatRoute -- a sibling gated by the exact same RequireCapability
  // parent, which redirects identically) -- the positive counterpart right
  // below is what actually proves it, the same pairing moneyBudgetRoute's
  // two tests use.
  it("redirects a member without the money capability away from /money/goals", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": {
        status: 200,
        body: meFixture({
          membership: {
            id: "membership-2",
            householdId: "household-1",
            userId: "user-2",
            role: "limited",
            capabilities: ["calendar", "chores"],
          },
          capabilities: ["calendar", "chores"],
        }),
      },
    });

    const { router } = renderApp("/money/goals");

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    // The <h1>, not a bare text match: the sidebar carries its own
    // "Overview" link, so an unscoped query for that word matches two
    // elements and throws. What this pins is unchanged -- that the
    // redirect landed on / and / rendered its own page.
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  // The positive counterpart the redirect test above needs -- and the one
  // that actually proves moneyGoalsRoute exists and mounts the real
  // GoalsPage, not moneySplatRoute's placeholder. This is the test Task 10's
  // own comment named as the one nothing would catch the placeholder swap
  // being forgotten without (task-11-brief.md's carry-forward).
  it("mounts the Goals page at /money/goals for a caller who has the money capability", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      "GET /api/v1/currencies": {
        status: 200,
        body: { currencies: [{ code: "SGD", symbol: "S$", name: "Singapore dollar" }] },
      },
      "GET /api/v1/goals": {
        status: 200,
        body: {
          currency: "SGD",
          goals: [],
          summary: {
            plannedMonthlyTotalMinor: 0,
            actualThisMonthMinor: 0,
            onTrackCount: 0,
            datedCount: 0,
            noDateCount: 0,
            excludedNoRate: 0,
            nextGoal: null,
          },
        },
      },
    });

    const { router } = renderApp("/money/goals");

    expect(await screen.findByTestId("goals-page")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/money/goals");
  });

  // Bills' own Task 11: moneyGuardRoute has to sit above /money/bills too,
  // the same reason every other /money/* route above pins it -- a member
  // without money must never reach the Bills screen.
  it("redirects a member without the money capability away from /money/bills", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": {
        status: 200,
        body: meFixture({
          membership: {
            id: "membership-2",
            householdId: "household-1",
            userId: "user-2",
            role: "limited",
            capabilities: ["calendar", "chores"],
          },
          capabilities: ["calendar", "chores"],
        }),
      },
    });

    const { router } = renderApp("/money/bills");

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    // The <h1>, not a bare text match: the sidebar carries its own
    // "Overview" link, so an unscoped query for that word matches two
    // elements and throws. What this pins is unchanged -- that the
    // redirect landed on / and / rendered its own page.
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  // The positive counterpart the redirect test above needs -- and the one
  // that actually proves moneyBillsRoute exists and mounts the real
  // BillsPage, not moneySplatRoute's placeholder (deleted in this same
  // task -- router.tsx's own header comment named Bills as the splat's last
  // remaining reason to exist).
  it("mounts the Bills page at /money/bills for a caller who has the money capability", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      // BillsPage fetches accounts of its own: a bill is paid FROM one, so
      // with none both Add-bill entry points are disabled (BillsPage.tsx's
      // own comment). Registered here so this mount exercises the ordinary
      // path -- stubFetchRoutes throws on an unregistered request, and
      // react-query would swallow that throw into `accounts.isError`,
      // leaving the test silently green against a state it is not about.
      "GET /api/v1/accounts": { status: 200, body: { accounts: [] } },
      "GET /api/v1/bills": {
        status: 200,
        body: {
          bills: [],
          paidThisMonth: [],
          summary: {
            currency: "SGD",
            dueThisMonthMinor: 0,
            paidSoFarMinor: 0,
            nextDue: null,
            autopayCount: 0,
            billCount: 0,
            subscriptionsMonthlyMinor: 0,
            subscriptionsAnnualMinor: 0,
            recurringMonthlyMinor: 0,
            recurringAnnualMinor: 0,
            recurringByCategory: [],
            excludedNoRate: 0,
          },
        },
      },
    });

    const { router } = renderApp("/money/bills");

    expect(await screen.findByTestId("bills-page")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/money/bills");
  });

  it("redirects a member without the money capability away from /money/cashflow", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": {
        status: 200,
        body: meFixture({
          membership: {
            id: "membership-2",
            householdId: "household-1",
            userId: "user-2",
            role: "limited",
            capabilities: ["calendar", "chores"],
          },
          capabilities: ["calendar", "chores"],
        }),
      },
    });

    const { router } = renderApp("/money/cashflow");

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  it("mounts the Cashflow page at /money/cashflow", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      "GET /api/v1/currencies": { status: 200, body: { currencies: [] } },
      "GET /api/v1/cashflow": {
        status: 200,
        body: {
          currency: "SGD",
          hasTransactions: false,
          oldestYear: 0,
          light: { colour: "grey", reasons: [] },
          average: { months: 0, inMinor: 0, outMinor: 0, leftMinor: 0, keptBasisPoints: null },
          cushion: { known: false, tenths: null, reason: "no_cash_accounts" },
          lastFinished: null,
          current: {
            month: "2026-10", status: "current", inMinor: 0, outMinor: 0, leftMinor: 0,
            keptBasisPoints: null, spreadMinor: 0, loanMinor: 0, transactionCount: 0, grey: [],
            unconvertibleCurrencies: [], projectedLeftMinor: null, confirmation: null, contributions: [], reconciliation: null,
          },
          recent: [],
          year: {
            year: 2026, months: [], keptSoFarMinor: 0, incomeMinor: 0, greyMonths: 0,
            keptBasisPoints: null, sameMonthsLastYearMinor: null, headingForMinor: null, billsToCome: [],
          },
        },
      },
    });

    const { router } = renderApp("/money/cashflow");

    expect(await screen.findByTestId("cashflow-page")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/money/cashflow");
  });

  // Task 10: Marriage's own route came back in the same change as its
  // SPACE_PAGES entry and RequireCapability guard (router.tsx's own header
  // comment on why splitting them across tasks isn't safe) -- a member
  // without the marriage capability must never reach the Retros screen, the
  // same reasoning every /money/* redirect test above pins for money.
  it("redirects a member without the marriage capability away from /marriage/retros", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": {
        status: 200,
        body: meFixture({
          membership: {
            id: "membership-2",
            householdId: "household-1",
            userId: "user-2",
            role: "limited",
            capabilities: ["calendar", "chores"],
          },
          capabilities: ["calendar", "chores"],
        }),
      },
    });

    const { router } = renderApp("/marriage/retros");

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  // The positive counterpart the redirect test above needs -- and the one
  // that actually proves marriageRetrosRoute exists and mounts the real
  // RetrosPage, not a 404: before Step 3 of task-10-brief.md added it,
  // "/marriage/retros" fell straight through to rootRoute's
  // notFoundComponent (router.tsx's own header comment, pre-task-10 version).
  it("mounts the Retros page at /marriage/retros for a caller who has the marriage capability", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      "GET /api/v1/retros": {
        status: 200,
        body: { retros: [], mood: [], doneCount: 0, since: null, startMonth: "2026-08" },
      },
      "GET /api/v1/marriage/agreements": NO_AGREEMENTS,
    });

    const { router } = renderApp("/marriage/retros");

    expect(await screen.findByTestId("retros-page")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/marriage/retros");
  });

  // Task 11's own analogue of the retros redirect test above: marriageVisionRoute
  // sits under marriageGuardRoute too, so a member without the marriage
  // capability must never reach the Vision screen either.
  it("redirects a member without the marriage capability away from /marriage/vision", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": {
        status: 200,
        body: meFixture({
          membership: {
            id: "membership-2",
            householdId: "household-1",
            userId: "user-2",
            role: "limited",
            capabilities: ["calendar", "chores"],
          },
          capabilities: ["calendar", "chores"],
        }),
      },
    });

    const { router } = renderApp("/marriage/vision");

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  // The positive counterpart the redirect test above needs -- and the one
  // that actually proves marriageVisionRoute exists and mounts the real
  // VisionPage, not a 404.
  it("mounts the Vision page at /marriage/vision for a caller who has the marriage capability", async () => {
    // VisionPage.tsx opens on the household's current year, so
    // `Date` is faked first (the Budget test's own `toFake: ["Date"]`
    // convention above) to pin which year it requests.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-15T12:00:00Z"));
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      "GET /api/v1/marriage/vision?year=2026": {
        status: 200,
        body: {
          vision: { year: 2026, theme: "", description: "", version: 0, pillars: [], milestones: [] },
        },
      },
    });

    const { router } = renderApp("/marriage/vision");

    expect(await screen.findByTestId("vision-page")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/marriage/vision");
    // Real timers restored in this file's shared afterEach below.
  });

  // The positive counterpart to the capability redirect: proves
  // marriageAgreementsRoute exists, sits under marriageGuardRoute, and mounts
  // the real page rather than a 404. The locked fixture is the cheapest valid
  // document -- one owner, nothing written -- and it exercises the <Link into
  // /settings?invite=true against the REAL route tree, which is the only place
  // settingsRoute's validateSearch is actually wired.
  it("mounts the Agreements page at /marriage/agreements for a caller who has the marriage capability", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      "GET /api/v1/marriage/agreements": {
        status: 200,
        body: {
          agreements: {
            locked: true,
            owners: [{ membershipId: "membership-1", name: "Andreas" }],
            version: 1,
            updatedAt: null,
            sections: [],
            proposals: [],
            history: [],
          },
        },
      },
    });

    const { router } = renderApp("/marriage/agreements");

    expect(await screen.findByTestId("agreements-page")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Our agreements" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/marriage/agreements");
  });

  // The partner deep link (Agreements decision 2, and Overview's "Invite your
  // partner" step) is pinned in both directions: ?invite=partner opens the
  // modal ON PARENT, and anything else fails CLOSED to {} rather than being
  // carried around as an unvalidated string. ?invite=true is in the closed
  // half on purpose: it was the old link, it opened the modal on Kid, and
  // nothing in the app builds it any more. The three non-Members panels are
  // stubbed as 500s deliberately -- their shapes are not this test's subject,
  // each renders its own error line rather than throwing
  // (CurrencyPanel.tsx:124, NotificationsPanel.tsx:77, SpacesPanel.tsx:39),
  // and leaving a route unregistered would instead throw inside
  // stubFetchRoutes where TanStack Query swallows it into error state.
  it("/settings?invite=partner lands with the invite modal open on Parent, and ?invite=true or ?invite=maybe opens nothing", async () => {
    const broke = { status: 500, body: { error: { code: "INTERNAL", message: "Broke." } } };
    const settingsStubs = {
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      "GET /api/v1/household/members": { status: 200, body: [] },
      "GET /api/v1/household/invites": { status: 200, body: [] },
      "GET /api/v1/household": broke,
      "GET /api/v1/spaces": broke,
      "GET /api/v1/notification-preferences": broke,
    };

    stubFetchRoutes(settingsStubs);
    const open = renderApp("/settings?invite=partner");
    expect(await screen.findByRole("dialog")).toHaveTextContent("Invite a family member");
    expect(screen.getByLabelText("Role")).toHaveValue("owner");
    expect(open.router.state.location.search).toEqual({ invite: "partner" });
    open.unmount();

    stubFetchRoutes(settingsStubs);
    const oldLink = renderApp("/settings?invite=true");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Settings" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    oldLink.unmount();

    stubFetchRoutes(settingsStubs);
    renderApp("/settings?invite=maybe");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Settings" }),
    ).toBeInTheDocument();
    // No `router.state.location.search` assertion here: that field is
    // TanStack's raw `parseSearch` of the URL and is never re-validated
    // (router-core's parseLocation sets it straight from JSON.parse-per-value,
    // and matchRoutesInternal's `{...parentSearch, ...strictSearch}` composition
    // can't remove a key the raw URL seeded -- confirmed against
    // @tanstack/router-core 1.171.15's own source, not assumed -- that is the
    // version this lockfile actually resolves (package-lock.json), not the
    // 1.170.18 of the sibling @tanstack/react-router package.json names). It
    // would keep reading `{ invite: "maybe" }` even with a correct validateSearch. The
    // dialog's absence (and the strict `invite === "partner"` check in
    // SettingsRouteComponent) is the actual fail-closed contract; the "open"
    // half's `toEqual({ invite: "partner" })` above only holds because
    // "partner" is not JSON, so the raw parse already equals the validated
    // shape.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  // Task 11 gave marriageGuardRoute a real index route -- before this, bare
  // "/marriage" matched marriageGuardRoute itself (a real route, not an
  // absence), ran RequireAuth and RequireCapability as normal, and then had
  // no child route left to render: AppShell's sidebar showed, but the
  // content area was blank rather than a page or a 404 (router.tsx's own
  // header comment has the full history, confirmed empirically with a
  // throwaway probe before task 10's own version of this test was written).
  // Marriage now has two pages, so the index redirects to the first --
  // moneyIndexRoute's own "first page wins" choice, restated here as an
  // actual redirect (Money's own index route IS its first page rather than
  // redirecting to a sibling, since Finances has no separate URL of its own
  // the way Retros does).
  it("redirects bare /marriage to /marriage/retros, its first page", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture() },
      "GET /api/v1/retros": {
        status: 200,
        body: { retros: [], mood: [], doneCount: 0, since: null, startMonth: "2026-08" },
      },
      "GET /api/v1/marriage/agreements": NO_AGREEMENTS,
    });

    const { router } = renderApp("/marriage");

    await waitFor(() => expect(router.state.location.pathname).toBe("/marriage/retros"));
    expect(await screen.findByTestId("retros-page")).toBeInTheDocument();
    expect(screen.queryByText("Page not found.")).not.toBeInTheDocument();
  });

  // marriageIndexRoute's own beforeLoad is unconditional -- it does not
  // check capability itself, RequireCapability.tsx's own comment on why
  // client-side gating is presentation only. So a member without marriage
  // transits /marriage/retros on the way through (beforeLoad resolves the
  // redirect before marriageGuardRoute's own component -- RequireCapability
  // -- ever mounts to block it) rather than being stopped at bare
  // "/marriage" itself. The destination is still correct: RequireCapability
  // runs against /marriage/retros exactly as the redirect test above pins
  // for a member who holds the capability, and bounces this one to / the
  // same as if they had typed /marriage/retros directly. Worth pinning on
  // its own -- this route shape (an index route's beforeLoad sitting inside
  // a capability-gated parent) is the same kind of ordering LEARNING.md
  // already found empirically surprising once for this exact route group
  // (the blank-content-area entry) rather than assumed from reading the
  // tree.
  it("still ends a marriage-less member at / when they type bare /marriage, via /marriage/retros", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": {
        status: 200,
        body: meFixture({
          membership: {
            id: "membership-2",
            householdId: "household-1",
            userId: "user-2",
            role: "limited",
            capabilities: ["calendar", "chores"],
          },
          capabilities: ["calendar", "chores"],
        }),
      },
    });

    const { router } = renderApp("/marriage");

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Overview" }),
    ).toBeInTheDocument();
  });

  // Fix round 5, Finding 1 (critical): this is the exact reproduction the
  // coordinator's reviewer used -- /invite/tok with GET /api/v1/auth/me
  // returning 401 (a genuine, signed-out invitee -- Christine from `make
  // seed` included) and the invite preview returning 200. Before the fix,
  // the 401 from useMe() inside InviteScreen fired the real
  // unauthorizedHandler, which cleared the cache and navigated to
  // /sign-in -- the acceptance form never rendered, for every invitee. This
  // asserts both halves of that: the form renders, and the path is still
  // the invite link, not /sign-in.
  it("does not bounce the invite screen off an expected GET /auth/me 401", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": NO_SESSION,
      "GET /api/v1/invites/some-invite-token": {
        status: 200,
        body: invitePreviewFixture(),
      },
    });

    const { router } = renderApp("/invite/some-invite-token");

    expect(
      await screen.findByText("Andreas invited you in."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Accept & join household" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/invite/some-invite-token");
  });

  // The sign-in screen has the identical shape (useMe() checking "is
  // someone already signed in", reachable with no session at all) --
  // covered here too so the fix is pinned for both screens the finding
  // named, not just the invite one.
  it("does not bounce the sign-in screen off its own expected GET /auth/me 401", async () => {
    stubFetchRoutes({ "GET /api/v1/auth/me": NO_SESSION });

    const { router } = renderApp("/sign-in");

    expect(await screen.findByText("Welcome back.")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  // Task 11: /admin sits outside shellRoute (AppShell's sidebar must not
  // apply -- the admin surface has its own chrome), but still inside
  // authenticatedRoute -- moneyIndexRoute and marriageIndexRoute's own
  // "first page wins" redirect, restated for the admin subtree's one page.
  // AdminShell and AdminFlagsPage are both behind React.lazy
  // (adminBundleSplit.test.ts pins that this stays true at the source
  // level), so this is also the one test in this file that exercises their
  // Suspense boundaries -- a component test mounting AdminFlagsPage
  // directly never would.
  it("redirects a platform admin's bare /admin to /admin/flags", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ isPlatformAdmin: true }) },
      "GET /api/v1/admin/flags": { status: 200, body: { flags: [] } },
    });

    const { router } = renderApp("/admin");

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/flags"));
    expect(await screen.findByText("Hearth · Operator")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Feature flags" }),
    ).toBeInTheDocument();
  });

  // Task 8/9: both new admin routes sit two pathless routes deep
  // (authenticatedRoute, then adminRoute's own path segment), the first
  // routes in this file to call useSearch/useParams with a `from` string
  // from that depth. tsc alone cannot prove the string used at runtime
  // actually resolves -- TanStack Router looks the id up in its live match
  // array too, and throws if it can't find it -- so only mounting the real
  // routeTree (not AdminHouseholdsPage/AdminHouseholdPage directly, which
  // every component test in AdminHouseholdsPage.test.tsx and
  // AdminHouseholdPage.test.tsx does, bypassing the route entirely) can
  // catch a mismatch between the two id spaces.
  it("mounts the households list at /admin/households, resolving useSearch's route id", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ isPlatformAdmin: true }) },
      "GET /api/v1/admin/flags": { status: 200, body: { flags: [] } },
      "GET /api/v1/admin/households?limit=50": {
        status: 200,
        body: {
          metrics: { households: 0, activeHouseholds7d: 0, signups30d: { requested: 0, completed: 0 }, pendingInvites: 0 },
          households: [],
          truncated: false,
        },
      },
    });

    renderApp("/admin/households");

    expect(await screen.findByRole("heading", { name: "Households" })).toBeInTheDocument();
  });

  // Show more's own doubling (AdminHouseholdsPage.tsx's onShowMore prop,
  // wired here in adminHouseholdsRoute) lives entirely in this file's
  // navigate() calls -- AdminHouseholdsPage itself only ever renders
  // whatever `limit` it is handed as a prop, so only a test that drives the
  // real route (not AdminHouseholdsPage.test.tsx's direct-prop rendering)
  // can see the URL actually change on each click.
  it("doubles the URL's limit search param on each Show more click, up to the 200 cap", async () => {
    const household = {
      id: "h1",
      name: "Oentoro",
      familyName: "Oentoro",
      memberCount: 4,
      createdAt: "2026-08-15T02:11:09Z",
      lastActiveAt: "2026-09-02T07:40:12Z",
      primaryCurrency: "SGD",
      match: null,
    };
    const metrics = {
      households: 1,
      activeHouseholds7d: 1,
      signups30d: { requested: 0, completed: 0 },
      pendingInvites: 0,
    };
    // truncated: true at every limit -- the fixture never claims to have
    // caught up with however many households actually exist, so the cap
    // (not "ran out of results") is the only reason Show more disappears at
    // 200.
    stubFetchRoutes({
      "GET /api/v1/auth/me": {
        status: 200,
        body: meFixture({ isPlatformAdmin: true }),
      },
      "GET /api/v1/admin/flags": { status: 200, body: { flags: [] } },
      "GET /api/v1/admin/households?limit=50": {
        status: 200,
        body: { metrics, households: [household], truncated: true },
      },
      "GET /api/v1/admin/households?limit=100": {
        status: 200,
        body: { metrics, households: [household], truncated: true },
      },
      "GET /api/v1/admin/households?limit=200": {
        status: 200,
        body: { metrics, households: [household], truncated: true },
      },
    });

    const { router } = renderApp("/admin/households");

    fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
    await waitFor(() =>
      expect((router.state.location.search as { limit: number }).limit).toBe(
        100,
      ),
    );

    fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
    await waitFor(() =>
      expect((router.state.location.search as { limit: number }).limit).toBe(
        200,
      ),
    );

    expect(
      await screen.findByText("Showing the first 1 — search to narrow"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Show more" }),
    ).not.toBeInTheDocument();
  });

  it("mounts the household drill-in at /admin/households/$householdId, resolving useParams's route id", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ isPlatformAdmin: true }) },
      "GET /api/v1/admin/flags": { status: 200, body: { flags: [] } },
      "GET /api/v1/admin/households/h1": {
        status: 200,
        body: {
          household: { id: "h1", name: "Oentoro", familyName: "Oentoro", createdAt: "2026-08-15T02:11:09Z", primaryCurrency: "SGD" },
          members: [],
          pendingInvites: [],
          lockout: null,
        },
      },
    });

    renderApp("/admin/households/h1");

    expect(await screen.findByRole("heading", { name: "Oentoro" })).toBeInTheDocument();
  });

  it("mounts the database table list at /admin/database", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ isPlatformAdmin: true }) },
      "GET /api/v1/admin/flags": { status: 200, body: { flags: [] } },
      "GET /api/v1/admin/db/tables": { status: 200, body: { tables: [] } },
    });

    renderApp("/admin/database");

    expect(await screen.findByRole("heading", { name: "Database" })).toBeInTheDocument();
  });

  // The row viewer is the first route in this file to call BOTH useParams
  // and useSearch with the same two-pathless-routes-deep `from` id, and the
  // reason it needs mounting through the real routeTree is the one the
  // households list's own comment above gives: tsc cannot prove the string
  // resolves, TanStack looks it up in the live match array and throws if it
  // cannot find it, and AdminDatabasePage.test.tsx renders the component
  // directly, bypassing the route entirely. The stubbed URL carries
  // ?limit=50&offset=0 because validateSearch fills both in for a bare URL
  // -- so this also pins that a hand-typed /admin/database/sessions asks the
  // API a bounded question rather than an open one.
  it("mounts the row viewer at /admin/database/$table, resolving useParams's and useSearch's route ids", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ isPlatformAdmin: true }) },
      "GET /api/v1/admin/flags": { status: 200, body: { flags: [] } },
      "GET /api/v1/admin/db/tables/sessions?limit=50&offset=0": {
        status: 200,
        body: {
          table: "sessions",
          columns: [{ name: "id", dataType: "uuid", redacted: false }],
          rows: [["01H8ZK"]],
          total: 1,
          limit: 50,
          offset: 0,
        },
      },
    });

    renderApp("/admin/database/sessions");

    expect(await screen.findByRole("heading", { name: "sessions" })).toBeInTheDocument();
  });

  // A 404 from the rows query is a table name that does not exist -- an
  // operator's typo in a URL they typed by hand -- and it must leave the
  // operator surface exactly where it was.
  //
  // Mounted through the real tree because that is the only place both halves
  // are observable at once: AdminDatabasePage.test.tsx renders the component
  // in a one-route tree with no AdminShell, so it can show the copy but
  // cannot show that the chrome survived, and an assertion there about
  // AdminGate not appearing could never fail.
  //
  // The copy assertion is the one with teeth, and it carries both halves:
  // it fails if the 404 is filtered through isAdminLayerFailure (the page
  // then renders nothing under the heading), and it fails if the surface
  // closes, because AdminGate replaces AdminShell's children wholesale and
  // takes this copy with them. Both were checked by mutation. The nav
  // assertion cannot fail on its own -- a blank page still sits inside the
  // header -- so it is here to say which of the two happened, not to catch a
  // third thing.
  //
  // One thing this does NOT catch, checked rather than assumed: adding
  // NOT_FOUND to useCloseSurfaceOnReauth's list on its own leaves this green,
  // because the invalidated flags query refetches and answers cleanly, so the
  // gate never closes. Closing the surface from a read-path 404 needs that
  // refetch to fail too.
  it("keeps the operator surface open when a browsed table does not exist", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ isPlatformAdmin: true }) },
      "GET /api/v1/admin/flags": { status: 200, body: { flags: [] } },
      "GET /api/v1/admin/db/tables/sessionz?limit=50&offset=0": {
        status: 404,
        body: { error: { code: "NOT_FOUND", message: "That could not be found." } },
      },
    });

    renderApp("/admin/database/sessionz");

    expect(await screen.findByText(/no table called/i)).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Operator" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Hearth · Operator")).toBeInTheDocument();
  });

  // requirePlatformAdmin answers 404, not 403, to an authenticated non-admin
  // (middleware_admin.go's own doc comment: "to everyone else the whole
  // surface must look like a typo") -- AdminGate's fail-closed default is
  // what turns that into the identical screen a genuinely unrouted URL
  // gets, chrome included: "Hearth · Operator" must not be on screen
  // alongside it, or the surface would be answering "yes, but not for you"
  // rather than looking like nothing is there at all.
  it("shows the app's ordinary not-found page to a non-admin visiting /admin/flags", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ isPlatformAdmin: false }) },
      "GET /api/v1/admin/flags": {
        status: 404,
        body: { error: { code: "NOT_FOUND", message: "That endpoint does not exist." } },
      },
    });

    const { router } = renderApp("/admin/flags");

    expect(await screen.findByText("Page not found.")).toBeInTheDocument();
    expect(screen.queryByText("Hearth · Operator")).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/admin/flags");
  });
});

describe("/money/cashflow search", () => {
  it("keeps the yearly view and a four-digit year", () => {
    expect(cashflowSearch({ view: "yearly", year: "2025" })).toEqual({ view: "yearly", year: 2025 });
    expect(cashflowSearch({ view: "yearly", year: 2025 })).toEqual({ view: "yearly", year: 2025 });
  });

  it("drops a view that is not yearly and a year that is not a number", () => {
    expect(cashflowSearch({ view: "weird", year: "abc" })).toEqual({});
  });

  it("drops a year outside 2000 to 9999 or with a fraction", () => {
    expect(cashflowSearch({ year: "1999" })).toEqual({});
    expect(cashflowSearch({ year: 10000 })).toEqual({});
    expect(cashflowSearch({ year: 2025.5 })).toEqual({});
  });
});
