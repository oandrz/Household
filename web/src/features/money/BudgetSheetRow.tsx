// One category's line in the budget sheet: the cap, typed where it stands,
// and what it leaves of the month's spending.
//
// `hasCap`, never a cap above 0, decides whether there is a cap: 0 is a cap
// too, and means "spend nothing here".
import { AmountField } from "./AmountField";
import { MAX_AMOUNT_MINOR } from "./budgetAmount";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetMonthResponse } from "./budgetSchemas";
import { CategoryRow } from "./CategoryRow";
import { formatMoney } from "./formatMoney";
import { PHONE_WORD_CLASS, SHEET_FIGURE_CLASS, SHEET_FIGURES_CLASS, SHEET_ROW_CLASS } from "./sheetClasses";
import { capFieldId, SORT_THESE_BUTTON_ID } from "./sheetFields";
import type { AmountProblem } from "./useAmountDraft";
import type { MergeBudgetBody } from "./useBudget";

type CategoryLine = BudgetMonthResponse["categories"][number];

const COPY = BUDGET_COPY.sheet;

// How much of the cap is spent, for the bar. A cap of 0 has nothing to divide
// by, and any spending at all is over it.
function percentSpent({ spentMinor, capMinor }: CategoryLine): number {
  if (capMinor <= 0) return spentMinor > 0 ? 100 : 0;
  return Math.min(100, (spentMinor / capMinor) * 100);
}

type BudgetSheetRowProps = {
  line: CategoryLine;
  month: string;
  currency: string;
  symbol?: string;
  // The month's caps cannot be changed. Its categories still can.
  isReadOnly: boolean;
  // What is usually spent on this category, if anything is.
  usualMinor: number | undefined;
  merge(body: MergeBudgetBody): Promise<void>;
  // Enter was pressed on a cap that can be saved.
  onEnter(): void;
  onArchived(): void;
};

export function BudgetSheetRow({
  line,
  month,
  currency,
  symbol,
  isReadOnly,
  usualMinor,
  merge,
  onEnter,
  onArchived,
}: BudgetSheetRowProps) {
  const { categoryId, name } = line;
  const money = (amountMinor: number) => formatMoney(amountMinor, currency, symbol);

  // Nothing to use when it is the cap already.
  const isUsualTheCap = line.hasCap && line.capMinor === usualMinor;
  const suggestion =
    usualMinor === undefined || line.archived || isUsualTheCap
      ? null
      : { minor: usualMinor, sentence: COPY.usuallySpend(money(usualMinor)), isAlwaysShown: !line.hasCap };

  function messageFor(problem: AmountProblem): string {
    switch (problem) {
      case "notANumber":
        return BUDGET_COPY.capNotANumber(name);
      case "negative":
        return BUDGET_COPY.capNegative(name);
      case "tooLarge":
        return BUDGET_COPY.amountTooLarge(money(MAX_AMOUNT_MINOR));
    }
  }

  return (
    <CategoryRow category={{ id: categoryId, name, archived: line.archived }} onArchived={onArchived}>
      <AmountField
        // Another month is another field, so text typed for one month is never
        // saved into the next.
        key={`${month}-${categoryId}`}
        id={capFieldId(categoryId)}
        label={COPY.capFor(name)}
        placeholder={COPY.setCap}
        valueMinor={line.hasCap ? line.capMinor : null}
        currency={currency}
        isReadOnly={isReadOnly}
        suggestion={suggestion}
        messageFor={messageFor}
        onSave={(minor) =>
          merge(minor === null ? { clearCaps: [categoryId] } : { caps: [{ categoryId, capMinor: minor }] })
        }
        onEnter={onEnter}
        noteClassName="col-span-full sm:col-start-2"
      />
      <div className={SHEET_FIGURES_CLASS}>
        <Spent amount={money(line.spentMinor)} />
        {line.hasCap ? <Left line={line} money={money} /> : <NoFigure />}
      </div>
      {line.hasCap && (
        // canvas, not hairline: hairline is a tint for 1px lines and can
        // hardly be seen at this height.
        <div data-testid="budget-category-bar" className="col-span-full h-[5px] overflow-hidden rounded-full bg-canvas">
          <div
            className={`h-full ${line.over ? "bg-danger" : "bg-accent"}`}
            style={{ width: `${percentSpent(line)}%` }}
          />
        </div>
      )}
    </CategoryRow>
  );
}

function Left({ line, money }: { line: CategoryLine; money: (amountMinor: number) => string }) {
  const leftMinor = line.capMinor - line.spentMinor;
  return (
    <>
      {/* The line may break before the dot and never after it, so that a line
          does not end in one. */}{" "}
      <span aria-hidden="true" className="text-muted sm:hidden">
        {"·\u00a0"}
      </span>
      <span
        data-testid="budget-category-left"
        className={`${SHEET_FIGURE_CLASS} sm:col-start-4 ${line.over ? "font-semibold text-danger" : "text-ink"}`}
      >
        {line.over ? (
          COPY.over(money(-leftMinor))
        ) : (
          <>
            {money(leftMinor)}
            <span className={PHONE_WORD_CLASS}> {COPY.leftWord}</span>
          </>
        )}
      </span>
    </>
  );
}

function Spent({ amount }: { amount: string }) {
  return (
    <span className={`${SHEET_FIGURE_CLASS} text-muted sm:col-start-3`}>
      <span data-testid="budget-category-spent">{amount}</span>
      <span className={PHONE_WORD_CLASS}> {COPY.spentWord}</span>
    </span>
  );
}

// Fills the Left column of a row with no cap, so it does not look forgotten.
function NoFigure() {
  return (
    <span aria-hidden="true" className={`${SHEET_FIGURE_CLASS} text-muted max-sm:hidden sm:col-start-4`}>
      {COPY.noFigure}
    </span>
  );
}

// Spending with no category has no cap to measure against and nothing to
// rename. What can be done about it is to give it a category, and that button
// takes the place of Left and the menu.
export function UncategorisedRow({
  amount,
  onSort,
  onSortFocusChange,
}: {
  amount: string;
  onSort(): void;
  onSortFocusChange(hasFocus: boolean): void;
}) {
  return (
    <li data-testid="budget-category-row" className={SHEET_ROW_CLASS}>
      <p className="text-ink">{BUDGET_COPY.uncategorised}</p>
      <span aria-hidden="true" className="text-muted max-sm:hidden">
        {COPY.noFigure}
      </span>
      <div className="col-span-full row-start-2 text-[12.5px] sm:contents">
        <Spent amount={amount} />
      </div>
      <button
        id={SORT_THESE_BUTTON_ID}
        type="button"
        onClick={onSort}
        onFocus={() => onSortFocusChange(true)}
        onBlur={() => onSortFocusChange(false)}
        className="col-span-2 col-start-2 row-start-1 min-h-11 justify-self-end font-semibold text-accent underline-offset-2 hover:underline sm:col-start-4 lg:min-h-6"
      >
        {BUDGET_COPY.sortUncategorised.open}
      </button>
    </li>
  );
}
