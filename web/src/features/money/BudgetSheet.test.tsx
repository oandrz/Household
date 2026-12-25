// The list of categories that is the budget's editor, with the real writes
// behind it: every test asserts the request the server would get.
// BudgetPage.test.tsx covers the page around it.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { holdReplies, stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import { renderWithRouter } from "../../test/renderWithRouter";
import { BudgetSheet } from "./BudgetSheet";
import type { BudgetMonthResponse, Category } from "./budgetSchemas";
import { UnsavedAmountsProvider } from "./UnsavedAmounts";
import { useBudget } from "./useBudget";

type Line = BudgetMonthResponse["categories"][number];

const MONTH = "/api/v1/budgets/2026-07";
const ROSTER = "GET /api/v1/categories?includeArchived=true";

function line(categoryId: string, name: string, overrides: Partial<Line> = {}): Line {
  return { categoryId, name, archived: false, capMinor: 0, hasCap: false, spentMinor: 0, over: false, ...overrides };
}

const GROCERIES = line("cat-groceries", "Groceries", { hasCap: true, capMinor: 80000, spentMinor: 31000 });
const DINING = line("cat-dining", "Dining out", { hasCap: true, capMinor: 30000, spentMinor: 34000, over: true });
const PETS = line("cat-pets", "Pet food", { spentMinor: 6200 });
const PETS_ARCHIVED = line("cat-pets", "Pet food", { archived: true });

