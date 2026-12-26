// The line above the list on a month with no caps: the ways to start it.
// Nothing here happens by itself. A new month stays empty until one of these
// is pressed or a cap is typed.
import { BUDGET_COPY } from "./budgetCopy";
import { START_MONTH_BAR_ID } from "./sheetFields";
import { TEMPLATE_ACCENT_BUTTON_CLASS } from "./templateClasses";
import { copyableName, type StartWay } from "./useStartMonth";

const COPY = BUDGET_COPY.startMonth;

type StartMonthBarProps = {
  month: string;
  // The earlier month whose caps can be copied, or null when there is none.
  copyableMonth: string | null;
  // Whether what is usually spent would set any cap.
  hasUsualSpending: boolean;
  isRunning: boolean;
  // Why the last start did not work.
  problem: string | null;
  onStart(way: StartWay): void;
  onOpenTemplates(): void;
};

export function StartMonthBar({
  month,
  copyableMonth,
  hasUsualSpending,
  isRunning,
  problem,
  onStart,
  onOpenTemplates,
}: StartMonthBarProps) {
  return (
    <div id={START_MONTH_BAR_ID} data-testid="budget-start-month" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[13px] text-muted">{COPY.startWith}</span>
        {copyableMonth !== null && (
          <button
            type="button"
            disabled={isRunning}
            onClick={() => onStart({ kind: "copy", sourceMonth: copyableMonth })}
            className={TEMPLATE_ACCENT_BUTTON_CLASS}
          >
            {COPY.copy(copyableName(copyableMonth, month))}
          </button>
        )}
        {hasUsualSpending && (
          <button
            type="button"
            disabled={isRunning}
            onClick={() => onStart({ kind: "usualSpending" })}
            className={TEMPLATE_ACCENT_BUTTON_CLASS}
          >
            {COPY.useUsualSpending}
          </button>
        )}
        <button type="button" onClick={onOpenTemplates} className={TEMPLATE_ACCENT_BUTTON_CLASS}>
          {BUDGET_COPY.templates.title}
        </button>
      </div>
      {problem && (
        <p role="alert" className="text-xs leading-snug text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
