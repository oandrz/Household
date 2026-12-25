// The month's categories as the budget's own editor: a cap is typed in its
// row, and categories are added, renamed, archived and restored in place.
import { BUDGET_COPY } from "./budgetCopy";
import { BudgetSheetRow, UncategorisedRow } from "./BudgetSheetRow";
import type { BudgetMonthResponse } from "./budgetSchemas";
import { CategorySection } from "./CategorySection";
import { formatMoney } from "./formatMoney";
import { LoadFailed } from "./LoadFailed";
import { NewCategoryRow } from "./NewCategoryRow";
import { SHEET_HEADER_CLASS } from "./sheetClasses";
import { capFieldId, categoryMenuId, focusById, restoreButtonId } from "./sheetFields";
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
  merge(body: MergeBudgetBody): Promise<void>;
};

export function BudgetSheet({ data, symbol, merge }: BudgetSheetProps) {
  // The month lists expense categories only, so the income ones, and whether a
  // new name is taken, come from the household's whole list.
  const roster = useAllCategories();
  const focusWhenShown = useFocusWhenShown();

  const lines = data.categories.filter(isInMonth);
  const archived = data.categories.filter((line) => line.archived);
  const incomeCategories = (roster.data ?? []).filter((category) => category.kind === "income");

  function handleArchived(line: CategoryLine) {
    // A row that stays, because the month used it, still has its menu.
    if (isInMonth({ ...line, archived: true })) return;
    focusWhenShown(ARCHIVED_TOGGLE_ID, categoryMenuId(line.categoryId));
  }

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
            merge={merge}
            onEnter={() => {
              const next = lines[index + 1];
              if (next) focusById(capFieldId(next.categoryId));
            }}
            onArchived={() => handleArchived(line)}
          />
        ))}
        {data.uncategorisedSpentMinor > 0 && (
          <UncategorisedRow amount={formatMoney(data.uncategorisedSpentMinor, data.currency, symbol)} />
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
    </div>
  );
}
