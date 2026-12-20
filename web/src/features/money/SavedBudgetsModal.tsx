// The Saved budgets dialog, opened from the Budget page header: the
// household's saved budgets, newest first, each with its category count and
// total, and Rename and Delete.
//
// Neither action can change a month. A month that was filled from a saved
// budget holds its own copy of the caps, so renaming or deleting the saved
// budget afterwards leaves every month, and History, as it was.
//
// One row is worked on at a time: starting a rename takes away a delete
// question on any row, and the reverse, so the dialog never holds two
// half-finished actions.
import { useState } from "react";
import { ApiError } from "../../api/client";
import { apiErrorMessage } from "../../api/errorMessage";
import { MAX_NAME_LENGTH } from "../../api/textLimits";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS } from "../../components/fieldClasses";
import { Modal } from "../../components/Modal";
import { useConfirmAction } from "../../components/useConfirmAction";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetPreset } from "./budgetPresetSchemas";
import { formatMoney } from "./formatMoney";
import { SavedBudgetConfirm } from "./SavedBudgetConfirm";
import { useBudgetPresets } from "./useBudgetPresets";

const ROW_BUTTON_CLASS =
  "min-h-11 rounded-lg border border-hairline bg-card px-3.5 py-2 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0";

// A 404 means the saved budget is already gone, which the server's generic
// sentence doesn't say. Every other refusal (a taken or blank name) arrives
// with a sentence of its own.
function refusalMessage(err: unknown): string {
  if (err instanceof ApiError && err.status === 404) return BUDGET_COPY.savedBudgetAlreadyDeleted;
  return apiErrorMessage(err, BUDGET_COPY.somethingWentWrong);
}

export function SavedBudgetsModal({
  currency,
  symbol,
  onClose,
}: {
  currency: string;
  symbol?: string;
  onClose: () => void;
}) {
  const { presets, isLoading, isError, rename, remove } = useBudgetPresets();
  // Keyed by the saved budget being asked about.
  const deletion = useConfirmAction();
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  // One error line per row, for both actions, drawn under that row only.
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  function setRowError(id: string, message: string | null) {
    setRowErrors((prev) => {
      const next = { ...prev };
      if (message === null) delete next[id];
      else next[id] = message;
      return next;
    });
  }

  // A refused rename's message goes with the rename: once the person stops
  // trying that name, it no longer describes anything on screen.
  function stopRenaming() {
    if (renaming) setRowError(renaming.id, null);
    setRenaming(null);
  }

  function startRename(preset: BudgetPreset) {
    deletion.cancel();
    stopRenaming();
    setRowError(preset.id, null);
    setRenaming({ id: preset.id, name: preset.name });
  }

  function askToDelete(preset: BudgetPreset) {
    stopRenaming();
    deletion.ask(preset.id);
  }

  async function saveRename() {
    if (!renaming || isRenaming) return;
    const { id, name } = renaming;
    setRowError(id, null);
    setIsRenaming(true);
    try {
      // Sent trimmed; a blank name is the server's to refuse, the same as
      // Save as a named budget.
      await rename(id, name.trim());
      // Closes only this row's field: if the person moved on to rename
      // another row while the request was in flight, that field stays open.
      setRenaming((current) => (current?.id === id ? null : current));
    } catch (err) {
      setRowError(id, refusalMessage(err));
    } finally {
      setIsRenaming(false);
    }
  }

  function confirmDelete(preset: BudgetPreset) {
    setRowError(preset.id, null);
    // Caught here, so the message reads "already deleted" on a 404 rather
    // than the hook's generic line; this row's own error line shows it.
    void deletion.confirm(
      () => remove(preset.id).catch((err: unknown) => setRowError(preset.id, refusalMessage(err))),
      preset.id,
    );
  }

  return (
    <Modal open onClose={onClose} title={BUDGET_COPY.savedBudgets}>
      {isLoading ? (
        <p className="text-xs text-muted">{BUDGET_COPY.savedBudgetsLoading}</p>
      ) : isError ? (
        <p role="alert" className="text-xs text-danger">
          {BUDGET_COPY.savedBudgetsLoadError}
        </p>
      ) : presets.length === 0 ? (
        <p className="text-[13px] leading-relaxed text-muted">{BUDGET_COPY.savedBudgetsEmpty}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {presets.map((preset) => {
            const isBeingRenamed = renaming?.id === preset.id;
            const fieldId = `saved-budget-name-${preset.id}`;
            const rowError = rowErrors[preset.id] ?? null;
            return (
              <li key={preset.id} className="flex flex-col gap-2.5 rounded-[10px] border border-hairline p-3">
                {/* min-w-0 and break-words keep an 80-character name inside
                    the row on a 320px phone. */}
                <div className="min-w-0 break-words">
                  <p className="text-[13px] font-semibold text-ink">{preset.name}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    {BUDGET_COPY.savedBudgetSubtitle(
                      preset.categoryCount,
                      formatMoney(preset.totalMinor, currency, symbol),
                    )}
                  </p>
                </div>
                {isBeingRenamed ? (
                  // A form, so Enter in the name field saves the new name.
                  <form
                    className="flex flex-col gap-2.5"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveRename();
                    }}
                  >
                    <Field label={BUDGET_COPY.newSavedBudgetName(preset.name)} htmlFor={fieldId} error={rowError}>
                      <input
                        id={fieldId}
                        type="text"
                        autoFocus
                        value={renaming.name}
                        maxLength={MAX_NAME_LENGTH}
                        onChange={(event) => setRenaming({ id: preset.id, name: event.target.value })}
                        className={FIELD_CONTROL_CLASS}
                      />
                    </Field>
                    <div className="flex gap-2.5">
                      <button
                        type="button"
                        onClick={stopRenaming}
                        className={`${ROW_BUTTON_CLASS} flex-1 text-label`}
                      >
                        {BUDGET_COPY.cancel}
                      </button>
                      <button
                        type="submit"
                        disabled={isRenaming}
                        className={`${ROW_BUTTON_CLASS} flex-1 border-accent text-accent`}
                      >
                        {BUDGET_COPY.saveName}
                      </button>
                    </div>
                  </form>
                ) : deletion.isConfirming(preset.id) ? (
                  <SavedBudgetConfirm
                    question={BUDGET_COPY.deleteSavedBudgetConfirm(preset.name)}
                    keepLabel={BUDGET_COPY.keepIt}
                    onKeep={deletion.cancel}
                    confirmLabel={BUDGET_COPY.deleteIt}
                    confirmDisabled={deletion.isPending(preset.id)}
                    onConfirm={() => confirmDelete(preset)}
                    tone="danger"
                  />
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => startRename(preset)}
                      className={`${ROW_BUTTON_CLASS} text-ink`}
                    >
                      {BUDGET_COPY.renameSavedBudget}
                    </button>
                    <button
                      type="button"
                      onClick={() => askToDelete(preset)}
                      className={`${ROW_BUTTON_CLASS} text-danger`}
                    >
                      {BUDGET_COPY.deleteSavedBudget}
                    </button>
                  </div>
                )}
                {/* While renaming, the error sits under the name field
                    instead (Field draws it there). */}
                {!isBeingRenamed && rowError && (
                  <p role="alert" className="text-xs leading-snug text-danger">
                    {rowError}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
