// The Budget page for one month: the income, what is left of it, and the list
// of categories where every cap is typed. There is no separate edit screen.
//
// This page only puts the pieces together. The requests are useBudget.ts's,
// and which month to show is the route's: it is in the address, so Back and a
// reload keep it.
//
// Opening a month never changes its caps or income, and never fills it from
// another month.
import { useState } from "react";
import { ApiError } from "../../api/client";
import { Modal } from "../../components/Modal";
import { PageContainer } from "../../components/PageContainer";
import { useCurrencies } from "../auth/useAuth";
import { BudgetByPerson } from "./BudgetByPerson";
import { BudgetHeader } from "./BudgetHeader";
import { BudgetHistoryModal } from "./BudgetHistoryModal";
import { BudgetIncomeBar } from "./BudgetIncomeBar";
import { BudgetRolloverCard } from "./BudgetRolloverCard";
import { BudgetSheet } from "./BudgetSheet";
import { BudgetStatCards } from "./BudgetStatCards";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetMonthResponse } from "./budgetSchemas";
import { formatMoney } from "./formatMoney";
import { LeaveUnsavedDialog } from "./LeaveUnsavedDialog";
import { START_MONTH_BAR_ID } from "./sheetFields";
import { StartMonthBar } from "./StartMonthBar";
import { TemplatesModal } from "./TemplatesModal";
import { UnsavedAmountsProvider } from "./UnsavedAmounts";
import { useBudget } from "./useBudget";
import { monthLabel } from "./month";
import { monthHasCaps } from "./monthHasCaps";
import { useBudgetHistory } from "./useBudgetHistory";
import { useBudgetSuggestions } from "./useBudgetSuggestions";
import { useFocusWhenShown } from "./useFocusWhenShown";
import { useLeaveGuard } from "./useLeaveGuard";
import { useStartMonth } from "./useStartMonth";
import { useSteadyWhilePressed } from "./useSteadyWhilePressed";
import { usualSpendingBody } from "./usualSpending";

const CATEGORIES_HEADING_ID = "budget-categories-heading";

// The insight card's sentence. overCount is the server's own figure, as
// everywhere else on this page, rather than a second count made here that
// could disagree with it.
function overCategorySentence(
  overCount: number,
  categories: BudgetMonthResponse["categories"],
): string | null {
  if (overCount === 0) return null;
  if (overCount === 1) {
    const overCategory = categories.find((c) => c.over);
    return overCategory ? BUDGET_COPY.onlyCategoryOver(overCategory.name) : null;
  }
  return BUDGET_COPY.categoriesOver(overCount);
}

type BudgetPageProps = {
  // "2026-07".
  month: string;
  onMonthChange(month: string): void;
};

// The register of unsaved amounts has to sit above everything that uses it, so
// the page is this wrapper and BudgetScreen is all that is on it.
export function BudgetPage(props: BudgetPageProps) {
  return (
    <UnsavedAmountsProvider>
      <BudgetScreen {...props} />
    </UnsavedAmountsProvider>
  );
}

