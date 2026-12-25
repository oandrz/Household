// Follows AccountModal.test.tsx/TransactionModal.test.tsx's conventions:
// renderWithRouter for a fresh QueryClient, stubFetchRoutes for every
// request (it throws on anything unregistered), fireEvent + findBy*/waitFor
// for the async gaps a real mount always has.
//
// BudgetModal calls `useBudget(month)` itself (see BudgetModal.tsx's own
// header comment on why), so every test here has to stub
// `GET /api/v1/budgets/<month>` even though the component under test never
// takes that as a prop -- the same shape useBudget.test.ts's own tests take.
// It also always fetches the archived-inclusive category list
// (`GET /api/v1/categories?includeArchived=true`) for the archived-name
// gotcha check, so that is stubbed everywhere too, and the household's saved
// budgets (`GET /api/v1/budget-presets`), which fill the "Load a saved
// budget" picker; none by default.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "../../test/renderWithRouter";
import { stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import { BudgetModal } from "./BudgetModal";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetMonthResponse } from "./budgetSchemas";
import type { TemplatePrefill } from "./budgetTemplates";
import { capFieldId } from "./budgetModalValidation";
import type { BudgetPreset } from "./budgetPresetSchemas";

afterEach(() => {
  vi.unstubAllGlobals();
});

const MONTH = "2026-07";

const CATEGORIES = [
  { id: "cat-1", name: "Groceries", kind: "expense" as const },
  { id: "cat-2", name: "Dining out", kind: "expense" as const },
];

function budgetFixture(overrides: Partial<BudgetMonthResponse> = {}): BudgetMonthResponse {
  return {
    currency: "SGD",
    month: MONTH,
    budget: { expectedIncomeMinor: 500000, lines: [{ categoryId: "cat-1", capMinor: 80000 }] },
    categories: [
      { categoryId: "cat-1", name: "Groceries", archived: false, capMinor: 80000, hasCap: true, spentMinor: 0, over: false },
    ],
    budgetedMinor: 80000,
    spentMinor: 0,
    remainingMinor: 80000,
    percentUsed: 0,
    percentOk: true,
    daysLeft: 10,
    dailyPaceMinor: 0,
    dailyPaceOk: true,
    byPerson: [],
    excludedNoRate: 0,
    overCount: 0,
    copyableMonth: null,
    uncategorisedSpentMinor: 0,
    rolledOverAt: null,
    rolloverGoalId: null,
    rolloverAmountMinor: null,
    ...overrides,
  };
}

const DEFAULT_INITIAL: TemplatePrefill = {
  expectedIncomeMinor: 500000,
  lines: [{ categoryId: "cat-1", capMinor: 80000 }],
  missing: [],
};

// The archived-inclusive endpoint's default stub: in the real API this is
// the household's *whole* roster (active + archived), not archived rows
// alone, so a fixture representing "nothing is archived yet" has to still
// carry the same active categories `CATEGORIES` above does -- buildRows
// resolves every row's display name off this list (Defect A's fix), and a
// bare `{ categories: [] }` would make every default-fixture row read as
// "Unknown category" the same way the real bug did.
const NO_ARCHIVED = {
  status: 200,
  body: { categories: CATEGORIES.map((c) => ({ ...c, archived: false })) },
};

const NO_SAVED_BUDGETS = { status: 200, body: { presets: [] } };

function renderModal(
  props: Partial<Parameters<typeof BudgetModal>[0]> = {},
  extraRoutes: Record<string, RouteResponse | RouteResponse[]> = {},
) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const fetchMock = stubFetchRoutes({
    [`GET /api/v1/budgets/${MONTH}`]: { status: 200, body: budgetFixture() },
    "GET /api/v1/categories?includeArchived=true": NO_ARCHIVED,
    "GET /api/v1/budget-presets": NO_SAVED_BUDGETS,
    ...extraRoutes,
  });
  const onLoadSavedBudget = vi.fn();

  renderWithRouter(
    <BudgetModal
      month={MONTH}
      initial={DEFAULT_INITIAL}
      categories={CATEGORIES}
      awaitingIncome={false}
      missingHeading="template"
      onClose={onClose}
      onSaved={onSaved}
      onLoadSavedBudget={onLoadSavedBudget}
      {...props}
    />,
  );

  return { fetchMock, onClose, onSaved, onLoadSavedBudget };
}

// Only the writes matter for order assertions -- the two GETs every test
// fires (the budget month, the archived-inclusive category list) are noise
// the pinned "creates/renames/archives run first, then one PUT" ordering
// doesn't care about.
function mutatingCalls(fetchMock: ReturnType<typeof stubFetchRoutes>): string[] {
  return fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? "GET").toUpperCase() !== "GET")
    .map(([input, init]) => `${(init?.method ?? "GET").toUpperCase()} ${String(input)}`);
}

