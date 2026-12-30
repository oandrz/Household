// Asked before a page is left with an amount that could not be saved. Closing
// it any other way means Stay: nothing typed is lost by accident.
import { Modal } from "../../components/Modal";
import { BUDGET_COPY } from "./budgetCopy";
import { LeaveUnsavedQuestion } from "./LeaveUnsavedQuestion";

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
      <LeaveUnsavedQuestion text={COPY.isNotSaved(label)} stayLabel={COPY.stay} onStay={onStay} onLeave={onLeave} />
    </Modal>
  );
}
