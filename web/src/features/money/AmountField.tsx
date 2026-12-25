// An amount that is edited where it stands: type, then press Enter or leave
// the field, and it is saved. There is no Save button. When text is saved,
// kept or dropped is decided in useAmountDraft.ts.
//
// It draws no visible label, because a row of a list already shows the name
// somewhere else. A caller that wants one points a <label> at `id`.
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { FIELD_CONTROL_CLASS, FIELD_CONTROL_INVALID_CLASS } from "../../components/fieldClasses";
import { type AmountProblem, useAmountDraft } from "./useAmountDraft";

type AmountFieldProps = {
  id: string;
  label: string;
  valueMinor: number | null; // null for no amount, which is not the same as 0
  currency: string;
  placeholder?: string;
  hint?: ReactNode; // shown while the field is focused
  messageFor(problem: AmountProblem): string;
  // Must reject when the save is refused. null means the field was left blank.
  onSave(minor: number | null): Promise<void>;
  // Enter was pressed on an amount that can be saved, so the caller may move
  // to the next field. It does not wait for the save.
  onEnter?(): void;
  // For a field that is one cell of a grid. A sentence does not fit in a column
  // as narrow as an amount, so the hint and the message become cells of their
  // own, placed by these classes.
  noteClassName?: string;
};

export function AmountField({ placeholder, hint, onEnter, noteClassName, ...amount }: AmountFieldProps) {
  const { id, label } = amount;
  const { text, problem, edit, revert, commit, hasProblem } = useAmountDraft(amount);
  const [isFocused, setIsFocused] = useState(false);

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

  const shownHint = isFocused ? hint : null;
  const hintId = `${id}-hint`;
  const problemId = `${id}-problem`;
  const describedBy = [shownHint && hintId, problem && problemId].filter(Boolean).join(" ");

  return (
    <div className={noteClassName ? "contents" : "flex min-w-0 flex-col gap-1.5"}>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        aria-invalid={problem !== null}
        aria-describedby={describedBy || undefined}
        placeholder={placeholder}
        value={text}
        onChange={(event) => edit(event.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsFocused(true)}
        onBlur={() => {
          setIsFocused(false);
          void commit();
        }}
        className={`${problem ? FIELD_CONTROL_INVALID_CLASS : FIELD_CONTROL_CLASS} w-full min-w-0`}
      />
      {shownHint && (
        <div id={hintId} className={`text-xs text-muted ${noteClassName ?? ""}`}>
          {shownHint}
        </div>
      )}
      {problem && (
        <p id={problemId} role="alert" className={`break-words text-xs leading-snug text-danger ${noteClassName ?? ""}`}>
          {problem}
        </p>
      )}
    </div>
  );
}
