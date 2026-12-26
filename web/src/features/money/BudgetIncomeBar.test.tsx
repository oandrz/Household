// The income field with the real write behind it and the real register above
// it. BudgetPage.test.tsx covers what the bar shows.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { stubFetchRoutes } from "../../test/fetchStub";
import { BudgetIncomeBar } from "./BudgetIncomeBar";
import type { BudgetMonthResponse } from "./budgetSchemas";
import { UnsavedAmountsProvider, useUnsavedAmounts } from "./UnsavedAmounts";
import { useBudget } from "./useBudget";

const JULY: BudgetMonthResponse = {
  currency: "SGD",
  month: "2026-07",
  budget: { expectedIncomeMinor: 500000, lines: [] },
  categories: [],
  budgetedMinor: 0,
  spentMinor: 0,
  remainingMinor: 0,
  percentUsed: 0,
  percentOk: false,
  daysLeft: 5,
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

let unsaved: ReturnType<typeof useUnsavedAmounts>;

function Bar() {
  unsaved = useUnsavedAmounts();
  const budget = useBudget("2026-07");
  return budget.data ? <BudgetIncomeBar data={budget.data} symbol="S$" merge={budget.merge} /> : null;
}

afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

it("says so when a save is made offline, keeps the number, and sends it again on Enter", async () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  queryClient.setQueryData(["budget", "2026-07"], JULY);
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
  render(
    <QueryClientProvider client={queryClient}>
      <UnsavedAmountsProvider>
        <Bar />
      </UnsavedAmountsProvider>
    </QueryClientProvider>,
  );
  const income = screen.getByLabelText("Expected income");

  onlineManager.setOnline(false);
  fireEvent.change(income, { target: { value: "8000" } });
  await act(async () => expect(await unsaved.flush()).toEqual({ ok: false, id: "budget-income", label: "Expected income" }));
  expect(income).toHaveValue("8000");
  expect(income).toHaveAccessibleDescription("Something went wrong. Please try again.");

  onlineManager.setOnline(true);
  stubFetchRoutes({
    "PATCH /api/v1/budgets/2026-07": {
      status: 200,
      body: { ...JULY, budget: { expectedIncomeMinor: 800000, lines: [] } },
    },
  });
  fireEvent.keyDown(income, { key: "Enter" });
  expect(await screen.findByText("S$8,000.00")).toBeInTheDocument();
  expect(income).toHaveValue("8000.00");
  expect(income).not.toHaveAccessibleDescription();
});
