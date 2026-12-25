// An amount that is edited where it stands: type, then press Enter or leave
// the field, and it is saved. There is no Save button.
//
// It draws no visible label, because a row of a list already shows the name
// somewhere else. A caller that wants one points a <label> at `id`.
//
// Three amounts are easy to confuse here:
//   draft   the text being typed, or null when nobody is typing
//   sent    the amount in a save the server has not answered yet
//   stored  the amount the server holds, as far as this field knows
// The typed text is never overwritten by the other two.
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { FIELD_CONTROL_CLASS, FIELD_CONTROL_INVALID_CLASS } from "../../components/fieldClasses";
import { type ParsedAmount, parseBudgetAmount } from "./budgetAmount";
import { BUDGET_COPY } from "./budgetCopy";
import { minorUnitsToInputValue } from "./formatMoney";
import { useUnsavedAmounts } from "./UnsavedAmounts";

type AmountProblem = Exclude<ParsedAmount["kind"], "blank" | "ok">;

type AmountFieldProps = {
  id: string;
  label: string;
  valueMinor: number | null; // null for no amount, which is not the same as 0
  currency: string;
  placeholder?: string;
  hint?: ReactNode; // shown while the field is focused
  messageFor(problem: AmountProblem): string;
  // Must throw when the save is refused. null means the field was left blank.
  onSave(minor: number | null): Promise<void>;
  // Enter was pressed on an amount that can be saved, so the caller may move
  // to the next field. It does not wait for the save.
  onEnter?(): void;
};

// `problem` is why the text could not be saved, once that has been tried.
type Draft = { text: string; problem: string | null };
type Sent = { minor: number | null; settled: Promise<boolean> };

export function AmountField({
  id,
  label,
  valueMinor,
  currency,
  placeholder,
  hint,
  messageFor,
  onSave,
  onEnter,
}: AmountFieldProps) {
  const { register } = useUnsavedAmounts();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [isFocused, setIsFocused] = useState(false);

  // `valueMinor` is the stored amount, except for a moment after a save: the
  // save is answered before the page has re-rendered with the new value.
  // Without `minor` here the old number would flash back in between.
  const [stored, setStored] = useState({ minor: valueMinor, valueMinor });
  if (stored.valueMinor !== valueMinor) setStored({ minor: valueMinor, valueMinor });

  // The same facts for code that runs before React has re-rendered: the blur
  // that Enter causes by moving focus, and a save that has just been answered.
  const draftNow = useRef<Draft | null>(null);
  const storedNow = useRef(valueMinor);
  const sentNow = useRef<Sent | null>(null);
  useEffect(() => {
    storedNow.current = valueMinor;
  }, [valueMinor]);

  function changeDraft(next: Draft | null) {
    draftNow.current = next;
    setDraft(next);
  }

  function isTyped(minor: number | null): boolean {
    if (!draftNow.current) return false;
    const typed = parseBudgetAmount(draftNow.current.text, currency);
    return typed.kind === "ok" ? typed.minor === minor : typed.kind === "blank" && minor === null;
  }

  function hasUnsaved(): boolean {
    if (sentNow.current) return true;
    return draftNow.current !== null && !isTyped(storedNow.current);
  }

  // Saves what is typed. Answers true once the server holds it, and false when
  // it cannot be saved or the server refuses it.
  async function commit(): Promise<boolean> {
    const sent = sentNow.current;
    if (!draftNow.current) return sent ? sent.settled : true;

    const { text } = draftNow.current;
    const typed = parseBudgetAmount(text, currency);
    if (typed.kind !== "ok" && typed.kind !== "blank") {
      changeDraft({ text, problem: messageFor(typed.kind) });
      return false;
    }

    // "Unchanged" is measured from the last amount sent, not the one stored:
    // the blur after Enter must not send it twice, and typing the old number
    // back over a pending save is a change.
    if (sent && isTyped(sent.minor)) return sent.settled;
    if (!sent && isTyped(storedNow.current)) {
      changeDraft(null);
      return true;
    }

    changeDraft({ text, problem: null });
    return send(text, typed.kind === "ok" ? typed.minor : null);
  }

  function send(text: string, minor: number | null): Promise<boolean> {
    const saving = onSave(minor);
    const sent: Sent = {
      minor,
      settled: saving.then(
        () => {
          storedNow.current = minor;
          setStored((now) => ({ ...now, minor }));
          if (isLastSent()) {
            sentNow.current = null;
            if (isTyped(minor)) changeDraft(null);
          }
          return true;
        },
        (reason: unknown) => {
          if (isLastSent()) {
            sentNow.current = null;
            // Not over newer typing. No draft at all means Escape was pressed
            // after the save was sent; the refused number comes back then, so
            // it is never lost without a word.
            if (!draftNow.current || isTyped(minor)) {
              changeDraft({
                text: draftNow.current?.text ?? text,
                problem: apiErrorMessage(reason, BUDGET_COPY.amountSaveError),
              });
            }
          }
          return false;
        },
      ),
    };
    // Once a later save is on its way, that one settles the field.
    const isLastSent = () => sentNow.current === sent;
    sentNow.current = sent;
    return sent.settled;
  }

  // The register calls these long after the render that registered the field,
  // so it goes through a ref to reach the latest ones.
  const entry = useRef({ hasUnsaved, commit });
  useEffect(() => {
    entry.current = { hasUnsaved, commit };
  });
  useEffect(
    () =>
      register(id, {
        label,
        hasUnsaved: () => entry.current.hasUnsaved(),
        commit: () => entry.current.commit(),
      }),
    [register, id, label],
  );

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Enter and Escape belong to the input method while it is composing.
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Escape") {
      changeDraft(null);
    } else if (event.key === "Enter") {
      event.preventDefault();
      // A held key repeats, and would run on through every field below.
      if (event.repeat) return;
      void commit();
      // Checking the number is the first thing commit does, before any wait,
      // so a bad one is already marked here.
      if (!draftNow.current?.problem) onEnter?.();
    }
  }

  const problem = draft?.problem ?? null;
  const shownHint = isFocused ? hint : null;
  const hintId = `${id}-hint`;
  const problemId = `${id}-problem`;
  const describedBy = [shownHint && hintId, problem && problemId].filter(Boolean).join(" ");
  const storedText = stored.minor === null ? "" : minorUnitsToInputValue(stored.minor, currency);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        aria-invalid={problem !== null}
        aria-describedby={describedBy || undefined}
        placeholder={placeholder}
        value={draft?.text ?? storedText}
        onChange={(event) => changeDraft({ text: event.target.value, problem: null })}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsFocused(true)}
        onBlur={() => {
          setIsFocused(false);
          void commit();
        }}
        className={`${problem ? FIELD_CONTROL_INVALID_CLASS : FIELD_CONTROL_CLASS} w-full min-w-0`}
      />
      {shownHint && (
        <div id={hintId} className="text-xs text-muted">
          {shownHint}
        </div>
      )}
      {problem && (
        <p id={problemId} role="alert" className="text-xs leading-snug text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
