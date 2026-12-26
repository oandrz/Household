// "Sort these", from the Uncategorised row of the Budget page: the month's
// expenses with no category, newest first, each with a field to pick one.
// There is no Save button. Picking is saving, and the row then goes.
//
// What is read and saved is useUncategorisedSorting.ts, and where focus goes as
// rows leave is useSortFocus.ts.
import { Modal } from "../../components/Modal";
import { useCurrencies } from "../auth/useAuth";
import { monthDayLabel } from "./billCopy";
import { BUDGET_COPY } from "./budgetCopy";
import { CategoryPicker } from "./CategoryPicker";
import { formatMoney } from "./formatMoney";
import { LoadFailed } from "./LoadFailed";
import { monthLabel } from "./month";
import { TEMPLATE_BUTTON_CLASS } from "./templateClasses";
import { sortFieldId, useSortFocus } from "./useSortFocus";
import { useSteadyWhilePressed } from "./useSteadyWhilePressed";
import { type SortRow, type SortStatus, useUncategorisedSorting } from "./useUncategorisedSorting";

const COPY = BUDGET_COPY.sortUncategorised;

function statusText(status: SortStatus): string | null {
  switch (status) {
    case "loading":
      return COPY.loading;
    case "allSorted":
      return COPY.allSorted;
    // Each of these shows something else instead.
    case "failed":
    case "ready":
      return null;
  }
}

export function SortUncategorisedModal({ month, onClose }: { month: string; onClose(): void }) {
  // A row can be saved, and go, while the mouse is pressed on another one.
  const sorting = useSteadyWhilePressed(useUncategorisedSorting(month));
  const { rows, status } = sorting;
  const isReady = status === "ready";
  const focus = useSortFocus(isReady ? rows.map(({ expense }) => expense.id) : []);

  return (
    <Modal open onClose={onClose} title={COPY.title(monthLabel(month))} closeButtonRef={focus.closeButton}>
      {/* Always there, as in each row, because a screen reader only reads out
          a change to a status it already knows. */}
      <p role="status" className="text-[13px] text-muted">
        {statusText(status)}
      </p>
      {status === "failed" && <LoadFailed message={sorting.failure} onTryAgain={sorting.tryAgain} />}
      {isReady && (
        <>
          <p className="mb-2 text-xs text-muted">{COPY.howItSaves}</p>
          {/* The list scrolls, not the dialog, so that Close stays in reach
              after many pages. The padding keeps its edge off focus rings. */}
          <div className="-mx-1 max-h-[calc(100dvh-11rem)] overflow-y-auto px-1 pb-1">
            <ul>
              {rows.map((row) => (
                <ExpenseRow
                  key={row.expense.id}
                  row={row}
                  onPick={(categoryId) => void sorting.pick(row.expense.id, categoryId)}
                  onRefresh={() => void sorting.refreshFrom(row.expense.id)}
                  onFocus={() => focus.handleRowFocus(row.expense.id)}
                />
              ))}
            </ul>
            {sorting.hasLoadMoreFailed && (
              <p role="alert" className="mb-2 text-xs text-danger">
                {COPY.loadError}
              </p>
            )}
            {sorting.hasMore && (
              <button
                ref={focus.loadMoreButton}
                type="button"
                onClick={() => {
                  focus.handleLoadMore();
                  sorting.loadMore();
                }}
                className={`${TEMPLATE_BUTTON_CLASS} w-full`}
              >
                {sorting.isLoadingMore ? COPY.loading : COPY.loadMore}
              </button>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function ExpenseRow({
  row: { expense, choice, refresh },
  onPick,
  onRefresh,
  onFocus,
}: {
  row: SortRow;
  onPick(categoryId: string): void;
  onRefresh(): void;
  onFocus(): void;
}) {
  const currencies = useCurrencies();
  const { amountMinor, currency } = expense.amount;
  const symbol = currencies.data?.currencies.find((each) => each.code === currency)?.symbol;
  const amount = formatMoney(amountMinor, currency, symbol);
  const date = monthDayLabel(expense.occurredOn);
  const fieldId = sortFieldId(expense.id);
  const reasonId = `${fieldId}-refused`;
  const isSaving = choice?.kind === "saving";
  const progress = isSaving ? COPY.saving : refresh === "running" ? COPY.refreshing : null;

  return (
    // relative, so the hidden label stays inside its own row.
    <li
      data-testid="sort-row"
      onFocus={onFocus}
      className="relative flex flex-col gap-1.5 border-t border-hairline py-3 text-[13px]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p data-testid="sort-description" className="break-words text-ink">
            {expense.description}
          </p>
          <p className="text-xs text-muted">{date}</p>
        </div>
        <span className="whitespace-nowrap tabular-nums text-ink">{amount}</span>
      </div>
      <label htmlFor={fieldId} className="sr-only">
        {COPY.categoryFor(expense.description, date, amount)}
      </label>
      {/* One box, so that a status with nothing to say leaves no gap. */}
      <div>
        <CategoryPicker
          id={fieldId}
          kind="expense"
          value={isSaving ? choice.categoryId : ""}
          onChange={onPick}
          isSaving={isSaving}
          describedById={choice?.kind === "refused" ? reasonId : undefined}
        />
        <p role="status" className={`text-xs text-muted ${progress ? "mt-1.5" : ""}`}>
          {progress}
        </p>
      </div>
      {choice?.kind === "refused" && (
        <p id={reasonId} role="alert" className="break-words text-xs leading-snug text-danger">
          {choice.reason}
        </p>
      )}
      {choice?.kind === "refused" && choice.isGone && (
        <button type="button" onClick={onRefresh} className={`${TEMPLATE_BUTTON_CLASS} self-start`}>
          {COPY.refreshList}
        </button>
      )}
      {refresh === "failed" && (
        <p role="alert" className="text-xs text-danger">
          {COPY.refreshError}
        </p>
      )}
    </li>
  );
}