function BudgetScreen({ month, onMonthChange }: BudgetPageProps) {
  const budget = useBudget(month);
  // A cap saved by pressing something else can be answered before the button is
  // let go. The first one swaps the line above the list for the cards, which
  // would take away what is being pressed.
  const steadyData = useSteadyWhilePressed(budget.data);
  const suggestions = useBudgetSuggestions(month);
  const currencies = useCurrencies();
  const guard = useLeaveGuard();
  const [historyOpen, setHistoryOpen] = useState(false);
  // Asked for only while History is open.
  const history = useBudgetHistory(historyOpen);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const focusWhenShown = useFocusWhenShown();
  // The line that starts a month goes once the month has caps, and with it the
  // button that was pressed.
  const showFilledMonth = () => focusWhenShown(CATEGORIES_HEADING_ID, START_MONTH_BAR_ID);
  const startMonth = useStartMonth({
    month,
    fill: (way) => (way.kind === "copy" ? budget.copyFrom(way.sourceMonth) : budget.fillFromUsual(suggestions)),
    onFilled: showFilledMonth,
    onAmountRefused: (fieldId) => focusWhenShown(fieldId, START_MONTH_BAR_ID),
  });

  // A member who holds the money capability but is not an owner reaches this
  // page, and the server then refuses the month. Its answer decides, not a
  // role check here that could disagree with it.
  if (budget.error instanceof ApiError && budget.error.status === 403) {
    return (
      <section data-testid="budget-owner-only" className="m-9 rounded-xl border border-hairline bg-card p-[22px]">
        <h1 className="text-[23px] font-semibold tracking-[-0.02em] text-ink">{BUDGET_COPY.title}</h1>
        <h2 className="mt-4 text-xs text-muted">{BUDGET_COPY.ownerOnlyHeading}</h2>
        <p className="mt-1.5 text-[13px] text-ink">{BUDGET_COPY.ownerOnlyBody}</p>
      </section>
    );
  }
  // Only when there is no month to show. A month already on screen also reads
  // itself again in the background, and replacing the page because one of
  // those reads failed would throw away an amount someone is typing.
  //
  // Never another month's figures, even for as long as a press: every write on
  // this page goes to `month`.
  const data = steadyData?.month === month ? steadyData : budget.data;
  const header = (
    <BudgetHeader
      month={month}
      data={data}
      onMonthChange={onMonthChange}
      onOpenHistory={() => setHistoryOpen(true)}
      onOpenTemplates={() => setTemplatesOpen(true)}
    />
  );
  // The header comes first in a PageContainer here too, so that it is the same
  // one before, during and after: a new one would take the keyboard off the
  // arrow that was pressed.
  if (!data) {
    return (
      <PageContainer>
        {header}
        {budget.loading ? (
          <p className="text-xs text-muted">Loading…</p>
        ) : (
          <p role="alert" data-testid="budget-load-error" className="text-xs text-danger">
            {BUDGET_COPY.loadError}
          </p>
        )}
      </PageContainer>
    );
  }

  const started = startMonth.current;
  const symbol = currencies.data?.currencies.find((c) => c.code === data.currency)?.symbol;
  // Not `data.budget !== null`: an income typed on its own, or caps that were
  // cleared again, leave a budget behind that has no caps in it.
  const hasCaps = monthHasCaps(data);
  // A month with caps has nothing to start. What was started just before it got
  // its first one stays, to say why it failed and to be tried again.
  const startedCopyOf = started?.way.kind === "copy" ? started.way.sourceMonth : null;
  const copyableMonth = hasCaps ? startedCopyOf : data.copyableMonth;
  const hasUsualSpending = hasCaps
    ? started?.way.kind === "usualSpending"
    : usualSpendingBody(suggestions, data) !== null;
  // daysLeft is 0 only for a month that has ended.
  const monthClosed = data.daysLeft === 0;
  const overSentence = overCategorySentence(data.overCount, data.categories);
  // Whether BudgetRolloverCard could show anything, so that the insight card
  // is never drawn empty.
  const rolloverMayShow = monthClosed && (data.remainingMinor > 0 || data.rolloverAmountMinor !== null);

  return (
    <PageContainer data-testid="budget-page">
      {header}

      {!data.editable && (
        <p
          role="status"
          className="rounded-xl border border-callout-border bg-callout px-5 py-3 text-[13px] text-accent-dark"
        >
          {BUDGET_COPY.monthNotEditable(monthLabel(data.month))}
        </p>
      )}

      <BudgetIncomeBar data={data} symbol={symbol} merge={budget.merge} />

      {/* Only these two depend on whether there are caps. Put the list below
          inside either and the first cap saved would replace it, while the
          person is still typing down it. */}
      {data.editable && (!hasCaps || started !== null) && (
        <StartMonthBar
          month={data.month}
          copyableMonth={copyableMonth}
          hasUsualSpending={hasUsualSpending}
          isRunning={started?.isRunning ?? false}
          problem={started?.problem ?? null}
          onStart={startMonth.start}
          onOpenTemplates={() => setTemplatesOpen(true)}
        />
      )}
      {hasCaps && (
        <BudgetStatCards
          currency={data.currency}
          symbol={symbol}
          budgetedMinor={data.budgetedMinor}
          spentMinor={data.spentMinor}
          remainingMinor={data.remainingMinor}
          dailyPaceMinor={data.dailyPaceMinor}
          dailyPaceOk={data.dailyPaceOk}
          spentSoFar={!monthClosed}
        />
      )}

      {/* xl, not lg: beside the sidebar at 1024px the list's column would be
          too narrow for its five columns. */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.7fr_1fr]">
        <div className="min-w-0 rounded-xl border border-hairline bg-card p-4 sm:p-[22px]">
          {/* Takes focus once the month is filled in: the button has gone by then. */}
          <h2 id={CATEGORIES_HEADING_ID} tabIndex={-1} className="mb-3 text-sm font-semibold text-ink">
            {BUDGET_COPY.categories}
          </h2>
          <BudgetSheet data={data} symbol={symbol} suggestions={suggestions} merge={budget.merge} />
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="rounded-xl border border-hairline bg-card p-[22px]">
            <h2 className="mb-4 text-sm font-semibold text-ink">{BUDGET_COPY.spendingByPerson}</h2>
            <BudgetByPerson people={data.byPerson} currency={data.currency} symbol={symbol} />
          </div>

          {(data.dailyPaceOk || overSentence || rolloverMayShow) && (
            <div
              data-testid="budget-insight"
              className="rounded-xl border border-callout-border bg-callout px-5 py-[18px]"
            >
              {data.dailyPaceOk && (
                <p className="text-[13px] font-semibold text-accent">
                  {BUDGET_COPY.onPaceToSave(formatMoney(data.remainingMinor, data.currency, symbol))}
                </p>
              )}
              {overSentence && (
                <p className="mt-1.5 break-words text-[12px] leading-relaxed text-accent-dark">{overSentence}</p>
              )}
              {rolloverMayShow && (
                <div className="mt-1.5">
                  <BudgetRolloverCard
                    month={data.month}
                    closed={monthClosed}
                    remainingMinor={data.remainingMinor}
                    rolloverAmountMinor={data.rolloverAmountMinor}
                    currency={data.currency}
                    rolledOverTo={data.rolloverGoalId}
                    symbol={symbol}
                    excludedNoRate={data.excludedNoRate}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {data.excludedNoRate > 0 && (
        <p data-testid="budget-excluded-no-rate" className="text-xs text-muted">
          {BUDGET_COPY.excludedNoRate(data.excludedNoRate)}
        </p>
      )}

      {historyOpen &&
        (history.error ? (
          <Modal open onClose={() => setHistoryOpen(false)} title={BUDGET_COPY.historyModalTitle}>
            <p role="alert" className="text-xs text-danger" data-testid="budget-history-error">
              {BUDGET_COPY.loadError}
            </p>
          </Modal>
        ) : history.data ? (
          <BudgetHistoryModal
            months={history.data.months}
            currency={data.currency}
            symbol={symbol}
            onPickMonth={(pickedMonth) => {
              setHistoryOpen(false);
              onMonthChange(pickedMonth);
            }}
            onClose={() => setHistoryOpen(false)}
          />
        ) : (
          <Modal open onClose={() => setHistoryOpen(false)} title={BUDGET_COPY.historyModalTitle}>
            <p className="text-xs text-muted" data-testid="budget-history-loading">
              Loading…
            </p>
          </Modal>
        ))}
      {templatesOpen && (
        <TemplatesModal
          month={data}
          symbol={symbol}
          onUsed={showFilledMonth}
          onClose={() => setTemplatesOpen(false)}
        />
      )}
      {guard.unsavedLabel !== null && (
        <LeaveUnsavedDialog label={guard.unsavedLabel} onStay={guard.stay} onLeave={guard.leave} />
      )}
    </PageContainer>
  );
}
