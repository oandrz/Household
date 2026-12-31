// The household's own templates in the Templates dialog, newest first, with
// Use, Edit, Rename and Delete on each, and saving the month on screen as a new
// one.
//
// Editing, renaming or deleting a template never changes a month. A month filled from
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
import { type TemplateNotice, YOUR_TEMPLATES_HEADING_ID } from "./templateNotice";
import {
  TEMPLATE_ACCENT_BUTTON_CLASS,
  TEMPLATE_BUTTON_CLASS,
  TEMPLATE_DANGER_BUTTON_CLASS,
} from "./templateClasses";
import { liveTotals } from "./templatePreview";
import { isAlreadyDeleted } from "./templateRefusal";
import { TemplateRow } from "./TemplateRow";
import { useBudgetPresets } from "./useBudgetPresets";
import { useFocusWhenShown } from "./useFocusWhenShown";

const COPY = BUDGET_COPY.templates;

const renameButtonId = (preset: BudgetPreset) => `template-rename-${preset.id}`;
const deleteButtonId = (preset: BudgetPreset) => `template-delete-${preset.id}`;
const keepButtonId = (preset: BudgetPreset) => `template-keep-${preset.id}`;

export function YourTemplates({
  month,
  symbol,
  allCategories,
  notice,
  onNotice,
  onUse,
  onEdit,
}: {
  month: BudgetMonthResponse;
  symbol?: string;
  // Archived ones included; undefined until they load.
  allCategories: Category[] | undefined;
  // Held by the dialog, because the editor ends here with something to say too.
  notice: TemplateNotice | null;
  onNotice: (notice: TemplateNotice | null) => void;
  onUse: (preset: BudgetPreset, event: MouseEvent<HTMLButtonElement>) => void;
  onEdit: (preset: BudgetPreset, event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const templates = useBudgetPresets();
  // Keyed by the template being asked about.
  const deletion = useConfirmAction(COPY.somethingWentWrong);
  const [renamingId, setRenamingId] = useState<string | null>(null);

  // Nearly every press here takes away the button that was pressed. The keyboard
  // goes to what took its place, or to the heading when a row came or went.
  const focusWhenShown = useFocusWhenShown();

  function startAction() {
    onNotice(null);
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
    focusWhenShown(keepButtonId(preset));
  }

  function keep(preset: BudgetPreset) {
    deletion.cancel();
    focusWhenShown(deleteButtonId(preset));
  }

  function endRename(preset: BudgetPreset) {
    setRenamingId(null);
    focusWhenShown(renameButtonId(preset));
  }

  // The refused write has already refreshed the list, so the row is gone.
  function sayAlreadyDeleted(preset: BudgetPreset) {
    setRenamingId((current) => (current === preset.id ? null : current));
    onNotice({ role: "alert", text: COPY.alreadyDeleted(preset.name) });
    focusWhenShown(YOUR_TEMPLATES_HEADING_ID);
  }

  async function remove(preset: BudgetPreset) {
    let isGone = false;
    await deletion.confirm(async () => {
      try {
        await templates.remove(preset.id);
      } catch (err) {
        if (!isAlreadyDeleted(err)) throw err;
        sayAlreadyDeleted(preset);
      }
      isGone = true;
    }, preset.id);
    focusWhenShown(isGone ? YOUR_TEMPLATES_HEADING_ID : deleteButtonId(preset));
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
      <h3 id={YOUR_TEMPLATES_HEADING_ID} tabIndex={-1} className="text-[13px] font-semibold text-ink">
        {COPY.yours}
      </h3>
      <SaveAsTemplate
        month={month}
        templates={templates}
        onOpen={startAction}
        onSaved={(name) => {
          onNotice({ role: "status", text: BUDGET_COPY.savedAsNamedBudget(name) });
          focusWhenShown(YOUR_TEMPLATES_HEADING_ID);
        }}
        focusWhenShown={focusWhenShown}
      />
      {notice && (
        <p role={notice.role} className={`text-xs ${notice.role === "alert" ? "text-danger" : "font-semibold text-ink"}`}>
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
                  onDone={() => endRename(preset)}
                  onAlreadyDeleted={() => sayAlreadyDeleted(preset)}
                />
              ) : deletion.isConfirming(preset.id) ? (
                <SavedBudgetConfirm
                  question={COPY.removeConfirm(preset.name)}
                  keepId={keepButtonId(preset)}
                  keepLabel={COPY.keepIt}
                  onKeep={() => keep(preset)}
                  confirmLabel={COPY.removeIt}
                  confirmDisabled={deletion.isPending(preset.id)}
                  onConfirm={() => void remove(preset)}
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
                  <button
                    type="button"
                    onClick={(event) => {
                      startAction();
                      onEdit(preset, event);
                    }}
                    className={TEMPLATE_BUTTON_CLASS}
                  >
                    {COPY.edit}
                  </button>
                  <button
                    id={renameButtonId(preset)}
                    type="button"
                    onClick={() => startRename(preset)}
                    className={TEMPLATE_BUTTON_CLASS}
                  >
                    {COPY.rename}
                  </button>
                  <button
                    id={deleteButtonId(preset)}
                    type="button"
                    onClick={() => askToDelete(preset)}
                    className={TEMPLATE_DANGER_BUTTON_CLASS}
                  >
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
