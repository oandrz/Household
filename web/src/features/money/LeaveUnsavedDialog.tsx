// Asked before a page is left with an amount that could not be saved. Closing
// it any other way means Stay: nothing typed is lost by accident.
import { Modal } from "../../components/Modal";
import { BUDGET_COPY } from "./budgetCopy";

const COPY = BUDGET_COPY.leaveUnsaved;

type LeaveUnsavedDialogProps = {
  // What the unsaved amount is called: "Cap for Groceries".
  label: string;
  onStay(): void;
  onLeave(): void;
};

export function LeaveUnsavedDialog({ label, onStay, onLeave }: LeaveUnsavedDialogProps) {
  return (
    <Modal open onClose={onStay} title={COPY.title}>
      <p className="mb-4 break-words text-[13px] leading-relaxed text-ink">{COPY.isNotSaved(label)}</p>
      {/* Not ModalActions: its narrow left button breaks "Leave without
          saving" over three lines on a phone. */}
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={onLeave}
          className="min-h-11 flex-1 whitespace-nowrap rounded-lg border border-hairline px-3 text-[13px] font-semibold text-label"
        >
          {COPY.leave}
        </button>
        <button
          type="button"
          onClick={onStay}
          className="min-h-11 flex-1 rounded-lg bg-accent px-3 text-[13px] font-semibold text-white"
        >
          {COPY.stay}
        </button>
      </div>
    </Modal>
  );
}
