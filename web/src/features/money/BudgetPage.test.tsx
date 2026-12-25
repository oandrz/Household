// Follows FinancesPage.test.tsx/TransactionsPage.test.tsx's stub-and-provider
// setup: renderWithRouter plus stubFetchRoutes for every request.
//
// The month is the route's to choose, so renderPage plays the route's part and
// holds it in state. Moving between months through the address, and leaving
// the page, are in BudgetLeaving.test.tsx. The list of categories is in
// BudgetSheet.test.tsx.
import { useState } from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "../../test/renderWithRouter";
import { holdReplies, stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import { BudgetPage } from "./BudgetPage";
import type { BudgetPreset } from "./budgetPresetSchemas";
import type { BudgetMonthResponse } from "./budgetSchemas";

const CURRENCIES = {
  status: 200,
  body: { currencies: [{ code: "SGD", symbol: "S$", name: "Singapore dollar" }] },
};

// The household's whole category list, archived ones included. Empty by
// default: the month's own answer already names every expense category.
const ROSTER_URL = "/api/v1/categories?includeArchived=true";
const NO_CATEGORIES = { status: 200, body: { categories: [] } };

const NO_SAVED_BUDGETS = { status: 200, body: { presets: [] } };

// The design's own set-state numbers (Household Dashboard.dc.html's Budget
// screen), scaled into minor units: S$5,200 budgeted, S$3,420 spent, S$1,780
// remaining, S$137/day, Christine S$1,610, Andreas S$1,240. Dining out is
// the one over-cap category (465 spent against a 450 cap in the design).
function budgetFixture(overrides: Partial<BudgetMonthResponse> = {}): BudgetMonthResponse {
  return {
    currency: "SGD",
    month: "2026-07",
    budget: { expectedIncomeMinor: 500000, lines: [] },
    categories: [
      {
        categoryId: "cat-1",
        name: "Groceries",
        archived: false,
        capMinor: 80000,
        hasCap: true,
        spentMinor: 64000,
        over: false,
      },
      {
        categoryId: "cat-2",
        name: "Dining out",
        archived: false,
        capMinor: 45000,
        hasCap: true,
        spentMinor: 46500,
        over: true,
      },
      {
        categoryId: "cat-3",
        name: "Old hobby",
        archived: true,
        capMinor: 10000,
        hasCap: true,
        spentMinor: 5000,
        over: false,
      },
    ],
    budgetedMinor: 520000,
    spentMinor: 342000,
    remainingMinor: 178000,
    percentUsed: 66,
    percentOk: true,
    daysLeft: 13,
    dailyPaceMinor: 13700,
    dailyPaceOk: true,
    byPerson: [
      { membershipId: "m1", name: "Christine", spentMinor: 161000 },
      { membershipId: "m2", name: "Andreas", spentMinor: 124000 },
    ],
    excludedNoRate: 0,
    overCount: 1,
    copyableMonth: null,
    editable: true,
    uncategorisedCount: 0,
    uncategorisedSpentMinor: 0,
    rolledOverAt: null,
    rolloverGoalId: null,
    rolloverAmountMinor: null,
    ...overrides,
  };
}

// BudgetRolloverCard.tsx mounts (and fetches /goals) whenever the viewed
// month is closed with a positive remainingMinor or a stamp -- which every
// daysLeft: 0 fixture in this file now is, since budgetFixture()'s own
// default remainingMinor stays positive unless a test overrides it. Empty
// by default so tests that don't care about the card's own content never
// have to think about it; Task 15's own rollover describe block overrides
// this via extraRoutes with a real goal to pick.
const GOALS_EMPTY = {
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
};

function renderPage(
  response: BudgetMonthResponse,
  extraRoutes: Record<string, RouteResponse | RouteResponse[]> = {},
) {
  // Returns `fetchMock` alongside renderWithRouter's own result -- additive,
  // every existing call site here ignores the return value entirely, and
  // Task 15's own tests need it to assert *which* requests fired (and did
  // not fire) rather than only what finally rendered.
  const fetchMock = stubFetchRoutes({
    "GET /api/v1/currencies": CURRENCIES,
    [`GET ${ROSTER_URL}`]: NO_CATEGORIES,
    "GET /api/v1/budgets/2026-07": { status: 200, body: response },
    // What is usually spent is in BudgetSuggestedCaps.test.tsx.
    "GET /api/v1/budgets/2026-07/suggestions": { status: 200, body: { suggestions: [] } },
    "GET /api/v1/goals": GOALS_EMPTY,
    "GET /api/v1/budget-presets": NO_SAVED_BUDGETS,
    ...extraRoutes,
  });
  return { fetchMock, ...renderWithRouter(<PageAtMonth />) };
}

function PageAtMonth() {
  const [month, setMonth] = useState("2026-07");
  return <BudgetPage month={month} onMonthChange={setMonth} />;
}

beforeEach(() => {
  // Only `Date` is faked (`toFake: ["Date"]`) -- setTimeout/setInterval stay
  // real, so `waitFor`/`findBy*`'s own polling still works. Matches
  // AccountModal.test.tsx's own convention for the same reason.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-07-15T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("BudgetPage", () => {
  it("renders the four stat cards from the response's minor units", async () => {
    renderPage(budgetFixture());

    expect(await screen.findByTestId("budget-stat-budgeted")).toHaveTextContent("S$5,200.00");
    expect(screen.getByTestId("budget-stat-spent")).toHaveTextContent("S$3,420.00");
    expect(screen.getByTestId("budget-stat-remaining")).toHaveTextContent("S$1,780.00");
    expect(screen.getByTestId("budget-stat-pace")).toHaveTextContent("S$137.00");
  });

  it("names the one category that is over in the insight card", async () => {
    renderPage(budgetFixture());

    expect(await screen.findByTestId("budget-insight")).toHaveTextContent(
      "Dining out is the only category over.",
    );
  });

  it("shows the count-only over-category sentence when more than one category is over", async () => {
    renderPage(
      budgetFixture({
        overCount: 2,
        categories: [
          budgetFixture().categories[0],
          { ...budgetFixture().categories[1], over: true },
          { ...budgetFixture().categories[2], over: true, archived: false },
        ],
      }),
    );

    expect(await screen.findByTestId("budget-insight")).toHaveTextContent("2 categories are over.");
  });

  it("says 'On pace to save' only when dailyPaceOk", async () => {
    renderPage(budgetFixture());

    expect(await screen.findByTestId("budget-insight")).toHaveTextContent("On pace to save S$1,780.00");
  });

  it("hides the on-pace sentence and the pace stat card when dailyPaceOk is false", async () => {
    renderPage(budgetFixture({ dailyPaceOk: false }));

    await screen.findByTestId("budget-stat-budgeted");
    expect(screen.queryByTestId("budget-stat-pace")).not.toBeInTheDocument();
    expect(screen.queryByText(/On pace to save/)).not.toBeInTheDocument();
  });

  it("hides the percent-used figure when percentOk is false", async () => {
    renderPage(budgetFixture({ percentOk: false }));

    await screen.findByTestId("budget-stat-budgeted");
    expect(screen.queryByTestId("budget-percent-used")).not.toBeInTheDocument();
  });

  it("drops 'so far' language and hides the pace card for a past month (daysLeft: 0)", async () => {
    renderPage(budgetFixture({ daysLeft: 0, dailyPaceOk: false }));

    const spentCard = await screen.findByTestId("budget-stat-spent");
    expect(spentCard).toHaveTextContent("Spent");
    expect(spentCard).not.toHaveTextContent("so far");
    expect(screen.queryByTestId("budget-stat-pace")).not.toBeInTheDocument();
    expect(screen.queryByText(/On pace to save/)).not.toBeInTheDocument();
  });

  // Spec screen state 4: "the header still names the month." A past month
  // that still has a real budget (percentOk true, but daysLeft 0) is the one
  // combination where the percent figure and the days-left phrase (which
  // itself embeds the month name) both go quiet at once -- pinned here
  // because that specific combination once left the header a bare "Budget"
  // heading with the month name nowhere on the page but the picker chip.
  it("still names the month in the header when percentOk is true and the month has ended", async () => {
    renderPage(budgetFixture({ daysLeft: 0, dailyPaceOk: false }));

    expect(await screen.findByTestId("budget-subtitle")).toHaveTextContent("July 2026");
  });

  it("renders the excluded-no-rate ledger-style line with its count", async () => {
    renderPage(budgetFixture({ excludedNoRate: 3 }));

    expect(await screen.findByTestId("budget-excluded-no-rate")).toHaveTextContent(
      "3 transactions are not counted: no exchange rate.",
    );
  });

  it("renders spending-by-person rows with names and formatted totals", async () => {
    renderPage(budgetFixture());

    const rows = await screen.findAllByTestId("budget-person-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Christine");
    expect(rows[0]).toHaveTextContent("S$1,610.00");
    expect(rows[1]).toHaveTextContent("Andreas");
    expect(rows[1]).toHaveTextContent("S$1,240.00");
  });

  // Neither budgetFixture()'s own byPerson rows carries an empty
  // membershipId, so the "Unattributed" label and its explanation must not
  // appear on a month where every transaction has a payer -- the negative
  // half of the test below, without which a component that always renders
  // the label would still pass it.
  it("never mentions unattributed spend when every byPerson row has a payer", async () => {
    renderPage(budgetFixture());

    await screen.findAllByTestId("budget-person-row");
    expect(screen.queryByText("Unattributed")).not.toBeInTheDocument();
    expect(screen.queryByTestId("budget-unattributed-explanation")).not.toBeInTheDocument();
  });

  // BudgetService.Month sends `{ membershipId: "", name: "" }` for spend
  // nobody paid (budget.go's BudgetPersonView doc comment) -- copy for that
  // row lives in the frontend, never composed in Go, so this is the test
  // that actually exercises BUDGET_COPY.unattributed rendering rather than
  // an empty string reaching the screen.
  it("labels the unattributed row and explains it beneath the card", async () => {
    renderPage(
      budgetFixture({
        byPerson: [
          { membershipId: "m2", name: "Andreas", spentMinor: 124000 },
          { membershipId: "", name: "", spentMinor: 14230 },
        ],
      }),
    );

    const rows = await screen.findAllByTestId("budget-person-row");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent("Unattributed");
    expect(rows[1]).toHaveTextContent("S$142.30");
    expect(await screen.findByTestId("budget-unattributed-explanation")).toHaveTextContent(
      'Spending with nobody recorded as the payer — bills without a "Paid by", and transactions saved without one.',
    );
  });

  // Spec decision 1, pinned: rollover is deferred to Goals, whole, and the
  // design's own "Unspent budget rolls into the Bali trip goal at month end"
  // sentence must never come back from a future copy-paste of the design.
  it("never renders a rollover sentence", async () => {
    renderPage(budgetFixture());

    await screen.findByTestId("budget-insight");
    expect(document.body.textContent).not.toMatch(/rolls into/i);
  });

  // Extension of the guard above (Task 15): BudgetRolloverCard.tsx now puts
  // real "unspent"/"Move it into a goal" copy in this exact insight area on
  // a closed month. Re-running the guard there, with the real card's own
  // copy actually on screen, is what proves it catches "rolls into"
  // specifically -- not merely a screen that happens to say nothing about
  // rollover at all.
  it("still never renders the design's automatic rollover sentence once the manual card's own copy is on screen", async () => {
    renderPage(budgetFixture({ daysLeft: 0, dailyPaceOk: false }));

    expect(await screen.findByText(/unspent in July/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/rolls into/i);
  });

  it("surfaces a fetch failure as an alert rather than a blank screen", async () => {
    stubFetchRoutes({
      "GET /api/v1/currencies": CURRENCIES,
      "GET /api/v1/budgets/2026-07": {
        status: 500,
        body: { error: { code: "INTERNAL", message: "Something broke." } },
      },
    });
    renderWithRouter(<PageAtMonth />);

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
  });
});

// "No budget" means no category has a cap. A month whose row was left behind by
// an income, or by caps since cleared, has to look and behave the same as one
// nobody has touched.
describe("BudgetPage on a month with no caps", () => {
  const MONTH_URL = "/api/v1/budgets/2026-07";
  const MAY_URL = "/api/v1/budgets/2026-05";
  const line = (categoryId: string, name: string, capMinor: number | null, archived = false) => ({
    categoryId,
    name,
    archived,
    capMinor: capMinor ?? 0,
    hasCap: capMinor !== null,
    spentMinor: 0,
    over: false,
  });
  const UNCAPPED = [line("cat-1", "Groceries", null), line("cat-2", "Dining out", null)];

  function noCaps(overrides: Partial<BudgetMonthResponse> = {}) {
    return budgetFixture({
      budget: null,
      categories: UNCAPPED,
      budgetedMinor: 0,
      percentOk: false,
      dailyPaceOk: false,
      overCount: 0,
      copyableMonth: "2026-05",
      ...overrides,
    });
  }

  const MAY = budgetFixture({
    month: "2026-05",
    budget: { expectedIncomeMinor: 700000, lines: [] },
    categories: [
      line("cat-1", "Groceries", 80000),
      line("cat-2", "Dining out", 0),
      line("cat-3", "Old hobby", 10000, true),
      line("cat-4", "Taxi", null),
    ],
  });

  function renderNoCaps(
    month: BudgetMonthResponse,
    routes: Record<string, RouteResponse | RouteResponse[]> = {},
  ) {
    const patches: unknown[] = [];
    const { fetchMock } = renderPage(month, {
      [`GET ${MAY_URL}`]: { status: 200, body: MAY },
      [`PATCH ${MONTH_URL}`]: {
        status: 200,
        body: budgetFixture({ categories: [line("cat-1", "Groceries", 80000), line("cat-2", "Dining out", 0)] }),
        capture: (body) => patches.push(body),
      },
      ...routes,
    });
    return { fetchMock, patches };
  }

  const copyMay = () => screen.findByRole("button", { name: "Copy May" });
  const cards = () => screen.queryByTestId("budget-stat-budgeted");

  it.each([
    ["was never touched", null],
    ["only has an income", { expectedIncomeMinor: 500000, lines: [] }],
    ["had its caps cleared", { expectedIncomeMinor: null, lines: [] }],
  ])("lists the categories and hides the four figure cards when it %s", async (_, budget) => {
    const { fetchMock } = renderNoCaps(noCaps({ budget }));

    expect(await screen.findByLabelText("Cap for Groceries")).toHaveValue("");
    expect(screen.getByLabelText("Cap for Dining out")).toHaveValue("");
    expect(cards()).not.toBeInTheDocument();
    expect(await copyMay()).toBeInTheDocument();
    expect(screen.getByTestId("budget-start-month")).toHaveTextContent("Start with:");
    expect(fetchMock.mock.calls.filter(([, init]) => (init?.method ?? "GET") !== "GET")).toEqual([]);
  });

  it("offers Templates, and no Copy when there is no month to copy", async () => {
    renderNoCaps(noCaps({ copyableMonth: null }));
    const start = within(await screen.findByTestId("budget-start-month"));
    expect(start.queryByRole("button", { name: /^Copy/ })).not.toBeInTheDocument();
    fireEvent.click(start.getByRole("button", { name: "Templates" }));
    expect(await screen.findByRole("dialog", { name: "Templates" })).toBeInTheDocument();
  });

  it("shows the cards and no way to start once there is a cap, even a cap of 0", async () => {
    renderNoCaps(noCaps({ categories: [line("cat-1", "Groceries", 0)], copyableMonth: null }));
    expect(await screen.findByTestId("budget-stat-budgeted")).toBeInTheDocument();
    expect(screen.queryByTestId("budget-start-month")).not.toBeInTheDocument();
  });

  // The first cap swaps the line above the list for the cards. The list must
  // not be swapped with it, or the person loses their place while typing.
  it("keeps the cursor in the caps when the first one brings the cards back", async () => {
    renderNoCaps(noCaps());
    const groceries = await screen.findByLabelText("Cap for Groceries");
    act(() => groceries.focus());
    fireEvent.change(groceries, { target: { value: "800" } });
    fireEvent.keyDown(groceries, { key: "Enter" });

    await screen.findByTestId("budget-stat-budgeted");
    expect(screen.getByLabelText("Cap for Dining out")).toHaveFocus();
  });

  it("copies the earlier month's caps on live categories, and its income", async () => {
    const { patches } = renderNoCaps(noCaps());
    fireEvent.click(await copyMay());

    await waitFor(() => expect(cards()).toBeInTheDocument());
    expect(patches).toEqual([
      {
        expectedIncomeMinor: 700000,
        // A cap of 0 is a cap. The archived category is left out.
        caps: [
          { categoryId: "cat-1", capMinor: 80000 },
          { categoryId: "cat-2", capMinor: 0 },
        ],
      },
    ]);
    expect(screen.queryByRole("button", { name: "Copy May" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Categories" })).toHaveFocus();
  });

  it("keeps an income the month already has", async () => {
    const { patches } = renderNoCaps(noCaps({ budget: { expectedIncomeMinor: 500000, lines: [] } }));
    fireEvent.click(await copyMay());
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).not.toHaveProperty("expectedIncomeMinor");
  });

  // The page still shows no income at the moment Copy is pressed: leaving the
  // field to press it is what sends the income.
  it("keeps an income typed just before Copy is pressed", async () => {
    const withIncome = noCaps({ budget: { expectedIncomeMinor: 900000, lines: [] } });
    const patches: unknown[] = [];
    const capture = (body: unknown) => patches.push(body);
    renderNoCaps(noCaps(), {
      [`GET ${MONTH_URL}`]: [
        { status: 200, body: noCaps() },
        { status: 200, body: withIncome },
      ],
      [`PATCH ${MONTH_URL}`]: [
        { status: 200, body: withIncome, capture },
        { status: 200, body: budgetFixture(), capture },
      ],
    });
    const income = await screen.findByLabelText("Expected income");
    act(() => income.focus());
    fireEvent.change(income, { target: { value: "9000" } });
    act(() => income.blur());
    fireEvent.click(await copyMay());

    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[0]).toEqual({ expectedIncomeMinor: 900000 });
    expect(patches[1]).not.toHaveProperty("expectedIncomeMinor");
  });

  // Another owner may be filling in the same month on another device.
  it("keeps a cap the month was given since it was opened", async () => {
    const { patches } = renderNoCaps(noCaps(), {
      [`GET ${MONTH_URL}`]: [
        { status: 200, body: noCaps() },
        { status: 200, body: noCaps({ categories: [line("cat-1", "Groceries", 12300), UNCAPPED[1]] }) },
      ],
    });
    fireEvent.click(await copyMay());
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({ caps: [{ categoryId: "cat-2", capMinor: 0 }] });
  });

  it("does not copy while a typed amount cannot be saved, and goes to it", async () => {
    const { patches } = renderNoCaps(noCaps());
    const groceries = await screen.findByLabelText("Cap for Groceries");
    fireEvent.change(groceries, { target: { value: "abc" } });
    fireEvent.click(await copyMay());
    await waitFor(() => expect(groceries).toHaveFocus());
    expect(groceries).toHaveAccessibleDescription(/^Enter a cap for "Groceries" as a number/);
    expect(await copyMay()).toBeEnabled();
    expect(patches).toEqual([]);
  });

  const BROKEN = { status: 500, body: { error: { code: "INTERNAL", message: "Something broke." } } };
  it.each([
    ["the earlier month cannot be read", { [`GET ${MAY_URL}`]: BROKEN }],
    ["the copy is refused", { [`PATCH ${MONTH_URL}`]: BROKEN }],
  ])("says so when %s, and can be tried again", async (_, routes) => {
    renderNoCaps(noCaps(), routes);
    fireEvent.click(await copyMay());
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(await copyMay()).toBeEnabled();
  });

  it("says so when the earlier month has nothing left to copy", async () => {
    const archivedSince = { ...MAY, categories: [line("cat-3", "Old hobby", 10000, true)] };
    const { patches } = renderNoCaps(noCaps(), { [`GET ${MAY_URL}`]: { status: 200, body: archivedSince } });
    fireEvent.click(await copyMay());
    expect(await screen.findByRole("alert")).toHaveTextContent("May has no caps left to copy.");
    expect(patches).toEqual([]);
  });

  const groceriesCap = () => screen.getByLabelText<HTMLInputElement>("Cap for Groceries");
  function typeIn(field: HTMLElement, text: string) {
    act(() => field.focus());
    fireEvent.change(field, { target: { value: text } });
  }

  // Everything saved from this page goes one at a time. A copy that read the
  // months before it took its turn would write over what was saved meanwhile.
  it.each([
    [
      "a cap",
      "Cap for Groceries",
      { caps: [{ categoryId: "cat-1", capMinor: 5000 }] },
      { categories: [line("cat-1", "Groceries", 5000), line("cat-2", "Dining out", 0)] },
    ],
    [
      "an income",
      "Expected income",
      { expectedIncomeMinor: 5000 },
      { budget: { expectedIncomeMinor: 5000, lines: [] } },
    ],
  ])("keeps %s saved while Copy is still reading the months", async (_, field, typed, saved) => {
    const patches: unknown[] = [];
    const capture = (body: unknown) => patches.push(body);
    const copied = budgetFixture({
      budget: { expectedIncomeMinor: 700000, lines: [] },
      categories: [line("cat-1", "Groceries", 80000), line("cat-2", "Dining out", 0)],
    });
    const { fetchMock } = renderNoCaps(noCaps(), {
      [`PATCH ${MONTH_URL}`]: [
        { status: 200, body: copied, capture },
        { status: 200, body: { ...copied, ...saved }, capture },
      ],
    });
    const copy = await copyMay();
    const release = holdReplies((method) => method === "GET");
    fireEvent.click(copy);
    await waitFor(() => expect(fetchMock.mock.calls.map(([url]) => url)).toContain(MAY_URL));
    typeIn(screen.getByLabelText(field), "50");
    fireEvent.keyDown(screen.getByLabelText(field), { key: "Enter" });
    await act(async () => release());

    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[1]).toEqual(typed);
    await waitFor(() => expect(screen.getByLabelText(field)).toHaveValue("50.00"));
  });

  it("does not hold up the next save when the copy fails", async () => {
    const { patches } = renderNoCaps(noCaps(), { [`GET ${MAY_URL}`]: BROKEN });
    fireEvent.click(await copyMay());
    typeIn(groceriesCap(), "50");
    fireEvent.keyDown(groceriesCap(), { key: "Enter" });
    await waitFor(() => expect(patches).toEqual([{ caps: [{ categoryId: "cat-1", capMinor: 5000 }] }]));
  });

  // Leaving the field to press Copy saves the cap, and the month then has one.
  describe("with a cap typed just before Copy is pressed", () => {
    const oneCap = noCaps({ categories: [line("cat-1", "Groceries", 5000), UNCAPPED[1]], copyableMonth: null });
    const ARCHIVED_SINCE = { ...MAY, categories: [line("cat-3", "Old hobby", 10000, true)] };

    async function typeThenCopy(may: RouteResponse[]) {
      renderNoCaps(noCaps(), {
        [`GET ${MONTH_URL}`]: [
          { status: 200, body: noCaps() },
          { status: 200, body: oneCap },
        ],
        [`GET ${MAY_URL}`]: may,
        [`PATCH ${MONTH_URL}`]: [
          { status: 200, body: oneCap },
          { status: 200, body: budgetFixture() },
        ],
        "GET /api/v1/budgets/2026-08": { status: 200, body: noCaps({ month: "2026-08" }) },
      });
      const copy = await copyMay();
      typeIn(groceriesCap(), "50");
      act(() => groceriesCap().blur());
      fireEvent.click(copy);
      await waitFor(() => expect(cards()).toBeInTheDocument());
    }

    it("says why the copy failed, and can be tried again", async () => {
      await typeThenCopy([BROKEN, { status: 200, body: MAY }]);
      expect(await screen.findByRole("alert")).toHaveTextContent("Something broke.");

      fireEvent.click(await copyMay());
      await waitFor(() => expect(screen.queryByTestId("budget-start-month")).not.toBeInTheDocument());
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("says so when there is nothing left to copy", async () => {
      await typeThenCopy([{ status: 200, body: ARCHIVED_SINCE }]);
      expect(await screen.findByRole("alert")).toHaveTextContent("May has no caps left to copy.");
    });

    it("says it on that month only", async () => {
      await typeThenCopy([BROKEN]);
      await screen.findByRole("alert");
      fireEvent.click(screen.getByRole("button", { name: "Next month" }));
      await screen.findByText("August 2026");
      expect(await copyMay()).toBeEnabled();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  // Moving the cursor out of a field saves it, half typed or not.
  it("leaves someone in the cap they are typing when the copy finishes", async () => {
    const { patches } = renderNoCaps(noCaps());
    const copy = await copyMay();
    const release = holdReplies((method) => method === "PATCH");
    fireEvent.click(copy);
    typeIn(groceriesCap(), "8");
    await act(async () => release());

    await waitFor(() => expect(cards()).toBeInTheDocument());
    expect(groceriesCap()).toHaveFocus();
    expect(groceriesCap()).toHaveValue("8");
    expect(patches).toHaveLength(1);
  });

  it("leaves someone in the field they went on to when a save Copy waited for is refused", async () => {
    renderNoCaps(noCaps(), { [`PATCH ${MONTH_URL}`]: BROKEN });
    const copy = await copyMay();
    const release = holdReplies((method) => method === "PATCH");
    typeIn(groceriesCap(), "50");
    act(() => groceriesCap().blur());
    fireEvent.click(copy);
    const diningOut = screen.getByLabelText("Cap for Dining out");
    typeIn(diningOut, "4");
    await act(async () => release());

    await waitFor(() => expect(groceriesCap()).toHaveAccessibleDescription("Something broke."));
    expect(diningOut).toHaveFocus();
  });

  // The page reads the month again after such a copy, and the server then looks
  // further back than May.
  it("offers the month before instead once the first has nothing left to copy", async () => {
    const archivedSince = { ...MAY, categories: [line("cat-3", "Old hobby", 10000, true)] };
    renderNoCaps(noCaps(), {
      [`GET ${MAY_URL}`]: { status: 200, body: archivedSince },
      [`GET ${MONTH_URL}`]: [
        { status: 200, body: noCaps() },
        { status: 200, body: noCaps() },
        { status: 200, body: noCaps({ copyableMonth: "2026-04" }) },
      ],
    });
    fireEvent.click(await copyMay());
    expect(await screen.findByRole("button", { name: "Copy April" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Copy May" })).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("May has no caps left to copy.");
  });

  it("stops offering the month once the server has none to offer, and still says why", async () => {
    const archivedSince = { ...MAY, categories: [line("cat-3", "Old hobby", 10000, true)] };
    renderNoCaps(noCaps(), {
      [`GET ${MAY_URL}`]: { status: 200, body: archivedSince },
      [`GET ${MONTH_URL}`]: [
        { status: 200, body: noCaps() },
        { status: 200, body: noCaps() },
        { status: 200, body: noCaps({ copyableMonth: null }) },
      ],
    });
    fireEvent.click(await copyMay());
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Copy/ })).not.toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent("May has no caps left to copy.");
  });

  it("names the year of a month to copy that is a year or more back", async () => {
    renderNoCaps(noCaps({ copyableMonth: "2025-07" }));
    expect(await screen.findByRole("button", { name: "Copy July 2025" })).toBeInTheDocument();
  });
});

describe("BudgetPage on a month no budget can be set for", () => {
  const NOTICE = "No budget can be set for July 2026. Budgets go from January 2000 up to two years ahead.";
  const locked = () => budgetFixture({ editable: false, copyableMonth: "2026-05" });

  it("says so at once, and offers no way to fill the month", async () => {
    renderPage({ ...locked(), budget: null, categories: locked().categories.map((c) => ({ ...c, hasCap: false, capMinor: 0 })) }, {
      "GET /api/v1/budgets/2026-07/suggestions": {
        status: 200,
        body: { suggestions: [{ categoryId: "cat-1", capMinor: 5000 }] },
      },
    });

    expect(await screen.findByRole("status")).toHaveTextContent(NOTICE);
    expect(screen.queryByTestId("budget-start-month")).toBeNull();
    expect(screen.queryByRole("button", { name: "Use it" })).toBeNull();
    const templates = screen.getByRole("button", { name: "Templates" });
    expect(templates).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(templates);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("still shows the month, in fields that cannot be typed in", async () => {
    renderPage(locked());

    const income = await screen.findByRole("textbox", { name: "Expected income" });
    expect(income).toHaveAttribute("readonly");
    expect(income).toHaveValue("5000.00");
    const cap = screen.getByRole("textbox", { name: "Cap for Groceries" });
    expect(cap).toHaveAttribute("readonly");
    expect(cap).not.toHaveAttribute("placeholder");
    // Money can be spent on any date, so what was spent is still told.
    expect(screen.getAllByTestId("budget-category-spent")[0]).toHaveTextContent("S$640.00");
  });

  it("says nothing on a month that can be changed", async () => {
    renderPage(budgetFixture());
    expect(await screen.findByRole("textbox", { name: "Expected income" })).not.toHaveAttribute("readonly");
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("BudgetPage expected income", () => {
  const incomeField = () => screen.findByLabelText<HTMLInputElement>("Expected income");
  const leftToBudget = () => screen.queryByText("Left to budget");

  async function typeIncome(text: string) {
    const input = await incomeField();
    act(() => input.focus());
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: "Enter" });
  }

  function withIncome(expectedIncomeMinor: number | null, overrides: Partial<BudgetMonthResponse> = {}) {
    return budgetFixture({ budget: { expectedIncomeMinor, lines: [] }, budgetedMinor: 520000, ...overrides });
  }

  it("shows the income, what is budgeted and what is left to budget", async () => {
    renderPage(withIncome(800000));

    expect(await incomeField()).toHaveValue("8000.00");
    const bar = screen.getByTestId("budget-income-bar");
    expect(bar).toHaveTextContent("BudgetedS$5,200.00");
    expect(bar).toHaveTextContent("Left to budgetS$2,800.00");
  });

  it("says how far the caps are over the income", async () => {
    renderPage(withIncome(500000));
    expect(await screen.findByText("S$200.00 over your income")).toBeInTheDocument();
  });

  it("does not call caps that match the income exactly over it", async () => {
    renderPage(withIncome(520000));
    await incomeField();
    expect(screen.getByTestId("budget-income-bar")).toHaveTextContent("Left to budgetS$0.00");
  });

  it("hides Left to budget when there is no income", async () => {
    renderPage(withIncome(null));
    expect(await incomeField()).toHaveValue("");
    expect(leftToBudget()).not.toBeInTheDocument();
  });

  it("saves a typed income and shows what is left of it", async () => {
    let patched: unknown;
    renderPage(withIncome(null), {
      "PATCH /api/v1/budgets/2026-07": {
        status: 200,
        body: withIncome(800000),
        capture: (body) => {
          patched = body;
        },
      },
    });

    await typeIncome("8,000");

    expect(await screen.findByText("S$2,800.00")).toBeInTheDocument();
    expect(patched).toEqual({ expectedIncomeMinor: 800000 });
    expect(await incomeField()).toHaveValue("8000.00");
  });

  it("clears the income when the field is left blank", async () => {
    let patched: unknown;
    renderPage(withIncome(800000), {
      "PATCH /api/v1/budgets/2026-07": {
        status: 200,
        body: withIncome(null),
        capture: (body) => {
          patched = body;
        },
      },
    });

    await typeIncome("");

    await waitFor(() => expect(leftToBudget()).not.toBeInTheDocument());
    expect(patched).toEqual({ clearExpectedIncome: true });
  });

  it.each([
    ["abc", "Enter income as a number, or leave it blank."],
    ["-1", "Expected income can't be negative."],
    ["99999999999999999", "The most income can be is S$1,000,000,000,000.00."],
  ])("refuses %s with its own message and sends nothing", async (typed, message) => {
    // No PATCH is registered, so sending one would fail differently.
    const { fetchMock } = renderPage(withIncome(800000));
    await typeIncome(typed);
    expect(await incomeField()).toHaveAccessibleDescription(message);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH")).toEqual([]);
  });

  it("takes an income on a month with no budget, and keeps the cursor in the field", async () => {
    renderPage(budgetFixture({ budget: null, categories: [] }), {
      "PATCH /api/v1/budgets/2026-07": { status: 200, body: withIncome(800000, { categories: [] }) },
    });

    await typeIncome("8000");

    await waitFor(() => expect(leftToBudget()).toBeInTheDocument());
    expect(await incomeField()).toHaveFocus();
    expect(await incomeField()).toHaveValue("8000.00");
  });

  // The month reads itself again whenever the window regains focus, and one
  // failed read must not cost the person what they typed.
  it("keeps a refused income and its message when the month then fails to refresh", async () => {
    const { queryClient } = renderPage(withIncome(800000), {
      "GET /api/v1/budgets/2026-07": [
        { status: 200, body: withIncome(800000) },
        { status: 500, body: { error: { code: "INTERNAL", message: "Something broke." } } },
      ],
      "PATCH /api/v1/budgets/2026-07": {
        status: 422,
        body: { error: { code: "INVALID", message: "The server said no." } },
      },
    });
    await typeIncome("9000");
    await waitFor(async () => expect(await incomeField()).toHaveAccessibleDescription("The server said no."));

    await act(() => queryClient.refetchQueries({ queryKey: ["budget", "2026-07"] }));

    await waitFor(() => expect(queryClient.getQueryState(["budget", "2026-07"])?.status).toBe("error"));
    expect(screen.queryByTestId("budget-load-error")).not.toBeInTheDocument();
    expect(await incomeField()).toHaveValue("9000");
    expect(await incomeField()).toHaveAccessibleDescription("The server said no.");
  });
});

describe("BudgetPage history modal and month picker", () => {
  const HISTORY_ROUTE = "GET /api/v1/budgets/history?months=6";
  const HISTORY_RESPONSE = {
    status: 200,
    body: {
      months: [
        { month: "2026-07", budgetedMinor: 520000, spentMinor: 342000, closed: false },
        { month: "2026-06", budgetedMinor: 520000, spentMinor: 478000, closed: true },
      ],
    },
  };

  // A new month has no caps yet, and that is when a look back helps most.
  it("offers History on a month with no caps", async () => {
    renderPage(budgetFixture({ budget: null, categories: [] }));
    expect(await screen.findByTestId("budget-history-button")).toBeInTheDocument();
  });

  it("does not fetch budget history until the History modal is opened", async () => {
    const { fetchMock } = renderPage(budgetFixture(), { [HISTORY_ROUTE]: HISTORY_RESPONSE });

    await screen.findByTestId("budget-stat-budgeted");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/budgets/history"))).toBe(false);

    screen.getByTestId("budget-history-button").click();

    await screen.findByText("Budget history");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/budgets/history"))).toBe(true);
  });

  it("closes the History modal, switches the page's month and GETs it when a row is picked", async () => {
    renderPage(budgetFixture(), {
      [HISTORY_ROUTE]: HISTORY_RESPONSE,
      "GET /api/v1/budgets/2026-06": { status: 200, body: budgetFixture({ month: "2026-06", spentMinor: 111100 }) },
    });

    await screen.findByTestId("budget-stat-budgeted");
    screen.getByTestId("budget-history-button").click();

    const rows = await screen.findAllByTestId("budget-history-row");
    const juneRow = rows.find((row) => row.textContent?.includes("Jun 2026"));
    expect(juneRow).toBeDefined();
    juneRow!.click();

    // The modal is gone...
    await waitFor(() => expect(screen.queryByText("Budget history")).not.toBeInTheDocument());
    // ...and the page switched to June, re-fetching and rendering its own
    // figures rather than still showing July's under June's label (the
    // exact failure useBudget.ts's own `["budget", month]` key comment
    // warns a month switch must never produce).
    expect(await screen.findByTestId("budget-stat-spent")).toHaveTextContent("S$1,111.00");
    expect(await screen.findByTestId("budget-subtitle")).toHaveTextContent("June 2026");
  });

  it("moves one month back on ‹ and refetches that month", async () => {
    renderPage(budgetFixture(), {
      "GET /api/v1/budgets/2026-06": { status: 200, body: budgetFixture({ month: "2026-06" }) },
    });

    await screen.findByTestId("budget-stat-budgeted");
    screen.getByLabelText("Previous month").click();

    // `findByTestId` resolves the instant the (already-mounted) element
    // exists, not once its content changes -- `waitFor` is what actually
    // waits for the re-render the month switch triggers.
    await waitFor(() => expect(screen.getByTestId("budget-subtitle")).toHaveTextContent("June 2026"));
  });

  it("moves one month forward on › and refetches that month", async () => {
    renderPage(budgetFixture(), {
      "GET /api/v1/budgets/2026-08": { status: 200, body: budgetFixture({ month: "2026-08" }) },
    });

    await screen.findByTestId("budget-stat-budgeted");
    screen.getByLabelText("Next month").click();

    await waitFor(() => expect(screen.getByTestId("budget-subtitle")).toHaveTextContent("August 2026"));
  });

  // What is on the page is held still during a press, but every write goes to
  // the month the page is on.
  it("never shows one month's figures while the page is on another, even during a press", async () => {
    renderPage(budgetFixture(), {
      "GET /api/v1/budgets/2026-08": { status: 200, body: budgetFixture({ month: "2026-08", budgetedMinor: 99900 }) },
    });
    const next = await screen.findByRole("button", { name: "Next month" });
    fireEvent.mouseDown(next);
    fireEvent.click(next);
    expect(await screen.findByText("August 2026")).toBeInTheDocument();
    expect(screen.getByTestId("budget-stat-budgeted")).toHaveTextContent("S$999.00");
  });

  // The same check as in BudgetHistoryModal.test.tsx, on the whole page: Export
  // CSV is in the design's mockup, but nothing is built behind it.
  it("never renders an Export CSV control", async () => {
    renderPage(budgetFixture(), { [HISTORY_ROUTE]: HISTORY_RESPONSE });

    await screen.findByTestId("budget-stat-budgeted");
    screen.getByTestId("budget-history-button").click();

    await screen.findByText("Budget history");
    expect(screen.queryByText(/export csv/i)).not.toBeInTheDocument();
  });
});

// Task 15: BudgetRolloverCard.tsx, wired into the real page. Most of the
// card's own behaviour (the picker's currency/archived exclusions, the
// disabled-button reasons, the inline error on a refusal) is pinned in
// isolation in BudgetRolloverCard.test.tsx -- this describe block proves
// only what an isolated render of that component cannot: the two states
// "worth stating twice" (absent on the current month, replaced by the
// destination sentence once stamped), and the full wiring end to end,
// where a REAL, active useBudget(month) exists to actually refetch and
// swap the card's own props once the write lands -- something an isolated
// render with a disabled `useBudget(month, { enabled: false })` observer
// cannot demonstrate (BudgetRolloverCard.test.tsx's own header comment).
describe("BudgetPage rollover card", () => {
  const BALI_GOAL = {
    id: "goal-1",
    name: "Bali trip",
    targetMinor: 400000,
    currency: "SGD",
    targetMonth: "2026-12",
    plannedMonthlyMinor: 35000,
    contributedMinor: 260000,
    percent: 65,
    status: "on_track",
    requiredMonthlyMinor: 28000,
    requiredMonthlyOk: true,
    archivedAt: null,
  };
  const GOALS_WITH_BALI = {
    status: 200,
    body: { currency: "SGD", goals: [BALI_GOAL], summary: GOALS_EMPTY.body.summary },
  };

  it("shows neither the offer nor a destination sentence on the current (open) month", async () => {
    renderPage(budgetFixture());

    await screen.findByTestId("budget-stat-budgeted");
    expect(screen.queryByTestId("budget-rollover-offer")).not.toBeInTheDocument();
    expect(screen.queryByTestId("budget-rollover-done")).not.toBeInTheDocument();
  });

  it("shows the offer on a closed month with unspent budget and no stamp", async () => {
    renderPage(budgetFixture({ daysLeft: 0, dailyPaceOk: false }));

    const offer = await screen.findByTestId("budget-rollover-offer");
    expect(offer).toHaveTextContent("S$1,780.00 unspent in July");
    expect(screen.getByTestId("budget-rollover-cta")).toHaveTextContent("Move it into a goal");
  });

  it("shows the destination sentence, not the offer, once the month already carries a rollover stamp", async () => {
    renderPage(
      budgetFixture({
        daysLeft: 0,
        dailyPaceOk: false,
        rolledOverAt: "2026-07-31T00:00:00Z",
        rolloverGoalId: "goal-1",
        rolloverAmountMinor: 178000,
      }),
      { "GET /api/v1/goals": GOALS_WITH_BALI },
    );

    await waitFor(() =>
      expect(screen.getByTestId("budget-rollover-done")).toHaveTextContent("S$1,780.00 moved into Bali trip."),
    );
    expect(screen.queryByTestId("budget-rollover-offer")).not.toBeInTheDocument();
  });

  it("POSTs {goalId} on a successful move, then refetches both the month and the goals list", async () => {
    let postBody: unknown;
    const openFixture = budgetFixture({ daysLeft: 0, dailyPaceOk: false });
    const stampedFixture = budgetFixture({
      daysLeft: 0,
      dailyPaceOk: false,
      rolledOverAt: "2026-07-31T00:00:00Z",
      rolloverGoalId: "goal-1",
      rolloverAmountMinor: 178000,
    });
    renderPage(openFixture, {
      "GET /api/v1/budgets/2026-07": [
        { status: 200, body: openFixture },
        { status: 200, body: stampedFixture },
      ],
      "GET /api/v1/goals": GOALS_WITH_BALI,
      "POST /api/v1/budgets/2026-07/rollover": {
        status: 200,
        body: {
          contribution: {
            id: "contribution-1",
            amountMinor: 178000,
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

    const cta = await screen.findByTestId("budget-rollover-cta");
    await waitFor(() => expect(cta).not.toBeDisabled());
    cta.click();
    const select = await screen.findByTestId("budget-rollover-select");
    fireEvent.change(select, { target: { value: "goal-1" } });
    screen.getByTestId("budget-rollover-confirm").click();

    await waitFor(() => expect(postBody).toEqual({ goalId: "goal-1" }));
    // The month re-GET's second, stamped response -- proves the move
    // actually invalidated and refetched the real, active useBudget(month)
    // this page owns, and the destination sentence replaces the offer as a
    // consequence of that refetch, not because this test told it to.
    await waitFor(() =>
      expect(screen.getByTestId("budget-rollover-done")).toHaveTextContent("moved into Bali trip"),
    );
  });

  it("shows a 409 ROLLOVER_ALREADY_DONE inline and refetches rather than leaving a stale button", async () => {
    const openFixture = budgetFixture({ daysLeft: 0, dailyPaceOk: false });
    const stampedFixture = budgetFixture({
      daysLeft: 0,
      dailyPaceOk: false,
      rolledOverAt: "2026-07-31T00:00:00Z",
      rolloverGoalId: "goal-1",
      rolloverAmountMinor: 178000,
    });
    renderPage(openFixture, {
      "GET /api/v1/budgets/2026-07": [
        { status: 200, body: openFixture },
        { status: 200, body: stampedFixture },
      ],
      "GET /api/v1/goals": GOALS_WITH_BALI,
      "POST /api/v1/budgets/2026-07/rollover": {
        status: 409,
        body: { error: { code: "ROLLOVER_ALREADY_DONE", message: "That month has already been rolled over." } },
      },
    });

    const cta = await screen.findByTestId("budget-rollover-cta");
    await waitFor(() => expect(cta).not.toBeDisabled());
    cta.click();
    const select = await screen.findByTestId("budget-rollover-select");
    fireEvent.change(select, { target: { value: "goal-1" } });
    screen.getByTestId("budget-rollover-confirm").click();

    expect(await screen.findByTestId("budget-rollover-error")).toHaveTextContent(
      "That month has already been rolled over.",
    );
    // ...and the month refetched -- the second, stamped response -- so the
    // destination sentence replaces the (now-gone) offer button rather than
    // a stale, still-clickable one sitting on top of a month another tab
    // already rolled over.
    await waitFor(() =>
      expect(screen.getByTestId("budget-rollover-done")).toHaveTextContent("moved into Bali trip"),
    );
  });

  // GET /budgets/{month} is money AND owner-gated, identically to GET
  // /goals (router.go's own `txn` group). Found during Bills' Task 18 walk:
  // this page collapsed `budget.error || !budget.data` into one generic
  // alert, so a limited member's routine "not the owner" 403 read exactly
  // like a genuine outage -- the same gap BillsPage.tsx and
  // TransactionsPage.tsx both had (docs/LEARNING.md pattern 1: fixing one
  // instance is not fixing the class). Mirrors GoalsPage.test.tsx's own
  // pair in shape.
  it("a 403 from GET /budgets/{month} renders the owner-only explanation, not the generic load error", async () => {
    stubFetchRoutes({
      "GET /api/v1/currencies": CURRENCIES,
      "GET /api/v1/budgets/2026-07": {
        status: 403,
        body: { error: { code: "FORBIDDEN", message: "Only an owner may do that." } },
      },
    });

    renderWithRouter(<PageAtMonth />);

    const explanation = await screen.findByTestId("budget-owner-only");
    expect(explanation).toHaveTextContent("Owner only");
    expect(explanation).toHaveTextContent("Budget is visible to the household owner.");
    expect(screen.queryByTestId("budget-load-error")).not.toBeInTheDocument();
  });

  it("a non-403 failure from GET /budgets/{month} renders the generic load error, not the owner-only explanation", async () => {
    stubFetchRoutes({
      "GET /api/v1/currencies": CURRENCIES,
      "GET /api/v1/budgets/2026-07": {
        status: 500,
        body: { error: { code: "INTERNAL", message: "Something broke." } },
      },
    });

    renderWithRouter(<PageAtMonth />);

    expect(await screen.findByTestId("budget-load-error")).toHaveTextContent("Couldn't load your budget.");
    expect(screen.queryByTestId("budget-owner-only")).not.toBeInTheDocument();
  });
});

// A saved budget as GET /api/v1/budget-presets returns it. categoryCount and
// totalMinor are the server's own figures; the page shows them as given.
function savedBudgetFixture(overrides: Partial<BudgetPreset> = {}): BudgetPreset {
  return {
    id: "preset-normal",
    name: "Normal month",
    expectedIncomeMinor: 520000,
    lines: [{ categoryId: "cat-groceries", capMinor: 80000 }],
    categoryCount: 10,
    totalMinor: 379000,
    createdAt: "2026-11-01T09:00:00Z",
    updatedAt: "2026-11-01T09:00:00Z",
    ...overrides,
  };
}

const GROCERIES_ROSTER = {
  status: 200,
  body: { categories: [{ id: "cat-groceries", name: "Groceries", kind: "expense", archived: false }] },
};

describe("BudgetPage Templates button", () => {
  it("opens the Templates dialog for the month on screen, from beside History", async () => {
    renderPage(budgetFixture(), {
      [`GET ${ROSTER_URL}`]: GROCERIES_ROSTER,
      "GET /api/v1/budget-presets": { status: 200, body: { presets: [savedBudgetFixture()] } },
    });

    await screen.findByTestId("budget-stat-budgeted");
    const button = screen.getByRole("button", { name: "Templates" });
    // In the header row, straight after History.
    expect(screen.getByTestId("budget-history-button").nextElementSibling).toBe(button);
    fireEvent.click(button);

    const dialog = await screen.findByRole("dialog", { name: "Templates" });
    expect(await within(dialog).findByText("Normal month")).toBeInTheDocument();
    expect(within(dialog).getByText("1 category · S$800.00")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save July as a template…" })).toBeEnabled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Templates" })).not.toBeInTheDocument();
  });
});

// A template with no income leaves the month its own. The PUT replaces the
// income too, so it has to send back the one the month has by then, which can
// be newer than the one on screen.
describe("BudgetPage using a template that has no income", () => {
  const MONTH_URL = "/api/v1/budgets/2026-07";
  const monthWith = (expectedIncomeMinor: number | null): RouteResponse => ({
    status: 200,
    body: budgetFixture({ budget: { expectedIncomeMinor, lines: [] } }),
  });

  function renderWithTemplate(months: RouteResponse[], routes: Record<string, RouteResponse> = {}) {
    const puts: unknown[] = [];
    const page = renderPage(budgetFixture(), {
      [`GET ${ROSTER_URL}`]: GROCERIES_ROSTER,
      "GET /api/v1/budget-presets": {
        status: 200,
        body: { presets: [savedBudgetFixture({ expectedIncomeMinor: null })] },
      },
      [`GET ${MONTH_URL}`]: months,
      [`PUT ${MONTH_URL}`]: {
        status: 200,
        body: { budget: { expectedIncomeMinor: null, lines: [] } },
        capture: (body) => puts.push(body),
      },
      ...routes,
    });
    return { ...page, puts };
  }

  async function openTemplate() {
    await screen.findByTestId("budget-stat-budgeted");
    fireEvent.click(screen.getByRole("button", { name: "Templates" }));
    const row = (await screen.findByText("Normal month")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Use" }));
    return screen.findByRole("button", { name: "Use for July 2026" });
  }

  const lines = [{ categoryId: "cat-groceries", capMinor: 80000 }];

  // The line that has this button goes once the month has a cap.
  it("goes to the caps when Templates was opened from the line that starts a month", async () => {
    const noCaps = budgetFixture({
      budget: null,
      categories: budgetFixture().categories.map((category) => ({ ...category, hasCap: false, capMinor: 0 })),
    });
    renderWithTemplate([{ status: 200, body: noCaps }, { status: 200, body: noCaps }, monthWith(null)]);
    const start = within(await screen.findByTestId("budget-start-month")).getByRole("button", { name: "Templates" });
    act(() => start.focus());
    fireEvent.click(start);
    const row = (await screen.findByText("Normal month")).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Use" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use for July 2026" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByTestId("budget-start-month")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Categories" })).toHaveFocus();
  });

  it("goes back to Templates when that is where it was opened", async () => {
    renderWithTemplate([monthWith(800000)]);
    await screen.findByTestId("budget-stat-budgeted");
    act(() => screen.getByRole("button", { name: "Templates" }).focus());
    fireEvent.click(await openTemplate());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Templates" })).toHaveFocus();
  });

  it("keeps an income whose own save has not been answered yet", async () => {
    const { puts } = renderWithTemplate([monthWith(null), monthWith(900000)], {
      [`PATCH ${MONTH_URL}`]: monthWith(900000),
    });
    const income = await screen.findByLabelText("Expected income");
    const release = holdReplies((method) => method === "PATCH");
    fireEvent.change(income, { target: { value: "9000" } });
    fireEvent.keyDown(income, { key: "Enter" });
    fireEvent.click(await openTemplate());
    await act(async () => release());

    await waitFor(() => expect(puts).toEqual([{ expectedIncomeMinor: 900000, lines }]));
  });

  it("keeps an income another owner has changed since the page was opened", async () => {
    const { puts } = renderWithTemplate([monthWith(800000), monthWith(950000)]);
    fireEvent.click(await openTemplate());
    await waitFor(() => expect(puts).toEqual([{ expectedIncomeMinor: 950000, lines }]));
  });

  it("says so when the month cannot be read, sends nothing, and lets the next save go", async () => {
    const patches: unknown[] = [];
    const { puts } = renderWithTemplate(
      [monthWith(800000), { status: 500, body: { error: { code: "INTERNAL", message: "Something broke." } } }],
      { [`PATCH ${MONTH_URL}`]: { ...monthWith(950000), capture: (body) => patches.push(body) } },
    );
    fireEvent.click(await openTemplate());
    const dialog = screen.getByRole("dialog", { name: "Templates" });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Something broke.");
    expect(puts).toEqual([]);

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    const income = screen.getByLabelText("Expected income");
    fireEvent.change(income, { target: { value: "9500" } });
    fireEvent.keyDown(income, { key: "Enter" });
    await waitFor(() => expect(patches).toEqual([{ expectedIncomeMinor: 950000 }]));
  });
});
