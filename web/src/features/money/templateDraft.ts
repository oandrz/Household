// A template while it is being edited: the text in each field, what that text
// means, and what saving it would change. Nothing here draws or sends.
import { type ParsedAmount, parseBudgetAmount } from "./budgetAmount";
import type { BudgetPreset, BudgetPresetBody } from "./budgetPresetSchemas";
import type { Category } from "./budgetSchemas";
import { minorUnitsToInputValue } from "./formatMoney";

type CapRow = { categoryId: string; text: string };
type TemplateDraft = { incomeText: string; rows: CapRow[] };

type TemplateContents = Omit<BudgetPresetBody, "name">;
export type NewCap = TemplateContents["lines"][number];

// A blank income means none. A blank cap is a problem: reading it as "remove
// this" would drop, without a word, a category someone had only just added.
export type DraftProblem = Exclude<ParsedAmount["kind"], "ok">;
type ReadDraft =
  | { ok: true; contents: TemplateContents }
  | { ok: false; income: DraftProblem | null; caps: Map<string, DraftProblem> };

// `all` must include archived categories, or they lose their names. Saving
// replaces the whole template, so a cap left out of the draft would be deleted:
// one whose category is not in `all`, because it was made on another device a
// moment ago, goes at the end.
export function draftOf(preset: BudgetPreset, all: Category[], currency: string): TemplateDraft {
  const position = new Map(all.map(({ id }, index) => [id, index]));
  const placeOf = ({ categoryId }: NewCap) => position.get(categoryId) ?? all.length;
  const rows = [...preset.lines]
    .sort((a, b) => placeOf(a) - placeOf(b))
    .map(({ categoryId, capMinor }) => ({ categoryId, text: minorUnitsToInputValue(capMinor, currency) }));
  const income = preset.expectedIncomeMinor;
  return { incomeText: income === null ? "" : minorUnitsToInputValue(income, currency), rows };
}

export function readDraft({ incomeText, rows }: TemplateDraft, currency: string): ReadDraft {
  const income = parseBudgetAmount(incomeText, currency);
  const incomeProblem = income.kind === "ok" || income.kind === "blank" ? null : income.kind;

  const lines: NewCap[] = [];
  const caps = new Map<string, DraftProblem>();
  for (const { categoryId, text } of rows) {
    const cap = parseBudgetAmount(text, currency);
    if (cap.kind === "ok") lines.push({ categoryId, capMinor: cap.minor });
    else caps.set(categoryId, cap.kind);
  }

  if (incomeProblem !== null || caps.size > 0) return { ok: false, income: incomeProblem, caps };
  return { ok: true, contents: { expectedIncomeMinor: income.kind === "ok" ? income.minor : null, lines } };
}

export function isUnchanged(preset: BudgetPreset, { expectedIncomeMinor, lines }: TemplateContents): boolean {
  const before = new Map(preset.lines.map((line) => [line.categoryId, line.capMinor]));
  return (
    preset.expectedIncomeMinor === expectedIncomeMinor &&
    before.size === lines.length &&
    lines.every((line) => before.get(line.categoryId) === line.capMinor)
  );
}

// The caps to offer to other months: those on categories the template did not
// cap before. A changed cap is not one, because a month may have its own
// number on purpose.
export function newCaps(before: BudgetPreset, { lines }: TemplateContents): NewCap[] {
  const had = new Set(before.lines.map(({ categoryId }) => categoryId));
  return lines.filter(({ categoryId }) => !had.has(categoryId));
}
