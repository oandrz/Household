// One capped category in the Edit-budget modal: its name, its cap, and the
// Archive and ✕ controls. Pulled out of BudgetModal.tsx -- the same
// one-row-one-component shape BillRow.tsx and GoalCard.tsx use -- with its
// markup and comments moved here unchanged. It holds no state of its own:
// every change goes back up through the callbacks to useBudgetRows, which
// owns the rows.
import { CloseIcon } from "../../components/icons";
import { BUDGET_COPY } from "./budgetCopy";
import { capFieldId, nameFieldId } from "./budgetModalValidation";
import type { BudgetRow } from "./useBudgetRows";

// The row inputs' own look, with the border and fill the app's other refused
// fields use (SignInScreen, AdminGate) swapped in when Save named this one.
// Swapped rather than added: two border colours on one element are settled by
// stylesheet order, not by which class is written last.
const ROW_INPUT_CLASS = "min-h-11 rounded-lg border px-3 py-2 text-[13px] lg:min-h-0";
function rowInputClass(invalid: boolean): string {
  return `${ROW_INPUT_CLASS} ${invalid ? "border-danger-border bg-danger-soft" : "border-hairline bg-card"}`;
}

export function BudgetCategoryRow({
  row,
  invalidField,
  errorId,
  errorMessage,
  onRename,
  onCapChange,
  onToggleArchive,
  onRemove,
}: {
  row: BudgetRow;
  // Which of this row's fields Save refused, if either.
  invalidField: "name" | "cap" | null;
  // The id of the dialog's error line, for aria-describedby.
  errorId: string;
  // Why Save refused this row, shown directly under it so the reason is on
  // screen next to the field that has the cursor. Null when this row is fine.
  errorMessage: string | null;
  onRename: (name: string) => void;
  onCapChange: (capInput: string) => void;
  onToggleArchive: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div data-testid={`budget-modal-row-${row.categoryId ?? row.key}`} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
        {/* Below sm the name takes the whole first line and the cap, Archive
            and ✕ wrap onto a second one: at 320px four cells in one row
            left the name field about 24px wide. */}
        <div data-testid="budget-row-name" className="flex min-w-0 basis-full flex-col gap-1 sm:flex-1 sm:basis-auto">
          <label htmlFor={nameFieldId(row.key)} className="sr-only">
            {BUDGET_COPY.categoryName}
          </label>
          <input
            id={nameFieldId(row.key)}
            type="text"
            value={row.name}
            aria-invalid={invalidField === "name" || undefined}
            aria-describedby={invalidField === "name" ? errorId : undefined}
            onChange={(event) => onRename(event.target.value)}
            // min-h-11/lg:min-h-0: the row's own ✕ button (below) is
            // already h-11 on a phone, so this doesn't change the
            // row's height -- it aligns the name and cap fields with a
            // target that was already 44px instead of floating short
            // inside it.
            //
            // The wrapper's own min-w-0: a flex item's default
            // min-width is `auto`, which resolves to its content's
            // min-content width in a row flex container -- for a
            // column wrapping a text input, that is the input's own
            // unshrinkable intrinsic width (TransactionFilters.tsx's
            // FIELD_CLASS documents the identical trap). Without it,
            // this row's four cells (name, the w-28 cap field, Archive
            // and the w-11 ✕ button) never lose enough combined width
            // to fit 375px, and the row scrolled inside the dialog's
            // own box -- invisible to a check of
            // `document.documentElement`, since a native <dialog>
            // paints in the top layer, outside normal document flow.
            className={rowInputClass(invalidField === "name")}
          />
          {(row.archived || row.queuedArchive) && (
            <span className="text-[11px] text-muted">
              {row.action === "restore" ? BUDGET_COPY.willRestore : BUDGET_COPY.archivedMarker}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:w-28 sm:flex-none">
          <label htmlFor={capFieldId(row.key)} className="sr-only">
            {BUDGET_COPY.cap}
          </label>
          <input
            id={capFieldId(row.key)}
            type="text"
            inputMode="decimal"
            value={row.capInput}
            onChange={(event) => onCapChange(event.target.value)}
            aria-invalid={invalidField === "cap" || undefined}
            aria-describedby={invalidField === "cap" ? errorId : undefined}
            className={rowInputClass(invalidField === "cap")}
          />
        </div>
        <button
          type="button"
          onClick={onToggleArchive}
          className="min-h-11 text-[11.5px] font-semibold text-label lg:min-h-0"
        >
          {row.queuedArchive ? "Unarchive" : BUDGET_COPY.archiveRow}
        </button>
        <button
          type="button"
          aria-label={BUDGET_COPY.removeRow}
          onClick={onRemove}
          // 44px floor on phones and tablets, restoring at `lg`: same
          // reasoning as Modal.tsx's close button.
          className="grid h-11 w-11 flex-none place-items-center rounded-lg bg-canvas text-[12px] text-label lg:h-7 lg:w-7"
        >
          <CloseIcon />
        </button>
      </div>
      {errorMessage !== null && (
        <p id={errorId} role="alert" className="text-xs leading-snug text-danger">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
