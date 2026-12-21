// The Edit-budget modal (design spec's "Edit budget modal" section):
// expected income, a live Allocated/Left-to-allocate pair, one row per
// capped category, and an "+ Add a category" control that can create a
// brand-new category, restore an archived one, or pick an already-active
// one that has no cap yet this month. Follows TransactionModal.tsx's shape
// (components/Modal, the shared money-input helpers from formatMoney.ts,
// field-error-then-mutation-error ordering) but -- unlike TransactionModal,
// which is handed its mutation as a prop -- this component calls
// `useBudget(month)` itself. That is what the props list (`month`, not a
// bound `onSubmit`) implies, and it is what makes `budget.data.currency`
// available here without a seventh prop: BudgetPage only ever opens this
// modal after its own `useBudget(month)` call has already resolved, so this
// second call to the same `["budget", month]` queryKey reads the warm cache
// instead of firing a second request.
//
// The rows and the add-a-category control live in useBudgetRows.ts, and one
// row's markup is BudgetCategoryRow.tsx; this file loads, renders and saves.
//
// `initial` is always a `TemplatePrefill` shape, never `null` and never a
// bare `{expectedIncomeMinor, lines}` -- BudgetPage.tsx normalises "Create
// your first budget" to `{expectedIncomeMinor: null, lines: [], missing:
// []}` before opening this modal, and a future "Edit budget" entry point
// (Task 15) for an *existing* budget would normalise the same way (`missing:
// []`, since nothing is missing from a template when there was no template).
// One shape in, rather than a union this component would have to re-branch
// on internally, for no behavioural difference either way.
import { useEffect, useState } from "react";
import { ApiError } from "../../api/client";
import { apiErrorMessage } from "../../api/errorMessage";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS, FIELD_CONTROL_INVALID_CLASS } from "../../components/fieldClasses";
import { Modal } from "../../components/Modal";
import { ModalActions } from "../../components/ModalActions";
import { BudgetCategoryRow } from "./BudgetCategoryRow";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetModalState } from "./budgetModalPrefill";
import {
  INCOME_FIELD_ID,
  capFieldId,
  nameFieldId,
  validateBudgetInputs,
  type ValidatedBudget,
} from "./budgetModalValidation";
import type { BudgetPreset, BudgetPresetBody } from "./budgetPresetSchemas";
import type { TemplatePrefill } from "./budgetTemplates";
import { formatMoney, minorUnitsToInputValue, toMinorUnits } from "./formatMoney";
import { LoadSavedBudgetPicker } from "./LoadSavedBudgetPicker";
import { SaveAsNamedBudget, type SavedBudgetContents } from "./SaveAsNamedBudget";
import { useAllCategories, useBudget, type SaveBudgetBody } from "./useBudget";
import { hasPendingCategoryChange, useBudgetRows, type CategoryOption } from "./useBudgetRows";
import { MAX_NAME_LENGTH } from "../../api/textLimits";

// The dialog's one error line. It sits directly under the field Save refused,
// so the reason is never out of sight of the cursor, or at the dialog's foot
// when the server refused a write and no field is to blame. A refused field
// points here with aria-describedby, so a screen reader reads the reason on
// arriving there.
const ERROR_ID = "budget-modal-error";

// The heading over the names the dialog offers to add. A template's are names
// it suggests; a saved budget's are categories it capped that were archived
// after it was saved, so "Suggested by this template" would be untrue there.
const MISSING_HEADINGS: Record<BudgetModalState["missingHeading"], string> = {
  template: BUDGET_COPY.suggestedByTemplate,
  archivedSinceSaved: BUDGET_COPY.archivedSinceSaved,
};

// Says why saved budgets can't be loaded or saved right now. Both controls
// point at it with aria-describedby.
const SAVED_BUDGETS_UNAVAILABLE_ID = "budget-modal-saved-budgets-unavailable";

// A saved budget's lines: each row's cap, leaving out rows on an archived
// category, so a saved budget never carries a cap onto one. A row still
// waiting to be created has no id to save; Save as a named budget is disabled
// while one exists, and it is skipped here too rather than trusted to be
// absent.
function savedBudgetLines(rowsWithCaps: ValidatedBudget["rowsWithCaps"]): BudgetPresetBody["lines"] {
  return rowsWithCaps.flatMap(({ row, capMinor }) =>
    row.action === "create" || row.archived ? [] : [{ categoryId: row.categoryId, capMinor }],
  );
}