describe("BudgetModal", () => {
  it("renders existing lines with their real names and caps", async () => {
    renderModal();

    await screen.findByLabelText("Expected income");
    const row = screen.getByTestId("budget-modal-row-cat-1");
    expect(within(row).getByDisplayValue("Groceries")).toBeInTheDocument();
    expect(within(row).getByDisplayValue("800.00")).toBeInTheDocument();
  });

  it("puts each category name on its own full-width line below the sm breakpoint", async () => {
    renderModal();

    const nameInput = await screen.findByLabelText("Category name");
    const nameWrapper = nameInput.closest('[data-testid="budget-row-name"]');
    expect(nameWrapper).not.toBeNull();
    expect(nameWrapper).toHaveClass("basis-full", "sm:basis-auto");

    const row = screen.getByTestId("budget-modal-row-cat-1");
    expect(row).toHaveClass("flex-wrap", "sm:flex-nowrap");
  });

  it("saves queued creates before the one PUT, in that order", async () => {
    let postBody: unknown;
    let putBody: unknown;
    const { fetchMock, onSaved, onClose } = renderModal(undefined, {
      "POST /api/v1/categories": {
        status: 201,
        body: { category: { id: "cat-new", name: "Rent", kind: "expense", archived: false } },
        capture: (body) => {
          postBody = body;
        },
      },
      [`PUT /api/v1/budgets/${MONTH}`]: {
        status: 200,
        body: { budget: { expectedIncomeMinor: 500000, lines: [] } },
        capture: (body) => {
          putBody = body;
        },
      },
    });

    await screen.findByLabelText("Expected income");
    fireEvent.change(screen.getByLabelText("+ Add a category"), { target: { value: "__new__" } });
    fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Rent" } });
    fireEvent.click(within(screen.getByTestId("budget-modal-new-category-form")).getByRole("button", { name: "Add" }));

    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    expect(postBody).toEqual({ name: "Rent", kind: "expense" });
    expect(mutatingCalls(fetchMock)).toEqual(["POST /api/v1/categories", `PUT /api/v1/budgets/${MONTH}`]);
    expect(putBody).toMatchObject({
      lines: expect.arrayContaining([{ categoryId: "cat-new", capMinor: 0 }]),
    });
  });

  it("keeps the modal open and never fires the PUT when a create 409s on a taken name", async () => {
    const { fetchMock, onClose, onSaved } = renderModal(undefined, {
      "POST /api/v1/categories": {
        status: 409,
        body: { error: { code: "CATEGORY_NAME_TAKEN", message: "A category with that name already exists." } },
      },
    });

    await screen.findByLabelText("Expected income");
    fireEvent.change(screen.getByLabelText("+ Add a category"), { target: { value: "__new__" } });
    fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Rent" } });
    fireEvent.click(within(screen.getByTestId("budget-modal-new-category-form")).getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

    expect(await screen.findByRole("alert")).toHaveTextContent('"Rent" is already a category name in this household.');
    expect(mutatingCalls(fetchMock)).toEqual(["POST /api/v1/categories"]);
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  // The single-item 409 test above only proves the *first* queued write can
  // stop the PUT. This proves the halt also stops every write *behind* the
  // failing one: a queued rename on row 1 that 409s must never let row 2's
  // queued archive fire, even though nothing about row 2 itself is invalid.
  it("stops at the first failure in a multi-item queue -- a later row's queued archive never fires", async () => {
    const { fetchMock, onClose, onSaved } = renderModal(
      {
        initial: {
          expectedIncomeMinor: 500000,
          lines: [
            { categoryId: "cat-1", capMinor: 80000 },
            { categoryId: "cat-2", capMinor: 45000 },
          ],
          missing: [],
        },
      },
      {
        "PATCH /api/v1/categories/cat-1": {
          status: 409,
          body: { error: { code: "CATEGORY_NAME_TAKEN", message: "A category with that name already exists." } },
        },
        // Registered (not left unregistered) so that if the halt regresses,
        // the archive actually fires and shows up in `mutatingCalls` as a
        // clean assertion failure rather than an unrelated stub-not-found
        // rejection masking the real bug.
        "POST /api/v1/categories/cat-2/archive": {
          status: 200,
          body: { category: { id: "cat-2", name: "Dining out", kind: "expense", archived: true } },
        },
        [`PUT /api/v1/budgets/${MONTH}`]: { status: 200, body: { budget: { expectedIncomeMinor: 500000, lines: [] } } },
      },
    );

    await screen.findByLabelText("Expected income");
    const firstRow = screen.getByTestId("budget-modal-row-cat-1");
    fireEvent.change(within(firstRow).getByDisplayValue("Groceries"), { target: { value: "Food" } });
    const secondRow = screen.getByTestId("budget-modal-row-cat-2");
    fireEvent.click(within(secondRow).getByRole("button", { name: "Archive" }));

    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

    expect(await screen.findByRole("alert")).toHaveTextContent('"Food" is already a category name in this household.');
    expect(mutatingCalls(fetchMock)).toEqual(["PATCH /api/v1/categories/cat-1"]);
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("drops a row removed with the ✕ control from the PUT body", async () => {
    let putBody: unknown;
    renderModal(
      {
        initial: {
          expectedIncomeMinor: 500000,
          lines: [
            { categoryId: "cat-1", capMinor: 80000 },
            { categoryId: "cat-2", capMinor: 45000 },
          ],
          missing: [],
        },
      },
      {
        [`PUT /api/v1/budgets/${MONTH}`]: {
          status: 200,
          body: { budget: { expectedIncomeMinor: 500000, lines: [] } },
          capture: (body) => {
            putBody = body;
          },
        },
      },
    );

    await screen.findByLabelText("Expected income");
    const diningRow = screen.getByTestId("budget-modal-row-cat-2");
    fireEvent.click(within(diningRow).getByRole("button", { name: "Remove" }));
    expect(screen.queryByTestId("budget-modal-row-cat-2")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

    await waitFor(() => expect(putBody).toBeDefined());
    expect(putBody).toEqual({
      expectedIncomeMinor: 500000,
      lines: [{ categoryId: "cat-1", capMinor: 80000 }],
    });
  });

  it("sends expectedIncomeMinor: null and hides the allocated/left-to-allocate cards when income is blanked", async () => {
    let putBody: unknown;
    renderModal(undefined, {
      [`PUT /api/v1/budgets/${MONTH}`]: {
        status: 200,
        body: { budget: { expectedIncomeMinor: null, lines: [] } },
        capture: (body) => {
          putBody = body;
        },
      },
    });

    await screen.findByLabelText("Expected income");
    expect(screen.getByTestId("budget-modal-allocated")).toBeInTheDocument();
    expect(screen.getByTestId("budget-modal-left-to-allocate")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Expected income"), { target: { value: "" } });
    expect(screen.queryByTestId("budget-modal-allocated")).not.toBeInTheDocument();
    expect(screen.queryByTestId("budget-modal-left-to-allocate")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

    await waitFor(() => expect(putBody).toBeDefined());
    expect(putBody).toMatchObject({ expectedIncomeMinor: null });
  });

  it("excludes already-capped and archived categories from the add-category dropdown", async () => {
    renderModal({
      categories: [
        { id: "cat-1", name: "Groceries", kind: "expense" }, // already capped via DEFAULT_INITIAL
        { id: "cat-2", name: "Dining out", kind: "expense" }, // available
        { id: "cat-3", name: "Old hobby", kind: "expense", archived: true }, // archived
      ],
    });

    await screen.findByLabelText("Expected income");
    const select = screen.getByLabelText("+ Add a category");
    expect(within(select).queryByRole("option", { name: "Dining out" })).toBeInTheDocument();
    expect(within(select).queryByRole("option", { name: "Groceries" })).not.toBeInTheDocument();
    expect(within(select).queryByRole("option", { name: "Old hobby" })).not.toBeInTheDocument();
  });

  it("PATCHes a renamed existing category before the PUT", async () => {
    let patchBody: unknown;
    const { fetchMock } = renderModal(undefined, {
      "PATCH /api/v1/categories/cat-1": {
        status: 200,
        body: { category: { id: "cat-1", name: "Food", kind: "expense", archived: false } },
        capture: (body) => {
          patchBody = body;
        },
      },
      [`PUT /api/v1/budgets/${MONTH}`]: { status: 200, body: { budget: { expectedIncomeMinor: 500000, lines: [] } } },
    });

    await screen.findByLabelText("Expected income");
    const row = screen.getByTestId("budget-modal-row-cat-1");
    fireEvent.change(within(row).getByDisplayValue("Groceries"), { target: { value: "Food" } });
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

    await waitFor(() => expect(patchBody).toBeDefined());
    expect(patchBody).toEqual({ name: "Food" });
    expect(mutatingCalls(fetchMock)).toEqual(["PATCH /api/v1/categories/cat-1", `PUT /api/v1/budgets/${MONTH}`]);
  });

  // Regression: a line whose category isn't in the active `categories` prop
  // (e.g. "Import last month" handing through a category archived since --
  // BudgetPage.tsx's own comment says that handoff carries real ids
  // unchanged, with no name-mapping) falls back to a placeholder display
  // name. That fallback must never itself look like a rename: the row's
  // `name` and `originalName` need to start out equal, or every save on an
  // unresolved row queues a PATCH renaming a real category to the
  // placeholder string.
  it("never renames a category it can't name -- the unresolved-line fallback isn't a queued rename", async () => {
    const { fetchMock } = renderModal(
      {
        initial: {
          expectedIncomeMinor: 500000,
          lines: [{ categoryId: "cat-gone", capMinor: 10000 }],
          missing: [],
        },
        categories: [], // cat-gone is not in the active list this modal was handed
      },
      {
        [`PUT /api/v1/budgets/${MONTH}`]: { status: 200, body: { budget: { expectedIncomeMinor: 500000, lines: [] } } },
      },
    );

    await screen.findByLabelText("Expected income");
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

    await waitFor(() => expect(mutatingCalls(fetchMock).length).toBeGreaterThan(0));
    expect(mutatingCalls(fetchMock)).toEqual([`PUT /api/v1/budgets/${MONTH}`]);
  });

  // formatMoney renders a negative figure with U+2212 MINUS, not a hyphen --
  // asserting against "-" here would pass vacuously even if that glyph were
  // ever accidentally dropped.
  it("shows Left to allocate as negative (U+2212 MINUS) when caps exceed income", async () => {
    renderModal({
      initial: {
        expectedIncomeMinor: 50000,
        lines: [{ categoryId: "cat-1", capMinor: 80000 }],
        missing: [],
      },
    });

    const leftToAllocate = await screen.findByTestId("budget-modal-left-to-allocate");
    expect(leftToAllocate).toHaveTextContent("−");
    expect(leftToAllocate).toHaveTextContent("SGD 300.00");
  });

  // One save combining all three ways a row can get into the PUT's line
  // set: a survivor from `initial` left untouched, an existing category
  // picked from the dropdown (no network write needed at all), and a
  // brand-new category created on save -- all landing in the one PUT body
  // together, each with its own real cap.
  it("combines a survivor, a dropdown-picked category and a new create in one PUT body", async () => {
    let postBody: unknown;
    let putBody: unknown;
    const { fetchMock, onSaved } = renderModal(
      {
        categories: [
          { id: "cat-1", name: "Groceries", kind: "expense" },
          { id: "cat-2", name: "Dining out", kind: "expense" },
        ],
      },
      {
        "POST /api/v1/categories": {
          status: 201,
          body: { category: { id: "cat-new", name: "Rent", kind: "expense", archived: false } },
          capture: (body) => {
            postBody = body;
          },
        },
        [`PUT /api/v1/budgets/${MONTH}`]: {
          status: 200,
          body: { budget: { expectedIncomeMinor: 500000, lines: [] } },
          capture: (body) => {
            putBody = body;
          },
        },
      },
    );

    await screen.findByLabelText("Expected income");
    // cat-1 (Groceries) is the survivor from DEFAULT_INITIAL, cap 80000 --
    // left untouched.

    // Pick cat-2 (Dining out) straight off the dropdown -- an existing,
    // active category with no cap yet this month, no network write required.
    fireEvent.change(screen.getByLabelText("+ Add a category"), { target: { value: "cat-2" } });
    fireEvent.change(within(screen.getByTestId("budget-modal-row-cat-2")).getByLabelText("Cap"), {
      target: { value: "450" },
    });

    // Create a brand-new category.
    fireEvent.change(screen.getByLabelText("+ Add a category"), { target: { value: "__new__" } });
    fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Rent" } });
    fireEvent.click(within(screen.getByTestId("budget-modal-new-category-form")).getByRole("button", { name: "Add" }));
    const newRowByName = screen.getAllByTestId(/^budget-modal-row-new-/)[0];
    fireEvent.change(within(newRowByName).getByLabelText("Cap"), { target: { value: "200" } });

    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(postBody).toEqual({ name: "Rent", kind: "expense" });
    expect(mutatingCalls(fetchMock)).toEqual(["POST /api/v1/categories", `PUT /api/v1/budgets/${MONTH}`]);
    expect(putBody).toMatchObject({
      lines: expect.arrayContaining([
        { categoryId: "cat-1", capMinor: 80000 },
        { categoryId: "cat-2", capMinor: 45000 },
        { categoryId: "cat-new", capMinor: 20000 },
      ]),
    });
    expect((putBody as { lines: unknown[] }).lines).toHaveLength(3);
  });

  it("Cancel discards everything queued -- no write is ever fired", async () => {
    const { fetchMock, onClose } = renderModal();

    await screen.findByLabelText("Expected income");
    fireEvent.change(screen.getByLabelText("+ Add a category"), { target: { value: "__new__" } });
    fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Rent" } });
    fireEvent.click(within(screen.getByTestId("budget-modal-new-category-form")).getByRole("button", { name: "Add" }));

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalled();
    expect(mutatingCalls(fetchMock)).toEqual([]);
  });

  // The archived-name gotcha (ledgered from Task 13's review): a name that
  // looks brand-new to the active category list might belong to an ARCHIVED
  // one -- creating it would 409 on categories_household_id_name_key. This
  // pins that "Add" resolves to a restore, not a create, when that's true.
  it("offers restore instead of create when a typed name matches an archived category", async () => {
    let restoreCalled = false;
    let putBody: unknown;
    const { fetchMock, onSaved } = renderModal(undefined, {
      "GET /api/v1/categories?includeArchived=true": {
        status: 200,
        body: { categories: [{ id: "cat-archived-1", name: "Health", kind: "expense", archived: true }] },
      },
      "POST /api/v1/categories/cat-archived-1/restore": {
        status: 200,
        body: { category: { id: "cat-archived-1", name: "Health", kind: "expense", archived: false } },
        capture: () => {
          restoreCalled = true;
        },
      },
      [`PUT /api/v1/budgets/${MONTH}`]: {
        status: 200,
        body: { budget: { expectedIncomeMinor: 500000, lines: [] } },
        capture: (body) => {
          putBody = body;
        },
      },
    });

    await screen.findByLabelText("Expected income");
    // Wait for the archived-inclusive fetch to actually land in state before
    // acting -- addCategoryByName reads its result synchronously on click,
    // so acting before it resolves would silently fall back to "create".
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([input]) => String(input).includes("includeArchived=true"))).toBe(true),
    );
    await waitFor(() => expect(screen.queryByText(/loading/i)).not.toBeInTheDocument());

    fireEvent.change(screen.getByLabelText("+ Add a category"), { target: { value: "__new__" } });
    fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Health" } });
    fireEvent.click(within(screen.getByTestId("budget-modal-new-category-form")).getByRole("button", { name: "Add" }));

    const row = await screen.findByTestId("budget-modal-row-cat-archived-1");
    expect(row).toHaveTextContent("Archived");
    fireEvent.change(within(row).getByLabelText("Cap"), { target: { value: "500" } });

    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(restoreCalled).toBe(true);
    expect(mutatingCalls(fetchMock)).toEqual([
      "POST /api/v1/categories/cat-archived-1/restore",
      `PUT /api/v1/budgets/${MONTH}`,
    ]);
    // The restored row's cap has to actually land in the PUT's line set --
    // a restore that fires but never makes it into the budget would leave
    // the household clicking "Add" for nothing.
    expect(putBody).toMatchObject({
      lines: expect.arrayContaining([{ categoryId: "cat-archived-1", capMinor: 50000 }]),
    });
  });

  // A saved budget that capped a category archived since lists it under
  // "missing" with the cap it was saved with. "Add" restores the category and
  // puts that cap back, so the person never has to remember it.
  it("restores an archived-since category with its saved cap when Add is pressed", async () => {
    const { fetchMock } = renderModal(
      {
        initial: {
          expectedIncomeMinor: 500000,
          lines: [{ categoryId: "cat-1", capMinor: 80000 }],
          missing: ["Pets"],
          missingCapMinor: { Pets: 5000 },
        },
      },
      {
        "GET /api/v1/categories?includeArchived=true": {
          status: 200,
          body: {
            categories: [
              ...CATEGORIES.map((c) => ({ ...c, archived: false })),
              { id: "cat-pets", name: "Pets", kind: "expense", archived: true },
            ],
          },
        },
      },
    );

    const missingList = await screen.findByTestId("budget-modal-missing");
    fireEvent.click(within(missingList).getByRole("button", { name: "Add" }));

    const row = await screen.findByTestId("budget-modal-row-cat-pets");
    expect(row).toHaveTextContent(BUDGET_COPY.willRestore);
    expect(within(row).getByLabelText("Cap")).toHaveValue("50.00");
    expect(mutatingCalls(fetchMock)).toEqual([]);
  });

  // The list of names the dialog offers to add is headed by where they came
  // from: a template suggests them, while a saved budget's are categories
  // archived after it was saved.
  it.each([
    ["template", "Suggested by this template", "Archived since this was saved"],
    ["archivedSinceSaved", "Archived since this was saved", "Suggested by this template"],
  ] as const)("heads the missing list for a %s prefill with %j", async (missingHeading, shown, notShown) => {
    renderModal({
      initial: { expectedIncomeMinor: 500000, lines: [], missing: ["Pets"] },
      missingHeading,
    });

    const missingList = await screen.findByTestId("budget-modal-missing");
    expect(missingList).toHaveTextContent(shown);
    expect(missingList).not.toHaveTextContent(notShown);
  });

  // Task 17 browser walk, Defect A: reopening Edit budget for a line whose
  // category was archived since (the queue-archive flow saved it) rendered
  // "Unknown category" instead of the real name -- BudgetCategoryGrid gets
  // this right (it reads useBudget's own per-month `categories`, which
  // always carries archived rows), but buildRows here was resolving names
  // off the active-only `categories` prop, which by construction excludes
  // exactly the category this line points at. The fix has to read the
  // archived-inclusive list (already fetched for the archived-name gotcha
  // below) for name resolution, while the add-dropdown keeps using the
  // active-only prop.
  it("names an archived category's line with its real name and the archived marker, not the unresolved-line fallback", async () => {
    const { fetchMock } = renderModal(
      {
        initial: {
          expectedIncomeMinor: 500000,
          lines: [{ categoryId: "cat-petrol", capMinor: 12000 }],
          missing: [],
        },
        categories: [], // active-only prop: Petrol is archived, so it's excluded here
      },
      {
        "GET /api/v1/categories?includeArchived=true": {
          status: 200,
          body: { categories: [{ id: "cat-petrol", name: "Petrol", kind: "expense", archived: true }] },
        },
        [`PUT /api/v1/budgets/${MONTH}`]: { status: 200, body: { budget: { expectedIncomeMinor: 500000, lines: [] } } },
      },
    );

    const row = await screen.findByTestId("budget-modal-row-cat-petrol");
    expect(within(row).getByDisplayValue("Petrol")).toBeInTheDocument();
    expect(row).toHaveTextContent("(archived)");
    expect(screen.queryByText(/Unknown category/i)).not.toBeInTheDocument();

    // Saving must queue no rename -- the row's name and originalName both
    // resolved to "Petrol" from the same source, so this isn't a rename.
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
    await waitFor(() => expect(mutatingCalls(fetchMock).length).toBeGreaterThan(0));
    expect(mutatingCalls(fetchMock)).toEqual([`PUT /api/v1/budgets/${MONTH}`]);
  });

  // Task 17 browser walk, Defect B: typing an already-used name into "New
  // category…" and clicking Add was a silent no-op -- the client-side
  // duplicate guard (`rows.some((row) => row.name === name)`) returned with
  // no row added and no feedback of any kind, not even a console warning.
  // The fix keeps the same guard (same comparison, not touching matching
  // semantics) but surfaces it as a visible inline error next to the add
  // control, reusing the 409 CATEGORY_NAME_TAKEN copy shape.
  it("shows an inline error and adds no row when the typed name duplicates a row already in the modal", async () => {
    const { fetchMock } = renderModal(undefined, {
      "POST /api/v1/categories": {
        status: 201,
        body: { category: { id: "cat-should-not-be-created", name: "Groceries", kind: "expense", archived: false } },
      },
    });

    await screen.findByLabelText("Expected income");
    const rowsBefore = screen.getAllByTestId(/^budget-modal-row-/).length;

    fireEvent.change(screen.getByLabelText("+ Add a category"), { target: { value: "__new__" } });
    fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Groceries" } });
    fireEvent.click(within(screen.getByTestId("budget-modal-new-category-form")).getByRole("button", { name: "Add" }));

    expect(await screen.findByText('"Groceries" is already a category name in this household.')).toBeInTheDocument();
    expect(screen.getAllByTestId(/^budget-modal-row-/)).toHaveLength(rowsBefore);
    expect((screen.getByLabelText("New category name") as HTMLInputElement).value).toBe("Groceries");
    // Registered above so a regression shows as a clean assertion failure
    // (an unexpected write in the list) rather than a stub-not-found
    // rejection masking the real bug -- the house convention (see the
    // multi-item-queue test's own comment on why).
    expect(mutatingCalls(fetchMock)).toEqual([]);
  });

  describe("the 50/30/20 waiting-for-income state", () => {
    it("focuses the income field on open", async () => {
      renderModal({
        awaitingIncome: true,
        initial: { expectedIncomeMinor: null, lines: [], missing: [] },
      });

      const incomeInput = await screen.findByLabelText("Expected income");
      expect(incomeInput).toHaveFocus();
    });

    it("shows no lines while income is blank, then computes lines summing to at most income once it's entered", async () => {
      renderModal({
        awaitingIncome: true,
        initial: { expectedIncomeMinor: null, lines: [], missing: [] },
        categories: [
          { id: "cat-1", name: "Groceries", kind: "expense" },
          { id: "cat-2", name: "Dining out", kind: "expense" },
        ],
      });

      await screen.findByLabelText("Expected income");
      expect(screen.getByTestId("budget-modal-fifty-thirty-twenty-prompt")).toBeInTheDocument();
      expect(screen.queryAllByTestId(/^budget-modal-row-/)).toHaveLength(0);

      fireEvent.change(screen.getByLabelText("Expected income"), { target: { value: "10000" } });

      const rows = await screen.findAllByTestId(/^budget-modal-row-/);
      expect(rows.length).toBeGreaterThan(0);
      expect(screen.queryByTestId("budget-modal-fifty-thirty-twenty-prompt")).not.toBeInTheDocument();

      // Every computed line's cap is read straight off its input and summed
      // in major units (SGD, 2 decimals) -- the template's own tests already
      // pin the exact per-line math (budgetTemplates.test.ts); this only
      // pins that the modal actually wires that live, not a second copy of
      // the arithmetic.
      const capInputs = screen.getAllByLabelText("Cap") as HTMLInputElement[];
      const sumMajor = capInputs.reduce((sum, input) => sum + (Number(input.value) || 0), 0);
      // Income was entered as "10000" (S$10,000.00) above -- the sum of
      // computed caps must never exceed the major-unit figure actually typed.
      expect(sumMajor).toBeLessThanOrEqual(10000);
      expect(sumMajor).toBeGreaterThan(0);
    });
  });

  describe("a bad value when Save is pressed", () => {
    const TWO_ROWS: TemplatePrefill = {
      expectedIncomeMinor: 500000,
      lines: [
        { categoryId: "cat-1", capMinor: 80000 },
        { categoryId: "cat-2", capMinor: 30000 },
      ],
      missing: [],
    };
    const SAVED = {
      status: 200,
      body: { budget: { expectedIncomeMinor: 500000, lines: [] } },
    };

    // jsdom has no scrollIntoView; the dialog scrolls the bad field into view
    // before focusing it, so stand one in and remove it again afterwards.
    beforeEach(() => {
      Element.prototype.scrollIntoView = vi.fn();
    });
    afterEach(() => {
      delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
    });

    it("focuses the first bad cap and marks it invalid when Save is pressed", async () => {
      const { fetchMock } = renderModal({ initial: TWO_ROWS, symbol: "S$" }, { [`PUT /api/v1/budgets/${MONTH}`]: SAVED });

      await screen.findByLabelText("Expected income");
      const diningCap = document.getElementById(capFieldId("cat-2")) as HTMLInputElement;
      fireEvent.change(diningCap, { target: { value: "-50" } });
      fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(`A cap can't be negative. Check "Dining out".`);
      await waitFor(() => expect(diningCap).toHaveFocus());
      expect(diningCap).toHaveAttribute("aria-invalid", "true");
      expect(diningCap).toHaveAttribute("aria-describedby", alert.id);
      expect(alert.id).not.toBe("");
      // Directly under the refused row's line, not at the dialog's foot.
      expect(screen.getByTestId("budget-modal-row-cat-2").nextElementSibling).toBe(alert);
      expect(diningCap).toHaveClass("border-danger-border");
      expect(diningCap).not.toHaveClass("border-hairline");
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: "center" });
      expect(mutatingCalls(fetchMock)).toEqual([]);

      fireEvent.change(diningCap, { target: { value: "50" } });
      expect(diningCap).not.toHaveAttribute("aria-invalid");
      fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

      await waitFor(() => expect(mutatingCalls(fetchMock)).toEqual([`PUT /api/v1/budgets/${MONTH}`]));
      expect(diningCap).not.toHaveAttribute("aria-invalid");
    });

    it("focuses the income field and marks it invalid when income is negative", async () => {
      const { fetchMock } = renderModal({ initial: TWO_ROWS, symbol: "S$" }, { [`PUT /api/v1/budgets/${MONTH}`]: SAVED });

      const income = (await screen.findByLabelText("Expected income")) as HTMLInputElement;
      fireEvent.change(income, { target: { value: "-1" } });
      // A real click moves focus to the button; fireEvent.click does not, and
      // income already holds focus from the dialog opening.
      const saveButton = screen.getByRole("button", { name: "Save budget" });
      saveButton.focus();
      expect(income).not.toHaveFocus();
      fireEvent.click(saveButton);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Expected income can't be negative.");
      await waitFor(() => expect(income).toHaveFocus());
      expect(income).toHaveAttribute("aria-invalid", "true");
      expect(income).toHaveAttribute("aria-describedby", alert.id);
      // Inside the income field's own container, right under the input.
      expect(income.parentElement).toContainElement(alert);
      expect(income.nextElementSibling).toBe(alert);
      expect(mutatingCalls(fetchMock)).toEqual([]);

      fireEvent.change(income, { target: { value: "5000" } });
      expect(income).not.toHaveAttribute("aria-invalid");
      fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

      await waitFor(() => expect(mutatingCalls(fetchMock)).toEqual([`PUT /api/v1/budgets/${MONTH}`]));
    });

    it("prints the ceiling with the household's currency symbol", async () => {
      renderModal({ symbol: "S$" });

      await screen.findByLabelText("Expected income");
      fireEvent.change(document.getElementById(capFieldId("cat-1")) as HTMLInputElement, {
        target: { value: "99999999999999999" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save budget" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("The most a cap can be is S$1,000,000,000,000.00.");
    });

    it("keeps the mark on the bad field while a different field is edited", async () => {
      renderModal({ initial: TWO_ROWS });

      const income = await screen.findByLabelText("Expected income");
      const diningCap = document.getElementById(capFieldId("cat-2")) as HTMLInputElement;
      fireEvent.change(diningCap, { target: { value: "abc" } });
      fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
      await waitFor(() => expect(diningCap).toHaveAttribute("aria-invalid", "true"));

      fireEvent.change(income, { target: { value: "6000" } });
      expect(diningCap).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByRole("alert")).toHaveTextContent('Enter a cap for "Dining out" as a number, or leave it blank for 0.');
    });

    it("clears the message when the refused row is removed", async () => {
      renderModal({ initial: TWO_ROWS });

      await screen.findByLabelText("Expected income");
      fireEvent.change(document.getElementById(capFieldId("cat-2")) as HTMLInputElement, { target: { value: "-5" } });
      fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
      await screen.findByRole("alert");

      const diningRow = screen.getByTestId("budget-modal-row-cat-2");
      fireEvent.click(within(diningRow).getByRole("button", { name: "Remove" }));

      expect(screen.queryByTestId("budget-modal-row-cat-2")).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("keeps a server error with no field to blame at the dialog's foot", async () => {
      renderModal(undefined, {
        [`PUT /api/v1/budgets/${MONTH}`]: {
          status: 500,
          body: { error: { code: "INTERNAL", message: "Something broke on our side." } },
        },
      });

      await screen.findByLabelText("Expected income");
      const saveButton = screen.getByRole("button", { name: "Save budget" });
      fireEvent.click(saveButton);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveAttribute("id", "budget-modal-error");
      expect(screen.getByTestId("budget-modal-row-cat-1").parentElement).not.toContainElement(alert);
      expect(screen.getByLabelText("Expected income").parentElement).not.toContainElement(alert);
      // The line just above Cancel and Save.
      expect(alert.nextElementSibling).toContainElement(saveButton);
      expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
    });
  });
});

// A saved budget as GET /api/v1/budget-presets returns it.
function savedBudgetFixture(overrides: Partial<BudgetPreset> = {}): BudgetPreset {
  return {
    id: "preset-normal",
    name: "Normal month",
    expectedIncomeMinor: 520000,
    lines: [{ categoryId: "cat-1", capMinor: 90000 }],
    categoryCount: 1,
    totalMinor: 90000,
    createdAt: "2026-11-01T09:00:00Z",
    updatedAt: "2026-11-01T09:00:00Z",
    ...overrides,
  };
}

const HOLIDAY_MONTH = savedBudgetFixture({
  id: "preset-holiday",
  name: "Holiday month",
  expectedIncomeMinor: 600000,
  lines: [{ categoryId: "cat-2", capMinor: 45000 }],
});
const NORMAL_MONTH = savedBudgetFixture();

const TWO_SAVED_BUDGETS = { status: 200, body: { presets: [HOLIDAY_MONTH, NORMAL_MONTH] } };

// What POST and PUT answer: the one saved budget as stored.
function storedPreset(preset: BudgetPreset): RouteResponse {
  return { status: 200, body: { preset } };
}

describe("BudgetModal saved budgets and named budgets", () => {
  // jsdom has no scrollIntoView; a refused field is scrolled into view before
  // it is focused.
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  });

  async function pickSavedBudget(name: string) {
    const picker = await screen.findByLabelText("Load a saved budget");
    const option = within(picker).getByRole("option", { name });
    fireEvent.change(picker, { target: { value: (option as HTMLOptionElement).value } });
  }

  async function saveAsNamedBudget(name: string) {
    fireEvent.click(await screen.findByRole("button", { name: "Save as a named budget…" }));
    fireEvent.change(screen.getByLabelText("Name for this saved budget"), { target: { value: name } });
    fireEvent.click(screen.getByRole("button", { name: "Save named budget" }));
  }

  it("offers no saved-budget picker when the household has none", async () => {
    const { fetchMock } = renderModal();

    await screen.findByLabelText("Expected income");
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/budget-presets")).toBe(true),
    );
    expect(screen.queryByLabelText("Load a saved budget")).not.toBeInTheDocument();
  });

  it("loads a saved budget straight away when nothing has been changed", async () => {
    const { onLoadSavedBudget, fetchMock } = renderModal(undefined, {
      "GET /api/v1/budget-presets": TWO_SAVED_BUDGETS,
    });

    await pickSavedBudget("Holiday month");

    expect(onLoadSavedBudget).toHaveBeenCalledTimes(1);
    expect(onLoadSavedBudget).toHaveBeenCalledWith(HOLIDAY_MONTH);
    expect(screen.queryByText("Replace this month's caps with 'Holiday month'?")).not.toBeInTheDocument();
    // Loading only refills the dialog; nothing is written.
    expect(mutatingCalls(fetchMock)).toEqual([]);
  });

  it("asks before replacing rows the person has changed", async () => {
    const { onLoadSavedBudget } = renderModal(undefined, { "GET /api/v1/budget-presets": TWO_SAVED_BUDGETS });

    await screen.findByLabelText("Load a saved budget");
    const groceriesCap = document.getElementById(capFieldId("cat-1")) as HTMLInputElement;
    fireEvent.change(groceriesCap, { target: { value: "950" } });
    await pickSavedBudget("Holiday month");

    expect(screen.getByText("Replace this month's caps with 'Holiday month'?")).toBeInTheDocument();
    expect(onLoadSavedBudget).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Keep my changes" }));
    expect(screen.queryByText("Replace this month's caps with 'Holiday month'?")).not.toBeInTheDocument();
    expect(groceriesCap).toHaveValue("950");
    expect(screen.getByLabelText("Load a saved budget")).toHaveValue("");
    expect(onLoadSavedBudget).not.toHaveBeenCalled();

    await pickSavedBudget("Holiday month");
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    expect(onLoadSavedBudget).toHaveBeenCalledWith(HOLIDAY_MONTH);
  });

  it("asks before replacing once a row has been removed, even with every cap untouched", async () => {
    const { onLoadSavedBudget } = renderModal(undefined, { "GET /api/v1/budget-presets": TWO_SAVED_BUDGETS });

    await screen.findByLabelText("Load a saved budget");
    fireEvent.click(within(screen.getByTestId("budget-modal-row-cat-1")).getByRole("button", { name: "Remove" }));
    await pickSavedBudget("Normal month");

    expect(screen.getByText("Replace this month's caps with 'Normal month'?")).toBeInTheDocument();
    expect(onLoadSavedBudget).not.toHaveBeenCalled();
  });

  it("disables the picker and says why when the category list failed to load", async () => {
    const { onLoadSavedBudget } = renderModal(undefined, {
      "GET /api/v1/budget-presets": TWO_SAVED_BUDGETS,
      "GET /api/v1/categories?includeArchived=true": {
        status: 500,
        body: { error: { code: "INTERNAL", message: "Something broke." } },
      },
    });

    const picker = await screen.findByLabelText("Load a saved budget");
    expect(picker).toBeDisabled();
    const reason = screen.getByText("Couldn't load your categories, so saved budgets can't be used right now.");
    expect(picker).toHaveAttribute("aria-describedby", reason.id);
    expect(screen.getByRole("button", { name: "Save as a named budget…" })).toBeDisabled();
    expect(onLoadSavedBudget).not.toHaveBeenCalled();
  });

  it("saves the dialog's income and caps as a named budget without saving the month", async () => {
    let postedBody: unknown;
    const { fetchMock, onClose, onSaved } = renderModal(undefined, {
      "POST /api/v1/budget-presets": {
        ...storedPreset(savedBudgetFixture({ expectedIncomeMinor: 500000, lines: [{ categoryId: "cat-1", capMinor: 95000 }] })),
        capture: (body) => {
          postedBody = body;
        },
      },
    });

    await screen.findByLabelText("Expected income");
    fireEvent.change(document.getElementById(capFieldId("cat-1")) as HTMLInputElement, { target: { value: "950" } });
    await saveAsNamedBudget("Normal month");

    expect(await screen.findByText("Saved as 'Normal month'.")).toBeInTheDocument();
    expect(postedBody).toEqual({
      name: "Normal month",
      expectedIncomeMinor: 500000,
      lines: [{ categoryId: "cat-1", capMinor: 95000 }],
    });
    // The month itself is not saved, and the dialog stays open on its edits.
    expect(mutatingCalls(fetchMock)).toEqual(["POST /api/v1/budget-presets"]);
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.getElementById(capFieldId("cat-1"))).toHaveValue("950");
  });

  it("leaves caps on archived categories out of the saved budget", async () => {
    let postedBody: unknown;
    renderModal(
      {
        initial: {
          expectedIncomeMinor: 500000,
          lines: [
            { categoryId: "cat-1", capMinor: 80000 },
            { categoryId: "cat-old", capMinor: 20000 },
          ],
          missing: [],
        },
      },
      {
        "GET /api/v1/categories?includeArchived=true": {
          status: 200,
          body: {
            categories: [
              ...CATEGORIES.map((c) => ({ ...c, archived: false })),
              { id: "cat-old", name: "Gym", kind: "expense", archived: true },
            ],
          },
        },
        "POST /api/v1/budget-presets": {
          ...storedPreset(savedBudgetFixture()),
          capture: (body) => {
            postedBody = body;
          },
        },
      },
    );

    // The archived line is on screen; it is only left out of the saved budget.
    await screen.findByTestId("budget-modal-row-cat-old");
    await saveAsNamedBudget("Normal month");

    await screen.findByText("Saved as 'Normal month'.");
    expect(postedBody).toEqual({
      name: "Normal month",
      expectedIncomeMinor: 500000,
      lines: [{ categoryId: "cat-1", capMinor: 80000 }],
    });
  });

  it("asks to replace when the name is already taken, matching case-insensitively", async () => {
    let putBody: unknown;
    const { fetchMock } = renderModal(undefined, {
      "GET /api/v1/budget-presets": TWO_SAVED_BUDGETS,
      "POST /api/v1/budget-presets": {
        status: 409,
        body: { error: { code: "BUDGET_PRESET_NAME_TAKEN", message: "A saved budget with that name already exists." } },
      },
      "PUT /api/v1/budget-presets/preset-normal": {
        ...storedPreset(savedBudgetFixture({ expectedIncomeMinor: 500000, lines: [{ categoryId: "cat-1", capMinor: 80000 }] })),
        capture: (body) => {
          putBody = body;
        },
      },
    });

    await screen.findByLabelText("Load a saved budget");
    await saveAsNamedBudget("normal month");

    expect(await screen.findByText("Replace the saved budget 'Normal month'?")).toBeInTheDocument();
    expect(mutatingCalls(fetchMock)).toEqual(["POST /api/v1/budget-presets"]);

    fireEvent.click(screen.getByRole("button", { name: "Replace" }));

    expect(await screen.findByText("Saved as 'Normal month'.")).toBeInTheDocument();
    expect(mutatingCalls(fetchMock)).toEqual(["POST /api/v1/budget-presets", "PUT /api/v1/budget-presets/preset-normal"]);
    // The existing saved budget keeps its own name; only its income and caps change.
    expect(putBody).toEqual({
      name: "Normal month",
      expectedIncomeMinor: 500000,
      lines: [{ categoryId: "cat-1", capMinor: 80000 }],
    });
  });

  it("takes the replace question away when the name is changed, so another name never overwrites it", async () => {
    const { fetchMock } = renderModal(undefined, {
      "GET /api/v1/budget-presets": TWO_SAVED_BUDGETS,
      "POST /api/v1/budget-presets": {
        status: 409,
        body: { error: { code: "BUDGET_PRESET_NAME_TAKEN", message: "A saved budget with that name already exists." } },
      },
    });

    await screen.findByLabelText("Load a saved budget");
    await saveAsNamedBudget("Normal month");
    await screen.findByText("Replace the saved budget 'Normal month'?");

    fireEvent.change(screen.getByLabelText("Name for this saved budget"), { target: { value: "Lean month" } });

    expect(screen.queryByText("Replace the saved budget 'Normal month'?")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Replace" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save named budget" })).toBeEnabled();
    expect(mutatingCalls(fetchMock)).toEqual(["POST /api/v1/budget-presets"]);
  });

  it("shows the server's sentence when the saved-budget limit is reached", async () => {
    renderModal(undefined, {
      "POST /api/v1/budget-presets": {
        status: 409,
        body: { error: { code: "LIMIT_REACHED", message: "This household has reached its limit of 200 saved budgets." } },
      },
    });

    await screen.findByLabelText("Expected income");
    await saveAsNamedBudget("Normal month");

    expect(await screen.findByRole("alert")).toHaveTextContent("This household has reached its limit of 200 saved budgets.");
    expect(screen.queryByText(/Saved as/)).not.toBeInTheDocument();
  });

  it("greys out Save as a named budget while a category change is waiting", async () => {
    renderModal();

    const saveAsNamed = await screen.findByRole("button", { name: "Save as a named budget…" });
    expect(saveAsNamed).toBeEnabled();

    // A cap alone is not a category change.
    fireEvent.change(document.getElementById(capFieldId("cat-1")) as HTMLInputElement, { target: { value: "950" } });
    expect(saveAsNamed).toBeEnabled();
    expect(screen.queryByText("Save budget first, so these category changes are kept.")).not.toBeInTheDocument();

    // Open the name field first: queuing an archive afterwards must still
    // shut the way to saving.
    fireEvent.click(saveAsNamed);
    expect(screen.getByLabelText("Name for this saved budget")).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId("budget-modal-row-cat-1")).getByRole("button", { name: "Archive" }));

    expect(screen.getByRole("button", { name: "Save as a named budget…" })).toBeDisabled();
    const note = screen.getByText("Save budget first, so these category changes are kept.");
    expect(screen.getByRole("button", { name: "Save as a named budget…" })).toHaveAttribute("aria-describedby", note.id);
    expect(screen.queryByRole("button", { name: "Save named budget" })).not.toBeInTheDocument();

    // Taking the archive back brings the name field back as it was left.
    fireEvent.click(within(screen.getByTestId("budget-modal-row-cat-1")).getByRole("button", { name: "Unarchive" }));
    expect(screen.getByRole("button", { name: "Save named budget" })).toBeEnabled();
    expect(screen.queryByText("Save budget first, so these category changes are kept.")).not.toBeInTheDocument();

    // A new category waiting to be created disables it too.
    fireEvent.change(screen.getByLabelText("+ Add a category"), { target: { value: "__new__" } });
    fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Rent" } });
    fireEvent.click(within(screen.getByTestId("budget-modal-new-category-form")).getByRole("button", { name: "Add" }));
    expect(screen.getByRole("button", { name: "Save as a named budget…" })).toBeDisabled();
  });

  it("checks caps the same way Save budget does", async () => {
    const { fetchMock } = renderModal({ symbol: "S$" });

    await screen.findByLabelText("Expected income");
    const groceriesCap = document.getElementById(capFieldId("cat-1")) as HTMLInputElement;
    fireEvent.change(groceriesCap, { target: { value: "-50" } });
    await saveAsNamedBudget("Normal month");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(`A cap can't be negative. Check "Groceries".`);
    await waitFor(() => expect(groceriesCap).toHaveFocus());
    expect(groceriesCap).toHaveAttribute("aria-invalid", "true");
    // Under the refused row, as Save budget puts it.
    expect(screen.getByTestId("budget-modal-row-cat-1").nextElementSibling).toBe(alert);
    expect(mutatingCalls(fetchMock)).toEqual([]);
  });
});
