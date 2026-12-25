// What a template would do to the month, shown before anything is saved, with
// the button that saves it. Use replaces the whole month, so it sends exactly
// the income and caps drawn here and nothing else.
import { useEffect, useRef, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS } from "../../components/fieldClasses";
import { BUDGET_COPY } from "./budgetCopy";
import { MAX_AMOUNT_MINOR, parseBudgetAmount } from "./budgetModalValidation";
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
const CAPS_HEADING_ID = "template-caps";

type PreviewProps = {
  choice: TemplateChoice;
  month: BudgetMonthResponse;
  symbol?: string;
  // The month now holds the template.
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

export function TemplatePreviewPanel({
  roster,
  onBack,
  ...preview
}: PreviewProps & { roster: ReturnType<typeof useAllCategories>; onBack: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The Use button that opened this is hidden now. Focusing the heading tells
  // a screen reader what opened and scrolls a long dialog back to its top.
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <div className="flex flex-col gap-3.5">
      <button type="button" onClick={onBack} className={TEMPLATE_TEXT_BUTTON_CLASS}>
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
      {roster.data && <PreviewBody {...preview} all={roster.data} />}
    </div>
  );
}

function PreviewBody({ choice, month: latestMonth, symbol, all, onUsed }: PreviewProps & { all: Category[] }) {
  // Only the save is needed: the page has already loaded the month.
  const { save } = useBudget(latestMonth.month, { enabled: false });
  const categoryWrites = useCategoryWrites();
  const [typedIncome, setTypedIncome] = useState("");
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The month as it stood when Use was pressed, shown until the dialog closes.
  // The saved month arrives a moment earlier, and without this the preview
  // would say it replaces the caps it has just written.
  const [savingMonth, setSavingMonth] = useState<BudgetMonthResponse | null>(null);

  const month = savingMonth ?? latestMonth;
  const isSaving = savingMonth !== null;
  const money = (amountMinor: number) => formatMoney(amountMinor, month.currency, symbol);

  const monthIncomeMinor = month.budget?.expectedIncomeMinor ?? null;
  const fromMonth = previewTemplate(choice, all, monthIncomeMinor);
  const income = parseBudgetAmount(typedIncome, month.currency);
  const preview =
    fromMonth.needsIncome && income.kind === "ok" ? previewTemplate(choice, all, income.minor) : fromMonth;
  const capsReplaced = month.categories.filter((category) => category.hasCap).length;
  const hasNoCaps = preview.lines.length === 0;

  function incomeProblem(): string | null {
    switch (income.kind) {
      case "ok":
        return null;
      case "negative":
        return BUDGET_COPY.incomeNegative;
      case "tooLarge":
        return BUDGET_COPY.amountTooLarge(money(MAX_AMOUNT_MINOR));
      case "notANumber":
        return COPY.incomeNotANumber;
    }
  }

  async function handleUse() {
    setError(null);
    setSavingMonth(latestMonth);
    try {
      await save({
        expectedIncomeMinor: preview.expectedIncomeMinor,
        lines: preview.lines.map(({ categoryId, capMinor }) => ({ categoryId, capMinor })),
      });
      onUsed();
    } catch (err) {
      setError(apiErrorMessage(err, COPY.somethingWentWrong));
      setSavingMonth(null);
    }
  }

  return (
    <>
      {fromMonth.needsIncome ? (
        <Field label={BUDGET_COPY.expectedIncome} htmlFor={INCOME_FIELD_ID} error={incomeProblem()}>
          <input
            id={INCOME_FIELD_ID}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={typedIncome}
            onChange={(event) => setTypedIncome(event.target.value)}
            className={FIELD_CONTROL_CLASS}
          />
          <p className="text-xs text-muted">{BUDGET_COPY.fiftyThirtyTwentyPrompt}</p>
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
        categories={preview.toAdd.map((cap) => ({ ...cap, act: () => categoryWrites.create(cap.name, "expense") }))}
        money={money}
        disabled={isAddingCategory || isSaving}
        onBusyChange={setIsAddingCategory}
      />
      <MissingCategories
        heading={COPY.toRestore}
        actionLabel={COPY.restore}
        categories={preview.toRestore.map((cap) => ({ ...cap, act: () => categoryWrites.restore(cap.categoryId) }))}
        money={money}
        disabled={isAddingCategory || isSaving}
        onBusyChange={setIsAddingCategory}
      />

      {preview.incomeChange && (
        <p className="text-[12.5px] text-ink">
          {COPY.incomeChanges(money(preview.incomeChange.fromMinor), money(preview.incomeChange.toMinor))}
        </p>
      )}
      {capsReplaced > 0 && (
        <p className="text-[12.5px] text-ink">{COPY.replacesCaps(monthNameOnly(month.month), capsReplaced)}</p>
      )}
      {hasNoCaps && !preview.needsIncome && <p className="text-xs text-muted">{COPY.noCaps}</p>}
      {error && (
        <p role="alert" className="text-xs leading-snug text-danger">
          {error}
        </p>
      )}
      {/* Not while a category is being added: the month would go without it. */}
      <button
        type="button"
        disabled={hasNoCaps || isAddingCategory || isSaving}
        onClick={() => void handleUse()}
        className="min-h-11 rounded-lg bg-accent px-3.5 py-2 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0"
      >
        {COPY.useFor(monthLabel(month.month))}
      </button>
    </>
  );
}
