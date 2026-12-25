// The line above the list on a month with no caps: the ways to start it.
// Nothing here happens by itself. A new month stays empty until one of these
// is pressed or a cap is typed.
import { useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { BUDGET_COPY } from "./budgetCopy";
import { monthLabel, monthNameOnly, shiftMonth } from "./month";
import { focusById } from "./sheetFields";
import { TEMPLATE_ACCENT_BUTTON_CLASS } from "./templateClasses";
import { useUnsavedAmounts } from "./UnsavedAmounts";

const COPY = BUDGET_COPY.startMonth;

type StartMonthBarProps = {
  month: string;
  // The earlier month whose caps can be copied, or null when there is none.
  copyableMonth: string | null;
  // Answers false when that month has nothing left to copy, and must reject
  // when the copy fails.
  copyFrom(sourceMonth: string): Promise<boolean>;
  onCopied(): void;
  onOpenTemplates(): void;
};

// The year is only said when the name alone could be this year's month.
function copyableName(copyableMonth: string, month: string): string {
  return copyableMonth > shiftMonth(month, -12) ? monthNameOnly(copyableMonth) : monthLabel(copyableMonth);
}

export function StartMonthBar({ month, copyableMonth, copyFrom, onCopied, onOpenTemplates }: StartMonthBarProps) {
  const { flush } = useUnsavedAmounts();
  const [isCopying, setIsCopying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function handleCopy(sourceMonth: string) {
    setProblem(null);
    setIsCopying(true);
    try {
      // An income typed just before this press is still on its way to the
      // server. Copying first would put the earlier month's in its place.
      const flushed = await flush();
      if (!flushed.ok) {
        focusById(flushed.id);
      } else if (await copyFrom(sourceMonth)) {
        onCopied();
      } else {
        setProblem(COPY.nothingToCopy(copyableName(sourceMonth, month)));
      }
    } catch (err) {
      setProblem(apiErrorMessage(err, COPY.copyError));
    } finally {
      setIsCopying(false);
    }
  }

  return (
    <div data-testid="budget-start-month" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[13px] text-muted">{COPY.startWith}</span>
        {copyableMonth !== null && (
          <button
            type="button"
            disabled={isCopying}
            onClick={() => void handleCopy(copyableMonth)}
            className={TEMPLATE_ACCENT_BUTTON_CLASS}
          >
            {COPY.copy(copyableName(copyableMonth, month))}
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
