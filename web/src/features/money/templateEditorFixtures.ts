// The household, template and page that the tests for editing a template and
// for offering its new caps to other months share.
import { createElement } from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import { createAppQueryClient } from "../../api/queryClient";
import { renderWithRouter } from "../../test/renderWithRouter";
import type { BudgetPreset } from "./budgetPresetSchemas";
import type { BudgetMonthResponse, Category } from "./budgetSchemas";
import { TemplatesModal } from "./TemplatesModal";

export const PRESETS_URL = "/api/v1/budget-presets";
export const PUT_NORMAL = `PUT ${PRESETS_URL}/preset-normal`;
export const ROSTER_URL = "/api/v1/categories?includeArchived=true";

function category(id: string, name: string, archived = false): Category {
  return { id, name, kind: "expense", archived };
}

export const GROCERIES = category("cat-groceries", "Groceries");
export const TRANSPORT = category("cat-transport", "Transport");
export const DINING = category("cat-dining", "Dining out");
export const GYM = category("cat-gym", "Gym");
export const PETS = category("cat-pets", "Pet food", true);

export const NORMAL_MONTH: BudgetPreset = {
  id: "preset-normal",
  name: "Normal month",
  expectedIncomeMinor: 950000,
  lines: [
    { categoryId: GROCERIES.id, capMinor: 90000 },
    { categoryId: TRANSPORT.id, capMinor: 0 },
    { categoryId: PETS.id, capMinor: 5000 },
  ],
  categoryCount: 3,
  totalMinor: 95000,
  createdAt: "2026-11-01T09:00:00Z",
  updatedAt: "2026-11-01T09:00:00Z",
};

const JANUARY: BudgetMonthResponse = {
  currency: "SGD",
  month: "2027-01",
  budget: null,
  categories: [],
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
};

export const ok = (body: unknown): RouteResponse => ({ status: 200, body });
export const presets = (...list: BudgetPreset[]) => ok({ presets: list });
export const roster = (...categories: Category[]) => ok({ categories });
export const refusal = (status: number, code: string, message: string): RouteResponse => ({
  status,
  body: { error: { code, message } },
});

export function recording(response: RouteResponse): { route: RouteResponse; sent: unknown[] } {
  const sent: unknown[] = [];
  return { route: { ...response, capture: (body) => sent.push(body) }, sent };
}

export function renderTemplates(routes: Record<string, RouteResponse | RouteResponse[]> = {}) {
  const fetchMock = stubFetchRoutes({
    [`GET ${PRESETS_URL}`]: presets(NORMAL_MONTH),
    [`GET ${ROSTER_URL}`]: roster(GROCERIES, DINING, TRANSPORT, PETS),
    [PUT_NORMAL]: ok({ preset: NORMAL_MONTH }),
    ...routes,
  });
  const onClose = vi.fn();
  const view = renderWithRouter(
    createElement(TemplatesModal, { month: JANUARY, symbol: "S$", onUsed: () => {}, onClose }),
    "/",
    createAppQueryClient(),
  );
  const requests = () =>
    fetchMock.mock.calls.map(([input, init]) => `${(init?.method ?? "GET").toUpperCase()} ${String(input)}`);
  return { ...view, onClose, requests, writes: () => requests().filter((request) => !request.startsWith("GET ")) };
}

export async function openEditor() {
  const row = (await screen.findByText("Normal month")).closest("li")!;
  fireEvent.click(within(row).getByRole("button", { name: "Edit" }));
  await screen.findByLabelText("Cap for Groceries");
}

export const capField = (name: string) => screen.getByLabelText<HTMLInputElement>(`Cap for ${name}`);
export const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
export const save = () => screen.getByRole("button", { name: "Save template" });

// Types a name in the category field and picks the row it brings up.
export function pickCategory(typed: string, row = typed) {
  const field = screen.getByLabelText("Add a category");
  field.focus();
  type(field, typed);
  fireEvent.click(screen.getByRole("option", { name: row }));
}