// What the error line says, and -- when Save's own checks refused a field
// rather than the server refusing a write -- which field to put the cursor in.
type ModalError = { message: string; fieldId: string | null };

export function BudgetModal({
  month,
  initial,
  categories,
  // Not in the brief's literal 5-prop list, but load-bearing:
  // budgetModalPrefill.ts's own `BudgetModalState` comment is explicit that
  // the 50/30/20 waiting-for-income state cannot be told apart from "this
  // household has zero matching categories" by `initial.lines.length === 0`
  // alone. Both are real, both start this modal with zero rows, and only this
  // flag says which one it is.
  awaitingIncome,
  missingHeading,
  filledFrom = null,
  symbol,
  onClose,
  onSaved,
  onLoadSavedBudget,
}: {
  month: string;
  initial: TemplatePrefill;
  categories: CategoryOption[];
  awaitingIncome: boolean;
  // What the names in `initial.missing` are, which picks their heading.
  missingHeading: BudgetModalState["missingHeading"];
  // The saved budget the dialog was filled from, named under the picker.
  filledFrom?: BudgetModalState["filledFrom"];
  // The currency's display symbol (S$), for figures in error messages.
  symbol?: string;
  onClose: () => void;
  onSaved: () => void;
  // Picking a saved budget in the dialog's picker. The page replaces the
  // dialog with a fresh one filled from it: every field here is read from
  // `initial` once, so a refill means a new dialog, not new props.
  onLoadSavedBudget: (preset: BudgetPreset) => void;
}) {
  const budget = useBudget(month);
  // The household's include-archived roster, fetched here, one level above
  // BudgetModalForm, so it has landed before that component's rows first
  // build. useBudgetRows needs it to name a line whose category is archived
  // and to turn "Add" on an archived name into a restore. `categories` (the
  // prop) stays active only: the add-dropdown must never offer an archived
  // category to pick again.
  const archivedAwareCategories = useAllCategories();
  // Falls back to the active-only prop on a genuine fetch failure rather
  // than hanging this modal on "Loading…" forever -- react-query gives up
  // retrying eventually, and a failed archived-inclusive fetch must not turn
  // into a modal a household can never open. That fallback reproduces
  // today's pre-fix behaviour (the `cat-gone` unresolved-line test below)
  // rather than a new failure mode.
  const allCategories = archivedAwareCategories.data ?? (archivedAwareCategories.isError ? categories : null);

  if (!budget.data || !allCategories) {
    return (
      <Modal open onClose={onClose} title={BUDGET_COPY.editBudget}>
        <p className="text-xs text-muted" data-testid="budget-modal-loading">
          Loading…
        </p>
      </Modal>
    );
  }

  return (
    <BudgetModalForm
      initial={initial}
      categories={categories}
      allCategories={allCategories}
      awaitingIncome={awaitingIncome}
      missingHeading={missingHeading}
      filledFrom={filledFrom}
      currency={budget.data.currency}
      symbol={symbol}
      savedBudgetsUsable={archivedAwareCategories.data != null}
      onClose={onClose}
      onSaved={onSaved}
      onLoadSavedBudget={onLoadSavedBudget}
      save={budget.save}
      createCategory={budget.createCategory}
      renameCategory={budget.renameCategory}
      archiveCategory={budget.archiveCategory}
      restoreCategory={budget.restoreCategory}
    />
  );
}

