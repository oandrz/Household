// Asked before a page is left with an amount that could not be saved. Closing
// it any other way means Stay: nothing typed is lost by accident.
import { Modal } from "../../components/Modal";
import { ModalActions } from "../../components/ModalActions";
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
      <ModalActions
        secondaryLabel={COPY.leave}
        onSecondary={onLeave}
        primaryType="button"
        primaryLabel={COPY.stay}
        onPrimary={onStay}
      />
    </Modal>
  );
}
