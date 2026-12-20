// "Save as a named budget…" in Edit budget: the name field, its buttons, and
// the confirm when the name is already taken. It saves the dialog's current
// income and caps as a saved budget and never saves the month: that stays
// Save budget's job, so one press can never quietly do the other.
//
// The trigger is a plain text button, not a filled one, so it cannot be
// mistaken for Save budget beside it.
import { useState } from "react";
import { ApiError } from "../../api/client";
import { apiErrorMessage } from "../../api/errorMessage";
import { MAX_NAME_LENGTH } from "../../api/textLimits";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS } from "../../components/fieldClasses";
import { useConfirmAction } from "../../components/useConfirmAction";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetPreset, BudgetPresetBody } from "./budgetPresetSchemas";
import { useBudgetPresets } from "./useBudgetPresets";

// What the dialog hands over to be saved: everything but the name.
export type SavedBudgetContents = Omit<BudgetPresetBody, "name">;

const NAME_FIELD_ID = "budget-modal-saved-budget-name";
const PENDING_NOTE_ID = "budget-modal-save-budget-first";
const GENERIC_FAILURE = "Something went wrong. Please try again.";

const SECONDARY_BUTTON_CLASS =
  "min-h-11 flex-1 rounded-lg border border-hairline py-2 text-center text-[13px] font-semibold text-label lg:min-h-0";
const CONFIRM_BUTTON_CLASS =
  "min-h-11 flex-1 rounded-lg border border-accent py-2 text-center text-[13px] font-semibold text-accent disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0";

// The server compares names trimmed and ignoring case, so "normal month"
// collides with "Normal month". The existing one is found the same way.
function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function SaveAsNamedBudget({
  categoryChangePending,
  unavailableReasonId,
  checkDialog,
}: {
  // A new category, restore, archive or rename is waiting for Save budget.
  // Until it runs, a saved budget would point at a category that does not
  // exist yet, so the button is disabled and says to save first.
  categoryChangePending: boolean;
  // The id of the line saying why saved budgets can't be used right now, or
  // null when they can. Without the include-archived category list the
  // dialog cannot tell which rows are archived, and those must be left out.
  unavailableReasonId: string | null;
  // Runs Save budget's own checks on the dialog. On a refusal it marks the
  // bad field in the dialog and returns null; otherwise it returns the
  // income and caps to save.
  checkDialog: () => SavedBudgetContents | null;
}) {
  const { presets, create, replace } = useBudgetPresets();
  // Keyed by the existing saved budget the name collided with.
  const replaceConfirm = useConfirmAction();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);

  const disabled = categoryChangePending || unavailableReasonId !== null;
  const describedBy = categoryChangePending ? PENDING_NOTE_ID : (unavailableReasonId ?? undefined);
  const presetAwaitingConfirm = presets.find((preset) => replaceConfirm.isConfirming(preset.id)) ?? null;

  function open() {
    setError(null);
    setSavedName(null);
    setIsOpen(true);
  }

  function close() {
    replaceConfirm.cancel();
    setError(null);
    setIsOpen(false);
  }

  function finish(saved: BudgetPreset) {
    setName("");
    setIsOpen(false);
    setSavedName(saved.name);
  }

  async function handleSave() {
    // Checked again here, not only on the button: a category change queued
    // after the name field opened must still stop the save.
    if (disabled) return;
    const contents = checkDialog();
    if (!contents) return;
    setError(null);
    setIsSaving(true);
    try {
      finish(await create({ name: name.trim(), ...contents }));
    } catch (err) {
      if (err instanceof ApiError && err.code === "BUDGET_PRESET_NAME_TAKEN") {
        const existing = presets.find((preset) => sameName(preset.name, name));
        // A list older than the server's leaves nothing to replace by id, so
        // the server's own sentence is shown instead.
        if (existing) replaceConfirm.ask(existing.id);
        else setError(apiErrorMessage(err, GENERIC_FAILURE));
      } else {
        // Covers a blank name (422) and LIMIT_REACHED, whose message names
        // the limit in a full sentence.
        setError(apiErrorMessage(err, GENERIC_FAILURE));
      }
    } finally {
      setIsSaving(false);
    }
  }

  function handleReplace(existing: BudgetPreset) {
    if (disabled) return;
    // Read at the moment of the write, so a cap changed while the confirm
    // was showing is the one saved.
    const contents = checkDialog();
    if (!contents) {
      replaceConfirm.cancel();
      return;
    }
    setError(null);
    // The saved budget keeps its own name: replacing overwrites its income
    // and caps, and renaming is a separate action.
    void replaceConfirm.confirm(() =>
      replace(existing.id, { name: existing.name, ...contents })
        .then(finish)
        .catch((err: unknown) => setError(apiErrorMessage(err, GENERIC_FAILURE))),
      existing.id,
    );
  }

  return (
    <div className="flex flex-col gap-2" data-testid="budget-modal-save-as-named">
      {isOpen && !disabled ? (
        <>
          <Field label={BUDGET_COPY.savedBudgetName} htmlFor={NAME_FIELD_ID} error={error}>
            <input
              id={NAME_FIELD_ID}
              type="text"
              autoFocus
              value={name}
              maxLength={MAX_NAME_LENGTH}
              onChange={(event) => {
                // The replace question is about the name it collided with.
                // A different name must be tried afresh, or Replace would
                // overwrite a saved budget the person has stopped naming.
                replaceConfirm.cancel();
                setName(event.target.value);
              }}
              className={FIELD_CONTROL_CLASS}
            />
          </Field>
          {presetAwaitingConfirm ? (
            <div className="flex flex-col gap-2.5 rounded-[10px] border border-hairline p-3">
              <p className="text-[12.5px] text-ink">{BUDGET_COPY.replaceSavedBudget(presetAwaitingConfirm.name)}</p>
              <div className="flex gap-2.5">
                <button type="button" onClick={replaceConfirm.cancel} className={SECONDARY_BUTTON_CLASS}>
                  {BUDGET_COPY.chooseAnotherName}
                </button>
                <button
                  type="button"
                  disabled={replaceConfirm.isPending(presetAwaitingConfirm.id)}
                  onClick={() => handleReplace(presetAwaitingConfirm)}
                  className={CONFIRM_BUTTON_CLASS}
                >
                  {BUDGET_COPY.replace}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2.5">
              <button type="button" onClick={close} className={SECONDARY_BUTTON_CLASS}>
                {BUDGET_COPY.notNow}
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className={CONFIRM_BUTTON_CLASS}
              >
                {BUDGET_COPY.saveNamedBudget}
              </button>
            </div>
          )}
        </>
      ) : (
        <button
          type="button"
          disabled={disabled}
          aria-describedby={describedBy}
          onClick={open}
          className="min-h-11 self-start text-[13px] font-semibold text-accent disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0"
        >
          {BUDGET_COPY.saveAsNamedBudget}
        </button>
      )}
      {categoryChangePending && (
        <p id={PENDING_NOTE_ID} className="text-xs text-muted">
          {BUDGET_COPY.saveBudgetFirst}
        </p>
      )}
      {savedName !== null && (
        <p role="status" className="text-xs text-muted">
          {BUDGET_COPY.savedAsNamedBudget(savedName)}
        </p>
      )}
    </div>
  );
}
