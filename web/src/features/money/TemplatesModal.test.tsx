// The Templates dialog: the built-in templates and the household's own, and
// the preview each one shows before it is used. Rendered through
// renderWithRouter for a fresh QueryClient and stubFetchRoutes for every
// request, so each test asserts the exact writes sent rather than calls on a
// mocked hook.
import { useState } from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "../../test/renderWithRouter";
import { holdReplies, stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import { TemplatesModal } from "./TemplatesModal";
import type { BudgetPreset } from "./budgetPresetSchemas";
import type { BudgetMonthResponse, Category } from "./budgetSchemas";
import { formatMoney } from "./formatMoney";

afterEach(() => {
  vi.unstubAllGlobals();
});

function category(id: string, name: string, overrides: Partial<Category> = {}): Category {
  return { id, name, kind: "expense", archived: false, ...overrides };
}

const GROCERIES = category("cat-groceries", "Groceries");
const DINING = category("cat-dining", "Dining out");
const TRANSPORT = category("cat-transport", "Transport");
const PETS_ARCHIVED = category("cat-pets", "Pet food", { archived: true });
const PETS_RESTORED = { ...PETS_ARCHIVED, archived: false };

// All ten categories the built-in templates name.
const ALL_BUILT_IN = [
  GROCERIES,
  DINING,
  TRANSPORT,
  category("cat-kids", "Kids & school"),
  category("cat-insurance", "Insurance"),
  category("cat-utilities", "Utilities"),
  category("cat-petrol", "Petrol"),
  category("cat-household", "Household"),
  category("cat-giving", "Giving"),
  category("cat-fun", "Fun & hobbies"),
];

const NORMAL_MONTH: BudgetPreset = {
  id: "preset-normal",
  name: "Normal month",
  expectedIncomeMinor: 950000,
  lines: [
    { categoryId: GROCERIES.id, capMinor: 90000 },
    { categoryId: TRANSPORT.id, capMinor: 0 },
    { categoryId: PETS_ARCHIVED.id, capMinor: 5000 },
  ],
  // The server's own figures count the archived category too.
  categoryCount: 3,
  totalMinor: 95000,
  createdAt: "2026-11-01T09:00:00Z",
  updatedAt: "2026-11-01T09:00:00Z",
};

const HOLIDAY_MONTH: BudgetPreset = {
  ...NORMAL_MONTH,
  id: "preset-holiday",
  name: "Holiday month",
  expectedIncomeMinor: null,
  lines: [{ categoryId: GROCERIES.id, capMinor: 520000 }],
  categoryCount: 1,
  totalMinor: 520000,
};

type MonthCategory = BudgetMonthResponse["categories"][number];

function capped(from: Category, capMinor: number, overrides: Partial<MonthCategory> = {}): MonthCategory {
  return {
    categoryId: from.id,
    name: from.name,
    archived: from.archived,
    capMinor,
    hasCap: true,
    spentMinor: 0,
    over: false,
    ...overrides,
  };
}

const NINE_CAPS = Array.from({ length: 9 }, (_, i) => capped(category(`cat-${i}`, `Category ${i}`), 10000));

function july(overrides: Partial<BudgetMonthResponse> = {}): BudgetMonthResponse {
  return {
    currency: "SGD",
    month: "2026-07",
    budget: { expectedIncomeMinor: 800000, lines: [] },
    categories: NINE_CAPS,
    budgetedMinor: 90000,
    spentMinor: 0,
    remainingMinor: 90000,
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
    ...overrides,
  };
}

const EMPTY_JULY = july({ budget: null, categories: [capped(GROCERIES, 0, { hasCap: false })], budgetedMinor: 0 });

const PRESETS_URL = "/api/v1/budget-presets";
const ROSTER_URL = "/api/v1/categories?includeArchived=true";

function presetList(...presets: BudgetPreset[]): RouteResponse {
  return { status: 200, body: { presets } };
}

function roster(...categories: Category[]): RouteResponse {
  return { status: 200, body: { categories } };
}

function refusal(status: number, code: string, message: string): RouteResponse {
  return { status, body: { error: { code, message } } };
}

const NOT_FOUND = refusal(404, "NOT_FOUND", "That could not be found.");
const NAME_TAKEN = refusal(409, "BUDGET_PRESET_NAME_TAKEN", "A template with that name already exists.");

function renderDialog({
  month = july(),
  routes = {},
}: { month?: BudgetMonthResponse; routes?: Record<string, RouteResponse | RouteResponse[]> } = {}) {
  const onClose = vi.fn();
  const fetchMock = stubFetchRoutes({
    [`GET ${PRESETS_URL}`]: presetList(HOLIDAY_MONTH, NORMAL_MONTH),
    [`GET ${ROSTER_URL}`]: roster(...ALL_BUILT_IN, PETS_ARCHIVED),
    // Read again by a template that has no income of its own.
    "GET /api/v1/budgets/2026-07": { status: 200, body: month },
    ...routes,
  });
  const { queryClient } = renderWithRouter(<TemplatesModal month={month} symbol="S$" onUsed={() => {}} onClose={onClose} />);
  return { fetchMock, onClose, queryClient };
}

// A route that records the body it was sent.
function recording(response: RouteResponse): { route: RouteResponse; sent: unknown[] } {
  const sent: unknown[] = [];
  return { route: { ...response, capture: (body) => sent.push(body) }, sent };
}

// Holds back the answer to any write to `url`. Call it once the dialog is
// rendered; the function it returns lets the answer through.
function holdWrites(url: string, response: RouteResponse): () => Promise<void> {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const stubbedFetch = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) !== url || init?.method === undefined) return stubbedFetch(input, init);
    await released;
    return new Response(JSON.stringify(response.body), { status: response.status });
  });
  return () => act(async () => release());
}

