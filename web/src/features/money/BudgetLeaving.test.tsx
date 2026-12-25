// Moving between months, and leaving the page, with a number half typed. It
// mounts the app's real routes, because the address is what decides the month
// and the router is what holds a move back.
//
// A memory history never asks the page before Back, and never hears a refresh,
// so a test of either would pass with no guard at all. Those two run on a
// browser history over jsdom's window.
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createMemoryHistory,
  createRouter,
  RouterProvider,
  type RouterHistory,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppQueryClient } from "../../api/queryClient";
import { routeTree } from "../../routes/router";
import { stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import { meRoute } from "../../test/meFixture";
import type { Me } from "../auth/schemas";
import type { BudgetMonthResponse } from "./budgetSchemas";

function monthOf(month: string, capMinor: number, incomeMinor: number | null = null): BudgetMonthResponse {
  return {
    currency: "SGD",
    month,
    budget: { expectedIncomeMinor: incomeMinor, lines: [{ categoryId: "cat-1", capMinor }] },
    categories: [
      { categoryId: "cat-1", name: "Groceries", archived: false, capMinor, hasCap: true, spentMinor: 0, over: false },
    ],
    budgetedMinor: capMinor,
    spentMinor: 0,
    remainingMinor: capMinor,
    percentUsed: 0,
    percentOk: true,
    daysLeft: 10,
    dailyPaceMinor: 0,
    dailyPaceOk: false,
    byPerson: [],
    excludedNoRate: 0,
    overCount: 0,
    copyableMonth: null,
    uncategorisedSpentMinor: 0,
    rolledOverAt: null,
    rolloverGoalId: null,
    rolloverAmountMinor: null,
  };
}

const JULY = monthOf("2026-07", 80000);
const AUGUST = monthOf("2026-08", 70000);
const PATCH_JULY = "PATCH /api/v1/budgets/2026-07";
const ok = (body: unknown): RouteResponse => ({ status: 200, body });
const REFUSED: RouteResponse = { status: 422, body: { error: { code: "INVALID", message: "The server said no." } } };

// Signed in with the Money space, so the sidebar has links to leave by.
const SIGNED_IN = ok({
  ...(meRoute("Asia/Singapore")["GET /api/v1/auth/me"].body as Me),
  spaces: [{ id: "s1", key: "money", name: "Money", visibility: "household", position: 1, isBuiltin: true }],
});

async function openBudget(
  path: string,
  routes: Record<string, RouteResponse | RouteResponse[]> = {},
  history: RouterHistory = createMemoryHistory({ initialEntries: [path] }),
) {
  const fetchMock = stubFetchRoutes({
    "GET /api/v1/auth/me": SIGNED_IN,
    "GET /api/v1/currencies": ok({ currencies: [{ code: "SGD", symbol: "S$", name: "Singapore dollar" }] }),
    "GET /api/v1/categories?includeArchived=true": ok({ categories: [] }),
    "GET /api/v1/budgets/2026-06": ok(monthOf("2026-06", 60000)),
    "GET /api/v1/budgets/2026-07": ok(JULY),
    "GET /api/v1/budgets/2026-08": ok(AUGUST),
    ...routes,
  });
  const router = createRouter({ routeTree, history });
  render(
    <QueryClientProvider client={createAppQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByLabelText("Cap for Groceries");
  return {
    router,
    address: () => router.state.location.href,
    writes: () =>
      fetchMock.mock.calls
        .filter(([, init]) => (init?.method ?? "GET") !== "GET")
        .map(([url, init]) => ({ url: `${init?.method} ${String(url)}`, body: JSON.parse(String(init?.body)) as unknown })),
  };
}

// Answers the PATCH of July only when the test says so.
function holdPatch() {
  let answer!: (response: RouteResponse) => void;
  const held = new Promise<RouteResponse>((resolve) => (answer = resolve));
  const others = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    if (init?.method !== "PATCH") return others(input, init);
    const { status, body } = await held;
    return new Response(JSON.stringify(body), { status });
  });
  return (response: RouteResponse) => act(async () => answer(response));
}

const cap = () => screen.getByLabelText<HTMLInputElement>("Cap for Groceries");
const nextMonth = () => fireEvent.click(screen.getByRole("button", { name: "Next month" }));
const leaveQuestion = () => screen.queryByRole("dialog", { name: "Leave this page?" });

// Leaves the field as a press on anything else would.
async function typeCap(text: string) {
  act(() => cap().focus());
  fireEvent.change(cap(), { target: { value: text } });
  await act(async () => cap().blur());
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-07-15T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the month in the address", () => {
  it.each(["/money/budget?month=2026-06", "/money/budget", "/money/budget?month=2026-08"])(
    "only reads, whichever month %s opens",
    async (path) => {
      const { writes } = await openBudget(path);
      expect(writes()).toEqual([]);
    },
  );

  it("changes with ‹ and ›, and Back returns to the month before", async () => {
    const { router, address } = await openBudget("/money/budget");
    nextMonth();
    await waitFor(() => expect(cap()).toHaveValue("700.00"));
    expect(address()).toBe("/money/budget?month=2026-08");
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    await waitFor(() => expect(cap()).toHaveValue("800.00"));
    expect(address()).toBe("/money/budget?month=2026-07");
    act(() => router.history.back());
    await waitFor(() => expect(cap()).toHaveValue("700.00"));
    act(() => router.history.back());
    await waitFor(() => expect(cap()).toHaveValue("800.00"));
    expect(address()).toBe("/money/budget");
  });

  it("changes when a month is picked in History", async () => {
    const { address } = await openBudget("/money/budget", {
      "GET /api/v1/budgets/history?months=6": ok({
        months: [{ month: "2026-06", budgetedMinor: 60000, spentMinor: 0, closed: true }],
      }),
    });
    fireEvent.click(screen.getByTestId("budget-history-button"));
    fireEvent.click(await screen.findByTestId("budget-history-row"));
    await waitFor(() => expect(cap()).toHaveValue("600.00"));
    expect(address()).toBe("/money/budget?month=2026-06");
  });
});

