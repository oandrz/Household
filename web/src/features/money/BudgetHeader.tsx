// The top of the Budget page: its title, how the month is going, and the
// controls that change the month or open History and Templates. It is there
// before the month is, so the arrows keep the keyboard while a month loads.
import type { ReactNode } from "react";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetMonthResponse } from "./budgetSchemas";
import { monthLabel, shiftMonth } from "./month";
import { formatPercentUsed } from "./percentUsedCopy";

const HEADER_BUTTON_CLASS =
  "min-h-11 rounded-lg border border-hairline bg-card px-3.5 py-2 text-[13px] font-semibold text-muted transition-opacity aria-disabled:cursor-not-allowed aria-disabled:opacity-60 lg:min-h-0";

type BudgetHeaderProps = {
  // "2026-07".
  month: string;
  // That month, or undefined while there is none to show.
  data: BudgetMonthResponse | undefined;
  onMonthChange(month: string): void;
  onOpenHistory(): void;
  onOpenTemplates(): void;
};

export function BudgetHeader({ month, data, onMonthChange, onOpenHistory, onOpenTemplates }: BudgetHeaderProps) {
  const monthName = monthLabel(month);
  // Both dialogs are about the month. aria-disabled, not disabled: that would
  // take the keyboard off History, which gets it back when a month is picked.
  const opensWhen = (canOpen: boolean, open: () => void) => ({
    "aria-disabled": !canOpen,
    onClick: () => canOpen && open(),
  });
  return (
    // Both rows wrap: on a phone the controls do not fit beside the title, nor
    // on one line, and without wrapping their labels break in two instead.
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-[23px] font-semibold tracking-[-0.02em] text-ink">{BUDGET_COPY.title}</h1>
        {/* The month is always named, also for a past month and for one with
            nothing budgeted, where there is no percentage to show. */}
        <p data-testid="budget-subtitle" className="mt-1 text-[13px] text-muted">
          {data?.percentOk && (
            <>
              <span data-testid="budget-percent-used">{formatPercentUsed(data.percentUsed, data.spentMinor)}</span>
              {" · "}
            </>
          )}
          {/* daysLeft is 0 only for a month that has ended. */}
          {data && data.daysLeft > 0 ? BUDGET_COPY.daysLeftInMonth(data.daysLeft, monthName) : monthName}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border border-hairline bg-card text-[13px]">
          <MonthStep label="Previous month" onClick={() => onMonthChange(shiftMonth(month, -1))}>
            ‹
          </MonthStep>
          <span className="px-1 font-semibold text-ink">{monthName}</span>
          <MonthStep label="Next month" onClick={() => onMonthChange(shiftMonth(month, 1))}>
            ›
          </MonthStep>
        </div>
        <button
          type="button"
          data-testid="budget-history-button"
          {...opensWhen(data !== undefined, onOpenHistory)}
          className={HEADER_BUTTON_CLASS}
        >
          {BUDGET_COPY.history}
        </button>
        {/* A template fills the month in, so one that cannot be changed has no
            use for it. */}
        <button type="button" {...opensWhen(data?.editable === true, onOpenTemplates)} className={HEADER_BUTTON_CLASS}>
          {BUDGET_COPY.templates.title}
        </button>
      </div>
    </div>
  );
}

function MonthStep({ label, onClick, children }: { label: string; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid min-h-11 min-w-11 place-items-center rounded-lg text-muted hover:bg-canvas"
    >
      {children}
    </button>
  );
}