function writes(fetchMock: ReturnType<typeof stubFetchRoutes>): string[] {
  return fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? "GET").toUpperCase() !== "GET")
    .map(([input, init]) => `${(init?.method ?? "GET").toUpperCase()} ${String(input)}`);
}

// A request starts a few microtasks after the click, so a test that says none
// was sent has to let them run first.
const letRequestsStart = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

async function rowFor(name: string): Promise<HTMLElement> {
  const row = (await screen.findByText(name)).closest("li");
  if (!row) throw new Error(`no row holds "${name}"`);
  return row;
}

async function press(name: string, button: string) {
  fireEvent.click(within(await rowFor(name)).getByRole("button", { name: button }));
}

// Opens a template's preview and waits for its categories to load.
async function openPreview(name: string) {
  await press(name, "Use");
  await screen.findByRole("heading", { name });
  await waitFor(() => expect(screen.queryByText("Loading…")).not.toBeInTheDocument());
}

const backButton = () => screen.getByRole("button", { name: "Back to templates" });
const useForJuly = () => screen.getByRole("button", { name: "Use for July 2026" });

// "Groceries S$900.00" for each cap in the preview.
function previewedCaps(): string[] {
  const list = screen.queryByRole("list", { name: "Caps" });
  return list ? within(list).getAllByRole("listitem").map((item) => item.textContent ?? "") : [];
}

// The caps of a PUT, written the way the preview writes them.
function capsIn(body: unknown): string[] {
  const { lines } = body as { lines: { categoryId: string; capMinor: number }[] };
  const nameOf = (id: string) => [...ALL_BUILT_IN, PETS_ARCHIVED].find((c) => c.id === id)?.name;
  return lines.map((line) => `${nameOf(line.categoryId)}${formatMoney(line.capMinor, "SGD", "S$")}`);
}

