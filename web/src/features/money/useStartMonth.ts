// Pressing "Copy May" or "Use my usual spending": how far it has got, and why
// it did not work.
//
// It is kept here, not in the line with the buttons. That line goes once the
// month has a cap, and a cap typed just before the press can give it one while
// this is still running: the reason would then have nowhere to show.
import { useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { BUDGET_COPY } from "./budgetCopy";
import { monthLabel, monthNameOnly, shiftMonth } from "./month";
import { useUnsavedAmounts } from "./UnsavedAmounts";

const COPY = BUDGET_COPY.startMonth;

export type StartWay = { kind: "copy"; sourceMonth: string } | { kind: "usualSpending" };

type StartedMonth = {
  month: string;
  way: StartWay;
  isRunning: boolean;
  problem: string | null;
};

type StartMonthOptions = {
  month: string;
  // Answers false when there was nothing left to fill in, and must reject when
  // it fails.
  fill(way: StartWay): Promise<boolean>;
  onFilled(): void;
  // A typed amount could not be saved, so nothing was filled in. `fieldId` is
  // its field, which says why.
  onAmountRefused(fieldId: string): void;
};

// The year is only said when the name alone could be this year's month.
export function copyableName(sourceMonth: string, month: string): string {
  return sourceMonth > shiftMonth(month, -12) ? monthNameOnly(sourceMonth) : monthLabel(sourceMonth);
}

function nothingLeft(way: StartWay, month: string): string {
  return way.kind === "copy" ? COPY.nothingToCopy(copyableName(way.sourceMonth, month)) : COPY.noUsualSpendingLeft;
}

export function useStartMonth({ month, fill, onFilled, onAmountRefused }: StartMonthOptions) {
  const { flush } = useUnsavedAmounts();
  const [last, setLast] = useState<StartedMonth | null>(null);

  async function start(way: StartWay) {
    const started: StartedMonth = { month, way, isRunning: true, problem: null };
    // Only its own: another month may have been started since.
    const end = (problem: string | null) =>
      setLast((now) => (now !== started ? now : problem === null ? null : { ...started, isRunning: false, problem }));

    setLast(started);
    try {
      // An amount that cannot be saved is dealt with first. A good one is on
      // its way before the month is filled in, which then keeps it.
      const flushed = await flush();
      if (!flushed.ok) {
        end(null);
        onAmountRefused(flushed.id);
      } else if (await fill(way)) {
        end(null);
        onFilled();
      } else {
        end(nothingLeft(way, month));
      }
    } catch (err) {
      end(apiErrorMessage(err, COPY.startError));
    }
  }

  return {
    // What was started on the month on screen and is running or did not work,
    // or null when there is none.
    current: last?.month === month ? last : null,
    start: (way: StartWay) => void start(way),
  };
}
