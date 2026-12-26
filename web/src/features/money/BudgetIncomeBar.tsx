// The month's expected income, edited in place, beside what the caps add up to
// and how much of the income they leave.
import { AmountField } from "./AmountField";
import { MAX_AMOUNT_MINOR } from "./budgetAmount";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetMonthResponse } from "./budgetSchemas";
import { formatMoney } from "./formatMoney";
import type { MergeBudgetBody } from "./useBudget";

const INCOME_FIELD_ID = "budget-income";

type BudgetIncomeBarProps = {
  data: BudgetMonthResponse;
  symbol?: string;
  merge(body: MergeBudgetBody): Promise<void>;
};

export function BudgetIncomeBar({ data, symbol, merge }: BudgetIncomeBarProps) {
  const money = (amountMinor: number) => formatMoney(amountMinor, data.currency, symbol);
  const incomeMinor = data.budget?.expectedIncomeMinor ?? null;
  const leftMinor = incomeMinor === null ? null : incomeMinor - data.budgetedMinor;

  return (
    <div
      data-testid="budget-income-bar"
      className="grid grid-cols-1 gap-4 rounded-xl border border-hairline bg-card px-[22px] py-[18px] sm:grid-cols-3"
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor={INCOME_FIELD_ID} className="text-xs text-muted">
          {BUDGET_COPY.expectedIncome}
        </label>
        <AmountField
          // Another month is another field, so text typed for one month is
          // never saved into the next.
          key={data.month}
          id={INCOME_FIELD_ID}
          label={BUDGET_COPY.expectedIncome}
          valueMinor={incomeMinor}
          currency={data.currency}
          isReadOnly={!data.editable}
          messageFor={(problem) => {
            switch (problem) {
              case "notANumber":
                return BUDGET_COPY.incomeNotANumber;
              case "negative":
                return BUDGET_COPY.incomeNegative;
              case "tooLarge":
                return BUDGET_COPY.incomeTooLarge(money(MAX_AMOUNT_MINOR));
            }
          }}
          onSave={(minor) => merge(minor === null ? { clearExpectedIncome: true } : { expectedIncomeMinor: minor })}
        />
      </div>
      <Figure label={BUDGET_COPY.budgeted} value={money(data.budgetedMinor)} />
      {leftMinor !== null &&
        (leftMinor < 0 ? (
          <Figure label={BUDGET_COPY.leftToBudget} value={BUDGET_COPY.overIncome(money(-leftMinor))} isOver />
        ) : (
          <Figure label={BUDGET_COPY.leftToBudget} value={money(leftMinor)} />
        ))}
    </div>
  );
}

function Figure({ label, value, isOver = false }: { label: string; value: string; isOver?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="text-xs text-muted">{label}</div>
      {/* As tall as the income field beside it, so the three amounts line up. */}
      <div className={`flex items-center text-[17px] font-semibold sm:min-h-11 ${isOver ? "text-danger" : "text-ink"}`}>
        {value}
      </div>
    </div>
  );
}