describe("TemplatesModal: the list", () => {
  it("holds the built-in templates and the household's own, newest first", async () => {
    renderDialog();

    await rowFor("Normal month");
    const names = screen.getAllByRole("listitem").map((item) => item.querySelector("p")?.textContent);
    expect(names).toEqual(["Family of four", "50 / 30 / 20", "Holiday month", "Normal month"]);
    expect(screen.getByRole("dialog", { name: "Templates" })).toBeInTheDocument();
  });

  it("counts only the live categories a template caps", async () => {
    renderDialog();

    expect(await screen.findByText("2 categories · S$900.00")).toBeInTheDocument();
    expect(within(await rowFor("Holiday month")).getByText("1 category · S$5,200.00")).toBeInTheDocument();
  });

  it("says how to make one when there are none", async () => {
    renderDialog({ routes: { [`GET ${PRESETS_URL}`]: presetList() } });

    expect(
      await screen.findByText(
        "No templates of your own yet. Set up a month the way you like it, then save it as a template.",
      ),
    ).toBeInTheDocument();
  });

  it("says the list failed to load, and Try again loads it", async () => {
    renderDialog({
      routes: {
        [`GET ${PRESETS_URL}`]: [refusal(500, "INTERNAL", "Something broke."), presetList(NORMAL_MONTH)],
      },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your templates.");
    expect(screen.queryByText(/No templates of your own yet/)).not.toBeInTheDocument();
    // The built-in ones need no request, so they are still offered.
    expect(screen.getByText("Family of four")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Normal month")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("closes from its ✕ button", async () => {
    const { onClose } = renderDialog();

    await rowFor("Normal month");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("TemplatesModal: using a template", () => {
  it("shows the caps first and sends nothing, then sends exactly what it showed and closes", async () => {
    const put = recording({ status: 200, body: { budget: { expectedIncomeMinor: 950000, lines: [] } } });
    const { fetchMock, onClose } = renderDialog({ routes: { "PUT /api/v1/budgets/2026-07": put.route } });

    await openPreview("Normal month");

    expect(previewedCaps()).toEqual(["GroceriesS$900.00", "TransportS$0.00"]);
    expect(screen.getByText("S$9,500.00")).toBeInTheDocument();
    await letRequestsStart();
    expect(writes(fetchMock)).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(useForJuly());

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(put.sent).toEqual([
      {
        expectedIncomeMinor: 950000,
        lines: [
          { categoryId: GROCERIES.id, capMinor: 90000 },
          { categoryId: TRANSPORT.id, capMinor: 0 },
        ],
      },
    ]);
    expect(writes(fetchMock)).toEqual(["PUT /api/v1/budgets/2026-07"]);
  });

  it("says what it replaces: the month's caps, and its income when that changes", async () => {
    renderDialog();

    await openPreview("Normal month");

    expect(screen.getByText("This replaces July's 9 caps.")).toBeInTheDocument();
    expect(screen.getByText("Expected income changes from S$8,000.00 to S$9,500.00.")).toBeInTheDocument();
  });

  it("counts a cap of 0 as a cap it replaces, and a category with no cap as none", async () => {
    renderDialog({
      month: july({ categories: [capped(GROCERIES, 0), capped(DINING, 0, { hasCap: false })] }),
    });

    await openPreview("Family of four");

    expect(screen.getByText("This replaces July's 1 cap.")).toBeInTheDocument();
  });

  it("says nothing about replacing when the month has no caps and no income", async () => {
    renderDialog({ month: EMPTY_JULY });

    await openPreview("Normal month");

    expect(screen.queryByText(/This replaces/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Expected income changes/)).not.toBeInTheDocument();
  });

  it("keeps the month's income when the template has none", async () => {
    const put = recording({ status: 200, body: { budget: { expectedIncomeMinor: 800000, lines: [] } } });
    const { onClose } = renderDialog({ routes: { "PUT /api/v1/budgets/2026-07": put.route } });

    await openPreview("Holiday month");
    expect(screen.getByText("S$8,000.00")).toBeInTheDocument();
    fireEvent.click(useForJuly());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(put.sent).toEqual([
      { expectedIncomeMinor: 800000, lines: [{ categoryId: GROCERIES.id, capMinor: 520000 }] },
    ]);
  });

  // Saving refreshes the month before the dialog closes. Read live, the
  // sentence would then count the caps it had just written.
  it("goes on describing the month it replaced until the dialog closes", async () => {
    const saved = july({ categories: [...NINE_CAPS, capped(GROCERIES, 90000)] });
    function PageWithRefresh() {
      const [month, setMonth] = useState(july());
      return (
        <>
          <button onClick={() => setMonth(saved)}>Month refreshed</button>
          <TemplatesModal month={month} symbol="S$" onUsed={() => {}} onClose={() => {}} />
        </>
      );
    }
    stubFetchRoutes({
      [`GET ${PRESETS_URL}`]: presetList(NORMAL_MONTH),
      [`GET ${ROSTER_URL}`]: roster(...ALL_BUILT_IN),
    });
    renderWithRouter(<PageWithRefresh />);
    await openPreview("Normal month");
    const answer = holdWrites("/api/v1/budgets/2026-07", refusal(500, "INTERNAL", "Something broke."));

    fireEvent.click(useForJuly());
    fireEvent.click(screen.getByText("Month refreshed"));
    expect(screen.getByText("This replaces July's 9 caps.")).toBeInTheDocument();
    expect(useForJuly()).toBeDisabled();

    // A refused save leaves the dialog open, so it is back to the live month.
    await answer();
    expect(await screen.findByText("This replaces July's 10 caps.")).toBeInTheDocument();
  });

  it("goes back to the list without sending anything, with focus on the Use that was pressed", async () => {
    const { fetchMock } = renderDialog();

    const use = within(await rowFor("Normal month")).getByRole("button", { name: "Use" });
    use.focus();
    fireEvent.click(use);
    expect(await screen.findByRole("heading", { name: "Normal month" })).toHaveFocus();
    fireEvent.click(backButton());

    expect(screen.queryByRole("button", { name: "Use for July 2026" })).not.toBeInTheDocument();
    expect(use).toHaveFocus();
    await letRequestsStart();
    expect(writes(fetchMock)).toEqual([]);
  });

  it("keeps the preview open and says why when the month could not be saved", async () => {
    const { onClose } = renderDialog({
      routes: { "PUT /api/v1/budgets/2026-07": refusal(422, "INVALID_MONTH", "That month is too far ahead.") },
    });

    await openPreview("Normal month");
    fireEvent.click(useForJuly());

    expect(await screen.findByRole("alert")).toHaveTextContent("That month is too far ahead.");
    expect(useForJuly()).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  // Leaving now would hide a refusal, or close the dialog under whatever the
  // person had moved on to.
  it("stays on the preview while the month is being saved, so a refusal is seen", async () => {
    renderDialog();
    await openPreview("Normal month");
    const answer = holdWrites("/api/v1/budgets/2026-07", refusal(500, "INTERNAL", "Something broke."));

    fireEvent.click(useForJuly());
    expect(backButton()).toBeDisabled();

    await answer();
    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke.");
    expect(backButton()).toBeEnabled();
  });

  // Closing the dialog does not stop the save, so its answer can arrive when
  // the person has opened the dialog again for something else.
  it("leaves a reopened dialog open when the save sent before it was closed succeeds", async () => {
    function Page() {
      const [isOpen, setIsOpen] = useState(true);
      return (
        <>
          <button onClick={() => setIsOpen(true)}>Reopen</button>
          {isOpen && <TemplatesModal month={july()} symbol="S$" onUsed={() => {}} onClose={() => setIsOpen(false)} />}
        </>
      );
    }
    stubFetchRoutes({
      [`GET ${PRESETS_URL}`]: presetList(NORMAL_MONTH),
      [`GET ${ROSTER_URL}`]: roster(...ALL_BUILT_IN),
    });
    const { queryClient } = renderWithRouter(<Page />);
    const refresh = vi.spyOn(queryClient, "invalidateQueries");
    await openPreview("Normal month");
    const answer = holdWrites("/api/v1/budgets/2026-07", {
      status: 200,
      body: { budget: { expectedIncomeMinor: 950000, lines: [] } },
    });

    fireEvent.click(useForJuly());
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Reopen"));
    await answer();

    // The month was still saved, so the page must still hear about it.
    await waitFor(() => expect(refresh).toHaveBeenCalledWith({ queryKey: ["budget"] }));
    await letRequestsStart();
    expect(screen.getByRole("dialog", { name: "Templates" })).toBeInTheDocument();
  });

  it("sends what it shows after a refresh, not what it showed before", async () => {
    const put = recording({ status: 200, body: { budget: { expectedIncomeMinor: 950000, lines: [] } } });
    const { onClose, queryClient } = renderDialog({
      routes: {
        [`GET ${ROSTER_URL}`]: [
          roster(GROCERIES, TRANSPORT, PETS_ARCHIVED),
          roster(GROCERIES, { ...TRANSPORT, archived: true }, PETS_RESTORED),
        ],
        "PUT /api/v1/budgets/2026-07": put.route,
      },
    });
    await openPreview("Normal month");
    expect(previewedCaps()).toEqual(["GroceriesS$900.00", "TransportS$0.00"]);

    await act(() => queryClient.invalidateQueries({ queryKey: ["categories"] }));
    await waitFor(() => expect(previewedCaps()).toEqual(["GroceriesS$900.00", "Pet foodS$50.00"]));
    fireEvent.click(useForJuly());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(put.sent.map(capsIn)).toEqual([["GroceriesS$900.00", "Pet foodS$50.00"]]);
  });

  // Without the roster an archived category looks like one that never existed.
  it("cannot be used until the categories load, says when they fail, and Try again loads them", async () => {
    renderDialog({
      routes: { [`GET ${ROSTER_URL}`]: [refusal(500, "INTERNAL", "Something broke."), roster(GROCERIES)] },
    });

    await openPreview("Holiday month");

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your categories.");
    expect(screen.queryByRole("button", { name: "Use for July 2026" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(previewedCaps()).toEqual(["GroceriesS$5,200.00"]));
    expect(useForJuly()).toBeEnabled();
  });
});

describe("TemplatesModal: 50 / 30 / 20", () => {
  it("asks for the income when the month has none, then splits and sends what was typed", async () => {
    const put = recording({ status: 200, body: { budget: { expectedIncomeMinor: 800000, lines: [] } } });
    const { onClose } = renderDialog({
      month: EMPTY_JULY,
      routes: { "PUT /api/v1/budgets/2026-07": put.route },
    });

    await openPreview("50 / 30 / 20");
    expect(screen.getByLabelText("Expected income")).toHaveAccessibleDescription(
      "Enter your expected income and we'll split it 50/30/20",
    );
    expect(useForJuly()).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Expected income"), { target: { value: "8,000" } });
    const shown = previewedCaps();
    expect(shown).toHaveLength(10);
    fireEvent.click(useForJuly());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(put.sent).toEqual([expect.objectContaining({ expectedIncomeMinor: 800000 })]);
    expect(put.sent.map(capsIn)).toEqual([shown]);
  });

  it("holds the typed income still while it is being saved", async () => {
    renderDialog({ month: EMPTY_JULY });
    await openPreview("50 / 30 / 20");
    const field = screen.getByLabelText("Expected income");
    fireEvent.change(field, { target: { value: "8,000" } });
    const answer = holdWrites("/api/v1/budgets/2026-07", refusal(500, "INTERNAL", "Something broke."));

    fireEvent.click(useForJuly());
    expect(field).toHaveAttribute("readonly");

    await answer();
    await waitFor(() => expect(field).not.toHaveAttribute("readonly"));
  });

  it("does not ask when the month has an income", async () => {
    renderDialog();

    await openPreview("50 / 30 / 20");

    expect(screen.queryByLabelText("Expected income")).not.toBeInTheDocument();
    expect(previewedCaps()).toHaveLength(10);
    expect(useForJuly()).toBeEnabled();
  });

  it.each([
    { typed: "abc", message: "Enter income as a number." },
    { typed: "-50", message: "Expected income can't be negative." },
    { typed: "99999999999999999", message: "The most income can be is S$1,000,000,000,000.00." },
    { typed: "0", message: "Enter an income above 0." },
  ])("refuses $typed as an income and says only why", async ({ typed, message }) => {
    renderDialog({ month: EMPTY_JULY });

    await openPreview("50 / 30 / 20");
    const prompt = "Enter your expected income and we'll split it 50/30/20";
    expect(screen.getByLabelText("Expected income")).toHaveAccessibleDescription(prompt);
    expect(screen.getByLabelText("Expected income")).toBeValid();
    fireEvent.change(screen.getByLabelText("Expected income"), { target: { value: typed } });

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Expected income")).toHaveAccessibleDescription(message);
    expect(screen.getByLabelText("Expected income")).toBeInvalid();
    expect(screen.queryByText(prompt)).not.toBeInTheDocument();
    expect(useForJuly()).toBeDisabled();
  });

  // Every share rounds down to nothing, so no category could help.
  it.each([
    { where: "typed", month: EMPTY_JULY, typed: "0.01" },
    { where: "the month's own", month: july({ budget: { expectedIncomeMinor: 1, lines: [] } }), typed: null },
  ])("says an income is too small to split when it is $where", async ({ month, typed }) => {
    renderDialog({ month });

    await openPreview("50 / 30 / 20");
    if (typed) fireEvent.change(screen.getByLabelText("Expected income"), { target: { value: typed } });

    expect(screen.getByText("This income is too small to split.")).toBeInTheDocument();
    expect(screen.queryByText(/^Add or restore a category/)).not.toBeInTheDocument();
    expect(useForJuly()).toBeDisabled();
  });
});

describe("TemplatesModal: categories the household lacks or archived", () => {
  const WITHOUT_DINING = ALL_BUILT_IN.filter((c) => c !== DINING);

  it("Add creates the category and moves its line into the preview, and Use then sends it", async () => {
    const post = recording({ status: 201, body: { category: DINING } });
    const put = recording({ status: 200, body: { budget: { expectedIncomeMinor: 800000, lines: [] } } });
    const { fetchMock, onClose } = renderDialog({
      routes: {
        [`GET ${ROSTER_URL}`]: [roster(...WITHOUT_DINING), roster(...ALL_BUILT_IN)],
        "POST /api/v1/categories": post.route,
        "PUT /api/v1/budgets/2026-07": put.route,
      },
    });

    await openPreview("Family of four");
    expect(previewedCaps()).not.toContain("Dining outS$450.00");

    fireEvent.click(screen.getByRole("button", { name: "Add Dining out" }));

    await waitFor(() => expect(previewedCaps()).toContain("Dining outS$450.00"));
    expect(screen.queryByRole("button", { name: "Add Dining out" })).not.toBeInTheDocument();
    expect(post.sent).toEqual([{ name: "Dining out", kind: "expense" }]);
    expect(writes(fetchMock)).toEqual(["POST /api/v1/categories"]);

    const shown = previewedCaps();
    fireEvent.click(useForJuly());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(put.sent.map(capsIn)).toEqual([shown]);
  });

  it("Restore brings an archived category back and moves its line into the preview", async () => {
    const { fetchMock } = renderDialog({
      routes: {
        [`GET ${ROSTER_URL}`]: [
          roster(...ALL_BUILT_IN, PETS_ARCHIVED),
          roster(...ALL_BUILT_IN, PETS_RESTORED),
        ],
        "POST /api/v1/categories/cat-pets/restore": { status: 200, body: { category: PETS_RESTORED } },
      },
    });

    await openPreview("Normal month");
    expect(previewedCaps()).not.toContain("Pet foodS$50.00");

    fireEvent.click(screen.getByRole("button", { name: "Restore Pet food" }));

    await waitFor(() => expect(previewedCaps()).toContain("Pet foodS$50.00"));
    expect(screen.queryByRole("button", { name: "Restore Pet food" })).not.toBeInTheDocument();
    expect(writes(fetchMock)).toEqual(["POST /api/v1/categories/cat-pets/restore"]);
  });

  it("says why beside the category when adding it is refused", async () => {
    const atLimit = "This household has reached Hearth's limit of 200 categories.";
    renderDialog({
      routes: {
        [`GET ${ROSTER_URL}`]: roster(...WITHOUT_DINING),
        "POST /api/v1/categories": refusal(409, "LIMIT_REACHED", atLimit),
      },
    });

    await openPreview("Family of four");
    fireEvent.click(screen.getByRole("button", { name: "Add Dining out" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(atLimit);
    expect(await rowFor("Dining out")).toContainElement(alert);
  });

  // The server allows one category per name across both kinds, so it would
  // refuse every time.
  it("explains a name an income category holds instead of offering to add it", async () => {
    renderDialog({
      routes: { [`GET ${ROSTER_URL}`]: roster(...WITHOUT_DINING, { ...DINING, kind: "income" }) },
    });

    await openPreview("Family of four");

    expect(await rowFor("Dining out")).toHaveTextContent(
      '"Dining out" is already an income category. Choose another name.',
    );
    expect(screen.queryByRole("button", { name: "Add Dining out" })).not.toBeInTheDocument();
    expect(previewedCaps()).toHaveLength(9);
    expect(useForJuly()).toBeEnabled();
  });

  // Used now, the month would go without the category just asked for.
  it("cannot be used, or left, while a category is still being added", async () => {
    renderDialog({
      routes: { [`GET ${ROSTER_URL}`]: [roster(...WITHOUT_DINING), roster(...ALL_BUILT_IN)] },
    });
    await openPreview("Family of four");
    const answer = holdWrites("/api/v1/categories", { status: 201, body: { category: DINING } });

    fireEvent.click(screen.getByRole("button", { name: "Add Dining out" }));
    expect(useForJuly()).toBeDisabled();
    expect(backButton()).toBeDisabled();

    await answer();
    await waitFor(() => expect(useForJuly()).toBeEnabled());
    expect(backButton()).toBeEnabled();
  });

  // The PUT replaces the whole month, so sending no caps would clear it.
  it("cannot be used while it has no caps, and says why", async () => {
    renderDialog({ routes: { [`GET ${ROSTER_URL}`]: roster() } });

    await openPreview("Family of four");

    expect(useForJuly()).toBeDisabled();
    expect(screen.getByText("Add or restore a category to use this template.")).toBeInTheDocument();
  });

  it("does not suggest adding a category when there is none to add", async () => {
    renderDialog({
      routes: { [`GET ${PRESETS_URL}`]: presetList({ ...NORMAL_MONTH, lines: [] }) },
    });

    await openPreview("Normal month");

    expect(useForJuly()).toBeDisabled();
    expect(screen.getByText("This template has no caps you can use.")).toBeInTheDocument();
  });
});

describe("TemplatesModal: saving the month as a template", () => {
  // One of each case that decides whether a cap belongs in a template.
  const MIXED_CAPS = july({
    categories: [
      capped(GROCERIES, 90000),
      capped(TRANSPORT, 0),
      capped(DINING, 0, { hasCap: false }),
      capped(PETS_ARCHIVED, 5000),
    ],
  });
  const MIXED_CONTENTS = {
    expectedIncomeMinor: 800000,
    lines: [
      { categoryId: GROCERIES.id, capMinor: 90000 },
      { categoryId: TRANSPORT.id, capMinor: 0 },
    ],
  };
  const SAVE_AS = "Save July as a template…";

  async function typeName(name: string) {
    fireEvent.click(await screen.findByRole("button", { name: SAVE_AS }));
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: name } });
  }

  const pressSave = () => fireEvent.click(screen.getByRole("button", { name: "Save template" }));

  it("saves the income and the caps on live categories, a cap of 0 included", async () => {
    const usual = { ...HOLIDAY_MONTH, id: "preset-usual", name: "Usual month" };
    const post = recording({ status: 201, body: { preset: usual } });
    renderDialog({
      month: MIXED_CAPS,
      routes: {
        [`GET ${PRESETS_URL}`]: [presetList(NORMAL_MONTH), presetList(usual, NORMAL_MONTH)],
        [`POST ${PRESETS_URL}`]: post.route,
      },
    });
    await rowFor("Normal month");

    await typeName("  Usual month ");
    pressSave();

    expect(await screen.findByRole("status")).toHaveTextContent("Saved as 'Usual month'.");
    expect(post.sent).toEqual([{ name: "Usual month", ...MIXED_CONTENTS }]);
    expect(await rowFor("Usual month")).toBeInTheDocument();
    expect(screen.queryByLabelText("Template name")).not.toBeInTheDocument();
  });

  it("saves when Enter is pressed in the name field", async () => {
    const { fetchMock } = renderDialog({
      month: MIXED_CAPS,
      routes: { [`POST ${PRESETS_URL}`]: { status: 201, body: { preset: HOLIDAY_MONTH } } },
    });
    await rowFor("Normal month");

    await typeName("Usual month");
    fireEvent.submit(screen.getByLabelText("Template name"));

    await waitFor(() => expect(writes(fetchMock)).toEqual([`POST ${PRESETS_URL}`]));
  });

  it.each([
    { why: "no caps", categories: [capped(GROCERIES, 0, { hasCap: false })] },
    { why: "caps only on archived categories", categories: [capped(PETS_ARCHIVED, 5000)] },
  ])("is disabled, and says so, when the month has $why", async ({ categories }) => {
    renderDialog({ month: july({ categories }) });

    const button = await screen.findByRole("button", { name: SAVE_AS });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("July has no caps to save yet.");
  });

  // Asking before any request is what makes this work at the limit of 200
  // templates, where the server refuses a create before it looks at the name.
  it("asks before replacing a template of that name, and only then sends it", async () => {
    const put = recording({ status: 200, body: { preset: NORMAL_MONTH } });
    const { fetchMock } = renderDialog({
      month: MIXED_CAPS,
      routes: { [`PUT ${PRESETS_URL}/preset-normal`]: put.route },
    });
    await rowFor("Normal month");

    await typeName(" normal MONTH ");
    pressSave();

    expect(await screen.findByText("Replace 'Normal month'?")).toBeInTheDocument();
    await letRequestsStart();
    expect(writes(fetchMock)).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Replace" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Saved as 'Normal month'.");
    // The template keeps its own spelling: replacing is not renaming.
    expect(put.sent).toEqual([{ name: "Normal month", ...MIXED_CONTENTS }]);
    expect(writes(fetchMock)).toEqual([`PUT ${PRESETS_URL}/preset-normal`]);
  });

  // Until the list is here a taken name cannot be seen, and at the limit the
  // server's answer would be about the limit.
  it("waits for the list before it saves, so a taken name is asked about", async () => {
    const { fetchMock } = renderDialog({
      month: MIXED_CAPS,
      routes: { [`POST ${PRESETS_URL}`]: refusal(409, "LIMIT_REACHED", "This household has reached Hearth's limit.") },
    });
    const release = holdReplies((_, url) => url === PRESETS_URL);
    await act(() => screen.findByText("Family of four"));
    await typeName("Normal month");
    pressSave();
    fireEvent.submit(screen.getByLabelText("Template name"));
    await letRequestsStart();
    expect(writes(fetchMock)).toEqual([]);

    await act(async () => release());
    await rowFor("Normal month");
    pressSave();
    expect(await screen.findByText("Replace 'Normal month'?")).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([]);
  });

  it("takes the question away when another name is typed", async () => {
    renderDialog({ month: MIXED_CAPS });
    await rowFor("Normal month");

    await typeName("Normal month");
    pressSave();
    await screen.findByText("Replace 'Normal month'?");
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: "Holiday month" } });

    // Another taken name must be asked about afresh, not replaced by the
    // answer to the last question.
    expect(screen.queryByRole("button", { name: "Replace" })).not.toBeInTheDocument();
  });

  it("asks when only the server knew the name was taken", async () => {
    const { fetchMock } = renderDialog({
      month: MIXED_CAPS,
      routes: {
        [`GET ${PRESETS_URL}`]: [presetList(HOLIDAY_MONTH), presetList(HOLIDAY_MONTH, NORMAL_MONTH)],
        [`POST ${PRESETS_URL}`]: NAME_TAKEN,
      },
    });
    await rowFor("Holiday month");

    await typeName("Normal month");
    pressSave();

    expect(await screen.findByText("Replace 'Normal month'?")).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([`POST ${PRESETS_URL}`]);
  });

  it.each([
    {
      why: "the name is blank",
      response: refusal(422, "BUDGET_PRESET_NAME_REQUIRED", "A template needs a name."),
      message: "A template needs a name.",
    },
    {
      why: "the household is at its limit",
      response: refusal(409, "LIMIT_REACHED", "This household has reached Hearth's limit."),
      message: "This household has reached Hearth's limit.",
    },
  ])("says why beside the name when $why", async ({ response, message }) => {
    renderDialog({ month: MIXED_CAPS, routes: { [`POST ${PRESETS_URL}`]: response } });
    await rowFor("Normal month");

    await typeName("");
    pressSave();

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Template name")).toBeInTheDocument();
  });

  it("sends nothing when Not now is pressed", async () => {
    const { fetchMock } = renderDialog({ month: MIXED_CAPS });
    await rowFor("Normal month");

    await typeName("Usual month");
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));

    expect(screen.queryByLabelText("Template name")).not.toBeInTheDocument();
    await letRequestsStart();
    expect(writes(fetchMock)).toEqual([]);
  });
});

describe("TemplatesModal: renaming", () => {
  const RENAME_NORMAL = `PATCH ${PRESETS_URL}/preset-normal`;
  const nameField = () => screen.getByLabelText("New name for 'Normal month'");

  async function renameNormalTo(name: string) {
    await press("Normal month", "Rename");
    fireEvent.change(nameField(), { target: { value: name } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
  }

  it("renames a template, sending the name trimmed", async () => {
    const renamed = { ...NORMAL_MONTH, name: "Usual month" };
    const patch = recording({ status: 200, body: { preset: renamed } });
    const { fetchMock } = renderDialog({
      routes: {
        [`GET ${PRESETS_URL}`]: [presetList(HOLIDAY_MONTH, NORMAL_MONTH), presetList(HOLIDAY_MONTH, renamed)],
        [RENAME_NORMAL]: patch.route,
      },
    });

    await press("Normal month", "Rename");
    expect(nameField()).toHaveValue("Normal month");
    fireEvent.change(nameField(), { target: { value: "  Usual month  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));

    expect(await screen.findByText("Usual month")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save name" })).not.toBeInTheDocument());
    expect(patch.sent).toEqual([{ name: "Usual month" }]);
    expect(writes(fetchMock)).toEqual([RENAME_NORMAL]);
  });

  it("saves when Enter is pressed in the name field", async () => {
    const { fetchMock } = renderDialog({
      routes: { [RENAME_NORMAL]: { status: 200, body: { preset: NORMAL_MONTH } } },
    });

    await press("Normal month", "Rename");
    fireEvent.submit(nameField());

    await waitFor(() => expect(writes(fetchMock)).toEqual([RENAME_NORMAL]));
  });

  it.each([
    { why: "the name is taken", response: NAME_TAKEN, message: "A template with that name already exists." },
    {
      why: "the name is blank",
      response: refusal(422, "BUDGET_PRESET_NAME_REQUIRED", "A template needs a name."),
      message: "A template needs a name.",
    },
  ])("says why a rename was refused when $why, beside that row", async ({ response, message }) => {
    renderDialog({ routes: { [RENAME_NORMAL]: response } });

    await renameNormalTo("holiday MONTH");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(message);
    // The field stays open to try again.
    expect(nameField().closest("li")).toContainElement(alert);
  });

  it.each([
    { how: "the rename is cancelled", leave: () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })) },
    { how: "a delete is asked for instead", leave: () => press("Holiday month", "Delete") },
  ])("takes a refused rename's message away when $how", async ({ leave }) => {
    renderDialog({ routes: { [RENAME_NORMAL]: NAME_TAKEN } });

    await renameNormalTo("Holiday month");
    await screen.findByRole("alert");
    await leave();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("never shows a refusal that arrives after Cancel, even when the row is being renamed again", async () => {
    renderDialog();
    await rowFor("Normal month");
    const answer = holdWrites(`${PRESETS_URL}/preset-normal`, NAME_TAKEN);

    await renameNormalTo("Holiday month");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await press("Normal month", "Rename");
    await answer();
    await letRequestsStart();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(nameField()).toHaveValue("Normal month");
  });

  it("removes a row someone else already deleted, and says so", async () => {
    renderDialog({
      routes: {
        [`GET ${PRESETS_URL}`]: [presetList(HOLIDAY_MONTH, NORMAL_MONTH), presetList(HOLIDAY_MONTH)],
        [RENAME_NORMAL]: NOT_FOUND,
      },
    });

    await renameNormalTo("Usual month");

    expect(await screen.findByRole("alert")).toHaveTextContent("'Normal month' was already deleted.");
    expect(screen.queryByText("Normal month")).not.toBeInTheDocument();
  });
});

// Each of these takes away the control that was pressed. Without a place to go
// to, the keyboard starts again from the top of the page.
describe("TemplatesModal: where the keyboard goes", () => {
  const MONTH_WITH_CAPS = july({ categories: [capped(GROCERIES, 90000)] });
  const yourTemplates = () => screen.getByRole("heading", { name: "Your templates" });
  const saveJuly = () => screen.getByRole("button", { name: "Save July as a template…" });
  const inRow = async (name: string, button: string) =>
    within(await rowFor(name)).getByRole("button", { name: button });

  function pressOn(button: HTMLElement) {
    act(() => button.focus());
    fireEvent.click(button);
  }
  async function typeName(name: string) {
    await rowFor("Normal month");
    pressOn(saveJuly());
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: name } });
  }

  it("goes to the list once the month is saved as a template", async () => {
    renderDialog({
      month: MONTH_WITH_CAPS,
      routes: { [`POST ${PRESETS_URL}`]: { status: 201, body: { preset: HOLIDAY_MONTH } } },
    });
    await typeName("Usual month");
    pressOn(screen.getByRole("button", { name: "Save template" }));
    await screen.findByRole("status");
    expect(yourTemplates()).toHaveFocus();
  });

  it("goes back to where the form was opened when it is not wanted", async () => {
    renderDialog({ month: MONTH_WITH_CAPS });
    await typeName("Usual month");
    pressOn(screen.getByRole("button", { name: "Not now" }));
    expect(saveJuly()).toHaveFocus();
  });

  it("goes to the answer that replaces nothing, and from there back to the name", async () => {
    renderDialog({ month: MONTH_WITH_CAPS });
    await typeName("Normal month");
    pressOn(screen.getByRole("button", { name: "Save template" }));
    const another = await screen.findByRole("button", { name: "Choose another name" });
    expect(another).toHaveFocus();
    expect(another).toHaveAccessibleDescription("Replace 'Normal month'?");
    pressOn(another);
    expect(screen.getByLabelText("Template name")).toHaveFocus();
  });

  it("goes to the answer that deletes nothing, and from there back to Delete", async () => {
    renderDialog();
    pressOn(await inRow("Normal month", "Delete"));
    const keep = screen.getByRole("button", { name: "Keep it" });
    expect(keep).toHaveFocus();
    expect(keep).toHaveAccessibleDescription(/^Delete the template 'Normal month'\?/);
    pressOn(keep);
    expect(await inRow("Normal month", "Delete")).toHaveFocus();
  });

  const DELETE_NORMAL = `DELETE ${PRESETS_URL}/preset-normal`;
  const DELETED = {
    [`GET ${PRESETS_URL}`]: [presetList(HOLIDAY_MONTH, NORMAL_MONTH), presetList(HOLIDAY_MONTH)],
    [DELETE_NORMAL]: { status: 204, body: null },
  };

  it.each([
    ["deleted", DELETED],
    ["found deleted already", { ...DELETED, [DELETE_NORMAL]: NOT_FOUND }],
  ])("goes to the list when a template is %s", async (_, routes) => {
    renderDialog({ routes });
    pressOn(await inRow("Normal month", "Delete"));
    pressOn(screen.getByRole("button", { name: "Delete it" }));
    await waitFor(() => expect(screen.queryByText("Normal month")).not.toBeInTheDocument());
    await waitFor(() => expect(yourTemplates()).toHaveFocus());
  });

  it("goes back to Delete when the delete failed", async () => {
    renderDialog({ routes: { [DELETE_NORMAL]: refusal(500, "INTERNAL", "Something broke.") } });
    pressOn(await inRow("Normal month", "Delete"));
    pressOn(screen.getByRole("button", { name: "Delete it" }));
    await screen.findByRole("alert");
    expect(await inRow("Normal month", "Delete")).toHaveFocus();
  });

  it("stays with someone who has gone on to something else while it was being deleted", async () => {
    renderDialog({ routes: DELETED });
    pressOn(await inRow("Normal month", "Delete"));
    const release = holdReplies((method) => method === "DELETE");
    pressOn(screen.getByRole("button", { name: "Delete it" }));
    const use = await inRow("Holiday month", "Use");
    act(() => use.focus());
    await act(async () => release());
    await waitFor(() => expect(screen.queryByText("Normal month")).not.toBeInTheDocument());
    expect(use).toHaveFocus();
  });

  it.each(["Save name", "Cancel"])("goes back to Rename after %s", async (button) => {
    renderDialog({
      routes: { [`PATCH ${PRESETS_URL}/preset-normal`]: { status: 200, body: { preset: NORMAL_MONTH } } },
    });
    pressOn(await inRow("Normal month", "Rename"));
    pressOn(screen.getByRole("button", { name: button }));
    await waitFor(async () => expect(await inRow("Normal month", "Rename")).toHaveFocus());
  });
});

describe("TemplatesModal: deleting", () => {
  const DELETE_NORMAL = `DELETE ${PRESETS_URL}/preset-normal`;
  const QUESTION = "Delete the template 'Normal month'? This can't be undone. Months that used it keep their caps.";

  it("asks first, then deletes", async () => {
    const { fetchMock } = renderDialog({
      routes: {
        [`GET ${PRESETS_URL}`]: [presetList(HOLIDAY_MONTH, NORMAL_MONTH), presetList(HOLIDAY_MONTH)],
        [DELETE_NORMAL]: { status: 204, body: null },
      },
    });

    await press("Normal month", "Delete");
    expect(screen.getByText(QUESTION)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    await letRequestsStart();
    expect(writes(fetchMock)).toEqual([]);
    expect(screen.queryByText(QUESTION)).not.toBeInTheDocument();

    await press("Normal month", "Delete");
    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));

    await waitFor(() => expect(screen.queryByText("Normal month")).not.toBeInTheDocument());
    expect(screen.getByText("Holiday month")).toBeInTheDocument();
    expect(writes(fetchMock)).toEqual([DELETE_NORMAL]);
  });

  it("removes the row and says so when it was already deleted", async () => {
    renderDialog({
      routes: {
        [`GET ${PRESETS_URL}`]: [presetList(HOLIDAY_MONTH, NORMAL_MONTH), presetList(HOLIDAY_MONTH)],
        [DELETE_NORMAL]: NOT_FOUND,
      },
    });

    await press("Normal month", "Delete");
    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("'Normal month' was already deleted.");
    expect(screen.queryByText("Normal month")).not.toBeInTheDocument();

    // The line is about that delete, so it goes once something else is started.
    await press("Holiday month", "Rename");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the row and says why beside it when the delete failed", async () => {
    renderDialog({ routes: { [DELETE_NORMAL]: refusal(500, "INTERNAL", "Something broke.") } });

    await press("Normal month", "Delete");
    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Something broke.");
    expect(await rowFor("Normal month")).toContainElement(alert);
  });

  it("works on one template at a time: starting a rename takes a delete question away, and the reverse", async () => {
    renderDialog();

    await press("Normal month", "Delete");
    await press("Holiday month", "Rename");
    expect(screen.queryByRole("button", { name: "Delete it" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("New name for 'Holiday month'")).toBeInTheDocument();

    await press("Normal month", "Delete");
    expect(screen.queryByLabelText("New name for 'Holiday month'")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete it" })).toBeInTheDocument();
  });
});
