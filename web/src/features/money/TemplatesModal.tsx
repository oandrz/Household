// The Templates dialog, opened from the Budget page header: the built-in
// templates, then the household's own.
//
// Use never changes the month by itself. It opens a preview of the income and
// caps the month would get, and only the preview's own button sends them.
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { Modal } from "../../components/Modal";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetMonthResponse } from "./budgetSchemas";
import { TEMPLATE_ACCENT_BUTTON_CLASS } from "./templateClasses";
import { TemplatePreviewPanel } from "./TemplatePreviewPanel";
import type { TemplateChoice } from "./templatePreview";
import { TemplateRow } from "./TemplateRow";
import { useAllCategories } from "./useBudget";
import { YourTemplates } from "./YourTemplates";

export function TemplatesModal({
  month,
  symbol,
  onUsed,
  onClose,
}: {
  // The month on screen: what Use fills, and what Save as a template copies.
  month: BudgetMonthResponse;
  symbol?: string;
  // The month now holds a template, and the dialog is closing.
  onUsed: () => void;
  onClose: () => void;
}) {
  const roster = useAllCategories();
  // The template being previewed, or null while the list is showing.
  const [choice, setChoice] = useState<TemplateChoice | null>(null);
  const pressedUse = useRef<HTMLButtonElement | null>(null);

  function openPreview(next: TemplateChoice, event: MouseEvent<HTMLButtonElement>) {
    pressedUse.current = event.currentTarget;
    setChoice(next);
  }

  // Back from a preview, a keyboard carries on from the template it left.
  useEffect(() => {
    if (choice === null) pressedUse.current?.focus();
  }, [choice]);

  // Don't ignore onClose while the preview is saving: Chrome only lets a page
  // refuse some Escapes. The rest close the <dialog> itself, which would leave
  // it hidden but still open here, and the Templates button doing nothing.
  return (
    <Modal open onClose={onClose} title={BUDGET_COPY.templates.title}>
      {/* break-words here covers every name in the dialog: an 80-character one
          with no spaces must wrap on a phone, not widen the dialog. */}
      <div className="break-words">
        {/* Hidden, not removed: coming back from a preview must not lose a
            half-typed template name. */}
        <div hidden={choice !== null}>
          <ul className="flex flex-col gap-2.5">
            <TemplateRow
              name={BUDGET_COPY.templateFamilyOfFour}
              subtitle={BUDGET_COPY.templateFamilyOfFourSubtitle(month.currency)}
            >
              <UseButton onClick={(event) => openPreview({ kind: "familyOfFour" }, event)} />
            </TemplateRow>
            <TemplateRow
              name={BUDGET_COPY.templateFiftyThirtyTwenty}
              subtitle={BUDGET_COPY.templateFiftyThirtyTwentySubtitle}
            >
              <UseButton onClick={(event) => openPreview({ kind: "fiftyThirtyTwenty" }, event)} />
            </TemplateRow>
          </ul>
          <YourTemplates
            month={month}
            symbol={symbol}
            allCategories={roster.data}
            onUse={(preset, event) => openPreview({ kind: "saved", preset }, event)}
          />
        </div>
        {choice && (
          <TemplatePreviewPanel
            choice={choice}
            month={month}
            symbol={symbol}
            roster={roster}
            onBack={() => setChoice(null)}
            onUsed={() => {
              onUsed();
              onClose();
            }}
          />
        )}
      </div>
    </Modal>
  );
}

function UseButton({ onClick }: { onClick: (event: MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button type="button" onClick={onClick} className={`${TEMPLATE_ACCENT_BUTTON_CLASS} self-start`}>
      {BUDGET_COPY.templates.use}
    </button>
  );
}