function july(categories: Line[], overrides: Partial<BudgetMonthResponse> = {}): BudgetMonthResponse {
  return {
    currency: "SGD",
    month: "2026-07",
    budget: { expectedIncomeMinor: null, lines: [] },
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

const income = (id: string, name: string, archived = false): Category => ({ id, name, kind: "income", archived });
const expense = ({ categoryId, name, archived }: Line): Category => ({ id: categoryId, name, kind: "expense", archived });
const ok = (body: unknown): RouteResponse => ({ status: 200, body });
const refused = (status: number, message: string): RouteResponse => ({
  status,
  body: { error: { code: "REFUSED", message } },
});

// What is usually spent is in BudgetSuggestedCaps.test.tsx.
const NO_SUGGESTIONS = new Map<string, number>();

function SheetForJuly() {
  const { data, merge } = useBudget("2026-07");
  return data ? <BudgetSheet data={data} symbol="S$" suggestions={NO_SUGGESTIONS} merge={merge} /> : null;
}

// `months` is what each read of July answers, in order; the last one repeats.
async function renderSheet(
  months: BudgetMonthResponse | BudgetMonthResponse[],
  routes: Record<string, RouteResponse | RouteResponse[]> = {},
) {
  const answers = [months].flat();
  const fetchMock = stubFetchRoutes({
    [`GET ${MONTH}`]: answers.map(ok),
    [ROSTER]: answers.map((month) => ok({ categories: month.categories.map(expense) })),
    ...routes,
  });
  renderWithRouter(
    <UnsavedAmountsProvider>
      <SheetForJuly />
    </UnsavedAmountsProvider>,
  );
  await screen.findByRole("button", { name: "+ New category" });
  return {
    writes: () =>
      fetchMock.mock.calls
        .filter(([, init]) => (init?.method ?? "GET") !== "GET")
        .map(([url, init]) => ({
          route: `${init?.method} ${String(url)}`,
          body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined,
        })),
  };
}

const rows = () => screen.getAllByTestId("budget-category-row");
function row(name: string): HTMLElement {
  const found = rows().find((candidate) => within(candidate).queryByText(name));
  if (!found) throw new Error(`no row for ${name}`);
  return found;
}
const cap = (name: string) => screen.getByLabelText<HTMLInputElement>(`Cap for ${name}`);
const button = (name: string) => screen.getByRole("button", { name });

function typeCap(name: string, text: string) {
  act(() => cap(name).focus());
  fireEvent.change(cap(name), { target: { value: text } });
}
const pressEnter = (element: HTMLElement) => fireEvent.keyDown(element, { key: "Enter" });

// A browser submits a one-field form on Enter; jsdom does so only for a
// "submit" event.
const submitName = (field: HTMLElement) => fireEvent.submit(field);

// A reason above the buttons would push them away from the finger pressing one.
function expectReasonBelowButtons(field: HTMLElement, submit: string) {
  const reason = document.getElementById(field.getAttribute("aria-describedby")!)!;
  for (const name of [submit, "Cancel"]) {
    expect(button(name).compareDocumentPosition(reason)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  }
}

describe("a row", () => {
  it("offers Set cap, and says nothing about what is left, when there is no cap", async () => {
    await renderSheet(july([PETS]));
    expect(cap("Pet food")).toHaveValue("");
    expect(cap("Pet food")).toHaveAttribute("placeholder", "Set cap");
    expect(within(row("Pet food")).getByTestId("budget-category-spent")).toHaveTextContent("S$62.00");
    expect(within(row("Pet food")).queryByTestId("budget-category-left")).not.toBeInTheDocument();
    expect(within(row("Pet food")).queryByTestId("budget-category-bar")).not.toBeInTheDocument();
  });

  it("shows a cap of 0 as 0.00, and spending against it as over", async () => {
    await renderSheet(july([line("cat-taxi", "Taxi", { hasCap: true, spentMinor: 1200, over: true })]));
    expect(cap("Taxi")).toHaveValue("0.00");
    expect(within(row("Taxi")).getByTestId("budget-category-left")).toHaveTextContent("S$12.00 over");
  });

  it("says how much is left, or how far over it is", async () => {
    await renderSheet(july([GROCERIES, DINING]));
    const left = within(row("Groceries")).getByTestId("budget-category-left");
    expect(left).toHaveTextContent("S$490.00");
    expect(left).not.toHaveClass("text-danger");
    const over = within(row("Dining out")).getByTestId("budget-category-left");
    expect(over).toHaveTextContent("S$40.00 over");
    expect(over).toHaveClass("text-danger");
  });

  // On a phone the two figures are one sentence, and it can break in two. The
  // no-break space keeps the dot at the start of the second line.
  it("never leaves the dot behind at the end of a line", async () => {
    await renderSheet(july([GROCERIES]));
    expect(row("Groceries").textContent).toContain("S$310.00 spent ·\u00a0S$490.00 left");
  });

  it("fills the bar by how much of the cap is spent, and turns it red when over", async () => {
    await renderSheet(july([GROCERIES, DINING]));
    const bar = (name: string) => within(row(name)).getByTestId("budget-category-bar").firstElementChild;
    expect(bar("Groceries")).toHaveStyle({ width: "38.75%" });
    expect(bar("Groceries")).toHaveClass("bg-accent");
    expect(bar("Dining out")).toHaveStyle({ width: "100%" });
    expect(bar("Dining out")).toHaveClass("bg-danger");
  });

  it("lists an archived category only while the month has a cap or spending for it", async () => {
    await renderSheet(
      july([
        line("cat-hobby", "Old hobby", { archived: true, hasCap: true, capMinor: 10000 }),
        line("cat-gym", "Old gym", { archived: true, spentMinor: 500 }),
        line("cat-club", "Old club", { archived: true }),
      ]),
    );
    expect(rows()).toHaveLength(2);
    expect(within(row("Old hobby")).getByTestId("budget-category-archived")).toHaveTextContent("(archived)");
    expect(within(row("Old gym")).getByTestId("budget-category-archived")).toBeInTheDocument();
    expect(screen.queryByText("Old club")).not.toBeInTheDocument();
  });

  // Reads each figure off the screen and adds them up, as a person checking
  // the page would.
  it("adds up to Spent together with the others and Uncategorised", async () => {
    await renderSheet(
      july([GROCERIES, DINING, PETS, line("cat-gym", "Old gym", { archived: true, spentMinor: 19350 })], {
        uncategorisedCount: 1,
        uncategorisedSpentMinor: 100,
        spentMinor: 90650,
      }),
    );
    const spent = rows().map((each) => within(each).getByTestId("budget-category-spent").textContent ?? "");
    expect(spent).toHaveLength(5);
    expect(spent.reduce((sum, text) => sum + Number(text.replace(/\D/g, "")), 0)).toBe(90650);
  });

  it("shows Uncategorised spending with no cap, and only a way to sort it", async () => {
    await renderSheet([july([GROCERIES], { uncategorisedCount: 1, uncategorisedSpentMinor: 100 })]);
    expect(within(row("Uncategorised")).getByTestId("budget-category-spent")).toHaveTextContent("S$1.00");
    expect(within(row("Uncategorised")).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(row("Uncategorised")).getByRole("button")).toHaveTextContent("Sort these");
  });

  // An expense with no exchange rate adds nothing to Spent, and still needs a
  // category.
  it("shows Uncategorised with nothing spent when none of it could be converted", async () => {
    await renderSheet(july([GROCERIES], { uncategorisedCount: 1 }));
    expect(within(row("Uncategorised")).getByTestId("budget-category-spent")).toHaveTextContent("S$0.00");
    expect(within(row("Uncategorised")).getByRole("button", { name: "Sort these" })).toBeInTheDocument();
  });

  it("has no Uncategorised row when everything has a category", async () => {
    await renderSheet(july([GROCERIES]));
    expect(rows()).toHaveLength(1);
  });
});

describe("Sort these", () => {
  const COFFEE = {
    id: "tx-coffee",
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
    amount: { amountMinor: 100, currency: "SGD" },
    receivedAmount: null,
    beforeFromAccountOpeningBalance: false,
    beforeToAccountOpeningBalance: null,
  };
  const LIST = "/api/v1/transactions?kind=expense&category_id=none&month=2026-07";
  const listed = (transactions: unknown[]) =>
    ok({
      transactions,
      nextCursor: null,
      summary: { currency: "SGD", month: "2026-07", count: 1, spentMinor: 100, excludedNoRate: [] },
    });
  const BEFORE = july([GROCERIES], { uncategorisedCount: 1, uncategorisedSpentMinor: 100 });
  const AFTER = july([{ ...GROCERIES, spentMinor: 31100 }]);
  const ROUTES = {
    "GET /api/v1/currencies": ok({ currencies: [] }),
    [`GET ${LIST}`]: [listed([COFFEE]), listed([])],
    "PATCH /api/v1/transactions/tx-coffee": ok({ ...COFFEE, categoryId: "cat-groceries" }),
  };
  const spentOn = (name: string) => within(row(name)).getByTestId("budget-category-spent");
  const sortButton = () => screen.queryByRole("button", { name: "Sort these" });

  function open() {
    act(() => button("Sort these").focus());
    fireEvent.click(button("Sort these"));
  }
  async function sortCoffee() {
    const picker = await screen.findByRole("combobox");
    act(() => picker.focus());
    fireEvent.click(picker);
    fireEvent.click(screen.getByRole("option", { name: "Groceries" }));
    await screen.findByText("All sorted");
  }

  it("gives the spending a category, and the figures on the page follow", async () => {
    const { writes } = await renderSheet([BEFORE, AFTER], ROUTES);
    open();
    await sortCoffee();
    expect(writes()).toEqual([
      { route: "PATCH /api/v1/transactions/tx-coffee", body: { categoryId: "cat-groceries" } },
    ]);
    await waitFor(() => expect(spentOn("Groceries")).toHaveTextContent("S$311.00"));
    // The row is gone from the page, and the dialog stays until it is closed.
    expect(sortButton()).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(button("Close"));
    await waitFor(() => expect(button("+ New category")).toHaveFocus());
  });

  it("moves on from its button when that goes after the dialog has closed", async () => {
    await renderSheet([BEFORE, AFTER], ROUTES);
    const release = holdReplies((method, url) => method === "GET" && url === MONTH);
    open();
    await sortCoffee();
    fireEvent.click(button("Close"));
    await waitFor(() => expect(button("Sort these")).toHaveFocus());
    await act(async () => release());
    await waitFor(() => expect(sortButton()).not.toBeInTheDocument());
    await waitFor(() => expect(button("+ New category")).toHaveFocus());
  });

  it("stays when what is left could not be converted", async () => {
    await renderSheet([BEFORE, { ...AFTER, uncategorisedCount: 1 }], ROUTES);
    open();
    await sortCoffee();
    await waitFor(() => expect(spentOn("Groceries")).toHaveTextContent("S$311.00"));
    expect(spentOn("Uncategorised")).toHaveTextContent("S$0.00");
    fireEvent.click(button("Close"));
    await waitFor(() => expect(button("Sort these")).toHaveFocus());
  });

  // Safari does not give focus to a button that is pressed.
  it("gives focus back to its button when there is more to sort", async () => {
    await renderSheet(BEFORE, ROUTES);
    fireEvent.click(button("Sort these"));
    await screen.findByRole("combobox");
    fireEvent.click(button("Close"));
    await waitFor(() => expect(button("Sort these")).toHaveFocus());
  });

  // The browser's Back works while a dialog is open.
  it("closes when the page moves to another month, and stays closed on the way back", async () => {
    stubFetchRoutes({ [ROSTER]: ok({ categories: [expense(GROCERIES)] }), ...ROUTES });
    let showMonth!: (month: string) => void;
    function SheetForAnyMonth() {
      const [month, setMonth] = useState("2026-07");
      showMonth = setMonth;
      return (
        <UnsavedAmountsProvider>
          <BudgetSheet data={{ ...BEFORE, month }} suggestions={NO_SUGGESTIONS} merge={async () => {}} />
        </UnsavedAmountsProvider>
      );
    }
    renderWithRouter(<SheetForAnyMonth />);
    fireEvent.click(await screen.findByRole("button", { name: "Sort these" }));
    await screen.findByRole("combobox");
    act(() => showMonth("2026-06"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => showMonth("2026-07"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("leaves a cap that could not be saved as it was typed", async () => {
    await renderSheet(BEFORE, ROUTES);
    typeCap("Groceries", "12x");
    open();
    await screen.findByRole("combobox");
    fireEvent.click(button("Close"));
    expect(cap("Groceries")).toHaveValue("12x");
    expect(cap("Groceries")).toHaveAttribute("aria-invalid", "true");
  });
});

describe("a cap", () => {
  it("is saved on its own, and cleared by leaving it blank", async () => {
    const { writes } = await renderSheet(july([GROCERIES, DINING]), {
      [`PATCH ${MONTH}`]: [
        ok(july([{ ...GROCERIES, capMinor: 90000 }, DINING])),
        ok(july([line("cat-groceries", "Groceries"), DINING])),
      ],
    });

    typeCap("Groceries", "900");
    pressEnter(cap("Groceries"));
    await waitFor(() => expect(cap("Groceries")).toHaveValue("900.00"));
    typeCap("Groceries", "");
    pressEnter(cap("Groceries"));
    await waitFor(() => expect(within(row("Groceries")).queryByTestId("budget-category-left")).not.toBeInTheDocument());

    expect(writes()).toEqual([
      { route: `PATCH ${MONTH}`, body: { caps: [{ categoryId: "cat-groceries", capMinor: 90000 }] } },
      { route: `PATCH ${MONTH}`, body: { clearCaps: ["cat-groceries"] } },
    ]);
  });

  it("moves to the next cap on Enter with its number selected, and stays on the last", async () => {
    await renderSheet(july([GROCERIES, DINING]));
    act(() => cap("Groceries").focus());

    pressEnter(cap("Groceries"));
    expect(cap("Dining out")).toHaveFocus();
    // Selected, so that typing replaces it instead of adding to it.
    expect([cap("Dining out").selectionStart, cap("Dining out").selectionEnd]).toEqual([0, "300.00".length]);

    pressEnter(cap("Dining out"));
    expect(cap("Dining out")).toHaveFocus();
  });

  it.each([
    ["abc", 'Enter a cap for "Groceries" as a number, or leave it blank for no cap.'],
    ["-1", 'A cap can\'t be negative. Check "Groceries".'],
    ["99999999999999999", "The most a cap can be is S$1,000,000,000,000.00."],
  ])("refuses %s with its own message, and sends nothing", async (typed, message) => {
    const { writes } = await renderSheet(july([GROCERIES, DINING]));
    typeCap("Groceries", typed);
    pressEnter(cap("Groceries"));
    expect(cap("Groceries")).toHaveAccessibleDescription(message);
    expect(cap("Groceries")).toHaveFocus();
    expect(writes()).toEqual([]);
  });
});

describe("clearing the last figure of an archived category", () => {
  const HOBBY = line("cat-hobby", "Old hobby", { archived: true, hasCap: true, capMinor: 10000 });
  const HOBBY_CLEARED = line("cat-hobby", "Old hobby", { archived: true });

  async function clearHobbySlowly() {
    await renderSheet(july([GROCERIES, HOBBY]), { [`PATCH ${MONTH}`]: ok(july([GROCERIES, HOBBY_CLEARED])) });
    const release = holdReplies((method) => method === "PATCH");
    typeCap("Old hobby", "");
    pressEnter(cap("Old hobby"));
    return release;
  }

  it("moves on to where it can be restored, because its row goes", async () => {
    const release = await clearHobbySlowly();
    await act(async () => release());
    await waitFor(() => expect(button("Archived categories (1)")).toHaveFocus());
    expect(rows()).toHaveLength(1);
  });

  it("leaves someone in the cap they went on to", async () => {
    const release = await clearHobbySlowly();
    typeCap("Groceries", "9");
    await act(async () => release());
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(cap("Groceries")).toHaveFocus();
    expect(cap("Groceries")).toHaveValue("9");
  });

  // Its spending keeps the row on the month.
  it("stays in the cap when the row stays", async () => {
    const spent = { spentMinor: 500 };
    await renderSheet(july([{ ...HOBBY, ...spent }]), { [`PATCH ${MONTH}`]: ok(july([{ ...HOBBY_CLEARED, ...spent }])) });
    typeCap("Old hobby", "");
    pressEnter(cap("Old hobby"));
    await waitFor(() => expect(within(row("Old hobby")).queryByTestId("budget-category-left")).not.toBeInTheDocument());
    expect(cap("Old hobby")).toHaveFocus();
  });
});

describe("+ New category", () => {
  const WITH_PETS = july([GROCERIES, line("cat-pets", "Pet food")]);

  async function openNewCategory(...sheet: Parameters<typeof renderSheet>) {
    const rendered = await renderSheet(...sheet);
    fireEvent.click(button("+ New category"));
    const field = screen.getByLabelText("New category name");
    expect(field).toHaveFocus();
    return { ...rendered, field, type: (name: string) => fireEvent.change(field, { target: { value: name } }) };
  }

  it("creates the category and moves to its cap", async () => {
    const { writes, field, type } = await openNewCategory([july([GROCERIES]), WITH_PETS], {
      "POST /api/v1/categories": {
        status: 201,
        body: { category: { id: "cat-pets", name: "Pet food", kind: "expense", archived: false } },
      },
    });
    type(" Pet food ");
    submitName(field);

    await waitFor(() => expect(cap("Pet food")).toHaveFocus());
    expect(writes()).toEqual([{ route: "POST /api/v1/categories", body: { name: "Pet food", kind: "expense" } }]);
    expect(screen.queryByLabelText("New category name")).not.toBeInTheDocument();
  });

  it("does not pull a person back who has gone on to another cap", async () => {
    let answer!: () => void;
    const created = new Promise<void>((resolve) => (answer = resolve));
    const { field, type } = await openNewCategory([july([GROCERIES]), WITH_PETS]);
    const answered = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (init?.method !== "POST") return answered(input, init);
      await created;
      return new Response(
        JSON.stringify({ category: { id: "cat-pets", name: "Pet food", kind: "expense", archived: false } }),
        { status: 201 },
      );
    });
    type("Pet food");
    submitName(field);
    typeCap("Groceries", "9");
    await act(async () => answer());

    await waitFor(() => expect(row("Pet food")).toBeInTheDocument());
    expect(cap("Groceries")).toHaveFocus();
    expect(cap("Groceries")).toHaveValue("9");
  });

  it("offers to restore an archived category of that name instead of creating a second one", async () => {
    const { writes, field, type } = await openNewCategory([july([GROCERIES, PETS_ARCHIVED]), WITH_PETS], {
      "POST /api/v1/categories/cat-pets/restore": ok({}),
    });
    type("pet FOOD");
    expect(await screen.findByRole("button", { name: 'Restore "Pet food"' })).toBeInTheDocument();
    submitName(field);

    await waitFor(() => expect(cap("Pet food")).toHaveFocus());
    expect(writes().map((write) => write.route)).toEqual(["POST /api/v1/categories/cat-pets/restore"]);
  });

  it.each([
    ["gifts", '"Gifts" is already an income category. Choose another name.'],
    ["groceries", '"Groceries" is already a category name in this household.'],
  ])("explains that %s is taken, and sends nothing", async (typed, message) => {
    const { writes, field, type } = await openNewCategory(july([GROCERIES]), {
      [ROSTER]: ok({ categories: [expense(GROCERIES), income("inc-gifts", "Gifts")] }),
    });
    type(typed);
    await waitFor(() => expect(field).toHaveAccessibleDescription(message));
    submitName(field);
    expect(writes()).toEqual([]);
    expect(field).toHaveValue(typed);
  });

  it("keeps the name and shows the reason when the server refuses it", async () => {
    const { field, type } = await openNewCategory(july([GROCERIES]), {
      "POST /api/v1/categories": refused(409, "A category with that name already exists."),
    });
    type("Pet food");
    submitName(field);
    await waitFor(() => expect(field).toHaveAccessibleDescription("A category with that name already exists."));
    expect(field).toHaveValue("Pet food");
    expectReasonBelowButtons(field, "Add");
  });

  it("closes on Escape and gives the focus back to its button", async () => {
    const { writes, field, type } = await openNewCategory(july([GROCERIES]));
    type("Pet food");
    fireEvent.keyDown(field, { key: "Escape" });
    await waitFor(() => expect(button("+ New category")).toHaveFocus());
    expect(writes()).toEqual([]);
  });
});

describe("the row menu", () => {
  const menuButton = (name: string) => button(`More actions for ${name}`);
  function openMenu(name: string) {
    fireEvent.click(menuButton(name));
    return screen.getByRole("menu");
  }
  const choose = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));

  it("has Rename and Archive, moved between with the arrow keys", async () => {
    await renderSheet(july([GROCERIES]));
    const menu = openMenu("Groceries");
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["Rename", "Archive"]);
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(items[0], { key: "ArrowDown" });
    expect(items[1]).toHaveFocus();
    fireEvent.keyDown(items[1], { key: "ArrowDown" });
    expect(items[0]).toHaveFocus();
  });

  it.each([
    ["Escape", () => fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" })],
    ["a click elsewhere", () => fireEvent.mouseDown(document.body)],
  ])("closes on %s and gives the focus back to its button", async (_, close) => {
    await renderSheet(july([GROCERIES]));
    openMenu("Groceries");
    close();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(menuButton("Groceries")).toHaveFocus();
  });

  // The last row's menu opens past the bottom of the window. Moving to its
  // first item would only bring that item into view.
  it("brings the whole menu into view when it opens", async () => {
    const shown: Element[] = [];
    // jsdom has no layout, and no scrollIntoView.
    Element.prototype.scrollIntoView = function (this: Element) {
      shown.push(this);
    };
    try {
      await renderSheet(july([GROCERIES]));
      const menu = openMenu("Groceries");
      expect(shown).toEqual([menu]);
    } finally {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("renames in place", async () => {
    const renamed = { ...GROCERIES, name: "Food" };
    const { writes } = await renderSheet([july([GROCERIES]), july([renamed])], {
      "PATCH /api/v1/categories/cat-groceries": ok({}),
    });
    openMenu("Groceries");
    choose("Rename");
    const field = screen.getByLabelText("New name for Groceries");
    expect(field).toHaveValue("Groceries");
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "Food " } });
    submitName(field);

    await waitFor(() => expect(row("Food")).toBeInTheDocument());
    expect(writes()).toEqual([{ route: "PATCH /api/v1/categories/cat-groceries", body: { name: "Food" } }]);
    expect(menuButton("Food")).toHaveFocus();
  });

  async function renameGroceriesSlowly() {
    const { writes } = await renderSheet([july([GROCERIES, DINING]), july([{ ...GROCERIES, name: "Food" }, DINING])], {
      "PATCH /api/v1/categories/cat-groceries": ok({}),
    });
    openMenu("Groceries");
    choose("Rename");
    const release = holdReplies((method) => method === "PATCH");
    const field = screen.getByLabelText("New name for Groceries");
    fireEvent.change(field, { target: { value: "Food" } });
    submitName(field);
    return { writes, release };
  }

  // Moving the cursor out of a cap saves it, half typed or not.
  it("leaves someone in the cap they went on to when the rename finishes", async () => {
    const { writes, release } = await renameGroceriesSlowly();
    typeCap("Dining out", "4");
    await act(async () => release());

    await waitFor(() => expect(row("Food")).toBeInTheDocument());
    expect(cap("Dining out")).toHaveFocus();
    expect(cap("Dining out")).toHaveValue("4");
    expect(writes()).toHaveLength(1);
  });

  it("moves on to the menu when the rename was sent from its Save button", async () => {
    const { release } = await renameGroceriesSlowly();
    act(() => button("Cancel").focus());
    await act(async () => release());
    await waitFor(() => expect(menuButton("Food")).toHaveFocus());
  });

  it("sends nothing when the name is left as it was", async () => {
    const { writes } = await renderSheet(july([GROCERIES]));
    openMenu("Groceries");
    choose("Rename");
    submitName(screen.getByLabelText("New name for Groceries"));
    await waitFor(() => expect(screen.queryByLabelText("New name for Groceries")).not.toBeInTheDocument());
    expect(writes()).toEqual([]);
  });

  it("shows why a rename was refused beside the field, and keeps a cap being typed", async () => {
    await renderSheet(july([GROCERIES]), {
      "PATCH /api/v1/categories/cat-groceries": refused(409, "A category with that name already exists."),
    });
    typeCap("Groceries", "abc");
    openMenu("Groceries");
    choose("Rename");
    const field = screen.getByLabelText("New name for Groceries");
    fireEvent.change(field, { target: { value: "Dining out" } });
    submitName(field);
    await waitFor(() => expect(field).toHaveAccessibleDescription("A category with that name already exists."));
    expect(field).toHaveValue("Dining out");
    expect(cap("Groceries")).toHaveValue("abc");
    expectReasonBelowButtons(field, "Save name");
  });

  it("archives a category, whose row then goes, and moves on to where it can be restored", async () => {
    const { writes } = await renderSheet([july([GROCERIES, line("cat-pets", "Pet food")]), july([GROCERIES, PETS_ARCHIVED])], {
      "POST /api/v1/categories/cat-pets/archive": ok({}),
    });
    openMenu("Pet food");
    choose("Archive");
    await waitFor(() => expect(button("Archived categories (1)")).toHaveFocus());
    expect(rows()).toHaveLength(1);
    expect(writes().map((write) => write.route)).toEqual(["POST /api/v1/categories/cat-pets/archive"]);
  });

  it("offers Restore, and nothing else, on an archived category that still has a cap", async () => {
    const hobby = line("cat-hobby", "Old hobby", { archived: true, hasCap: true, capMinor: 10000 });
    const { writes } = await renderSheet([july([hobby]), july([{ ...hobby, archived: false }])], {
      "POST /api/v1/categories/cat-hobby/restore": ok({}),
    });
    const menu = openMenu("Old hobby");
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Restore"]);
    choose("Restore");
    await waitFor(() => expect(screen.queryByTestId("budget-category-archived")).not.toBeInTheDocument());
    expect(writes()).toHaveLength(1);
  });

  it("says why on the row when archiving is refused", async () => {
    await renderSheet(july([GROCERIES]), {
      "POST /api/v1/categories/cat-groceries/archive": refused(500, "Something broke."),
    });
    openMenu("Groceries");
    choose("Archive");
    expect(await within(row("Groceries")).findByRole("alert")).toBeInTheDocument();
  });
});

describe("the closed sections", () => {
  it("are left out when there is nothing in them", async () => {
    await renderSheet(july([GROCERIES]));
    expect(screen.queryByRole("button", { name: /^(Archived|Income) categories/ })).not.toBeInTheDocument();
  });

  it("start closed, say how many they hold, and open on a press", async () => {
    await renderSheet(july([GROCERIES, PETS_ARCHIVED, line("cat-club", "Old club", { archived: true })]), {
      [ROSTER]: ok({ categories: [income("inc-salary", "Salary")] }),
    });
    const archived = button("Archived categories (2)");
    expect(await screen.findByRole("button", { name: "Income categories (1)" })).toHaveAttribute("aria-expanded", "false");
    expect(archived).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Pet food")).not.toBeInTheDocument();
    fireEvent.click(archived);
    expect(archived).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Pet food")).toBeInTheDocument();
    expect(screen.getByText("Old club")).toBeInTheDocument();
  });

  it("restore an archived category, and move to its cap", async () => {
    const { writes } = await renderSheet([july([PETS_ARCHIVED]), july([line("cat-pets", "Pet food")])], {
      "POST /api/v1/categories/cat-pets/restore": ok({}),
    });
    fireEvent.click(button("Archived categories (1)"));
    act(() => button("Restore Pet food").focus());
    fireEvent.click(button("Restore Pet food"));
    await waitFor(() => expect(cap("Pet food")).toHaveFocus());
    expect(writes()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /^Archived categories/ })).not.toBeInTheDocument();
  });

  it("say why when a restore is refused", async () => {
    await renderSheet(july([PETS_ARCHIVED]), {
      "POST /api/v1/categories/cat-pets/restore": refused(409, "A category with that name already exists."),
    });
    fireEvent.click(button("Archived categories (1)"));
    fireEvent.click(button("Restore Pet food"));
    expect(await screen.findByRole("alert")).toHaveTextContent("A category with that name already exists.");
  });

  it("offer Rename and Archive on a live income category, and Restore on an archived one", async () => {
    const SALARY = income("inc-salary", "Salary");
    const { writes } = await renderSheet(july([GROCERIES]), {
      [ROSTER]: [
        ok({ categories: [SALARY, income("inc-gifts", "Gifts", true)] }),
        ok({ categories: [{ ...SALARY, archived: true }, income("inc-gifts", "Gifts", true)] }),
      ],
      "POST /api/v1/categories/inc-salary/archive": ok({}),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Income categories (2)" }));
    expect(screen.queryByLabelText("Cap for Salary")).not.toBeInTheDocument();
    expect(button("Restore Gifts")).toBeInTheDocument();
    fireEvent.click(button("More actions for Salary"));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Rename", "Archive"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive" }));
    await waitFor(() => expect(button("Restore Salary")).toHaveFocus());
    expect(writes()).toHaveLength(1);
  });

  it("say so, with a way to try again, when the income categories cannot be loaded", async () => {
    await renderSheet(july([GROCERIES]), {
      [ROSTER]: [refused(500, "Something broke."), ok({ categories: [income("inc-salary", "Salary")] })],
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your categories.");
    fireEvent.click(button("Try again"));
    expect(await screen.findByRole("button", { name: "Income categories (1)" })).toBeInTheDocument();
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
