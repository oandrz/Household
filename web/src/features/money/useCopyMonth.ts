// Pressing "Copy May": where the copy has got to, and why it did not work.
//
// It is kept here, not in the line with the button. That line goes once the
// month has a cap, and a cap typed just before the press can give it one while
// the copy is still running: the reason would then have nowhere to show.
import { useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { BUDGET_COPY } from "./budgetCopy";
import { monthLabel, monthNameOnly, shiftMonth } from "./month";
import { useUnsavedAmounts } from "./UnsavedAmounts";

const COPY = BUDGET_COPY.startMonth;

type MonthCopy = {
  month: string;
  sourceMonth: string;
  isRunning: boolean;
  problem: string | null;
};

type CopyMonthOptions = {
  month: string;
  // Answers false when that month has nothing left to copy, and must reject
  // when the copy fails.
  copyFrom(sourceMonth: string): Promise<boolean>;
  onCopied(): void;
  // A typed amount could not be saved, so nothing was copied. `fieldId` is its
  // field, which says why.
  onAmountRefused(fieldId: string): void;
};

// The year is only said when the name alone could be this year's month.
export function copyableName(sourceMonth: string, month: string): string {
  return sourceMonth > shiftMonth(month, -12) ? monthNameOnly(sourceMonth) : monthLabel(sourceMonth);
}

export function useCopyMonth({ month, copyFrom, onCopied, onAmountRefused }: CopyMonthOptions) {
  const { flush } = useUnsavedAmounts();
  const [last, setLast] = useState<MonthCopy | null>(null);

  async function start(sourceMonth: string) {
    const copy: MonthCopy = { month, sourceMonth, isRunning: true, problem: null };
    // Only its own: another month's copy may have been started since.
    const end = (problem: string | null) =>
      setLast((now) => (now !== copy ? now : problem === null ? null : { ...copy, isRunning: false, problem }));

    setLast(copy);
    try {
      // An amount that cannot be saved is dealt with first. A good one is on
      // its way before the copy, which then keeps it.
      const flushed = await flush();
      if (!flushed.ok) {
        end(null);
        onAmountRefused(flushed.id);
      } else if (await copyFrom(sourceMonth)) {
        end(null);
        onCopied();
      } else {
        end(COPY.nothingToCopy(copyableName(sourceMonth, month)));
      }
    } catch (err) {
      end(apiErrorMessage(err, COPY.copyError));
    }
  }

  return {
    // The copy into the month on screen that is running or did not work, or
    // null when there is none.
    current: last?.month === month ? last : null,
    start: (sourceMonth: string) => void start(sourceMonth),
  };
}
