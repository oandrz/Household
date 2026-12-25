// What a template would do to the month, shown before anything is saved, with
// the button that saves it. Use replaces every cap in the month, so it sends
// exactly the caps drawn here and nothing else.
import { useEffect, useRef, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS, FIELD_CONTROL_INVALID_CLASS } from "../../components/fieldClasses";
import { MAX_AMOUNT_MINOR, parseBudgetAmount } from "./budgetAmount";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetMonthResponse, Category } from "./budgetSchemas";
import { formatMoney } from "./formatMoney";
import { LoadFailed } from "./LoadFailed";
import { MissingCategories } from "./MissingCategories";
import { monthLabel, monthNameOnly } from "./month";
import { TEMPLATE_TEXT_BUTTON_CLASS } from "./templateClasses";
import { previewTemplate, type TemplateChoice } from "./templatePreview";
import { type useAllCategories, useBudget } from "./useBudget";
import { useCategoryWrites } from "./useCategoryWrites";

const COPY = BUDGET_COPY.templates;
const INCOME_FIELD_ID = "template-income";
const INCOME_HINT_ID = "template-income-hint";
const INCOME_ERROR_ID = "template-income-error";
const CAPS_HEADING_ID = "template-caps";

type PreviewProps = {
  choice: TemplateChoice;
  month: BudgetMonthResponse;
  symbol?: string;
  // The month now holds the template. Not called if the preview was closed
  // before the save finished.
  onUsed: () => void;
};

function templateName(choice: TemplateChoice): string {
  switch (choice.kind) {
    case "familyOfFour":
      return BUDGET_COPY.templateFamilyOfFour;
    case "fiftyThirtyTwenty":
      return BUDGET_COPY.templateFiftyThirtyTwenty;
    case "saved":
      return choice.preset.name;
  }
}

function ownIncome(choice: TemplateChoice): number | null {
  return choice.kind === "saved" ? choice.preset.expectedIncomeMinor : null;
}

export function TemplatePreviewPanel({
  roster,
  onBack,
  ...preview
}: PreviewProps & { roster: ReturnType<typeof useAllCategories>; onBack: () => void }) {
  // True from pressing Use, Add or Restore until its answer is in. Held here so
  // that Back waits too: leaving would hide a refusal, and let a second save
  // start before the first had finished.
  const [isBusy, setIsBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The Use button that opened this is hidden now. Focusing the heading tells
  // a screen reader what opened and scrolls a long dialog back to its top.
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <div className="flex flex-col gap-3.5">
      <button type="button" disabled={isBusy} onClick={onBack} className={TEMPLATE_TEXT_BUTTON_CLASS}>
        {COPY.back}
      </button>
      <h3 ref={headingRef} tabIndex={-1} className="text-[15px] font-semibold text-ink">
        {templateName(preview.choice)}
      </h3>
      {roster.isLoading && <p className="text-xs text-muted">{COPY.loading}</p>}
      {roster.isError && (
        <LoadFailed message={BUDGET_COPY.categoryPicker.loadError} onTryAgain={() => void roster.refetch()} />
      )}
      {/* Never drawn from a list without the archived categories: they would
          be offered as new ones. */}
      {roster.data && <PreviewBody {...preview} all={roster.data} isBusy={isBusy} onBusyChange={setIsBusy} />}
    </div>
  );
}

// Why there is nothing for Use to save, or null when there is. While an income
// is still needed the field itself asks for it.
function noCapsReason(choice: TemplateChoice, preview: ReturnType<typeof previewTemplate>): string | null {
  if (preview.lines.length > 0 || preview.needsIncome) return null;
  if (preview.toAdd.length > 0 || preview.toRestore.length > 0) return COPY.addOrRestoreFirst;
  // Every share rounded down to nothing, so no category was asked for at all.
  if (choice.kind === "fiftyThirtyTwenty" && preview.nameClashes.length === 0) return COPY.incomeTooSmall;
  return COPY.noUsableCaps;
}

