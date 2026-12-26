// The month's categories as the budget's own editor: a cap is typed in its
// row, and categories are added, renamed, archived and restored in place.
import { useEffect, useRef, useState } from "react";
import { BUDGET_COPY } from "./budgetCopy";
import { BudgetSheetRow, UncategorisedRow } from "./BudgetSheetRow";
import type { BudgetMonthResponse } from "./budgetSchemas";
import { CategorySection } from "./CategorySection";
import { formatMoney } from "./formatMoney";
import { LoadFailed } from "./LoadFailed";
import { NewCategoryRow } from "./NewCategoryRow";
import { SHEET_HEADER_CLASS } from "./sheetClasses";
import {
  capFieldId,
  categoryMenuId,
  categoryRowId,
  focusById,
  NEW_CATEGORY_BUTTON_ID,
  restoreButtonId,
  SORT_THESE_BUTTON_ID,
} from "./sheetFields";
import { SortUncategorisedModal } from "./SortUncategorisedModal";
import { type MergeBudgetBody, useAllCategories } from "./useBudget";
import { useFocusWhenShown } from "./useFocusWhenShown";

const COPY = BUDGET_COPY.sheet;
const ARCHIVED_TOGGLE_ID = "budget-archived-categories";
const INCOME_TOGGLE_ID = "budget-income-categories";

type CategoryLine = BudgetMonthResponse["categories"][number];

// An archived category is only part of a month that used it. Its row there
// keeps the rows adding up to Spent.
function isInMonth(line: CategoryLine): boolean {
  return !line.archived || line.hasCap || line.spentMinor !== 0;
}

type BudgetSheetProps = {
  data: BudgetMonthResponse;
  symbol?: string;
  // Category id to what is usually spent on it, in minor units.
  suggestions: ReadonlyMap<string, number>;
  merge(body: MergeBudgetBody): Promise<void>;
};

export function BudgetSheet({ data, symbol, suggestions, merge }: BudgetSheetProps) {
  // The month lists expense categories only, so the income ones, and whether a
  // new name is taken, come from the household's whole list.
  const roster = useAllCategories();
  const focusWhenShown = useFocusWhenShown();

  const lines = data.categories.filter(isInMonth);
  const archived = data.categories.filter((line) => line.archived);
  const incomeCategories = (roster.data ?? []).filter((category) => category.kind === "income");

  // Moves on to where the category can be restored, when what was just saved
  // takes its row off the month. A row that stays still has its controls.
  function followToArchived(line: CategoryLine) {
    if (!isInMonth(line)) focusWhenShown(ARCHIVED_TOGGLE_ID, categoryRowId(line.categoryId));
  }

  const hasUncategorised = data.uncategorisedCount > 0;
  // The month being sorted, not just "open": the browser's Back works while the
  // dialog is up. It closes on another month, and coming back must not open it.
  const [sortingMonth, setSortingMonth] = useState<string | null>(null);
  if (sortingMonth !== null && sortingMonth !== data.month) setSortingMonth(null);
  const isOnSortButton = useRef(false);

  function closeSorting() {
    setSortingMonth(null);
    // Its button is gone if the page already knows that everything is sorted.
    focusWhenShown(hasUncategorised ? SORT_THESE_BUTTON_ID : NEW_CATEGORY_BUTTON_ID);
  }

  // The page can also learn that a moment after the dialog has closed, and
  // then the button goes from under the person who was put back on it.
  useEffect(() => {
    if (hasUncategorised || !isOnSortButton.current) return;
    isOnSortButton.current = false;
    if (document.activeElement === document.body) focusById(NEW_CATEGORY_BUTTON_ID);
  }, [hasUncategorised]);

  return (
    <div className="flex flex-col">
      {/* Hidden from screen readers: each cap and figure says what it is. */}
      <div aria-hidden="true" className={SHEET_HEADER_CLASS}>
        <span>{COPY.category}</span>
        <span>{COPY.cap}</span>
        <span className="text-right">{COPY.spent}</span>
        <span className="text-right">{COPY.left}</span>
      </div>
      <ul>
        {lines.map((line, index) => (
          <BudgetSheetRow
            key={line.categoryId}
            line={line}
            month={data.month}
            currency={data.currency}
            symbol={symbol}
            isReadOnly={!data.editable}
            usualMinor={suggestions.get(line.categoryId)}
            merge={async (body) => {
              await merge(body);
              if (body.clearCaps) followToArchived({ ...line, hasCap: false });
            }}
            onEnter={() => {
              const next = lines[index + 1];
              if (next) focusById(capFieldId(next.categoryId));
            }}
            onArchived={() => followToArchived({ ...line, archived: true })}
          />
        ))}
        {hasUncategorised && (
          <UncategorisedRow
            amount={formatMoney(data.uncategorisedSpentMinor, data.currency, symbol)}
            onSort={() => setSortingMonth(data.month)}
            onSortFocusChange={(hasFocus) => {
              isOnSortButton.current = hasFocus;
            }}
          />
        )}
      </ul>
      <div className="flex flex-col border-t border-hairline py-2">
        <NewCategoryRow
          allCategories={roster.data ?? []}
          onAdded={(categoryId) => focusWhenShown(capFieldId(categoryId))}
          focusWhenShown={focusWhenShown}
        />
      </div>
      <CategorySection
        toggleId={ARCHIVED_TOGGLE_ID}
        heading={COPY.archivedCategories}
        categories={archived.map(({ categoryId, name }) => ({ id: categoryId, name, archived: true }))}
        onRestored={(id) => focusWhenShown(capFieldId(id), restoreButtonId(id))}
      />
      <CategorySection
        toggleId={INCOME_TOGGLE_ID}
        heading={COPY.incomeCategories}
        categories={incomeCategories}
        onArchived={(id) => focusWhenShown(restoreButtonId(id), categoryMenuId(id))}
        onRestored={(id) => focusWhenShown(categoryMenuId(id), restoreButtonId(id))}
      />
      {roster.isError && (
        <LoadFailed message={BUDGET_COPY.categoryPicker.loadError} onTryAgain={() => void roster.refetch()} />
      )}
      {/* Not inside the Uncategorised row, which goes when the last one is
          sorted, while the dialog still has "All sorted" to say. */}
      {sortingMonth !== null && <SortUncategorisedModal month={data.month} onClose={closeSorting} />}
    </div>
  );
}
