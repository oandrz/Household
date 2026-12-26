// What using a template would do to a month, worked out before anything is
// sent. The Templates dialog draws this and sends exactly the caps it drew.
import type { BudgetPreset } from "./budgetPresetSchemas";
import type { Category } from "./budgetSchemas";
import { familyOfFourCaps, fiftyThirtyTwentyCaps } from "./budgetTemplates";
import { comparable, matchCategories } from "./categoryMatch";

export type TemplateChoice =
  | { kind: "familyOfFour" }
  | { kind: "fiftyThirtyTwenty" }
  | { kind: "saved"; preset: BudgetPreset };

type TemplatePreview = {
  // What the month will hold after Use. A template with no income of its own
  // keeps the month's: using one never erases an income.
  expectedIncomeMinor: number | null;
  // Set only when Use would replace an income the month already has.
  incomeChange: { fromMinor: number; toMinor: number } | null;
  // 50 / 30 / 20 splits an income, so without one it has no caps yet.
  needsIncome: boolean;
  // The caps Use sends.
  lines: { categoryId: string; name: string; capMinor: number }[];
  // Categories the template caps that the household lacks, or has archived.
  // Never part of `lines`: each waits for the person to press Add or Restore.
  toAdd: { name: string; capMinor: number }[];
  toRestore: { categoryId: string; name: string; capMinor: number }[];
  // Names a category of the other kind already holds. The server allows one
  // category per name, so these can only be explained, never added.
  nameClashes: { name: string; kind: Category["kind"]; capMinor: number }[];
};

type CategorisedCaps = Pick<TemplatePreview, "lines" | "toAdd" | "toRestore" | "nameClashes">;

// `all` must include archived categories. Without them an archived category
// looks like one that never existed, and would be offered as new.
export function previewTemplate(
  choice: TemplateChoice,
  all: Category[],
  monthIncomeMinor: number | null,
): TemplatePreview {
  switch (choice.kind) {
    case "familyOfFour":
      return withIncome(null, monthIncomeMinor, matchByName(familyOfFourCaps(), all));
    case "fiftyThirtyTwenty": {
      const incomeMinor = monthIncomeMinor ?? 0;
      return {
        ...withIncome(null, monthIncomeMinor, matchByName(fiftyThirtyTwentyCaps(incomeMinor), all)),
        needsIncome: incomeMinor <= 0,
      };
    }
    case "saved":
      return withIncome(choice.preset.expectedIncomeMinor, monthIncomeMinor, matchById(choice.preset.lines, all));
  }
}

function withIncome(
  templateIncomeMinor: number | null,
  monthIncomeMinor: number | null,
  caps: CategorisedCaps,
): TemplatePreview {
  const isChange =
    templateIncomeMinor !== null && monthIncomeMinor !== null && templateIncomeMinor !== monthIncomeMinor;
  return {
    expectedIncomeMinor: templateIncomeMinor ?? monthIncomeMinor,
    incomeChange: isChange ? { fromMinor: monthIncomeMinor, toMinor: templateIncomeMinor } : null,
    needsIncome: false,
    ...caps,
  };
}

// A built-in template knows names. What can be done about each one is the
// category picker's rule, so the two never disagree about a name.
function matchByName(caps: { name: string; capMinor: number }[], all: Category[]): CategorisedCaps {
  const sorted = noCaps();
  for (const cap of caps) {
    const { options, action } = matchCategories(all, "expense", cap.name);
    const live = options.find((c) => comparable(c.name) === comparable(cap.name));
    if (live) {
      placeCap(sorted, live, cap.capMinor);
    } else if (action?.kind === "restore") {
      placeCap(sorted, action.category, cap.capMinor);
    } else if (action?.kind === "clash") {
      const { name, kind } = action.category;
      sorted.nameClashes.push({ name, kind, capMinor: cap.capMinor });
    } else {
      sorted.toAdd.push(cap);
    }
  }
  return sorted;
}

// A saved template knows category ids. They are listed in the household's own
// category order, since the server keeps a template's lines in none a person
// would recognise. Hearth archives categories and never deletes them, so an id
// that is not in `all` has no name to show and nothing to restore, and is left
// out.
function matchById(caps: { categoryId: string; capMinor: number }[], all: Category[]): CategorisedCaps {
  const sorted = noCaps();
  for (const category of all) {
    const cap = caps.find((c) => c.categoryId === category.id);
    if (cap) placeCap(sorted, category, cap.capMinor);
  }
  return sorted;
}

function noCaps(): CategorisedCaps {
  return { lines: [], toAdd: [], toRestore: [], nameClashes: [] };
}

function placeCap(sorted: CategorisedCaps, category: Category, capMinor: number) {
  const list = category.archived ? sorted.toRestore : sorted.lines;
  list.push({ categoryId: category.id, name: category.name, capMinor });
}

// A saved template's category count and total as using it today would give
// them. The server's own categoryCount and totalMinor still count categories
// archived since it was saved.
export function liveTotals(preset: BudgetPreset, all: Category[]): { categoryCount: number; totalMinor: number } {
  const { lines } = matchById(preset.lines, all);
  return { categoryCount: lines.length, totalMinor: lines.reduce((sum, line) => sum + line.capMinor, 0) };
}
