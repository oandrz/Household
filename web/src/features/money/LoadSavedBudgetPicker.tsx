// "Load a saved budget", at the top of Edit budget: pick one of the
// household's saved budgets to replace the dialog's income and every row with
// it. Nothing is written; the month changes only when Save budget is pressed.
//
// Loading throws away whatever the person has typed, so once anything in the
// dialog differs from how it opened, picking a saved budget asks first. The
// ask is in the page, never window.confirm (useConfirmAction's comment).
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS } from "../../components/fieldClasses";
import { useConfirmAction } from "../../components/useConfirmAction";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetPreset } from "./budgetPresetSchemas";
import { useBudgetPresets } from "./useBudgetPresets";

const PICKER_ID = "budget-modal-load-saved-budget";

export function LoadSavedBudgetPicker({
  hasChanges,
  unavailableReasonId,
  onLoad,
}: {
  // Whether the dialog differs from how it opened: if so, ask before loading.
  hasChanges: boolean;
  // The id of the line saying why saved budgets can't be used right now, or
  // null when they can. While it is set the picker is disabled: a saved
  // budget is checked against the include-archived category list before it
  // is loaded, and without that list it would load nothing.
  unavailableReasonId: string | null;
  onLoad: (preset: BudgetPreset) => void;
}) {
  const { presets } = useBudgetPresets();
  // Keyed by the preset waiting to be confirmed.
  const replaceConfirm = useConfirmAction();

  if (presets.length === 0) return null;

  const presetAwaitingConfirm = presets.find((preset) => replaceConfirm.isConfirming(preset.id)) ?? null;

  function handlePick(presetId: string) {
    const preset = presets.find((p) => p.id === presetId);
    if (!preset) {
      replaceConfirm.cancel();
      return;
    }
    if (hasChanges) {
      replaceConfirm.ask(preset.id);
      return;
    }
    onLoad(preset);
  }

  function handleReplace(preset: BudgetPreset) {
    replaceConfirm.cancel();
    onLoad(preset);
  }

  return (
    <Field label={BUDGET_COPY.loadSavedBudget} htmlFor={PICKER_ID}>
      {/* The value follows the confirm: it shows the saved budget being asked
          about, and returns to the prompt on Cancel, so the picker never
          names a budget that was not loaded. */}
      <select
        id={PICKER_ID}
        value={presetAwaitingConfirm?.id ?? ""}
        disabled={unavailableReasonId !== null}
        aria-describedby={unavailableReasonId ?? undefined}
        onChange={(event) => handlePick(event.target.value)}
        className={`${FIELD_CONTROL_CLASS} disabled:cursor-not-allowed disabled:opacity-60`}
      >
        <option value="">{BUDGET_COPY.chooseASavedBudget}</option>
        {presets.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {preset.name}
          </option>
        ))}
      </select>
      {presetAwaitingConfirm && (
        <div className="flex flex-col gap-2.5 rounded-[10px] border border-hairline p-3">
          <p className="text-[12.5px] text-ink">{BUDGET_COPY.replaceMonthCaps(presetAwaitingConfirm.name)}</p>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={replaceConfirm.cancel}
              className="min-h-11 flex-1 rounded-lg border border-hairline py-2 text-center text-[13px] font-semibold text-label lg:min-h-0"
            >
              {BUDGET_COPY.keepMyChanges}
            </button>
            <button
              type="button"
              onClick={() => handleReplace(presetAwaitingConfirm)}
              className="min-h-11 flex-1 rounded-lg bg-accent py-2 text-center text-[13px] font-semibold text-white lg:min-h-0"
            >
              {BUDGET_COPY.replace}
            </button>
          </div>
        </div>
      )}
    </Field>
  );
}
