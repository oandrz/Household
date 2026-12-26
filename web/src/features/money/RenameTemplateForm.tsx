// The name field that takes a template row's buttons' place while it is being
// renamed.
//
// It holds its own error. A refusal that arrives after Cancel then has nowhere
// to land, even if the same row is already being renamed again.
import { type FormEvent, useEffect, useRef, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { MAX_NAME_LENGTH } from "../../api/textLimits";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS } from "../../components/fieldClasses";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetPreset } from "./budgetPresetSchemas";
import { TEMPLATE_ACCENT_BUTTON_CLASS, TEMPLATE_BUTTON_CLASS } from "./templateClasses";
import { isAlreadyDeleted } from "./templateRefusal";

const COPY = BUDGET_COPY.templates;

export function RenameTemplateForm({
  preset,
  rename,
  onDone,
  onAlreadyDeleted,
}: {
  preset: BudgetPreset;
  rename: (id: string, name: string) => Promise<unknown>;
  // The rename was saved or cancelled.
  onDone: () => void;
  // Called even after Cancel: the row is gone from the list either way, and
  // the person should know why.
  onAlreadyDeleted: () => void;
}) {
  const [name, setName] = useState(preset.name);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isMounted = useRef(true);
  const fieldId = `template-name-${preset.id}`;

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    setError(null);
    setIsSaving(true);
    try {
      // A blank name is the server's to refuse.
      await rename(preset.id, name.trim());
      // After Cancel, another rename may be open that this must not close.
      if (isMounted.current) onDone();
    } catch (err) {
      if (isAlreadyDeleted(err)) onAlreadyDeleted();
      else setError(apiErrorMessage(err, COPY.somethingWentWrong));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form className="flex flex-col gap-2.5" onSubmit={(event) => void save(event)}>
      <Field label={COPY.newName(preset.name)} htmlFor={fieldId} error={error}>
        <input
          id={fieldId}
          type="text"
          autoFocus
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(event) => setName(event.target.value)}
          className={FIELD_CONTROL_CLASS}
        />
      </Field>
      <div className="flex gap-2.5">
        <button type="button" onClick={onDone} className={`${TEMPLATE_BUTTON_CLASS} flex-1`}>
          {BUDGET_COPY.cancel}
        </button>
        <button type="submit" disabled={isSaving} className={`${TEMPLATE_ACCENT_BUTTON_CLASS} flex-1`}>
          {COPY.saveName}
        </button>
      </div>
    </form>
  );
}
