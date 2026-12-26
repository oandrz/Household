// The in-page question asked before an action that throws something away: one
// sentence, a "no" button and a "yes" button. Used in the Templates dialog, always
// driven by useConfirmAction and never window.confirm (that hook's comment
// says why).
//
// Each "no" button names what it keeps ("Keep it") rather
// than a plain "Cancel", so a dialog never shows two Cancel buttons that do
// different things.
import { useId } from "react";

// How loud the "yes" button is. `filled` for an action the person came to
// take, `danger` for a delete.
const CONFIRM_TONE_CLASS = {
  filled: "bg-accent text-white",
  danger: "bg-danger text-white",
} as const;

export function SavedBudgetConfirm({
  question,
  keepId,
  keepLabel,
  onKeep,
  confirmLabel,
  onConfirm,
  confirmDisabled = false,
  tone,
}: {
  question: string;
  // For moving the keyboard here when the question takes the place of what was
  // pressed. The "no" button, so that a second press of Enter changes nothing.
  keepId: string;
  keepLabel: string;
  onKeep: () => void;
  confirmLabel: string;
  onConfirm: () => void;
  // Set while the confirmed request is in flight, so a double click cannot
  // send it twice.
  confirmDisabled?: boolean;
  tone: keyof typeof CONFIRM_TONE_CLASS;
}) {
  const questionId = useId();
  return (
    <div className="flex flex-col gap-2.5 rounded-[10px] border border-hairline p-3">
      <p id={questionId} className="text-[12.5px] text-ink">
        {question}
      </p>
      <div className="flex gap-2.5">
        <button
          id={keepId}
          type="button"
          aria-describedby={questionId}
          onClick={onKeep}
          className="min-h-11 flex-1 rounded-lg border border-hairline py-2 text-center text-[13px] font-semibold text-label lg:min-h-0"
        >
          {keepLabel}
        </button>
        <button
          type="button"
          disabled={confirmDisabled}
          onClick={onConfirm}
          className={`min-h-11 flex-1 rounded-lg py-2 text-center text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0 ${CONFIRM_TONE_CLASS[tone]}`}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
