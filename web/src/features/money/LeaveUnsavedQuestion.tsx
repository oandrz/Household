// What is asked before something typed is lost, wherever it is asked. The
// strong button is the one that loses nothing.
import { useId } from "react";
import { BUDGET_COPY } from "./budgetCopy";

type LeaveUnsavedQuestionProps = {
  text: string;
  stayLabel: string;
  // For moving the keyboard to the button that loses nothing.
  stayId?: string;
  onStay(): void;
  onLeave(): void;
};

export function LeaveUnsavedQuestion({ text, stayLabel, stayId, onStay, onLeave }: LeaveUnsavedQuestionProps) {
  const textId = useId();
  return (
    <>
      <p id={textId} className="mb-4 break-words text-[13px] leading-relaxed text-ink">
        {text}
      </p>
      {/* Not ModalActions: its narrow left button breaks "Leave without
          saving" over three lines on a phone. */}
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={onLeave}
          className="min-h-11 flex-1 whitespace-nowrap rounded-lg border border-hairline px-3 text-[13px] font-semibold text-label"
        >
          {BUDGET_COPY.leaveUnsaved.leave}
        </button>
        <button
          id={stayId}
          type="button"
          aria-describedby={textId}
          onClick={onStay}
          className="min-h-11 flex-1 whitespace-nowrap rounded-lg bg-accent px-3 text-[13px] font-semibold text-white"
        >
          {stayLabel}
        </button>
      </div>
    </>
  );
}
