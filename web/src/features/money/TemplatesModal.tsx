// The Templates dialog, opened from the Budget page header: the built-in
// templates, then the household's own.
//
// Edit opens one of the household's own templates in place of the list. Use
// never changes the month by itself. It opens a preview of the income and
// caps the month would get, and only the preview's own button sends them.
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { Modal } from "../../components/Modal";
import { AddCapsToMonths } from "./AddCapsToMonths";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetPreset } from "./budgetPresetSchemas";
import type { BudgetMonthResponse } from "./budgetSchemas";
import { TEMPLATE_ACCENT_BUTTON_CLASS } from "./templateClasses";
import { LeaveEditQuestion } from "./LeaveEditQuestion";
import type { NewCap } from "./templateDraft";
import { TemplateEditor } from "./TemplateEditor";
import { type TemplateNotice, YOUR_TEMPLATES_HEADING_ID } from "./templateNotice";
import { TemplatePreviewPanel } from "./TemplatePreviewPanel";
import type { TemplateChoice } from "./templatePreview";
import { TemplateRow } from "./TemplateRow";
import { useAskBeforeLeaving } from "./useAskBeforeLeaving";
import { useAllCategories } from "./useBudget";
import { YourTemplates } from "./YourTemplates";

type View =
  | { kind: "list" }
  | { kind: "preview"; choice: TemplateChoice }
  | { kind: "edit"; preset: BudgetPreset }
  // The template is saved, and its new caps are offered to other months.
  | { kind: "offer"; templateName: string; caps: NewCap[] };

const LIST: View = { kind: "list" };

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
  const [view, setView] = useState<View>(LIST);
  const [notice, setNotice] = useState<TemplateNotice | null>(null);
  // Where the keyboard carries on once the list is back: the button that was
  // pressed to leave it, or the heading beside what there is to say.
  const returnTo = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [isUnsaved, setIsUnsaved] = useState(false);
  const leaving = useAskBeforeLeaving({ isUnsaved, dialogContentRef: contentRef, onClose });

  function openFrom(event: MouseEvent<HTMLButtonElement>, next: View) {
    returnTo.current = event.currentTarget;
    setView(next);
  }

  function openPreview(choice: TemplateChoice, event: MouseEvent<HTMLButtonElement>) {
    openFrom(event, { kind: "preview", choice });
  }

  function backToListSaying(said: TemplateNotice) {
    returnTo.current = document.getElementById(YOUR_TEMPLATES_HEADING_ID);
    setNotice(said);
    setView(LIST);
  }

  useEffect(() => {
    if (view.kind === "list") returnTo.current?.focus();
  }, [view]);

  // Don't ignore onClose while the preview is saving: Chrome only lets a page
  // refuse some Escapes. The rest close the <dialog> itself, which would leave
  // it hidden but still open here, and the Templates button doing nothing.
  return (
    <Modal open onClose={leaving.close} title={leaving.isAsking ? BUDGET_COPY.templates.leaveTitle : BUDGET_COPY.templates.title}>
      {/* break-words here covers every name in the dialog: an 80-character one
          with no spaces must wrap on a phone, not widen the dialog. */}
      <div ref={contentRef} className="break-words">
        {/* Hidden, not removed: coming back must not lose a half-typed
            template name. */}
        <div hidden={view.kind !== "list"}>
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
            notice={notice}
            onNotice={setNotice}
            onUse={(preset, event) => openPreview({ kind: "saved", preset }, event)}
            onEdit={(preset, event) => openFrom(event, { kind: "edit", preset })}
          />
        </div>
        {view.kind === "edit" && (
          <>
            {leaving.isAsking && (
              <LeaveEditQuestion
                templateName={view.preset.name}
                onKeepEditing={leaving.keepEditing}
                onLeave={leaving.leave}
              />
            )}
            {/* Hidden, not removed: it holds what was typed. */}
            <div hidden={leaving.isAsking}>
              <TemplateEditor
                preset={view.preset}
                currency={month.currency}
                symbol={symbol}
                roster={roster}
                onUnsavedChange={setIsUnsaved}
                onBack={() => leaving.attempt(() => setView(LIST))}
                onSaved={(saved, added) => {
                  if (added.length > 0) setView({ kind: "offer", templateName: saved.name, caps: added });
                  else backToListSaying({ role: "status", text: BUDGET_COPY.templates.savedOnly(saved.name) });
                }}
                onAlreadyDeleted={() =>
                  backToListSaying({ role: "alert", text: BUDGET_COPY.templates.alreadyDeleted(view.preset.name) })
                }
              />
            </div>
          </>
        )}
        {view.kind === "offer" && (
          <AddCapsToMonths
            templateName={view.templateName}
            caps={view.caps}
            all={roster.data ?? []}
            currency={month.currency}
            symbol={symbol}
            onDone={(text) => backToListSaying({ role: "status", text })}
          />
        )}
        {view.kind === "preview" && (
          <TemplatePreviewPanel
            choice={view.choice}
            month={month}
            symbol={symbol}
            roster={roster}
            onBack={() => setView(LIST)}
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