function PreviewBody({
  choice,
  month: latestMonth,
  symbol,
  all,
  isBusy,
  onBusyChange,
  onUsed,
}: PreviewProps & { all: Category[]; isBusy: boolean; onBusyChange: (isBusy: boolean) => void }) {
  // Only the write is needed: the page has already loaded the month.
  const { applyTemplate } = useBudget(latestMonth.month, { enabled: false });
  const categoryWrites = useCategoryWrites();
  const [typedIncome, setTypedIncome] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The month as it stood when Use was pressed, shown until the dialog closes.
  // The saved month arrives a moment earlier, and without this the preview
  // would say it replaces the caps it has just written.
  const [savingMonth, setSavingMonth] = useState<BudgetMonthResponse | null>(null);
  const isMounted = useRef(true);

  const month = savingMonth ?? latestMonth;
  const isSaving = savingMonth !== null;
  const money = (amountMinor: number) => formatMoney(amountMinor, month.currency, symbol);

  const monthIncomeMinor = month.budget?.expectedIncomeMinor ?? null;
  const fromMonth = previewTemplate(choice, all, monthIncomeMinor);
  const income = parseBudgetAmount(typedIncome, month.currency);
  const preview =
    fromMonth.needsIncome && income.kind === "ok" ? previewTemplate(choice, all, income.minor) : fromMonth;
  // The income this template sets: its own, or the one typed here to split.
  // null leaves the month the income it has when the save is sent, which can
  // be newer than the one drawn here.
  const templateIncomeMinor = fromMonth.needsIncome ? preview.expectedIncomeMinor : ownIncome(choice);
  const capsReplaced = month.categories.filter((category) => category.hasCap).length;
  const hasNoCaps = preview.lines.length === 0;
  const whyNoCaps = noCapsReason(choice, preview);
  const incomeError = incomeProblem();

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  function incomeProblem(): string | null {
    switch (income.kind) {
      case "blank":
        return null;
      case "ok":
        return income.minor === 0 ? COPY.incomeZero : null;
      case "negative":
        return BUDGET_COPY.incomeNegative;
      case "tooLarge":
        return BUDGET_COPY.incomeTooLarge(money(MAX_AMOUNT_MINOR));
      case "notANumber":
        return COPY.incomeNotANumber;
    }
  }

  async function handleUse() {
    setError(null);
    setSavingMonth(latestMonth);
    onBusyChange(true);
    try {
      await applyTemplate({
        incomeMinor: templateIncomeMinor,
        lines: preview.lines.map(({ categoryId, capMinor }) => ({ categoryId, capMinor })),
      });
      // The dialog can be closed mid-save and opened again. Answering for the
      // old one would close the new one.
      if (isMounted.current) onUsed();
    } catch (err) {
      setError(apiErrorMessage(err, COPY.somethingWentWrong));
      setSavingMonth(null);
    } finally {
      onBusyChange(false);
    }
  }

  return (
    <>
      {fromMonth.needsIncome ? (
        <Field label={BUDGET_COPY.expectedIncome} htmlFor={INCOME_FIELD_ID} error={incomeError} errorId={INCOME_ERROR_ID}>
          <input
            id={INCOME_FIELD_ID}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={incomeError !== null}
            aria-describedby={incomeError ? INCOME_ERROR_ID : INCOME_HINT_ID}
            readOnly={isSaving}
            value={typedIncome}
            onChange={(event) => setTypedIncome(event.target.value)}
            className={incomeError ? FIELD_CONTROL_INVALID_CLASS : FIELD_CONTROL_CLASS}
          />
          {/* The error asks for an income as well, and says what kind. */}
          {!incomeError && (
            <p id={INCOME_HINT_ID} className="text-xs text-muted">
              {BUDGET_COPY.fiftyThirtyTwentyPrompt}
            </p>
          )}
        </Field>
      ) : (
        preview.expectedIncomeMinor !== null && (
          <p className="flex flex-wrap justify-between gap-x-3 text-[13px] text-ink">
            <span className="font-semibold">{BUDGET_COPY.expectedIncome}</span>
            <span className="tabular">{money(preview.expectedIncomeMinor)}</span>
          </p>
        )
      )}

      {!hasNoCaps && (
        <div className="flex flex-col gap-1.5">
          <h4 id={CAPS_HEADING_ID} className="text-xs font-semibold text-label">
            {COPY.caps}
          </h4>
          <ul aria-labelledby={CAPS_HEADING_ID} className="flex flex-col gap-1.5">
            {preview.lines.map((line) => (
              <li key={line.categoryId} className="flex justify-between gap-3 text-[13px] text-ink">
                <span className="min-w-0">{line.name}</span>
                <span className="tabular flex-none">{money(line.capMinor)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <MissingCategories
        heading={COPY.toAdd}
        actionLabel={COPY.add}
        categories={[
          ...preview.toAdd.map((cap) => ({ ...cap, act: () => categoryWrites.create(cap.name, "expense") })),
          ...preview.nameClashes.map((clash) => ({
            ...clash,
            unavailable: BUDGET_COPY.categoryPicker.nameClash(clash.name, clash.kind),
          })),
        ]}
        money={money}
        disabled={isBusy}
        onBusyChange={onBusyChange}
      />
      <MissingCategories
        heading={COPY.toRestore}
        actionLabel={COPY.restore}
        categories={preview.toRestore.map((cap) => ({ ...cap, act: () => categoryWrites.restore(cap.categoryId) }))}
        money={money}
        disabled={isBusy}
        onBusyChange={onBusyChange}
      />

      {preview.incomeChange && (
        <p className="text-[12.5px] text-ink">
          {COPY.incomeChanges(money(preview.incomeChange.fromMinor), money(preview.incomeChange.toMinor))}
        </p>
      )}
      {capsReplaced > 0 && (
        <p className="text-[12.5px] text-ink">{COPY.replacesCaps(monthNameOnly(month.month), capsReplaced)}</p>
      )}
      {whyNoCaps && <p className="text-xs text-muted">{whyNoCaps}</p>}
      {error && (
        <p role="alert" className="text-xs leading-snug text-danger">
          {error}
        </p>
      )}
      {/* Not while a category is being added: the month would go without it. */}
      <button
        type="button"
        disabled={hasNoCaps || isBusy}
        onClick={() => void handleUse()}
        className="min-h-11 rounded-lg bg-accent px-3.5 py-2 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0"
      >
        {COPY.useFor(monthLabel(month.month))}
      </button>
    </>
  );
}
