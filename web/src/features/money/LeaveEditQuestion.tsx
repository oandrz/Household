// Asked in place of the template editor when someone leaves it with changes.
import { useEffect } from "react";
import { BUDGET_COPY } from "./budgetCopy";
import { LeaveUnsavedQuestion } from "./LeaveUnsavedQuestion";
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
    <LeaveUnsavedQuestion
      text={BUDGET_COPY.templates.changesNotSaved(templateName)}
      stayLabel={BUDGET_COPY.templates.keepEditing}
      stayId={KEEP_EDITING_ID}
      onStay={onKeepEditing}
      onLeave={onLeave}
    />
  );
}
