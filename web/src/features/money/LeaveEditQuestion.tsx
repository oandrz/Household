// Asked in place of the template editor when someone leaves it with changes.
import { useEffect } from "react";
import { BUDGET_COPY } from "./budgetCopy";
import { SavedBudgetConfirm } from "./SavedBudgetConfirm";
import { focusById } from "./sheetFields";

const KEEP_EDITING_ID = "template-edit-keep-editing";

export function LeaveEditQuestion({
  templateName,
  onKeepEditing,
  onLeave,
}: {
  templateName: string;
  onKeepEditing: () => void;
  onLeave: () => void;
}) {
  useEffect(() => {
    focusById(KEEP_EDITING_ID);
  }, []);

  return (
    <SavedBudgetConfirm
      question={BUDGET_COPY.templates.changesNotSaved(templateName)}
      keepId={KEEP_EDITING_ID}
      keepLabel={BUDGET_COPY.templates.keepEditing}
      onKeep={onKeepEditing}
      confirmLabel={BUDGET_COPY.leaveUnsaved.leave}
      onConfirm={onLeave}
      tone="danger"
    />
  );
}
