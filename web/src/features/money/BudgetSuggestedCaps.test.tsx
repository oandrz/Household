// "You usually spend about S$75.00", offered as a cap on a row, and all of the
// offers at once on a month with no caps. It renders the whole page, because
// the offers come from a request of their own that must never get in its way.
//
// A request that fails here only means no offers, so a test that says "no
// offer" also has a row beside it that does get one.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdReplies, stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import { renderWithRouter } from "../../test/renderWithRouter";
import { BudgetPage } from "./BudgetPage";
import type { BudgetMonthResponse } from "./budgetSchemas";

type Line = BudgetMonthResponse["categories"][number];

const MONTH = "/api/v1/budgets/2026-07";
const MAY = "/api/v1/budgets/2026-05";
const SUGGESTIONS = `GET ${MONTH}/suggestions`;
const PETS_HINT = "You usually spend about S$75.00.";

const line = (categoryId: string, name: string, capMinor: number | null, overrides: Partial<Line> = {}): Line => ({
  categoryId,
  name,
  archived: false,
  capMinor: capMinor ?? 0,
  hasCap: capMinor !== null,
  spentMinor: 0,
  over: false,
  ...overrides,
});
const PETS = line("cat-pets", "Pet food", null);
const GROCERIES = line("cat-groceries", "Groceries", null);
const TAXI = line("cat-taxi", "Taxi", null);

function july(categories: Line[], overrides: Partial<BudgetMonthResponse> = {}): BudgetMonthResponse {
  return {
    currency: "SGD",
    month: "2026-07",
    budget: null,
    categories,
    budgetedMinor: 0,
    spentMinor: 0,
    remainingMinor: 0,
    percentUsed: 0,
    percentOk: false,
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
    ...overrides,
  };
}

const ok = (body: unknown): RouteResponse => ({ status: 200, body });
const BROKEN: RouteResponse = { status: 500, body: { error: { code: "INTERNAL", message: "Something broke." } } };
const usual = (caps: Record<string, number>) =>
  ok({ suggestions: Object.entries(caps).map(([categoryId, capMinor]) => ({ categoryId, capMinor })) });
const USUAL = usual({ "cat-pets": 7500, "cat-groceries": 62000 });

// `months` is what each read of July answers, in order; the last one repeats.
async function renderPage(
  months: BudgetMonthResponse | BudgetMonthResponse[],
  routes: Record<string, RouteResponse | RouteResponse[]> = {},
) {
  const fetchMock = stubFetchRoutes({
    "GET /api/v1/currencies": ok({ currencies: [{ code: "SGD", symbol: "S$", name: "Singapore dollar" }] }),
    "GET /api/v1/categories?includeArchived=true": ok({ categories: [] }),
    [`GET ${MONTH}`]: [months].flat().map(ok),
    [SUGGESTIONS]: USUAL,
    ...routes,
  });
  renderWithRouter(<BudgetPage month="2026-07" onMonthChange={() => {}} />);
  await screen.findByRole("button", { name: "+ New category" });
  return {
    // Every change sent to the server, in order.
    sent: () =>
      fetchMock.mock.calls
        .filter(([, init]) => (init?.method ?? "GET") !== "GET")
        .map(([, init]) => JSON.parse(String(init?.body)) as unknown),
  };
}

const cap = (name: string) => screen.getByLabelText<HTMLInputElement>(`Cap for ${name}`);
function row(name: string) {
  const found = screen.getAllByTestId("budget-category-row").find((each) => within(each).queryByText(name));
  if (!found) throw new Error(`no row for ${name}`);
  return within(found);
}
const useIt = (name: string) => row(name).getByRole("button", { name: "Use it" });
const hasOffer = (name: string) => row(name).queryByText(/^You usually spend/) !== null;
const offersShown = () => screen.findAllByText(/^You usually spend/);

function type(name: string, text: string) {
  act(() => cap(name).focus());
  fireEvent.change(cap(name), { target: { value: text } });
}

