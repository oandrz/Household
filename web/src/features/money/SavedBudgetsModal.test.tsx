// The Saved budgets dialog: the household's saved budgets, each with Rename
// and Delete. Rendered through renderWithRouter for a fresh QueryClient and
// stubFetchRoutes for every request, like BudgetModal.test.tsx, so each test
// asserts the exact writes sent rather than calls on a mocked hook.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "../../test/renderWithRouter";
import { stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import { SavedBudgetsModal } from "./SavedBudgetsModal";
import type { BudgetPreset } from "./budgetPresetSchemas";

afterEach(() => {
  vi.unstubAllGlobals();
});

function savedBudgetFixture(overrides: Partial<BudgetPreset> = {}): BudgetPreset {
  return {
    id: "preset-normal",
    name: "Normal month",
    expectedIncomeMinor: 520000,
    lines: [{ categoryId: "cat-1", capMinor: 90000 }],
    categoryCount: 10,
    totalMinor: 379000,
    createdAt: "2026-11-01T09:00:00Z",
    updatedAt: "2026-11-01T09:00:00Z",
    ...overrides,
  };
}

const NORMAL_MONTH = savedBudgetFixture();
const HOLIDAY_MONTH = savedBudgetFixture({
  id: "preset-holiday",
  name: "Holiday month",
  categoryCount: 1,
  totalMinor: 520000,
});

function presetList(...presets: BudgetPreset[]): RouteResponse {
  return { status: 200, body: { presets } };
}

function refusal(status: number, code: string, message: string): RouteResponse {
  return { status, body: { error: { code, message } } };
}

function renderDialog(routes: Record<string, RouteResponse | RouteResponse[]>) {
  const onClose = vi.fn();
  const fetchMock = stubFetchRoutes(routes);
  renderWithRouter(<SavedBudgetsModal currency="SGD" symbol="S$" onClose={onClose} />);
  return { fetchMock, onClose };
}

function mutatingCalls(fetchMock: ReturnType<typeof stubFetchRoutes>): string[] {
  return fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? "GET").toUpperCase() !== "GET")
    .map(([input, init]) => `${(init?.method ?? "GET").toUpperCase()} ${String(input)}`);
}

async function rowFor(name: string): Promise<HTMLElement> {
  const nameText = await screen.findByText(name);
  const row = nameText.closest("li");
  if (!row) throw new Error(`no row holds "${name}"`);
  return row;
}