// Split from `BudgetModal` so every field's `useState(() => ...)` initialiser
// -- which reads `initial`/`currency`, including useBudgetRows' own rows --
// runs exactly once, the moment `budget.data` first exists. `BudgetModal`
// re-rendering later (a background refetch after `budget.save`'s own
// invalidation, before `onClose` unmounts everything) does not remount this
// component -- same type, same position in the tree -- so a household's
// in-progress edits are never silently reseeded from a fresher server
// response mid-session.
function BudgetModalForm({
  initial,
  categories,
  allCategories,
  awaitingIncome,
  missingHeading,
  filledFrom,
  currency,
  symbol,
  savedBudgetsUsable,
  onClose,
  onSaved,
  onLoadSavedBudget,
  save,
  createCategory,
  renameCategory,
  archiveCategory,
  restoreCategory,
}: {
  initial: TemplatePrefill;
  categories: CategoryOption[];
  allCategories: CategoryOption[];
  awaitingIncome: boolean;
  missingHeading: BudgetModalState["missingHeading"];
  filledFrom: BudgetModalState["filledFrom"];
  currency: string;
  symbol: string | undefined;
  // False when the include-archived roster failed and the dialog fell back
  // to the active list: it can then neither check a saved budget's lines
  // before loading it nor tell which rows to leave out of a new one.
  savedBudgetsUsable: boolean;
  onClose: () => void;
  onSaved: () => void;
  onLoadSavedBudget: (preset: BudgetPreset) => void;
  save: (body: SaveBudgetBody) => Promise<void>;
  createCategory: ReturnType<typeof useBudget>["createCategory"];
  renameCategory: ReturnType<typeof useBudget>["renameCategory"];
  archiveCategory: ReturnType<typeof useBudget>["archiveCategory"];
  restoreCategory: ReturnType<typeof useBudget>["restoreCategory"];
}) {
  const {
    rows,
    rowsChanged,
    missingToShow,
    availableToAdd,
    addSelectValue,
    newCategoryName,
    setNewCategoryName,
    addCategoryError,
    addCategoryByName,
    prefillFromIncome,
    removeRow,
    toggleArchiveRow,
    renameRow,
    capRow,
    handleAddSelectChange,
    handleAddNewCategory,
  } = useBudgetRows({ initial, categories, allCategories, awaitingIncome, currency });
  const openingIncomeInput =
    initial.expectedIncomeMinor != null ? minorUnitsToInputValue(initial.expectedIncomeMinor, currency) : "";
  const [incomeInput, setIncomeInput] = useState(openingIncomeInput);
  const [error, setError] = useState<ModalError | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Put the cursor in the field Save refused. Keyed on the error object, which
  // Save sets afresh each time, so pressing Save again on the same bad field
  // brings the cursor back. Centred because on a phone the field can be far
  // above or below the Save button that was just pressed.
  useEffect(() => {
    if (!error?.fieldId) return;
    const field = document.getElementById(error.fieldId);
    field?.scrollIntoView({ block: "center" });
    field?.focus();
  }, [error]);

  // Editing the field Save refused takes its mark away; editing any other
  // field leaves the mark where the problem still is.
  function clearErrorFor(fieldId: string) {
    setError((current) => (current?.fieldId === fieldId ? null : current));
  }

  function invalidFieldOf(rowKey: string): "name" | "cap" | null {
    if (error?.fieldId === nameFieldId(rowKey)) return "name";
    if (error?.fieldId === capFieldId(rowKey)) return "cap";
    return null;
  }

  const incomeInvalid = error?.fieldId === INCOME_FIELD_ID;

  // Removing the refused row takes its message with it: the message lives
  // under that row, and nothing else would be left pointing at the problem.
  function handleRemoveRow(rowKey: string) {
    if (invalidFieldOf(rowKey) !== null) setError(null);
    removeRow(rowKey);
  }

  function handleIncomeChange(value: string) {
    clearErrorFor(INCOME_FIELD_ID);
    setIncomeInput(value);
    // A no-op unless the 50/30/20 template is waiting on income -- see
    // prefillFromIncome's own comment.
    prefillFromIncome(value);
  }

  // Live figures, tolerant of an unparsable or blank cap (treated as 0 for
  // display only -- Save below refuses to fire anything on a genuinely bad
  // value rather than silently submitting a guessed 0).
  const allocatedMinor = rows.reduce((sum, row) => {
    if (row.capInput.trim() === "") return sum;
    return sum + (toMinorUnits(row.capInput, currency) ?? 0);
  }, 0);
  const incomeBlank = incomeInput.trim() === "";
  const incomeForDisplay = incomeBlank ? null : (toMinorUnits(incomeInput, currency) ?? 0);
  const leftToAllocateMinor = incomeForDisplay === null ? null : incomeForDisplay - allocatedMinor;

  // Whether loading a saved budget would throw away something typed here.
  const dialogChanged = incomeInput !== openingIncomeInput || rowsChanged;
  const savedBudgetsUnavailableId = savedBudgetsUsable ? null : SAVED_BUDGETS_UNAVAILABLE_ID;

  // Save budget's own checks, for Save as a named budget: a bad figure is
  // refused with the same message, on the same field, either way.
  function checkForSavedBudget(): SavedBudgetContents | null {
    const checked = validateBudgetInputs(incomeInput, rows, currency, symbol);
    if (!checked.ok) {
      setError(checked.error);
      return null;
    }
    setError(null);
    return {
      expectedIncomeMinor: checked.value.expectedIncomeMinor,
      lines: savedBudgetLines(checked.value.rowsWithCaps),
    };
  }

  async function handleSave() {
    // Every field is checked before anything is sent, and each row comes back
    // paired with the cap it will save -- so the write loop below reads the
    // cap straight off the pair instead of looking it up again by key.
    const checked = validateBudgetInputs(incomeInput, rows, currency, symbol);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setError(null);
    const { expectedIncomeMinor: incomeMinor, rowsWithCaps } = checked.value;

    setIsSaving(true);
    // Named outside the try so the 409 branch below can echo back whichever
    // create/rename was in flight when the server refused it -- the server's
    // own CATEGORY_NAME_TAKEN message never carries the name (see
    // budgetCopy.ts's categoryNameTaken comment).
    let attemptedName = "";
    try {
      const lines: SaveBudgetBody["lines"] = [];
      // Sequential, not Promise.all: the spec requires every queued create,
      // rename and archive to run to completion, in order, before the PUT --
      // and to stop at the first failure without firing the rest. A
      // concurrent Promise.all would race an unrelated later row's write
      // ahead of an earlier one that was about to fail, and would still fire
      // every row's call even when an early one 409s.
      for (const { row, capMinor } of rowsWithCaps) {
        let categoryId: string;
        if (row.action === "create") {
          attemptedName = row.name.trim();
          const created = await createCategory(attemptedName);
          categoryId = created.id;
        } else {
          // Any row not waiting on a create already carries its real id --
          // BudgetRow's own type guarantees it, so there is nothing to assert.
          categoryId = row.categoryId;
          if (row.action === "restore") {
            attemptedName = row.name.trim();
            await restoreCategory(categoryId);
          }
          if (row.name.trim() !== row.originalName) {
            attemptedName = row.name.trim();
            await renameCategory(categoryId, attemptedName);
          }
        }
        if (row.queuedArchive) {
          await archiveCategory(categoryId);
        }
        lines.push({ categoryId, capMinor });
      }

      await save({ expectedIncomeMinor: incomeMinor, lines });
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "CATEGORY_NAME_TAKEN") {
        setError({ message: BUDGET_COPY.categoryNameTaken(attemptedName), fieldId: null });
      } else {
        setError({ message: apiErrorMessage(err, "Something went wrong. Please try again."), fieldId: null });
      }
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={BUDGET_COPY.editBudget}>
      <div className="flex flex-col gap-4">
        <LoadSavedBudgetPicker
          hasChanges={dialogChanged}
          unavailableReasonId={savedBudgetsUnavailableId}
          filledFrom={filledFrom}
          onLoad={onLoadSavedBudget}
        />
        {!savedBudgetsUsable && (
          <p id={SAVED_BUDGETS_UNAVAILABLE_ID} className="text-xs leading-snug text-danger">
            {BUDGET_COPY.savedBudgetsCategoriesLoadError}
          </p>
        )}

        <Field label={BUDGET_COPY.expectedIncome} htmlFor={INCOME_FIELD_ID}>
          <input
            id={INCOME_FIELD_ID}
            type="text"
            inputMode="decimal"
            autoFocus={awaitingIncome}
            value={incomeInput}
            onChange={(event) => handleIncomeChange(event.target.value)}
            aria-invalid={incomeInvalid || undefined}
            aria-describedby={incomeInvalid ? ERROR_ID : undefined}
            className={incomeInvalid ? FIELD_CONTROL_INVALID_CLASS : FIELD_CONTROL_CLASS}
          />
          {incomeInvalid && (
            <p id={ERROR_ID} role="alert" className="text-xs leading-snug text-danger">
              {error.message}
            </p>
          )}
        </Field>

        {awaitingIncome && incomeBlank && (
          <p className="text-xs text-muted" data-testid="budget-modal-fifty-thirty-twenty-prompt">
            {BUDGET_COPY.fiftyThirtyTwentyPrompt}
          </p>
        )}

        {!incomeBlank && (
          <div className="flex gap-4">
            <div data-testid="budget-modal-allocated" className="text-[13px] text-ink">
              {BUDGET_COPY.allocated}: {formatMoney(allocatedMinor, currency)}
            </div>
            <div data-testid="budget-modal-left-to-allocate" className="text-[13px] text-ink">
              {BUDGET_COPY.leftToAllocate}: {formatMoney(leftToAllocateMinor ?? 0, currency)}
            </div>
          </div>
        )}

        {missingToShow.length > 0 && (
          <div data-testid="budget-modal-missing" className="flex flex-col gap-1.5">
            <p className="text-xs font-semibold text-label">{MISSING_HEADINGS[missingHeading]}</p>
            {missingToShow.map((name) => (
              <div key={name} className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-ink">{name}</span>
                <button
                  type="button"
                  onClick={() => addCategoryByName(name)}
                  className="min-h-11 text-[12.5px] font-semibold text-accent lg:min-h-0"
                >
                  {BUDGET_COPY.addCategory}
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-3">
          {rows.map((row) => (
            <BudgetCategoryRow
              key={row.key}
              row={row}
              invalidField={invalidFieldOf(row.key)}
              errorId={ERROR_ID}
              errorMessage={invalidFieldOf(row.key) !== null && error ? error.message : null}
              onRename={(name) => {
                clearErrorFor(nameFieldId(row.key));
                renameRow(row.key, name);
              }}
              onCapChange={(capInput) => {
                clearErrorFor(capFieldId(row.key));
                capRow(row.key, capInput);
              }}
              onToggleArchive={() => toggleArchiveRow(row.key)}
              onRemove={() => handleRemoveRow(row.key)}
            />
          ))}
        </div>

        <Field
          label={BUDGET_COPY.addACategory}
          htmlFor="budget-modal-add-select"
          error={addCategoryError}
          errorTestId="budget-modal-add-category-error"
        >
          <select
            id="budget-modal-add-select"
            value={addSelectValue}
            onChange={(event) => handleAddSelectChange(event.target.value)}
            className={FIELD_CONTROL_CLASS}
          >
            <option value="">{BUDGET_COPY.chooseACategory}</option>
            {availableToAdd.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="__new__">{BUDGET_COPY.newCategoryOption}</option>
          </select>
          {addSelectValue === "__new__" && (
            <div className="flex gap-2" data-testid="budget-modal-new-category-form">
              <label htmlFor="budget-modal-new-category-name" className="sr-only">
                {BUDGET_COPY.newCategoryName}
              </label>
              <input
                id="budget-modal-new-category-name"
                type="text"
                value={newCategoryName}
                maxLength={MAX_NAME_LENGTH}
                onChange={(event) => setNewCategoryName(event.target.value)}
                className={`${FIELD_CONTROL_CLASS} flex-1`}
              />
              <button
                type="button"
                onClick={handleAddNewCategory}
                className="min-h-11 rounded-lg border border-hairline px-3.5 py-2.5 text-[13px] font-semibold text-label lg:min-h-0"
              >
                {BUDGET_COPY.addCategory}
              </button>
            </div>
          )}
        </Field>

        <SaveAsNamedBudget
          categoryChangePending={hasPendingCategoryChange(rows)}
          unavailableReasonId={savedBudgetsUnavailableId}
          checkDialog={checkForSavedBudget}
        />

        {error !== null && error.fieldId === null && (
          <p id={ERROR_ID} role="alert" className="text-xs leading-snug text-danger">
            {error.message}
          </p>
        )}

        {/* primaryType="button": there is no <form> here at all -- Save runs
            only from its own click. */}
        <ModalActions
          secondaryLabel={BUDGET_COPY.cancel}
          onSecondary={onClose}
          primaryLabel={BUDGET_COPY.saveBudget}
          primaryType="button"
          onPrimary={() => void handleSave()}
          primaryDisabled={isSaving}
        />
      </div>
    </Modal>
  );
}