// As Safari does it, the harder case: unless it is prevented, a press takes
// focus from the field and gives it to nothing. jsdom does not move it at all.
function click(button: HTMLElement) {
  const movesFocus = fireEvent.mouseDown(button);
  if (movesFocus) act(() => (document.activeElement as HTMLElement).blur());
  fireEvent.mouseUp(button);
  fireEvent.click(button);
}

// The hint goes a moment after the mouse button is let go.
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve)));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-07-15T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("what a category usually costs", () => {
  it("is offered under a row with no cap, and saved as the cap when it is used", async () => {
    const { sent } = await renderPage(july([PETS, TAXI]), {
      [`PATCH ${MONTH}`]: ok(july([line("cat-pets", "Pet food", 7500), TAXI])),
    });
    expect(await row("Pet food").findByText(PETS_HINT)).toBeInTheDocument();
    expect(hasOffer("Taxi")).toBe(false);

    click(useIt("Pet food"));
    expect(cap("Pet food")).toHaveFocus();
    await waitFor(() => expect(row("Pet food").getByTestId("budget-category-left")).toBeInTheDocument());
    await settle();

    expect(sent()).toEqual([{ caps: [{ categoryId: "cat-pets", capMinor: 7500 }] }]);
    expect(cap("Pet food")).toHaveValue("75.00");
    expect(cap("Pet food")).toHaveFocus();
    // The offer is now the cap, so there is nothing left to use.
    expect(hasOffer("Pet food")).toBe(false);
  });

  it("is offered on a row with a cap only while the cap is being edited", async () => {
    await renderPage(july([line("cat-pets", "Pet food", 5000), GROCERIES]));
    await offersShown();
    expect(hasOffer("Pet food")).toBe(false);

    act(() => cap("Pet food").focus());
    expect(hasOffer("Pet food")).toBe(true);
    act(() => useIt("Pet food").focus());
    expect(hasOffer("Pet food")).toBe(true);
    act(() => cap("Groceries").focus());
    expect(hasOffer("Pet food")).toBe(false);
    expect(hasOffer("Groceries")).toBe(true);
  });

  it("is offered over a cap of 0, which is a cap", async () => {
    await renderPage(july([line("cat-pets", "Pet food", 0), GROCERIES]));
    await offersShown();
    expect(hasOffer("Pet food")).toBe(false);
    act(() => cap("Pet food").focus());
    expect(hasOffer("Pet food")).toBe(true);
  });

  it("is not offered when it is the cap already", async () => {
    await renderPage(july([line("cat-pets", "Pet food", 7500), GROCERIES]));
    await offersShown();
    act(() => cap("Pet food").focus());
    expect(hasOffer("Pet food")).toBe(false);
  });

  // The answer may be older than the archiving.
  it("is not offered on an archived category", async () => {
    await renderPage(july([line("cat-pets", "Pet food", null, { archived: true, spentMinor: 500 }), GROCERIES]));
    await offersShown();
    act(() => cap("Pet food").focus());
    expect(hasOffer("Pet food")).toBe(false);
  });

  it("is read out with the field, and says which category Use it is for", async () => {
    await renderPage(july([PETS]));
    await offersShown();
    expect(cap("Pet food")).toHaveAccessibleDescription(PETS_HINT);
    // By id, because the test library does not read a field's own label into a
    // description. Chrome does.
    const describedBy = useIt("Pet food").getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(describedBy.map((id) => document.getElementById(id))).toEqual([
      cap("Pet food"),
      row("Pet food").getByText(PETS_HINT),
    ]);
  });

  it("is left out without a word when it cannot be loaded, and the page still works", async () => {
    const { sent } = await renderPage(july([PETS, GROCERIES]), {
      [SUGGESTIONS]: BROKEN,
      [`PATCH ${MONTH}`]: ok(july([line("cat-pets", "Pet food", 900), GROCERIES])),
    });
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toContain(`${MONTH}/suggestions`));
    await settle();
    expect(screen.queryByText(/usually spend/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use my usual spending" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    type("Pet food", "9");
    fireEvent.keyDown(cap("Pet food"), { key: "Enter" });
    await waitFor(() => expect(cap("Pet food")).toHaveValue("9.00"));
    expect(sent()).toHaveLength(1);
  });
});

describe("Use it with something else typed in the field", () => {
  const CAPPED = line("cat-pets", "Pet food", 5000);
  const USED = { caps: [{ categoryId: "cat-pets", capMinor: 7500 }] };

  async function openCapped(routes: Record<string, RouteResponse | RouteResponse[]> = {}) {
    const rendered = await renderPage(july([CAPPED, GROCERIES]), {
      [`PATCH ${MONTH}`]: ok(july([line("cat-pets", "Pet food", 7500), GROCERIES])),
      ...routes,
    });
    await offersShown();
    return rendered;
  }

  it.each([["8"], ["abc"]])("drops a half-typed %s when it is pressed with the mouse", async (typed) => {
    const { sent } = await openCapped();
    type("Pet food", typed);
    click(useIt("Pet food"));
    await waitFor(() => expect(row("Pet food").getByTestId("budget-category-left")).toHaveTextContent("S$75.00"));
    expect(sent()).toEqual([USED]);
    expect(cap("Pet food")).toHaveValue("75.00");
    expect(cap("Pet food")).not.toHaveAttribute("aria-invalid", "true");
  });

  it.each([["8"], ["abc"]])("drops a half-typed %s when it is reached with Tab", async (typed) => {
    const { sent } = await openCapped();
    type("Pet food", typed);
    act(() => useIt("Pet food").focus());
    expect(sent()).toEqual([]);
    expect(row("Pet food").queryByRole("alert")).not.toBeInTheDocument();
    // A key press on a button arrives as a click.
    fireEvent.click(useIt("Pet food"));
    await waitFor(() => expect(row("Pet food").getByTestId("budget-category-left")).toHaveTextContent("S$75.00"));
    expect(sent()).toEqual([USED]);
    expect(cap("Pet food")).toHaveFocus();
  });

  it("drops a number the server refused, and its reason", async () => {
    const { sent } = await openCapped({
      [`PATCH ${MONTH}`]: [BROKEN, ok(july([line("cat-pets", "Pet food", 7500), GROCERIES]))],
    });
    type("Pet food", "900");
    fireEvent.keyDown(cap("Pet food"), { key: "Enter" });
    expect(await row("Pet food").findByRole("alert")).toHaveTextContent("Something broke.");
    act(() => cap("Pet food").focus());
    click(useIt("Pet food"));
    await waitFor(() => expect(cap("Pet food")).toHaveValue("75.00"));
    await settle();
    expect(row("Pet food").queryByRole("alert")).not.toBeInTheDocument();
    expect(sent()).toEqual([{ caps: [{ categoryId: "cat-pets", capMinor: 90000 }] }, USED]);
  });

  it("still saves the number when Tab goes on past Use it", async () => {
    const { sent } = await openCapped();
    type("Pet food", "80");
    act(() => useIt("Pet food").focus());
    act(() => cap("Groceries").focus());
    await waitFor(() => expect(sent()).toEqual([{ caps: [{ categoryId: "cat-pets", capMinor: 8000 }] }]));
  });

  it("says why on the row when it is refused, and can be pressed again", async () => {
    const { sent } = await openCapped({
      [`PATCH ${MONTH}`]: [BROKEN, ok(july([line("cat-pets", "Pet food", 7500), GROCERIES]))],
    });
    act(() => cap("Pet food").focus());
    click(useIt("Pet food"));
    expect(await row("Pet food").findByRole("alert")).toHaveTextContent("Something broke.");
    click(useIt("Pet food"));
    await waitFor(() => expect(row("Pet food").getByTestId("budget-category-left")).toHaveTextContent("S$75.00"));
    await settle();
    expect(row("Pet food").queryByRole("alert")).not.toBeInTheDocument();
    expect(sent()).toEqual([USED, USED]);
  });

  it("sends once when it is pressed twice", async () => {
    const { sent } = await openCapped();
    const release = holdReplies((method) => method === "PATCH");
    act(() => cap("Pet food").focus());
    click(useIt("Pet food"));
    click(useIt("Pet food"));
    await act(async () => release());
    await waitFor(() => expect(row("Pet food").getByTestId("budget-category-left")).toHaveTextContent("S$75.00"));
    expect(sent()).toEqual([USED]);
  });
});

describe("Use my usual spending", () => {
  const usualButton = () => screen.findByRole("button", { name: "Use my usual spending" });
  const CAPPED = july([line("cat-pets", "Pet food", 7500), line("cat-groceries", "Groceries", 62000)]);
  const copyable = { copyableMonth: "2026-05" };

  it("stands between Copy and Templates", async () => {
    await renderPage(july([PETS, GROCERIES], copyable));
    await usualButton();
    const start = within(screen.getByTestId("budget-start-month"));
    expect(start.getAllByRole("button").map((each) => each.textContent)).toEqual([
      "Copy May",
      "Use my usual spending",
      "Templates",
    ]);
  });

  it("sets every offered cap in one request, and nothing else", async () => {
    const { sent } = await renderPage(
      july([PETS, GROCERIES, TAXI, line("cat-hobby", "Old hobby", null, { archived: true })]),
      {
        [SUGGESTIONS]: usual({ "cat-pets": 7500, "cat-groceries": 62000, "cat-hobby": 1000, "cat-gone": 2000 }),
        [`PATCH ${MONTH}`]: ok(CAPPED),
      },
    );
    fireEvent.click(await usualButton());
    await waitFor(() => expect(screen.getByTestId("budget-stat-budgeted")).toBeInTheDocument());
    expect(sent()).toEqual([
      {
        caps: [
          { categoryId: "cat-pets", capMinor: 7500 },
          { categoryId: "cat-groceries", capMinor: 62000 },
        ],
      },
    ]);
    expect(screen.queryByTestId("budget-start-month")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Categories" })).toHaveFocus();
  });

  it("is not offered once the month has a cap", async () => {
    await renderPage(july([line("cat-pets", "Pet food", 0), GROCERIES]));
    await offersShown();
    expect(screen.queryByRole("button", { name: "Use my usual spending" })).not.toBeInTheDocument();
  });

  it("is not offered when only an archived category has an amount", async () => {
    await renderPage(july([TAXI, line("cat-pets", "Pet food", null, { archived: true })]));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toContain(`${MONTH}/suggestions`));
    await settle();
    expect(screen.getByTestId("budget-start-month")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use my usual spending" })).not.toBeInTheDocument();
  });

  // Another owner may be filling in the same month on another device.
  it("keeps a cap the month was given since it was opened", async () => {
    const { sent } = await renderPage(
      [july([PETS, GROCERIES]), july([line("cat-pets", "Pet food", 1200), GROCERIES])],
      { [`PATCH ${MONTH}`]: ok(CAPPED) },
    );
    fireEvent.click(await usualButton());
    await waitFor(() => expect(sent()).toEqual([{ caps: [{ categoryId: "cat-groceries", capMinor: 62000 }] }]));
  });

  describe("with a cap typed just before it is pressed", () => {
    const TYPED = { caps: [{ categoryId: "cat-pets", capMinor: 5000 }] };
    const petsAt50 = (...others: Line[]) => july([line("cat-pets", "Pet food", 5000), ...others]);

    async function typeThenPress(others: Line[], routes: Record<string, RouteResponse | RouteResponse[]>) {
      const rendered = await renderPage([july([PETS, ...others]), petsAt50(...others)], routes);
      const button = await usualButton();
      type("Pet food", "50");
      click(button);
      return rendered;
    }

    it("keeps that cap and sets the others", async () => {
      const { sent } = await typeThenPress([GROCERIES], {
        [`PATCH ${MONTH}`]: [
          ok(petsAt50(GROCERIES)),
          ok(petsAt50(line("cat-groceries", "Groceries", 62000))),
        ],
      });
      await waitFor(() => expect(cap("Groceries")).toHaveValue("620.00"));
      expect(sent()).toEqual([TYPED, { caps: [{ categoryId: "cat-groceries", capMinor: 62000 }] }]);
      expect(cap("Pet food")).toHaveValue("50.00");
      await waitFor(() => expect(screen.queryByTestId("budget-start-month")).not.toBeInTheDocument());
    });

    // Holding the mouse button down for a moment is enough for the reply to
    // come first. The month then has a cap, and the line with the button goes.
    it("still works when that cap is saved before the button is let go", async () => {
      const { sent } = await renderPage([july([PETS, GROCERIES]), petsAt50(GROCERIES)], {
        [`PATCH ${MONTH}`]: [ok(petsAt50(GROCERIES)), ok(petsAt50(line("cat-groceries", "Groceries", 62000)))],
      });
      const button = await usualButton();
      type("Pet food", "50");
      fireEvent.mouseDown(button);
      act(() => cap("Pet food").blur());
      await waitFor(() => expect(cap("Pet food")).toHaveValue("50.00"));
      await settle();
      expect(button).toBeInTheDocument();
      expect(screen.queryByTestId("budget-stat-budgeted")).not.toBeInTheDocument();

      fireEvent.mouseUp(button);
      fireEvent.click(button);
      await waitFor(() => expect(cap("Groceries")).toHaveValue("620.00"));
      expect(sent()).toEqual([TYPED, { caps: [{ categoryId: "cat-groceries", capMinor: 62000 }] }]);
    });

    it("says so when that was the only category to set", async () => {
      const { sent } = await typeThenPress([TAXI], { [`PATCH ${MONTH}`]: ok(petsAt50(TAXI)) });
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "No categories left to fill in from your usual spending.",
      );
      expect(sent()).toEqual([TYPED]);
      expect(cap("Pet food")).toHaveValue("50.00");
    });

    it("says why when it fails, and can be tried again", async () => {
      const { sent } = await typeThenPress([GROCERIES], {
        [`PATCH ${MONTH}`]: [
          ok(petsAt50(GROCERIES)),
          BROKEN,
          ok(petsAt50(line("cat-groceries", "Groceries", 62000))),
        ],
      });
      expect(await screen.findByRole("alert")).toHaveTextContent("Something broke.");
      // Only what was tried is offered again: the month has caps now.
      expect(screen.queryByRole("button", { name: /^Copy/ })).not.toBeInTheDocument();
      fireEvent.click(await usualButton());
      await waitFor(() => expect(screen.queryByTestId("budget-start-month")).not.toBeInTheDocument());
      expect(sent()).toHaveLength(3);
    });
  });

  it("does nothing while a typed cap cannot be saved, and goes to it", async () => {
    const { sent } = await renderPage(july([PETS, GROCERIES]));
    const button = await usualButton();
    type("Pet food", "abc");
    click(button);
    await waitFor(() => expect(cap("Pet food")).toHaveFocus());
    await settle();
    expect(row("Pet food").getByRole("alert")).toHaveTextContent(/as a number/);
    expect(sent()).toEqual([]);
    expect(await usualButton()).toBeEnabled();
  });

  it("cannot be pressed while a copy is running, nor the other way round", async () => {
    await renderPage(july([PETS, GROCERIES], copyable), {
      [`GET ${MAY}`]: ok(july([PETS], { month: "2026-05" })),
    });
    const copy = screen.getByRole("button", { name: "Copy May" });
    const button = await usualButton();
    const release = holdReplies(() => true);
    fireEvent.click(copy);
    expect(copy).toBeDisabled();
    expect(button).toBeDisabled();
    await act(async () => release());
    await waitFor(() => expect(button).toBeEnabled());
  });
});
