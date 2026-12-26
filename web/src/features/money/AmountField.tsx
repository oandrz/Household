// An amount that is edited where it stands: type, then press Enter or leave
// the field, and it is saved. There is no Save button. When text is saved,
// kept or dropped is decided in useAmountDraft.ts.
//
// It draws no visible label, because a row of a list already shows the name
// somewhere else. A caller that wants one points a <label> at `id`.
import { type FocusEvent, type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { FIELD_CONTROL_CLASS, FIELD_CONTROL_INVALID_CLASS } from "../../components/fieldClasses";
import { BUDGET_COPY } from "./budgetCopy";
import { type AmountProblem, useAmountDraft } from "./useAmountDraft";
import { useSteadyWhilePressed } from "./useSteadyWhilePressed";

// An amount to take instead of typing one, and the sentence that offers it.
type AmountSuggestion = {
  minor: number;
  sentence: string;
  // Otherwise it shows only while the field is being edited.
  isAlwaysShown: boolean;
};

type AmountFieldProps = {
  id: string;
  label: string;
  valueMinor: number | null; // null for no amount, which is not the same as 0
  currency: string;
  placeholder?: string;
  // Shows the amount without letting it be changed.
  isReadOnly?: boolean;
  suggestion?: AmountSuggestion | null;
  messageFor(problem: AmountProblem): string;
  // Must reject when the save is refused. null means the field was left blank.
  onSave(minor: number | null): Promise<void>;
  // Enter was pressed on an amount that can be saved, so the caller may move
  // to the next field. It does not wait for the save.
  onEnter?(): void;
  // For a field that is one cell of a grid. A sentence does not fit in a column
  // as narrow as an amount, so the suggestion and the message become cells of
  // their own, placed by these classes.
  noteClassName?: string;
};

export function AmountField({ placeholder, isReadOnly = false, suggestion, onEnter, noteClassName, ...amount }: AmountFieldProps) {
  const { id, label } = amount;
  const { text, problem, edit, revert, pick, commit, hasProblem } = useAmountDraft(amount);
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Enter and Escape belong to the input method while it is composing.
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Escape") {
      revert();
    } else if (event.key === "Enter") {
      event.preventDefault();
      // A held key repeats, and would run on through every field below.
      if (event.repeat) return;
      void commit();
      if (!hasProblem()) onEnter?.();
    }
  }

  // The field and its Use it button count as one: going from one to the other
  // is not leaving, so text about to be replaced is not saved first.
  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setIsFocused(false);
    void commit();
  }

  // Both take up a line under the field.
  const notes = useSteadyWhilePressed({
    suggestion: suggestion && !isReadOnly && (suggestion.isAlwaysShown || isFocused) ? suggestion : null,
    problem,
  });
  const isOffered = notes.suggestion !== null;

  // The offer can go while its button has focus, when what is usually spent is
  // worked out again. No blur follows, so nothing would save the text or mark
  // it. Back in the field, it is saved on leaving like any other.
  useLayoutEffect(() => {
    if (!isOffered && isFocused && document.activeElement === document.body) inputRef.current?.focus();
  }, [isOffered, isFocused]);

  const suggestionId = `${id}-suggestion`;
  const problemId = `${id}-problem`;
  const describedBy = [notes.suggestion && suggestionId, notes.problem && problemId].filter(Boolean).join(" ");

  return (
    <div
      className={noteClassName ? "contents" : "flex min-w-0 flex-col gap-1.5"}
      onFocus={() => setIsFocused(true)}
      onBlur={handleBlur}
    >
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        aria-invalid={problem !== null}
        aria-describedby={describedBy || undefined}
        // readOnly rather than disabled: other parts of the page move focus
        // here, and a disabled field would drop it.
        readOnly={isReadOnly}
        placeholder={isReadOnly ? undefined : placeholder}
        value={text}
        onChange={(event) => edit(event.target.value)}
        onKeyDown={handleKeyDown}
        // An empty white box looks like one to type in.
        className={`${problem ? FIELD_CONTROL_INVALID_CLASS : FIELD_CONTROL_CLASS} w-full min-w-0 read-only:cursor-default read-only:bg-canvas`}
      />
      {notes.suggestion && (
        <div className={`flex flex-wrap items-center gap-x-1.5 text-xs text-muted ${noteClassName ?? ""}`}>
          <span id={suggestionId}>{notes.suggestion.sentence}</span>
          <UseSuggestion
            describedBy={`${id} ${suggestionId}`}
            onUse={() => {
              if (notes.suggestion) pick(notes.suggestion.minor);
              // Straight away, because the button goes once the amount is
              // saved. Don't select the text: a second press of the space bar
              // lands here, and would replace the amount with a blank.
              inputRef.current?.focus();
            }}
          />
        </div>
      )}
      {notes.problem && (
        <p id={problemId} role="alert" className={`break-words text-xs leading-snug text-danger ${noteClassName ?? ""}`}>
          {notes.problem}
        </p>
      )}
    </div>
  );
}

// "Use it" says neither what nor for which field, so it is described by both.
function UseSuggestion({ describedBy, onUse }: { describedBy: string; onUse(): void }) {
  return (
    <button
      type="button"
      aria-describedby={describedBy}
      // Keeps the cursor in the field. Leaving it would save the text that this
      // is about to replace.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onUse}
      className="min-h-11 min-w-11 text-left font-semibold text-accent underline-offset-2 hover:underline lg:min-h-6"
    >
      {BUDGET_COPY.sheet.useIt}
    </button>
  );
}
