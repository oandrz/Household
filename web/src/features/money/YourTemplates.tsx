// The household's own templates in the Templates dialog, newest first, with
// Use, Rename and Delete on each, and saving the month on screen as a new one.
//
// Renaming or deleting a template never changes a month. A month filled from
// one holds its own copy of the caps, so every month, and History, stays as
// it was.
//
// One row is worked on at a time: starting a rename takes away a delete
// question on any row, and the reverse, so the list never holds two
// half-finished actions. An open "Save as a template" form is not a row and
// stays: closing it would throw away a name the person was typing.
import { type MouseEvent, useState } from "react";
import { useConfirmAction } from "../../components/useConfirmAction";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetPreset } from "./budgetPresetSchemas";
import type { BudgetMonthResponse, Category } from "./budgetSchemas";
import { formatMoney } from "./formatMoney";
import { LoadFailed } from "./LoadFailed";
import { RenameTemplateForm } from "./RenameTemplateForm";
import { SaveAsTemplate } from "./SaveAsTemplate";
import { SavedBudgetConfirm } from "./SavedBudgetConfirm";
import {
  TEMPLATE_ACCENT_BUTTON_CLASS,
  TEMPLATE_BUTTON_CLASS,
  TEMPLATE_DANGER_BUTTON_CLASS,
} from "./templateClasses";
import { liveTotals } from "./templatePreview";
import { isAlreadyDeleted } from "./templateRefusal";
import { TemplateRow } from "./TemplateRow";
import { useBudgetPresets } from "./useBudgetPresets";

const COPY = BUDGET_COPY.templates;

export function YourTemplates({
  month,
  symbol,
  allCategories,
  onUse,
}: {
  month: BudgetMonthResponse;
  symbol?: string;
  // Archived ones included; undefined until they load.
  allCategories: Category[] | undefined;
  onUse: (preset: BudgetPreset, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const templates = useBudgetPresets();
  // Keyed by the template being asked about.
  const deletion = useConfirmAction(COPY.somethingWentWrong);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  // How the last action ended, when no row is left to say it beside. Cleared
  // as soon as another one starts, since it no longer describes the screen.
  const [notice, setNotice] = useState<{ role: "status" | "alert"; text: string } | null>(null);

  function startAction() {
    setNotice(null);
    setRenamingId(null);
    deletion.cancel();
    deletion.clearErrors();
  }

  function startRename(preset: BudgetPreset) {
    startAction();
    setRenamingId(preset.id);
  }

  function askToDelete(preset: BudgetPreset) {
    startAction();
    deletion.ask(preset.id);
  }

  // The refused write has already refreshed the list, so the row is gone.
  function sayAlreadyDeleted(preset: BudgetPreset) {
    setRenamingId((current) => (current === preset.id ? null : current));
    setNotice({ role: "alert", text: COPY.alreadyDeleted(preset.name) });
  }

  async function remove(preset: BudgetPreset) {
    try {
      await templates.remove(preset.id);
    } catch (err) {
      if (!isAlreadyDeleted(err)) throw err;
      sayAlreadyDeleted(preset);
    }
  }

  // Counted from the live categories only, as using the template would. Until
  // the categories load there is no true figure to show.
  function subtitleFor(preset: BudgetPreset): string | null {
    if (!allCategories) return null;
    const { categoryCount, totalMinor } = liveTotals(preset, allCategories);
    return BUDGET_COPY.savedBudgetSubtitle(categoryCount, formatMoney(totalMinor, month.currency, symbol));
  }

  const isEmpty = !templates.isLoading && !templates.isError && templates.presets.length === 0;

  return (
    <section className="mt-5 flex flex-col gap-2.5">
      <h3 className="text-[13px] font-semibold text-ink">{COPY.yours}</h3>
      <SaveAsTemplate
        month={month}
        templates={templates}
        onOpen={startAction}
        onSaved={(name) => setNotice({ role: "status", text: BUDGET_COPY.savedAsNamedBudget(name) })}
      />
      {notice && (
        <p role={notice.role} className={`text-xs ${notice.role === "alert" ? "text-danger" : "text-muted"}`}>
          {notice.text}
        </p>
      )}
      {templates.isLoading && <p className="text-xs text-muted">{COPY.loading}</p>}
      {templates.isError && <LoadFailed message={COPY.loadError} onTryAgain={templates.reload} />}
      {isEmpty && <p className="text-[13px] leading-relaxed text-muted">{COPY.empty}</p>}
      {templates.presets.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {templates.presets.map((preset) => (
            <TemplateRow key={preset.id} name={preset.name} subtitle={subtitleFor(preset)}>
              {renamingId === preset.id ? (
                <RenameTemplateForm
                  preset={preset}
                  rename={templates.rename}
                  onDone={() => setRenamingId(null)}
                  onAlreadyDeleted={() => sayAlreadyDeleted(preset)}
                />
              ) : deletion.isConfirming(preset.id) ? (
                <SavedBudgetConfirm
                  question={COPY.removeConfirm(preset.name)}
                  keepLabel={COPY.keepIt}
                  onKeep={deletion.cancel}
                  confirmLabel={COPY.removeIt}
                  confirmDisabled={deletion.isPending(preset.id)}
                  onConfirm={() => void deletion.confirm(() => remove(preset), preset.id)}
                  tone="danger"
                />
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={(event) => onUse(preset, event)}
                    className={TEMPLATE_ACCENT_BUTTON_CLASS}
                  >
                    {COPY.use}
                  </button>
                  <button type="button" onClick={() => startRename(preset)} className={TEMPLATE_BUTTON_CLASS}>
                    {COPY.rename}
                  </button>
                  <button type="button" onClick={() => askToDelete(preset)} className={TEMPLATE_DANGER_BUTTON_CLASS}>
                    {COPY.remove}
                  </button>
                </div>
              )}
              {deletion.errorFor(preset.id) && (
                <p role="alert" className="text-xs leading-snug text-danger">
                  {deletion.errorFor(preset.id)}
                </p>
              )}
            </TemplateRow>
          ))}
        </ul>
      )}
    </section>
  );
}
