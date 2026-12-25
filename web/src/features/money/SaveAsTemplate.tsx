// "Save July as a template…": asks for a name, then keeps the month's income
// and caps under it. It reads the month and never changes it.
import { type FormEvent, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { MAX_NAME_LENGTH } from "../../api/textLimits";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS } from "../../components/fieldClasses";
import { useConfirmAction } from "../../components/useConfirmAction";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetPreset, BudgetPresetBody } from "./budgetPresetSchemas";
import type { BudgetMonthResponse } from "./budgetSchemas";
import { comparable } from "./categoryMatch";
import { monthNameOnly } from "./month";
import { SavedBudgetConfirm } from "./SavedBudgetConfirm";
import {
  TEMPLATE_ACCENT_BUTTON_CLASS,
  TEMPLATE_BUTTON_CLASS,
  TEMPLATE_TEXT_BUTTON_CLASS,
} from "./templateClasses";
import { isAlreadyDeleted, isNameTaken } from "./templateRefusal";
import type { useBudgetPresets } from "./useBudgetPresets";

const COPY = BUDGET_COPY.templates;
const SAVE_MONTH_BUTTON_ID = "template-save-month";
const NAME_FIELD_ID = "template-name";
const KEEP_BOTH_BUTTON_ID = "template-choose-another-name";
const NOTHING_TO_SAVE_ID = "template-nothing-to-save";

type TemplateContents = Omit<BudgetPresetBody, "name">;
type Templates = Pick<ReturnType<typeof useBudgetPresets>, "presets" | "isLoading" | "create" | "replace">;

// A cap of 0 means "spend nothing" and belongs in a template, so hasCap
// decides, not the amount. An archived category's cap is left out: a template
// is for months to come.
function contentsOf(month: BudgetMonthResponse): TemplateContents {
  return {
    expectedIncomeMinor: month.budget?.expectedIncomeMinor ?? null,
    lines: month.categories
      .filter((category) => category.hasCap && !category.archived)
      .map(({ categoryId, capMinor }) => ({ categoryId, capMinor })),
  };
}

export function SaveAsTemplate({
  month,
  templates,
  onOpen,
  onSaved,
  focusWhenShown,
}: {
  month: BudgetMonthResponse;
  templates: Templates;
  onOpen: () => void;
  onSaved: (name: string) => void;
  focusWhenShown: (id: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const contents = contentsOf(month);
  const hasCaps = contents.lines.length > 0;
  const monthName = monthNameOnly(month.month);

  if (isOpen && hasCaps) {
    return (
      <TemplateNameForm
        contents={contents}
        templates={templates}
        onCancel={() => {
          setIsOpen(false);
          focusWhenShown(SAVE_MONTH_BUTTON_ID);
        }}
        focusWhenShown={focusWhenShown}
        onSaved={(name) => {
          setIsOpen(false);
          onSaved(name);
        }}
      />
    );
  }
  return (
    <>
      <button
        id={SAVE_MONTH_BUTTON_ID}
        type="button"
        disabled={!hasCaps}
        aria-describedby={hasCaps ? undefined : NOTHING_TO_SAVE_ID}
        onClick={() => {
          onOpen();
          setIsOpen(true);
        }}
        className={TEMPLATE_TEXT_BUTTON_CLASS}
      >
        {COPY.saveMonthAs(monthName)}
      </button>
      {!hasCaps && (
        <p id={NOTHING_TO_SAVE_ID} className="text-xs text-muted">
          {COPY.nothingToSave(monthName)}
        </p>
      )}
    </>
  );
}

function TemplateNameForm({
  contents,
  templates,
  onCancel,
  onSaved,
  focusWhenShown,
}: {
  contents: TemplateContents;
  templates: Templates;
  onCancel: () => void;
  onSaved: (name: string) => void;
  focusWhenShown: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const replacing = useConfirmAction();

  // Looked up afresh on every render, so a name only the server knew was taken
  // is found once the refused save has refreshed the list.
  const existing = templates.presets.find((preset) => comparable(preset.name) === comparable(name));
  const isAsking = existing !== undefined && replacing.isConfirming();
  // While one save is on its way the name stays as it was sent, so its answer
  // always describes what is on screen.
  const isSaving = isCreating || replacing.isPending();
  // At the limit of 200 the server refuses to create before it looks at the
  // name, so it never says "taken". Only the list can, so saving waits for it.
  const canSave = !isSaving && !templates.isLoading;

  function askToReplace() {
    replacing.ask();
    focusWhenShown(KEEP_BOTH_BUTTON_ID);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setError(null);
    if (existing) {
      askToReplace();
      return;
    }
    setIsCreating(true);
    try {
      onSaved((await templates.create({ name: name.trim(), ...contents })).name);
    } catch (err) {
      if (isNameTaken(err)) askToReplace();
      setError(apiErrorMessage(err, COPY.somethingWentWrong));
    } finally {
      setIsCreating(false);
    }
  }

  async function replace(preset: BudgetPreset) {
    let isReplaced = false;
    setError(null);
    await replacing.confirm(async () => {
      try {
        // It keeps its own name: replacing overwrites the income and caps, and
        // renaming is a separate action.
        onSaved((await templates.replace(preset.id, { name: preset.name, ...contents })).name);
        isReplaced = true;
      } catch (err) {
        setError(
          isAlreadyDeleted(err)
            ? COPY.alreadyDeleted(preset.name)
            : apiErrorMessage(err, COPY.somethingWentWrong),
        );
      }
    });
    // The question has gone, and why it failed is under the name.
    if (!isReplaced) focusWhenShown(NAME_FIELD_ID);
  }

  return (
    <form className="flex flex-col gap-2.5" onSubmit={(event) => void save(event)}>
      {/* The question says the name is taken, so the error need not. */}
      <Field label={COPY.name} htmlFor={NAME_FIELD_ID} error={isAsking ? null : error}>
        <input
          id={NAME_FIELD_ID}
          type="text"
          autoFocus
          readOnly={isSaving}
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(event) => {
            // The question is about the name typed when it was asked. Another
            // taken name has to be asked about afresh.
            replacing.cancel();
            setError(null);
            setName(event.target.value);
          }}
          className={FIELD_CONTROL_CLASS}
        />
      </Field>
      {isAsking ? (
        <SavedBudgetConfirm
          question={COPY.replaceConfirm(existing.name)}
          keepId={KEEP_BOTH_BUTTON_ID}
          keepLabel={BUDGET_COPY.chooseAnotherName}
          onKeep={() => {
            replacing.cancel();
            focusWhenShown(NAME_FIELD_ID);
          }}
          confirmLabel={BUDGET_COPY.replace}
          confirmDisabled={isSaving}
          onConfirm={() => void replace(existing)}
          tone="filled"
        />
      ) : (
        <div className="flex gap-2.5">
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className={`${TEMPLATE_BUTTON_CLASS} flex-1`}
          >
            {BUDGET_COPY.notNow}
          </button>
          <button type="submit" disabled={!canSave} className={`${TEMPLATE_ACCENT_BUTTON_CLASS} flex-1`}>
            {COPY.save}
          </button>
        </div>
      )}
    </form>
  );
}
