// The DOM ids of the budget sheet's controls, and moving the cursor to one.
// The person's place in the sheet often has to follow a category: to the next
// cap on Enter, to a new row, to where an archived one went.

export const START_MONTH_BAR_ID = "budget-start-month";
export const NEW_CATEGORY_BUTTON_ID = "budget-new-category";
export const SORT_THESE_BUTTON_ID = "budget-sort-these";

export function capFieldId(categoryId: string): string {
  return `budget-cap-${categoryId}`;
}

export function categoryRowId(categoryId: string): string {
  return `budget-category-row-${categoryId}`;
}

export function categoryMenuId(categoryId: string): string {
  return `budget-category-menu-${categoryId}`;
}

export function restoreButtonId(categoryId: string): string {
  return `budget-category-restore-${categoryId}`;
}

// Answers false when there is nothing with that id on the page. A field's text
// is selected, as Tab would do: with only a cursor in it, the next number
// typed would be added to the one already there.
export function focusById(id: string): boolean {
  const target = document.getElementById(id);
  if (!target) return false;
  target.focus();
  if (target instanceof HTMLInputElement) {
    target.select();
    // Safari scrolls to a focused field a moment later, and selecting its text
    // calls that off. Other browsers have it in view by now.
    const { top, bottom } = target.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight) target.scrollIntoView({ block: "center" });
  }
  return true;
}
