// Changing what is in one of the household's own templates, in place of the
// list in the Templates dialog. Unlike the Budget page, nothing is sent until
// Save: a half-finished change must not become the template.
//
// The fields are plain inputs and not AmountField, which saves each amount as
// it is left.
import { type FocusEvent, type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS, FIELD_CONTROL_INVALID_CLASS } from "../../components/fieldClasses";
import { MAX_AMOUNT_MINOR, parseBudgetAmount } from "./budgetAmount";
import { BUDGET_COPY } from "./budgetCopy";
import type { BudgetPreset } from "./budgetPresetSchemas";
import type { Category } from "./budgetSchemas";
import { CategoryPicker } from "./CategoryPicker";
import { formatMoney, minorUnitsToInputValue } from "./formatMoney";
import { LoadFailed } from "./LoadFailed";
import { focusById } from "./sheetFields";
import {
  TEMPLATE_BUTTON_CLASS,
  TEMPLATE_PRIMARY_BUTTON_CLASS,
  TEMPLATE_QUIET_BUTTON_CLASS,
  TEMPLATE_TEXT_BUTTON_CLASS,
} from "./templateClasses";
import { type DraftProblem, draftOf, isUnchanged, type NewCap, newCaps, readDraft } from "./templateDraft";
import { isAlreadyDeleted } from "./templateRefusal";
import type { useAllCategories } from "./useBudget";
import { useBudgetPresets } from "./useBudgetPresets";
import { useFocusWhenShown } from "./useFocusWhenShown";

const COPY = BUDGET_COPY.templates;
const INCOME_FIELD_ID = "template-edit-income";
const PICKER_FIELD_ID = "template-edit-add";
const NEEDS_A_CAP_ID = "template-edit-needs-a-cap";
// 120.50 in a currency with cents, so the example shows how to write them.
const EXAMPLE_CAP_MINOR = 12050;
const capId = (categoryId: string) => `template-edit-cap-${categoryId}`;
const removeId = (categoryId: string) => `template-edit-remove-${categoryId}`;
const errorIdOf = (fieldId: string) => `${fieldId}-error`;

type EditorProps = {
  // The template as it was when Edit was pressed. What counts as new is
  // measured from it.
  preset: BudgetPreset;
  currency: string;
  symbol?: string;
  // Back to the list with nothing saved.
  onBack: () => void;
  // `added` is the caps on categories the template did not have before.
  onSaved: (saved: BudgetPreset, added: NewCap[]) => void;
  onAlreadyDeleted: () => void;
  // Whether leaving now would lose something. False while saving, because the
  // save goes on without the dialog.
  onUnsavedChange: (isUnsaved: boolean) => void;
};

export function TemplateEditor({
  roster,
  ...editor
}: EditorProps & { roster: ReturnType<typeof useAllCategories> }) {
  // Back waits for the save: leaving would hide a refusal.
  const [isSaving, setIsSaving] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The button that opened this is hidden now. Focusing the heading tells a
  // screen reader what opened and scrolls a long dialog back to its top.
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <div className="flex flex-col gap-3.5">
      <button type="button" disabled={isSaving} onClick={editor.onBack} className={TEMPLATE_TEXT_BUTTON_CLASS}>
        {COPY.back}
      </button>
      <h3 ref={headingRef} tabIndex={-1} className="text-[15px] font-semibold text-ink">
        {COPY.editTitle(editor.preset.name)}
      </h3>
      {roster.isLoading && <p className="text-xs text-muted">{COPY.loading}</p>}
      {roster.isError && (
        <LoadFailed message={BUDGET_COPY.categoryPicker.loadError} onTryAgain={() => void roster.refetch()} />
      )}
      {roster.data && <EditorForm {...editor} all={roster.data} isSaving={isSaving} onSavingChange={setIsSaving} />}
    </div>
  );
}