describe("changing the month with a number typed", () => {
  it("saves it to the month it was typed in, and only then moves", async () => {
    const { address, writes } = await openBudget("/money/budget?month=2026-07");
    const answer = holdPatch();
    await typeCap("900");
    nextMonth();
    await act(async () => {});
    expect(address()).toBe("/money/budget?month=2026-07");

    await answer(ok(monthOf("2026-07", 90000)));
    await waitFor(() => expect(cap()).toHaveValue("700.00"));
    expect(address()).toBe("/money/budget?month=2026-08");
    expect(writes()).toEqual([
      { url: PATCH_JULY, body: { caps: [{ categoryId: "cat-1", capMinor: 90000 }] } },
    ]);
  });

  it("stays, and goes to the field, when the number is not one", async () => {
    const { address, writes } = await openBudget("/money/budget?month=2026-07");
    await typeCap("abc");
    nextMonth();
    await waitFor(() => expect(cap()).toHaveFocus());
    expect(address()).toBe("/money/budget?month=2026-07");
    expect(cap()).toHaveValue("abc");
    expect(cap()).toHaveAccessibleDescription(
      'Enter a cap for "Groceries" as a number, or leave it blank for no cap.',
    );
    expect(leaveQuestion()).not.toBeInTheDocument();
    expect(writes()).toEqual([]);

    // Held back once, not for ever.
    fireEvent.keyDown(cap(), { key: "Escape" });
    nextMonth();
    await waitFor(() => expect(cap()).toHaveValue("700.00"));
  });

  it("stays, with the server's reason, when the save is refused", async () => {
    const { address } = await openBudget("/money/budget?month=2026-07", { [PATCH_JULY]: REFUSED });
    await typeCap("900");
    nextMonth();
    await waitFor(() => expect(cap()).toHaveFocus());
    expect(address()).toBe("/money/budget?month=2026-07");
    expect(cap()).toHaveValue("900");
    expect(cap()).toHaveAccessibleDescription("The server said no.");
    expect(leaveQuestion()).not.toBeInTheDocument();
  });

  // "800.0" is the saved amount, so there is nothing to save and nothing to
  // stop for. August comes from the cache, with no Loading between to clear
  // the field.
  it("starts another month's fields afresh", async () => {
    await openBudget("/money/budget?month=2026-07");
    nextMonth();
    await waitFor(() => expect(cap()).toHaveValue("700.00"));
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    await waitFor(() => expect(cap()).toHaveValue("800.00"));
    fireEvent.change(cap(), { target: { value: "800.0" } });
    nextMonth();
    await waitFor(() => expect(cap()).toHaveValue("700.00"));
  });
});

