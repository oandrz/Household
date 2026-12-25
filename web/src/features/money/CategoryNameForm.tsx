// The name field for a category, both when adding one and when renaming one.
//
// It holds its own error, so a refusal that arrives after Cancel has nowhere
// to land, even if the same row is already being renamed again.
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { MAX_NAME_LENGTH } from "../../api/textLimits";
import { FIELD_CONTROL_CLASS, FIELD_CONTROL_INVALID_CLASS } from "../../components/fieldClasses";
import { BUDGET_COPY } from "./budgetCopy";
import { TEMPLATE_ACCENT_BUTTON_CLASS, TEMPLATE_BUTTON_CLASS } from "./templateClasses";

type CategoryNameFormProps<Saved> = {
  fieldId: string;
  label: string;
  initialName?: string;
  // What the save button says for the name typed so far.
  submitLabel(name: string): string;
  // Why the name cannot be used, when that is known without asking the server.
  problemWith?(name: string): string | null;
  // Must reject when the server refuses.
  submit(name: string): Promise<Saved>;
  // Not called if the form has gone by the time the save ends.
  onSaved(saved: Saved): void;
  onCancel(): void;
};

export function CategoryNameForm<Saved>({
  fieldId,
  label,
  initialName = "",
  submitLabel,
  problemWith,
  submit,
  onSaved,
  onCancel,
}: CategoryNameFormProps<Saved>) {
  const [typed, setTyped] = useState(initialName);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isMounted = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const name = typed.trim();
  const problem = refusal ?? problemWith?.(name) ?? null;
  const problemId = `${fieldId}-problem`;
  const canSave = name !== "" && problemWith?.(name) == null && !isSaving;

  useEffect(() => {
    isMounted.current = true;
    inputRef.current?.focus();
    inputRef.current?.select();
    return () => {
      isMounted.current = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setRefusal(null);
    setIsSaving(true);
    try {
      const saved = await submit(name);
      if (isMounted.current) onSaved(saved);
    } catch (err) {
      setRefusal(apiErrorMessage(err, BUDGET_COPY.sheet.saveError));
    } finally {
      setIsSaving(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    // Escape belongs to the input method while it is composing.
    if (event.key === "Escape" && !event.nativeEvent.isComposing) onCancel();
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      onKeyDown={handleKeyDown}
      className="flex min-w-0 flex-col gap-2"
    >
      <input
        ref={inputRef}
        id={fieldId}
        type="text"
        autoComplete="off"
        aria-label={label}
        aria-invalid={problem !== null}
        aria-describedby={problem ? problemId : undefined}
        placeholder={label}
        maxLength={MAX_NAME_LENGTH}
        // readOnly rather than disabled, which would throw focus out of it.
        readOnly={isSaving}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setRefusal(null);
        }}
        className={`${problem ? FIELD_CONTROL_INVALID_CLASS : FIELD_CONTROL_CLASS} w-full min-w-0`}
      />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!canSave} className={`${TEMPLATE_ACCENT_BUTTON_CLASS} min-w-0 break-words`}>
          {submitLabel(name)}
        </button>
        <button type="button" onClick={onCancel} className={TEMPLATE_BUTTON_CLASS}>
          {BUDGET_COPY.cancel}
        </button>
      </div>
      {/* Below the buttons, so that they stay put when it comes and goes. */}
      {problem && (
        <p id={problemId} role="alert" className="break-words text-xs leading-snug text-danger">
          {problem}
        </p>
      )}
    </form>
  );
}