type Problems = { income: DraftProblem | null; caps: Map<string, DraftProblem> };
const NO_PROBLEMS: Problems = { income: null, caps: new Map() };

function EditorForm({
  preset,
  currency,
  symbol,
  all,
  isSaving,
  onSavingChange,
  onBack,
  onSaved,
  onAlreadyDeleted,
  onUnsavedChange,
}: EditorProps & { all: Category[]; isSaving: boolean; onSavingChange: (isSaving: boolean) => void }) {
  const templates = useBudgetPresets();
  // Made once, so that reading the categories again cannot undo typing.
  const [draft, setDraft] = useState(() => draftOf(preset, all, currency));
  // What was wrong when Save was last pressed. A field's own goes as soon as
  // it is edited.
  const [problems, setProblems] = useState(NO_PROBLEMS);
  const [error, setError] = useState<string | null>(null);
  const [isPickerBusy, setIsPickerBusy] = useState(false);
  const focusWhenShown = useFocusWhenShown();
  // A ref beside isSaving, because a second press can arrive before React has
  // drawn the first.
  const isSending = useRef(false);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const current = readDraft(draft, currency);
  const isUnsaved = !isSaving && !(current.ok && isUnchanged(preset, current.contents));
  useEffect(() => {
    onUnsavedChange(isUnsaved);
    return () => onUnsavedChange(false);
  }, [isUnsaved, onUnsavedChange]);

  const money = (amountMinor: number) => formatMoney(amountMinor, currency, symbol);
  const categoryOf = (categoryId: string) => all.find(({ id }) => id === categoryId);
  const nameOf = (categoryId: string) => categoryOf(categoryId)?.name ?? BUDGET_COPY.categoryPicker.keptUnnamed;
  const isArchived = (categoryId: string) => categoryOf(categoryId)?.archived ?? false;
  const hasNoCaps = draft.rows.length === 0;

  // Archived categories are left out, as they are from the figure on the card.
  const totalMinor = draft.rows.reduce((sum, { categoryId, text }) => {
    const cap = parseBudgetAmount(text, currency);
    return cap.kind === "ok" && !isArchived(categoryId) ? sum + cap.minor : sum;
  }, 0);

  function editIncome(incomeText: string) {
    setDraft((last) => ({ ...last, incomeText }));
    setProblems((last) => ({ ...last, income: null }));
  }

  function forgetCapProblem(categoryId: string) {
    setProblems((last) => ({ ...last, caps: new Map([...last.caps].filter(([id]) => id !== categoryId)) }));
  }

  function editCap(categoryId: string, text: string) {
    setDraft((last) => ({
      ...last,
      rows: last.rows.map((row) => (row.categoryId === categoryId ? { categoryId, text } : row)),
    }));
    forgetCapProblem(categoryId);
  }

  function addCategory(categoryId: string) {
    setDraft((last) =>
      last.rows.some((row) => row.categoryId === categoryId)
        ? last
        : { ...last, rows: [...last.rows, { categoryId, text: "" }] },
    );
    focusWhenShown(capId(categoryId), PICKER_FIELD_ID);
  }

  function removeCategory(categoryId: string) {
    const index = draft.rows.findIndex((row) => row.categoryId === categoryId);
    const neighbour = draft.rows[index + 1] ?? draft.rows[index - 1];
    setDraft((last) => ({ ...last, rows: last.rows.filter((row) => row.categoryId !== categoryId) }));
    forgetCapProblem(categoryId);
    // Naming the pressed button lets the keyboard leave it: it is still there
    // until this is drawn.
    focusWhenShown(neighbour ? removeId(neighbour.categoryId) : PICKER_FIELD_ID, removeId(categoryId));
  }

  // Enter moves down the list, as it does on the Budget page. Left alone it
  // would submit the form and save a template that is half typed.
  function moveOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (event.repeat) return;
    const fieldIds = [INCOME_FIELD_ID, ...draft.rows.map((row) => capId(row.categoryId)), PICKER_FIELD_ID];
    focusById(fieldIds[fieldIds.indexOf(event.currentTarget.id) + 1]);
  }

  // The category field refuses Enter only while its list is open. Enter walks
  // down the caps to it, so one press too many would save a half-typed
  // template.
  function refuseEnterInPicker(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Enter" && event.target instanceof HTMLElement && event.target.id === PICKER_FIELD_ID) {
      event.preventDefault();
    }
  }

  // Safari counts a field behind the footer as in view, and leaves it there.
  // Only for :focus-visible: a button pressed with a finger must not move away
  // before the press ends.
  function keepClearOfFooter({ target }: FocusEvent<HTMLFormElement>) {
    if (!(target instanceof HTMLElement) || target.closest("[data-sticky-footer]")) return;
    if (target.matches(":focus-visible")) target.scrollIntoView?.({ block: "nearest" });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (isSending.current || isPickerBusy || hasNoCaps) return;
    setError(null);

    const read = readDraft(draft, currency);
    if (!read.ok) {
      setProblems(read);
      const firstBad = draft.rows.find((row) => read.caps.has(row.categoryId));
      if (read.income !== null) focusById(INCOME_FIELD_ID);
      else if (firstBad) focusById(capId(firstBad.categoryId));
      return;
    }
    if (isUnchanged(preset, read.contents)) {
      onBack();
      return;
    }

    isSending.current = true;
    onSavingChange(true);
    try {
      // PUT replaces the name too, so sending an old one would undo a rename
      // made on another device since Edit was pressed.
      const latest = await templates.readLatest();
      const name = latest.find(({ id }) => id === preset.id)?.name ?? preset.name;
      await templates.replace(preset.id, { name, ...read.contents });
      // The dialog can be closed mid-save, and nothing here is left to answer.
      if (isMounted.current) onSaved({ ...preset, name }, newCaps(preset, read.contents));
    } catch (err) {
      if (!isMounted.current) return;
      if (isAlreadyDeleted(err)) onAlreadyDeleted();
      else setError(apiErrorMessage(err, COPY.somethingWentWrong));
    } finally {
      isSending.current = false;
      onSavingChange(false);
    }
  }

  const incomeError = problems.income && incomeMessage(problems.income, money);

  return (
    <form
      className="flex flex-col gap-3.5"
      noValidate
      onSubmit={(event) => void save(event)}
      onKeyDown={refuseEnterInPicker}
      onFocus={keepClearOfFooter}
    >
      <Field
        label={BUDGET_COPY.expectedIncome}
        htmlFor={INCOME_FIELD_ID}
        error={incomeError}
        errorId={errorIdOf(INCOME_FIELD_ID)}
      >
        <AmountInput
          id={INCOME_FIELD_ID}
          value={draft.incomeText}
          isInvalid={incomeError !== null}
          isReadOnly={isSaving}
          onChange={editIncome}
          onKeyDown={moveOnEnter}
        />
      </Field>

      {!hasNoCaps && (
        <ul aria-label={COPY.caps} className="flex flex-col gap-3">
          {draft.rows.map(({ categoryId, text }) => {
            const name = nameOf(categoryId);
            const problem = problems.caps.get(categoryId);
            return (
              <li
                key={categoryId}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_8.5rem_auto]"
              >
                <span className="max-sm:col-span-full text-[13px] text-ink">
                  {isArchived(categoryId) ? BUDGET_COPY.categoryPicker.archivedName(name) : name}
                </span>
                <AmountInput
                  id={capId(categoryId)}
                  label={BUDGET_COPY.sheet.capFor(name)}
                  value={text}
                  isInvalid={problem !== undefined}
                  isReadOnly={isSaving}
                  onChange={(value) => editCap(categoryId, value)}
                  onKeyDown={moveOnEnter}
                />
                <button
                  id={removeId(categoryId)}
                  type="button"
                  disabled={isSaving}
                  aria-label={COPY.removeCap(name)}
                  onClick={() => removeCategory(categoryId)}
                  className={TEMPLATE_QUIET_BUTTON_CLASS}
                >
                  {COPY.removeCapShort}
                </button>
                {problem && (
                  <p id={errorIdOf(capId(categoryId))} role="alert" className="col-span-full text-xs leading-snug text-danger">
                    {capMessage(problem, name, money, minorUnitsToInputValue(EXAMPLE_CAP_MINOR, currency))}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Field label={COPY.addCategory} htmlFor={PICKER_FIELD_ID}>
        <CategoryPicker
          id={PICKER_FIELD_ID}
          kind="expense"
          value=""
          onChange={addCategory}
          isSaving={isSaving}
          onBusyChange={setIsPickerBusy}
          createNote={COPY.createdAtOnce}
        />
      </Field>

      {/* In view however many caps there are. Not on a very short screen (a
          phone on its side, or a page zoomed in), where it would cover what is
          being typed. keepClearOfFooter and the Modal's scroll-pb keep the
          focused field out from behind it. */}
      <div
        data-sticky-footer
        className="-mx-6 -mb-6 flex flex-col gap-2.5 rounded-b-2xl border-t border-hairline bg-card px-6 pb-6 pt-3 [@media(min-height:30rem)]:sticky [@media(min-height:30rem)]:bottom-0"
      >
        <p className="text-[13px] font-semibold text-ink">{COPY.total(money(totalMinor))}</p>
        {hasNoCaps && (
          <p id={NEEDS_A_CAP_ID} className="text-xs text-muted">
            {COPY.needsACap}
          </p>
        )}
        {error && (
          <p role="alert" className="text-xs leading-snug text-danger">
            {error}
          </p>
        )}
        <div className="flex gap-2.5">
          <button type="button" disabled={isSaving} onClick={onBack} className={`${TEMPLATE_BUTTON_CLASS} flex-1`}>
            {BUDGET_COPY.cancel}
          </button>
          <button
            type="submit"
            disabled={isSaving || isPickerBusy || hasNoCaps}
            aria-describedby={hasNoCaps ? NEEDS_A_CAP_ID : undefined}
            className={`${TEMPLATE_PRIMARY_BUTTON_CLASS} flex-1`}
          >
            {COPY.save}
          </button>
        </div>
      </div>
    </form>
  );
}

function incomeMessage(problem: DraftProblem, money: (amountMinor: number) => string): string {
  switch (problem) {
    case "blank":
    case "notANumber":
      return BUDGET_COPY.incomeNotANumber;
    case "negative":
      return BUDGET_COPY.incomeNegative;
    case "tooLarge":
      return BUDGET_COPY.incomeTooLarge(money(MAX_AMOUNT_MINOR));
  }
}

function capMessage(
  problem: DraftProblem,
  name: string,
  money: (amountMinor: number) => string,
  example: string,
): string {
  switch (problem) {
    case "blank":
      return COPY.capBlank(name);
    case "notANumber":
      return COPY.capNotAnAmount(name, example);
    case "negative":
      return BUDGET_COPY.capNegative(name);
    case "tooLarge":
      return BUDGET_COPY.amountTooLarge(money(MAX_AMOUNT_MINOR));
  }
}

function AmountInput({
  id,
  label,
  value,
  isInvalid,
  isReadOnly,
  onChange,
  onKeyDown,
}: {
  id: string;
  // Left out where a <label> points at the field.
  label?: string;
  value: string;
  isInvalid: boolean;
  isReadOnly: boolean;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      aria-invalid={isInvalid}
      aria-describedby={isInvalid ? errorIdOf(id) : undefined}
      readOnly={isReadOnly}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      className={`${isInvalid ? FIELD_CONTROL_INVALID_CLASS : FIELD_CONTROL_CLASS} w-full min-w-0`}
    />
  );
}
