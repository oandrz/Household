// What the category picker lists for the text typed so far, and the one thing
// it offers to do about a name that is not in that list.
import type { Category } from "./budgetSchemas";

export type PickerAction =
  | { kind: "create"; name: string }
  | { kind: "restore"; category: Category }
  // The name belongs to a category of the other kind. The server allows one
  // category per name across both kinds, so this can only be explained.
  | { kind: "clash"; category: Category }
  | null;

// The server compares names the same way: trimmed, ignoring capitals.
export function comparable(name: string): string {
  return name.trim().toLowerCase();
}

export function matchCategories(
  all: Category[],
  kind: "expense" | "income",
  typed: string,
): { options: Category[]; action: PickerAction } {
  const wanted = comparable(typed);
  const options = all.filter((c) => c.kind === kind && !c.archived && comparable(c.name).includes(wanted));
  return { options, action: actionFor(all, kind, typed.trim()) };
}

function actionFor(all: Category[], kind: "expense" | "income", name: string): PickerAction {
  if (name === "") return null;

  // More than one can match: a household from before names were compared
  // ignoring capitals may hold both "Gifts" and "gifts". This kind's own
  // category wins, because it is the one the person can actually use here.
  const sameName = all.filter((c) => comparable(c.name) === comparable(name));
  if (sameName.some((c) => c.kind === kind && !c.archived)) return null;

  const archived = sameName.find((c) => c.kind === kind);
  if (archived) return { kind: "restore", category: archived };

  const otherKind = sameName[0];
  if (otherKind) return { kind: "clash", category: otherKind };

  return { kind: "create", name };
}