describe("SavedBudgetsModal", () => {
  it("lists each saved budget with its name, category count and total", async () => {
    renderDialog({ "GET /api/v1/budget-presets": presetList(HOLIDAY_MONTH, NORMAL_MONTH) });

    const holiday = await rowFor("Holiday month");
    expect(within(holiday).getByText("1 category · S$5,200.00")).toBeInTheDocument();
    const normal = await rowFor("Normal month");
    expect(within(normal).getByText("10 categories · S$3,790.00")).toBeInTheDocument();
    // The server's newest-first order is kept.
    const names = screen.getAllByRole("listitem").map((item) => item.querySelector("p")?.textContent);
    expect(names).toEqual(["Holiday month", "Normal month"]);
  });

  it("renames a saved budget", async () => {
    let patchBody: unknown;
    const { fetchMock } = renderDialog({
      "GET /api/v1/budget-presets": [
        presetList(HOLIDAY_MONTH, NORMAL_MONTH),
        presetList(HOLIDAY_MONTH, { ...NORMAL_MONTH, name: "Usual month" }),
      ],
      "PATCH /api/v1/budget-presets/preset-normal": {
        status: 200,
        body: { preset: { ...NORMAL_MONTH, name: "Usual month" } },
        capture: (body) => {
          patchBody = body;
        },
      },
    });

    fireEvent.click(within(await rowFor("Normal month")).getByRole("button", { name: "Rename" }));
    const field = screen.getByLabelText("New name for 'Normal month'");
    expect(field).toHaveValue("Normal month");
    fireEvent.change(field, { target: { value: "  Usual month  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));

    expect(await screen.findByText("Usual month")).toBeInTheDocument();
    expect(screen.queryByLabelText("New name for 'Normal month'")).not.toBeInTheDocument();
    expect(patchBody).toEqual({ name: "Usual month" });
    expect(mutatingCalls(fetchMock)).toEqual(["PATCH /api/v1/budget-presets/preset-normal"]);
  });

  it("saves a rename when Enter is pressed in the name field", async () => {
    const { fetchMock } = renderDialog({
      "GET /api/v1/budget-presets": presetList(NORMAL_MONTH),
      "PATCH /api/v1/budget-presets/preset-normal": {
        status: 200,
        body: { preset: { ...NORMAL_MONTH, name: "Usual month" } },
      },
    });

    fireEvent.click(within(await rowFor("Normal month")).getByRole("button", { name: "Rename" }));
    const field = screen.getByLabelText("New name for 'Normal month'");
    fireEvent.change(field, { target: { value: "Usual month" } });
    fireEvent.submit(field);

    await waitFor(() => expect(mutatingCalls(fetchMock)).toEqual(["PATCH /api/v1/budget-presets/preset-normal"]));
  });

  it.each([
    {
      why: "the name is taken",
      response: refusal(409, "BUDGET_PRESET_NAME_TAKEN", "A saved budget with that name already exists."),
      message: "A saved budget with that name already exists.",
    },
    {
      why: "the name is blank",
      response: refusal(422, "BUDGET_PRESET_NAME_REQUIRED", "A saved budget needs a name."),
      message: "A saved budget needs a name.",
    },
    {
      why: "the saved budget is already gone",
      response: refusal(404, "NOT_FOUND", "That could not be found."),
      message: "This saved budget has already been deleted.",
    },
  ])("says why a rename was refused when $why, beside the row being renamed", async ({ response, message }) => {
    renderDialog({
      "GET /api/v1/budget-presets": presetList(HOLIDAY_MONTH, NORMAL_MONTH),
      "PATCH /api/v1/budget-presets/preset-normal": response,
    });

    fireEvent.click(within(await rowFor("Normal month")).getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByLabelText("New name for 'Normal month'"), { target: { value: "holiday MONTH" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(message);
    // Beside the row being renamed, and the field stays open to try again.
    const normalRow = screen.getByLabelText("New name for 'Normal month'").closest("li");
    expect(normalRow).toContainElement(alert);
    expect(within(await rowFor("Holiday month")).queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    { how: "the rename is cancelled", leaveRename: () => fireEvent.click(screen.getByRole("button", { name: "Cancel" })) },
    {
      how: "a delete is asked for instead",
      leaveRename: async () =>
        fireEvent.click(within(await rowFor("Holiday month")).getByRole("button", { name: "Delete" })),
    },
  ])("takes a refused rename's message away when $how", async ({ leaveRename }) => {
    renderDialog({
      "GET /api/v1/budget-presets": presetList(HOLIDAY_MONTH, NORMAL_MONTH),
      "PATCH /api/v1/budget-presets/preset-normal": refusal(
        409,
        "BUDGET_PRESET_NAME_TAKEN",
        "A saved budget with that name already exists.",
      ),
    });

    fireEvent.click(within(await rowFor("Normal month")).getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByLabelText("New name for 'Normal month'"), { target: { value: "Holiday month" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    await screen.findByRole("alert");

    await leaveRename();

    // The message was about a name that is no longer being tried.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("asks before deleting, then deletes", async () => {
    const { fetchMock } = renderDialog({
      "GET /api/v1/budget-presets": [presetList(HOLIDAY_MONTH, NORMAL_MONTH), presetList(HOLIDAY_MONTH)],
      "DELETE /api/v1/budget-presets/preset-normal": { status: 204, body: null },
    });

    const confirmText =
      "Delete the saved budget 'Normal month'? This can't be undone. Months that used it keep their caps.";
    fireEvent.click(within(await rowFor("Normal month")).getByRole("button", { name: "Delete" }));
    expect(screen.getByText(confirmText)).toBeInTheDocument();

    // Keeping it sends nothing and takes the question away.
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    // A request starts a few microtasks after the click, so let them run
    // before checking that none was sent.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(mutatingCalls(fetchMock)).toEqual([]);
    expect(screen.queryByText(confirmText)).not.toBeInTheDocument();

    fireEvent.click(within(await rowFor("Normal month")).getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));

    await waitFor(() => expect(screen.queryByText("Normal month")).not.toBeInTheDocument());
    expect(screen.getByText("Holiday month")).toBeInTheDocument();
    expect(mutatingCalls(fetchMock)).toEqual(["DELETE /api/v1/budget-presets/preset-normal"]);
  });

  it("says so beside the row when the saved budget was already deleted", async () => {
    renderDialog({
      "GET /api/v1/budget-presets": presetList(HOLIDAY_MONTH, NORMAL_MONTH),
      "DELETE /api/v1/budget-presets/preset-normal": refusal(404, "NOT_FOUND", "That could not be found."),
    });

    fireEvent.click(within(await rowFor("Normal month")).getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This saved budget has already been deleted.");
    expect(await rowFor("Normal month")).toContainElement(alert);
  });

  it("works on one saved budget at a time: starting a rename takes a delete question away", async () => {
    renderDialog({ "GET /api/v1/budget-presets": presetList(HOLIDAY_MONTH, NORMAL_MONTH) });

    fireEvent.click(within(await rowFor("Normal month")).getByRole("button", { name: "Delete" }));
    fireEvent.click(within(await rowFor("Holiday month")).getByRole("button", { name: "Rename" }));

    expect(screen.queryByRole("button", { name: "Delete it" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("New name for 'Holiday month'")).toBeInTheDocument();

    fireEvent.click(within(await rowFor("Normal month")).getByRole("button", { name: "Delete" }));
    expect(screen.queryByLabelText("New name for 'Holiday month'")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete it" })).toBeInTheDocument();
  });

  it("says how to make one when there are none", async () => {
    renderDialog({ "GET /api/v1/budget-presets": presetList() });

    expect(
      await screen.findByText(
        "Set up a month the way you like it, then press 'Save as a named budget' in Edit budget.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("says the list failed to load rather than claiming there are none", async () => {
    renderDialog({
      "GET /api/v1/budget-presets": refusal(500, "INTERNAL", "Something went wrong."),
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your saved budgets.");
    expect(screen.queryByText(/Set up a month the way you like it/)).not.toBeInTheDocument();
  });

  it("closes from its ✕ button", async () => {
    const { onClose } = renderDialog({ "GET /api/v1/budget-presets": presetList(NORMAL_MONTH) });

    await rowFor("Normal month");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