describe("leaving the page with a number typed", () => {
  const pressTransactions = () => fireEvent.click(screen.getByRole("link", { name: "Transactions" }));

  async function askedToLeave(label: string) {
    const dialog = await screen.findByRole("dialog", { name: "Leave this page?" });
    expect(dialog).toHaveTextContent(label);
    return within(dialog);
  }

  it("asks first when it is not a number, and Stay goes back to it", async () => {
    const { address } = await openBudget("/money/budget");
    await typeCap("abc");
    pressTransactions();
    const dialog = await askedToLeave("Your cap for Groceries isn't saved.");
    expect(address()).toBe("/money/budget");

    fireEvent.click(dialog.getByRole("button", { name: "Stay" }));
    await waitFor(() => expect(leaveQuestion()).not.toBeInTheDocument());
    expect(address()).toBe("/money/budget");
    expect(cap()).toHaveValue("abc");
    expect(cap()).toHaveFocus();
  });

  // On a phone the sidebar is a drawer over the page. Left open, it would cover
  // the number the person has just chosen to go back to.
  it("closes the phone's navigation drawer, so Stay lands on the page", async () => {
    await openBudget("/money/budget");
    await typeCap("abc");
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.getByTestId("nav-drawer-backdrop")).toBeInTheDocument();
    pressTransactions();
    const dialog = await askedToLeave("Your cap for Groceries isn't saved.");
    fireEvent.click(dialog.getByRole("button", { name: "Stay" }));
    await waitFor(() => expect(cap()).toHaveFocus());
    expect(screen.queryByTestId("nav-drawer-backdrop")).not.toBeInTheDocument();
  });

  it("goes when told to leave without saving", async () => {
    const { address, writes } = await openBudget("/money/budget");
    await typeCap("abc");
    pressTransactions();
    const dialog = await askedToLeave("Your cap for Groceries isn't saved.");
    fireEvent.click(dialog.getByRole("button", { name: "Leave without saving" }));
    await waitFor(() => expect(address()).toBe("/money/transactions"));
    expect(leaveQuestion()).not.toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it("names the income in the same words", async () => {
    await openBudget("/money/budget");
    fireEvent.change(screen.getByLabelText("Expected income"), { target: { value: "abc" } });
    pressTransactions();
    await askedToLeave("Your expected income isn't saved.");
  });

  it("saves a good number and goes without asking", async () => {
    const { address, writes } = await openBudget("/money/budget", { [PATCH_JULY]: ok(monthOf("2026-07", 90000)) });
    fireEvent.change(cap(), { target: { value: "900" } });
    pressTransactions();
    await waitFor(() => expect(address()).toBe("/money/transactions"));
    expect(writes()).toHaveLength(1);
  });

  it("goes at once when nothing is unsaved", async () => {
    const { address } = await openBudget("/money/budget");
    pressTransactions();
    await waitFor(() => expect(address()).toBe("/money/transactions"));
  });
});

describe("the browser's own controls", () => {
  let history: RouterHistory;
  beforeEach(() => {
    window.history.replaceState(null, "", "/money/budget?month=2026-07");
    history = createBrowserHistory();
  });
  afterEach(() => {
    // Takes its listeners off the window, or the next test would have two.
    history.destroy();
    window.history.replaceState(null, "", "/");
  });
  const openInBrowser = () => openBudget("/money/budget?month=2026-07", {}, history);

  it.each([
    ["warns", "abc", true],
    ["warns", "900", true],
    ["says nothing", "800", false],
  ])("a refresh %s with %s typed over 800.00", async (_, typed, isWarned) => {
    await openInBrowser();
    fireEvent.change(cap(), { target: { value: typed } });
    const refresh = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(refresh);
    expect(refresh.defaultPrevented).toBe(isWarned);
  });

  it("Back stays on the month while its number is bad, and works once it is not", async () => {
    await openInBrowser();
    nextMonth();
    await waitFor(() => expect(cap()).toHaveValue("700.00"));
    await typeCap("abc");
    act(() => window.history.back());
    await waitFor(() => expect(cap()).toHaveFocus());
    await waitFor(() => expect(window.location.search).toBe("?month=2026-08"));
    expect(cap()).toHaveValue("abc");
    expect(leaveQuestion()).not.toBeInTheDocument();

    fireEvent.keyDown(cap(), { key: "Escape" });
    act(() => window.history.back());
    await waitFor(() => expect(cap()).toHaveValue("800.00"));
    expect(window.location.search).toBe("?month=2026-07");
  });
});
