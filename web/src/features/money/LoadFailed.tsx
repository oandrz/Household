// Says that a list the Templates dialog needs did not load, and offers to load
// it again.
import { BUDGET_COPY } from "./budgetCopy";
import { TEMPLATE_BUTTON_CLASS } from "./templateClasses";

export function LoadFailed({ message, onTryAgain }: { message: string; onTryAgain: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2.5">
      <p role="alert" className="text-xs text-danger">
        {message}
      </p>
      <button type="button" onClick={onTryAgain} className={TEMPLATE_BUTTON_CLASS}>
        {BUDGET_COPY.templates.tryAgain}
      </button>
    </div>
  );
}
