// The in-page question the saved-budget controls ask before an action that
// throws something away: one sentence, a "no" button and a "yes" button. Used
// by Load a saved budget, Save as a named budget and the Saved budgets dialog,
// always driven by useConfirmAction and never window.confirm (that hook's
// comment says why).
//
// Each "no" button names what it keeps ("Keep my changes", "Keep it") rather
// than a plain "Cancel", so a dialog never shows two Cancel buttons that do
// different things.

// How loud the "yes" button is. `filled` for an action the person came to
// take (loading a saved budget), `outlined` beside a filled Save budget that
// must stay the dialog's main button, `danger` for a delete.
const CONFIRM_TONE_CLASS = {
  filled: "bg-accent text-white",
  outlined: "border border-accent text-accent",
  danger: "bg-danger text-white",
} as const;

export function SavedBudgetConfirm({
  question,
  keepLabel,
  onKeep,
  confirmLabel,
  onConfirm,
  confirmDisabled = false,
  tone,
}: {
  question: string;
  keepLabel: string;
  onKeep: () => void;
  confirmLabel: string;
  onConfirm: () => void;
  // Set while the confirmed request is in flight, so a double click cannot
  // send it twice.
  confirmDisabled?: boolean;
  tone: keyof typeof CONFIRM_TONE_CLASS;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-[10px] border border-hairline p-3">
      <p className="text-[12.5px] text-ink">{question}</p>
      <div className="flex gap-2.5">
        <button
          type="button"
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
