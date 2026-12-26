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
import { type ExoticComponent, Fragment, type ReactNode, StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setUnauthorizedHandler } from "../../api/client";
import { createAppQueryClient } from "../../api/queryClient";
import { createUnauthorizedHandler } from "../../api/unauthorizedRedirect";
import { routeTree } from "../../routes/router";
import { holdReplies, stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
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
    editable: true,
    uncategorisedCount: 0,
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
const NO_SESSION: RouteResponse = {
  status: 401,
  body: { error: { code: "UNAUTHENTICATED", message: "Sign in required." } },
};

// Signed in with the Money space, so the sidebar has links to leave by.
const ME = meRoute("Asia/Singapore")["GET /api/v1/auth/me"].body as Me;
const SIGNED_IN = ok({
  ...ME,
  spaces: [{ id: "s1", key: "money", name: "Money", visibility: "household", position: 1, isBuiltin: true }],
});

async function openBudget(
  path: string,
  routes: Record<string, RouteResponse | RouteResponse[]> = {},
  history: RouterHistory = createMemoryHistory({ initialEntries: [path] }),
  Mode: ExoticComponent<{ children?: ReactNode }> = Fragment,
) {
  const fetchMock = stubFetchRoutes({
    "GET /api/v1/auth/me": SIGNED_IN,
    "GET /api/v1/currencies": ok({ currencies: [{ code: "SGD", symbol: "S$", name: "Singapore dollar" }] }),
    "GET /api/v1/categories?includeArchived=true": ok({ categories: [] }),
    "GET /api/v1/budgets/2026-06": ok(monthOf("2026-06", 60000)),
    "GET /api/v1/budgets/2026-07": ok(JULY),
    "GET /api/v1/budgets/2026-08": ok(AUGUST),
    "GET /api/v1/budgets/2026-09": ok(monthOf("2026-09", 50000)),
    "GET /api/v1/budgets/2026-10": ok(monthOf("2026-10", 40000)),
    "GET /api/v1/budgets/2026-11": ok(monthOf("2026-11", 30000)),
    ...routes,
  });
  const router = createRouter({ routeTree, history });
  const queryClient = createAppQueryClient();
  // As the app does it, so a session that has ended is noticed here too.
  setUnauthorizedHandler(createUnauthorizedHandler(router, queryClient));
  render(
    <Mode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Mode>,
  );
  await screen.findByLabelText("Cap for Groceries");
  return {
    router,
    queryClient,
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
const pressTransactions = () => fireEvent.click(screen.getByRole("link", { name: "Transactions" }));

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
  setUnauthorizedHandler(null);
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

// The arrows are pressed again and again to get to a month, so they stay where
// they are, and keep the keyboard, while the month in between is not there yet.
describe("the month arrows while a month is not there", () => {
  const nextButton = () => screen.getByRole("button", { name: "Next month" });

  it("keep focus while the month loads, and go on from the month asked for", async () => {
    const { address } = await openBudget("/money/budget?month=2026-07");
    const release = holdReplies((_, url) => url.endsWith("/budgets/2026-08"));
    const pressed = nextButton();
    act(() => pressed.focus());
    fireEvent.click(pressed);
    await waitFor(() => expect(address()).toBe("/money/budget?month=2026-08"));
    expect(screen.queryByLabelText("Cap for Groceries")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous month" })).toBeInTheDocument();
    expect(pressed).toHaveFocus();

    fireEvent.click(pressed);
    await waitFor(() => expect(cap()).toHaveValue("500.00"));
    expect(address()).toBe("/money/budget?month=2026-09");
    expect(pressed).toHaveFocus();
    await act(async () => release());
    expect(cap()).toHaveValue("500.00");
  });

  it("keep focus when the month cannot be loaded, and still lead away from it", async () => {
    await openBudget("/money/budget?month=2026-07", {
      "GET /api/v1/budgets/2026-08": { status: 500, body: { error: { code: "INTERNAL", message: "Something broke." } } },
    });
    const pressed = nextButton();
    act(() => pressed.focus());
    fireEvent.click(pressed);
    expect(await screen.findByTestId("budget-load-error")).toBeInTheDocument();
    expect(pressed).toHaveFocus();
    fireEvent.click(pressed);
    await waitFor(() => expect(cap()).toHaveValue("500.00"));
  });

  // A month picked in History puts the keyboard back on that button.
  it("have History and Templates beside them, which wait for the month", async () => {
    await openBudget("/money/budget?month=2026-07");
    const release = holdReplies((_, url) => url.endsWith("/budgets/2026-08"));
    const history = screen.getByRole("button", { name: "History" });
    fireEvent.click(nextButton());
    await waitFor(() => expect(screen.queryByLabelText("Cap for Groceries")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "History" })).toBe(history);
    for (const button of [history, screen.getByRole("button", { name: "Templates" })]) {
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);
    }
    await act(async () => release());
    await waitFor(() => expect(cap()).toHaveValue("700.00"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(history).not.toHaveAttribute("aria-disabled", "true");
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

  // Moving the cursor out of a field saves it, half typed or not.
  it("leaves someone in the field they went on to while the refused save was out", async () => {
    await openBudget("/money/budget?month=2026-07", { [PATCH_JULY]: REFUSED });
    const release = holdReplies((method) => method === "PATCH");
    await typeCap("900");
    nextMonth();
    const income = screen.getByLabelText("Expected income");
    act(() => income.focus());
    fireEvent.change(income, { target: { value: "4" } });
    await act(async () => release());
    await waitFor(() => expect(cap()).toHaveAccessibleDescription("The server said no."));
    expect(income).toHaveFocus();
    expect(income).toHaveValue("4");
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

  it("goes to the exact place the link pointed to", async () => {
    const { address } = await openBudget("/money/budget", {
      "GET /api/v1/auth/me": ok({ ...ME, passwordResetUntil: "2026-07-15T12:10:00Z" }),
    });
    await typeCap("abc");
    fireEvent.click(screen.getByRole("link", { name: "Set a new password" }));
    const dialog = await askedToLeave("Your cap for Groceries isn't saved.");
    fireEvent.click(dialog.getByRole("button", { name: "Leave without saving" }));
    await waitFor(() => expect(address()).toBe("/settings#change-password"));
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

// There is no one left to save an amount for, and the page that would ask about
// it is already gone. Holding the move would leave the person on a dead page.
describe("a session that ends with a number typed", () => {
  // A refresh of the page must be free to go too.
  async function seesSignIn(address: () => string) {
    expect(await screen.findByText("Welcome back.")).toBeInTheDocument();
    expect(address()).toBe("/sign-in");
    expect(leaveQuestion()).not.toBeInTheDocument();
    const refresh = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(refresh);
    expect(refresh.defaultPrevented).toBe(false);
  }

  it("goes to the sign-in page on Sign out, and asks nothing", async () => {
    const { address } = await openBudget("/money/budget", {
      "GET /api/v1/auth/me": [SIGNED_IN, NO_SESSION],
      "POST /api/v1/auth/sign-out": { status: 204, body: null },
    });
    await typeCap("abc");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await seesSignIn(address);
  });

  it("goes there when another request finds the session has expired", async () => {
    const { address } = await openBudget("/money/budget", {
      "GET /api/v1/auth/me": [SIGNED_IN, NO_SESSION],
      "GET /api/v1/budgets/history?months=6": NO_SESSION,
    });
    await typeCap("abc");
    fireEvent.click(screen.getByTestId("budget-history-button"));
    await seesSignIn(address);
  });

  // The save that finds it out must not be sent again by the move it causes.
  it("goes there when the save itself finds it has expired", async () => {
    const { address, writes } = await openBudget("/money/budget", {
      "GET /api/v1/auth/me": [SIGNED_IN, NO_SESSION],
      [PATCH_JULY]: NO_SESSION,
    });
    await typeCap("900");
    await seesSignIn(address);
    expect(writes()).toHaveLength(1);
  });

  it("goes there when only the account check finds it has expired", async () => {
    const { address, queryClient } = await openBudget("/money/budget", {
      "GET /api/v1/auth/me": [SIGNED_IN, NO_SESSION],
    });
    setUnauthorizedHandler(null);
    await typeCap("abc");
    act(() => void queryClient.invalidateQueries({ queryKey: ["me"] }));
    await seesSignIn(address);
  });

  it("goes to the Overview when the person has lost the Money space", async () => {
    const { address, queryClient } = await openBudget("/money/budget", {
      "GET /api/v1/auth/me": [SIGNED_IN, ok({ ...ME, capabilities: [] })],
    });
    await typeCap("abc");
    act(() => void queryClient.invalidateQueries({ queryKey: ["me"] }));
    expect(await screen.findByRole("heading", { name: "Overview" })).toBeInTheDocument();
    expect(address()).toBe("/");
  });
});

describe("the browser's own controls", () => {
  let history: RouterHistory;
  // Every address Back and Forward have put in the address bar, in order. A
  // move that is held shows up twice: where it went, and where it was undone to.
  let landedOn: string[];
  const noteLanding = () => landedOn.push(window.location.search);
  beforeEach(() => {
    window.history.replaceState(null, "", "/money/budget?month=2026-07");
    history = createBrowserHistory();
    landedOn = [];
    window.addEventListener("popstate", noteLanding);
  });
  afterEach(() => {
    window.removeEventListener("popstate", noteLanding);
    vi.restoreAllMocks();
    // Takes its listeners off the window, or the next test would have two.
    history.destroy();
    window.history.replaceState(null, "", "/");
  });
  const openInBrowser = (routes: Record<string, RouteResponse | RouteResponse[]> = {}) =>
    openBudget("/money/budget?month=2026-07", routes, history);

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

  // StrictMode is how the app runs in development. It takes every effect down
  // and puts it up again, which must not leave the guard thinking the page has
  // gone.
  it.each([
    ["", Fragment],
    [" in StrictMode", StrictMode],
  ])("Back stays on the month while its number is bad, and works once it is not%s", async (_, Mode) => {
    await openBudget("/money/budget?month=2026-07", {}, history, Mode);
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

  const pressBack = () => act(() => window.history.back());
  const pressForward = () => act(() => window.history.forward());
  async function goTo(month: string, press: () => void) {
    press();
    await waitFor(() => expect(window.location.search).toBe(`?month=${month}`));
    await waitFor(() => expect(history.location.search).toBe(`?month=${month}`));
    await screen.findByLabelText("Cap for Groceries");
  }
  // Lands on September, with July and August behind it and `monthsAhead` more
  // to go Forward to.
  async function openInTheMiddle(monthsAhead: number, routes?: Record<string, RouteResponse | RouteResponse[]>) {
    const page = await openInBrowser(routes);
    await goTo("2026-08", nextMonth);
    await goTo("2026-09", nextMonth);
    const ahead = ["2026-10", "2026-11"].slice(0, monthsAhead);
    for (const month of ahead) await goTo(month, nextMonth);
    for (const month of ["2026-10", "2026-09"].slice(2 - monthsAhead)) await goTo(month, pressBack);
    landedOn = [];
    return page;
  }
  const landings = (count: number) => waitFor(() => expect(landedOn).toHaveLength(count));

  it.each([1, 2])("Forward stays too, with %i months ahead, and the address with it", async (monthsAhead) => {
    await openInTheMiddle(monthsAhead);
    await typeCap("abc");
    pressForward();
    await waitFor(() => expect(landedOn).toEqual(["?month=2026-10", "?month=2026-09"]));
    expect(cap()).toHaveValue("abc");

    fireEvent.keyDown(cap(), { key: "Escape" });
    await goTo("2026-08", pressBack);
    expect(cap()).toHaveValue("700.00");
  });

  it("stays put when Back is pressed twice before a save is refused", async () => {
    await openInTheMiddle(1);
    const answer = holdPatch();
    await typeCap("900");
    pressBack();
    await landings(1);
    pressBack();
    await landings(2);
    await answer(REFUSED);

    await landings(3);
    expect(landedOn).toEqual(["?month=2026-08", "?month=2026-07", "?month=2026-09"]);
    expect(cap()).toHaveValue("900");
    fireEvent.keyDown(cap(), { key: "Escape" });
    await goTo("2026-08", pressBack);
  });

  // Each press waits for what was unsaved when it was made, so the first can be
  // told to stay while the second is still waiting.
  it("stays put when the two presses of Back wait for different saves", async () => {
    await openInTheMiddle(2);
    let refuseCap!: () => void;
    let refuseIncome!: () => void;
    const others = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (init?.method !== "PATCH") return others(input, init);
      const isIncome = String(init.body).includes("expectedIncomeMinor");
      await new Promise<void>((resolve) => (isIncome ? (refuseIncome = resolve) : (refuseCap = resolve)));
      return new Response(JSON.stringify(REFUSED.body), { status: REFUSED.status });
    });
    await typeCap("900");
    pressBack();
    await landings(1);
    const income = screen.getByLabelText("Expected income");
    act(() => income.focus());
    fireEvent.change(income, { target: { value: "50" } });
    await act(async () => income.blur());
    pressBack();
    await landings(2);

    await act(async () => refuseCap());
    await waitFor(() => expect(cap()).toHaveAccessibleDescription("The server said no."));
    await waitFor(() => expect(refuseIncome).toBeDefined());
    await act(async () => refuseIncome());
    await waitFor(() => expect(income).toHaveAccessibleDescription(/The server said no\./));
    await landings(3);
    // Long enough for a second undo to show, if there were one.
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 100))));
    expect(landedOn).toEqual(["?month=2026-08", "?month=2026-07", "?month=2026-09"]);
  });

  it("goes back both months when the save is good", async () => {
    await openInTheMiddle(1);
    const answer = holdPatch();
    await typeCap("900");
    pressBack();
    await landings(1);
    pressBack();
    await landings(2);
    await answer(ok(monthOf("2026-09", 90000)));

    await waitFor(() => expect(cap()).toHaveValue("800.00"));
    expect(landedOn).toEqual(["?month=2026-08", "?month=2026-07"]);
    await goTo("2026-08", nextMonth);
  });

  it.each([
    ["is refused", REFUSED, "900"],
    ["is good", ok(monthOf("2026-09", 90000)), "900.00"],
  ])("does not reload when Forward takes Back back before a save that %s", async (_, reply, shown) => {
    await openInTheMiddle(1);
    const go = vi.spyOn(window.history, "go");
    const answer = holdPatch();
    await typeCap("900");
    pressBack();
    await landings(1);
    pressForward();
    await landings(2);
    await answer(reply);

    await waitFor(() => expect(cap()).toHaveValue(shown));
    // The router undoes a held move with go(), and go(0) is a reload.
    expect(go).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?month=2026-09");
    fireEvent.keyDown(cap(), { key: "Escape" });
    await goTo("2026-08", pressBack);
  });

  // What the address bar, the router and the page each say, once everything
  // that was going to move has moved.
  async function everywhere() {
    for (let i = 0; i < 3; i++) await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 40))));
    return {
      bar: window.location.pathname + window.location.search,
      router: history.location.pathname + history.location.search,
      // Only the Budget page names a month like this.
      page: screen.queryByText(/^\w+ 2026$/)?.textContent ?? "another page",
    };
  }
  const on = (address: string, page: string) => ({ bar: address, router: address, page });
  const MONTHS = {
    "2026-07": on("/money/budget?month=2026-07", "July 2026"),
    "2026-08": on("/money/budget?month=2026-08", "August 2026"),
    "2026-09": on("/money/budget?month=2026-09", "September 2026"),
    "2026-10": on("/money/budget?month=2026-10", "October 2026"),
  };
  const TRANSACTIONS = on("/money/transactions", "another page");
  const BUDGET = on("/money/budget", "July 2026");
  const answerQuestion = (name: string) =>
    fireEvent.click(within(leaveQuestion()!).getByRole("button", { name }));

  // The sign-in page has taken over the address by the time the save is
  // answered. Undoing the Back then would put a Budget address on it, or leave
  // the router ignoring the next Back.
  describe("a Back waiting for a save when the session ends", () => {
    const SIGN_IN = on("/sign-in", "another page");
    async function backWhileSaving() {
      await openInTheMiddle(1, {
        "GET /api/v1/auth/me": [SIGNED_IN, NO_SESSION],
        "POST /api/v1/auth/sign-out": { status: 204, body: null },
      });
      const answer = holdPatch();
      await typeCap("900");
      pressBack();
      await landings(1);
      return answer;
    }
    async function staysOnSignIn() {
      expect(await everywhere()).toEqual(SIGN_IN);
      expect(screen.getByText("Welcome back.")).toBeInTheDocument();
      // Back to a month finds no session either, and is sent here again.
      pressBack();
      expect(await everywhere()).toEqual(SIGN_IN);
    }

    it("is left alone when the save itself finds it has ended", async () => {
      const answer = await backWhileSaving();
      await answer(NO_SESSION);
      await staysOnSignIn();
    });

    it("is left alone when Sign out is pressed before the save is answered", async () => {
      const answer = await backWhileSaving();
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
      expect(await screen.findByText("Welcome back.")).toBeInTheDocument();
      await answer(NO_SESSION);
      await staysOnSignIn();
    });

    // The link waits for the Back to be undone, which never happens now. The
    // next Back must not be taken for it, and open a page of the old session.
    it("takes a link pressed after it along", async () => {
      const answer = await backWhileSaving();
      pressTransactions();
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
      expect(await screen.findByText("Welcome back.")).toBeInTheDocument();
      await answer(ok(monthOf("2026-09", 90000)));
      expect(await everywhere()).toEqual(SIGN_IN);
      const opened = vi.spyOn(window.history, "pushState");
      await staysOnSignIn();
      expect(opened.mock.calls.map(([, , url]) => String(url))).not.toContain("/money/transactions");
    });
  });

  describe("with the question about leaving open", () => {
    // On Budget, with Transactions behind it and perhaps a month ahead.
    async function backToTransactions(isMonthAhead: boolean, typed: string) {
      await openInBrowser();
      pressTransactions();
      expect(await everywhere()).toEqual(TRANSACTIONS);
      fireEvent.click(screen.getByRole("link", { name: "Budget" }));
      expect(await everywhere()).toEqual(BUDGET);
      if (isMonthAhead) {
        nextMonth();
        expect(await everywhere()).toEqual(MONTHS["2026-08"]);
        pressBack();
        expect(await everywhere()).toEqual(BUDGET);
      }
      await typeCap(typed);
      pressBack();
      expect(await everywhere()).toEqual(BUDGET);
      expect(leaveQuestion()).toBeInTheDocument();
    }

    // Forward to a month closes the question, because it is no longer about
    // where the person is going. With nothing ahead it does nothing.
    it.each([
      ["a month ahead", true],
      ["nothing ahead", false],
    ])("Forward with %s and then Stay keeps to the month", async (_, isMonthAhead) => {
      await backToTransactions(isMonthAhead, "abc");
      pressForward();
      expect(await everywhere()).toEqual(BUDGET);
      expect(leaveQuestion() === null).toBe(isMonthAhead);
      if (isMonthAhead) {
        expect(cap()).toHaveFocus();
        pressBack();
        expect(await everywhere()).toEqual(BUDGET);
      }
      answerQuestion("Stay");
      expect(await everywhere()).toEqual(BUDGET);
      expect(cap()).toHaveFocus();
      expect(cap()).toHaveValue("abc");

      fireEvent.keyDown(cap(), { key: "Escape" });
      pressBack();
      expect(await everywhere()).toEqual(TRANSACTIONS);
    });

    it.each([
      ["a month ahead", true],
      ["nothing ahead", false],
    ])("Forward with %s and then Leave goes where the person was going", async (_, isMonthAhead) => {
      await backToTransactions(isMonthAhead, "abc");
      pressForward();
      expect(await everywhere()).toEqual(BUDGET);
      if (isMonthAhead) {
        pressBack();
        expect(await everywhere()).toEqual(BUDGET);
      }
      answerQuestion("Leave without saving");
      expect(await everywhere()).toEqual(TRANSACTIONS);
      expect(leaveQuestion()).not.toBeInTheDocument();
      pressBack();
      expect(await everywhere()).toEqual(BUDGET);
      expect(cap()).toHaveValue("800.00");
    });

    // The number is sent again, and until that is answered nobody knows whether
    // there is anything to ask.
    it("closes at once when another move is waiting for a save", async () => {
      await openInBrowser();
      await goTo("2026-08", nextMonth);
      await goTo("2026-07", pressBack);
      const answer = holdPatch();
      await typeCap("900");
      pressTransactions();
      await answer(REFUSED);
      await waitFor(() => expect(leaveQuestion()).toBeInTheDocument());

      const answerAgain = holdPatch();
      pressForward();
      await waitFor(() => expect(leaveQuestion()).not.toBeInTheDocument());
      await answerAgain(REFUSED);
      expect(await everywhere()).toEqual(MONTHS["2026-07"]);
      expect(leaveQuestion()).not.toBeInTheDocument();
      expect(cap()).toHaveValue("900");
    });
  });

  // Every pair is pressed on September, with August behind and October ahead,
  // while 900 is on its way to the server. The newest press decides.
  describe("two presses while a save is out", () => {
    const PRESSES = { Back: pressBack, "Next month": nextMonth, Transactions: pressTransactions };
    type Press = keyof typeof PRESSES;
    async function pressBoth(first: Press, second: Press, reply: RouteResponse) {
      const { writes } = await openInTheMiddle(1);
      const answer = holdPatch();
      await typeCap("900");
      PRESSES[first]();
      await everywhere();
      PRESSES[second]();
      await everywhere();
      expect(cap()).toHaveValue("900");
      await answer(reply);
      const landed = await everywhere();
      expect(writes()).toEqual([
        { url: "PATCH /api/v1/budgets/2026-09", body: { caps: [{ categoryId: "cat-1", capMinor: 90000 }] } },
      ]);
      return landed;
    }

    it.each<[Press, Press, boolean]>([
      ["Back", "Transactions", true],
      ["Back", "Next month", false],
      ["Transactions", "Back", false],
      ["Next month", "Back", false],
    ])("%s, then %s, stays when the save is refused", async (first, second, isAsked) => {
      expect(await pressBoth(first, second, REFUSED)).toEqual(MONTHS["2026-09"]);
      expect(leaveQuestion() !== null).toBe(isAsked);
      if (isAsked) answerQuestion("Stay");
      expect(await everywhere()).toEqual(MONTHS["2026-09"]);
      expect(cap()).toHaveValue("900");
      expect(cap()).toHaveFocus();

      fireEvent.keyDown(cap(), { key: "Escape" });
      pressBack();
      expect(await everywhere()).toEqual(MONTHS["2026-08"]);
    });

    it("Back, then Transactions, leaves from the month when told to", async () => {
      await pressBoth("Back", "Transactions", REFUSED);
      answerQuestion("Leave without saving");
      expect(await everywhere()).toEqual(TRANSACTIONS);
      pressBack();
      expect(await everywhere()).toEqual(MONTHS["2026-09"]);
    });

    it.each<[Press, Press, ReturnType<typeof on>, ReturnType<typeof on>]>([
      ["Back", "Transactions", TRANSACTIONS, MONTHS["2026-09"]],
      ["Back", "Next month", MONTHS["2026-10"], MONTHS["2026-09"]],
      ["Transactions", "Back", MONTHS["2026-08"], MONTHS["2026-07"]],
      ["Next month", "Back", MONTHS["2026-08"], MONTHS["2026-07"]],
    ])("%s, then %s, goes where the second one says when the save is good", async (first, second, lands, before) => {
      expect(await pressBoth(first, second, ok(monthOf("2026-09", 90000)))).toEqual(lands);
      pressBack();
      expect(await everywhere()).toEqual(before);
    });
  });
});
