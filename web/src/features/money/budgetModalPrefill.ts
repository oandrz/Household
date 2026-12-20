// Which prefill the Budget modal opens with, for each of the ways into it
// on BudgetPage. Kept pure and out of the page so the decision is tested
// without rendering the screen; BudgetPage only wires a click to an entry.
import type { BudgetPreset } from "./budgetPresetSchemas";
import type { BudgetMonthResponse } from "./budgetSchemas";
import {
  familyOfFourTemplate,
  fiftyThirtyTwentyTemplate,
  type TemplatePrefill,
} from "./budgetTemplates";
import type { Category } from "./transactionSchemas";
import type { CategoryOption } from "./useBudgetRows";

// The modal handoff BudgetModal consumes: `prefill: null` is a blank budget
// ("Create your first budget"), a `TemplatePrefill` is a template's computed
// starting point. `awaitingIncome` is set only by the 50/30/20 card -- its
// prefill has zero lines until an income figure exists, and the modal uses
// this flag, not "lines.length === 0" alone, to decide whether to show the
// income prompt (a household with genuinely no matching categories would also
// have zero lines, for an unrelated reason).
// `missingHeading` says what the prefill's `missing` names are: names a
// template suggests ("template"), or categories a saved budget capped that
// were archived after it was saved ("archivedSinceSaved").
export type BudgetModalState = {
  prefill: TemplatePrefill | null;
  awaitingIncome: boolean;
  missingHeading: "template" | "archivedSinceSaved";
  // The saved budget the dialog was filled from, named under the picker so the
  // person can see what loaded. Null for every other way in.
  filledFrom: string | null;
};

// The plain strings name a fixed way in. A saved budget is the one entry that
// carries data of its own, so it is an object holding the preset to load.
export type BudgetModalEntry =
  | "blank"
  | "familyOfFour"
  | "fiftyThirtyTwenty"
  | "editBudget"
  | "importLastMonth"
  | { kind: "savedBudget"; preset: BudgetPreset };

type SavedBudget = NonNullable<BudgetMonthResponse["budget"]>;

export type BudgetModalSources = {
  // useCategories()'s live, non-archived list: a template must never prefill
  // a cap onto a category the household archived (BudgetPage's own comment).
  categories: Category[];
  // The include-archived roster, or null while it loads or after it failed.
  // Only a saved budget reads it: it is the one source that can tell a
  // category archived since the save apart from one that no longer exists.
  allCategories: CategoryOption[] | null;
  // This month's saved budget, or null in the empty state.
  budget: SavedBudget | null;
  // The previous month's saved budget, or null when it has none.
  prevMonthBudget: SavedBudget | null;
};

// Returns null when there is nothing to open: Edit budget with no saved
// budget, or Import last month when last month has none. Neither button
// renders in that state today, but the guard stays rather than a non-null
// assertion -- the same "fail closed on a value you did not just construct"
// instinct as everywhere else on this screen.
export function resolveTemplatePrefill(
  entry: BudgetModalEntry,
  sources: BudgetModalSources,
): BudgetModalState | null {
  if (typeof entry !== "string") {
    return savedBudgetPrefill(entry.preset, sources.allCategories);
  }
  switch (entry) {
    case "blank":
      return { prefill: null, awaitingIncome: false, missingHeading: "template", filledFrom: null };
    case "familyOfFour":
      return {
        prefill: familyOfFourTemplate(sources.categories),
        awaitingIncome: false,
        missingHeading: "template",
        filledFrom: null,
      };
    case "fiftyThirtyTwenty":
      // Called with 0, not the previous month's or any guessed income --
      // fiftyThirtyTwentyTemplate treats that as "blank" and returns zero
      // lines (budgetTemplates.ts's own comment), which is exactly the
      // waiting-for-income state the modal opens into.
      return {
        prefill: fiftyThirtyTwentyTemplate(sources.categories, 0),
        awaitingIncome: true,
        missingHeading: "template",
        filledFrom: null,
      };
    case "editBudget":
      // An *existing* budget normalises into the same TemplatePrefill shape a
      // template produces, as BudgetModal.tsx's own header comment anticipated.
      if (!sources.budget) return null;
      return {
        prefill: {
          expectedIncomeMinor: sources.budget.expectedIncomeMinor,
          lines: sources.budget.lines,
          missing: [],
        },
        awaitingIncome: false,
        missingHeading: "template",
        filledFrom: null,
      };
    case "importLastMonth":
      // The previous month's lines already reference real categoryIds -- no
      // name-mapping needed the way the two templates need it, so `missing`
      // is trivially empty here.
      if (!sources.prevMonthBudget) return null;
      return {
        prefill: {
          expectedIncomeMinor: sources.prevMonthBudget.expectedIncomeMinor,
          lines: sources.prevMonthBudget.lines,
          missing: [],
        },
        awaitingIncome: false,
        missingHeading: "template",
        filledFrom: null,
      };
  }
}

// savedBudgetPrefill loads a saved budget's income and caps, checking each
// line against the include-archived roster:
//   - a live category keeps its line;
//   - an archived one loses its line, so no cap is ever put on a category the
//     household archived. Its name goes in `missing`, with the saved cap kept
//     in `missingCapMinor`, so "Add" can restore it as it was;
//   - an id the roster does not hold at all is dropped without a word: there
//     is no name to show for it.
// Returns null while `allCategories` is null. Falling back to the active list
// would make every archived line look unknown, and it would vanish silently.
function savedBudgetPrefill(
  preset: BudgetPreset,
  allCategories: CategoryOption[] | null,
): BudgetModalState | null {
  if (allCategories === null) return null;

  const lines: TemplatePrefill["lines"] = [];
  const missing: string[] = [];
  const missingCapMinor: Record<string, number> = {};
  for (const line of preset.lines) {
    const category = allCategories.find((c) => c.id === line.categoryId);
    if (!category) continue;
    if (category.archived) {
      missing.push(category.name);
      missingCapMinor[category.name] = line.capMinor;
      continue;
    }
    lines.push(line);
  }

  return {
    prefill: { expectedIncomeMinor: preset.expectedIncomeMinor, lines, missing, missingCapMinor },
    awaitingIncome: false,
    missingHeading: "archivedSinceSaved",
    filledFrom: preset.name,
  };
}
