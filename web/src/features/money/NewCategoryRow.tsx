// "+ New category", and the name field it turns into at the end of the list.
import { useState } from "react";
import { BUDGET_COPY } from "./budgetCopy";
import type { Category } from "./budgetSchemas";
import { CategoryNameForm } from "./CategoryNameForm";
import { comparable, matchCategories } from "./categoryMatch";
import { NEW_CATEGORY_BUTTON_ID } from "./sheetFields";
import { useCategoryWrites } from "./useCategoryWrites";

const COPY = BUDGET_COPY.sheet;

type NewCategoryRowProps = {
  // Archived and income categories included. Empty until they load, and the
  // server then refuses a name that is taken.
  allCategories: Category[];
  // The category is on the list, whether it was created or restored.
  onAdded(categoryId: string): void;
  focusWhenShown(id: string): void;
};

export function NewCategoryRow({ allCategories, onAdded, focusWhenShown }: NewCategoryRowProps) {
  const writes = useCategoryWrites();
  const [isOpen, setIsOpen] = useState(false);

  const actionFor = (name: string) => matchCategories(allCategories, "expense", name).action;

  function problemWith(name: string): string | null {
    const action = actionFor(name);
    if (action?.kind === "clash") {
      return BUDGET_COPY.categoryPicker.nameClash(action.category.name, action.category.kind);
    }
    if (action !== null) return null;
    const taken = allCategories.find((category) => comparable(category.name) === comparable(name));
    return taken ? BUDGET_COPY.categoryNameTaken(taken.name) : null;
  }

  async function add(name: string): Promise<string> {
    const action = actionFor(name);
    if (action?.kind === "restore") {
      await writes.restore(action.category.id);
      return action.category.id;
    }
    return (await writes.create(name, "expense")).id;
  }

  if (!isOpen) {
    return (
      <button
        id={NEW_CATEGORY_BUTTON_ID}
        type="button"
        onClick={() => setIsOpen(true)}
        className="min-h-11 self-start text-left text-[13px] font-semibold text-accent"
      >
        {COPY.newCategory}
      </button>
    );
  }
  return (
    <CategoryNameForm
      fieldId="budget-new-category-name"
      label={COPY.newCategoryName}
      submitLabel={(name) => {
        const action = actionFor(name);
        return action?.kind === "restore" ? BUDGET_COPY.categoryPicker.restore(action.category.name) : COPY.add;
      }}
      problemWith={problemWith}
      submit={add}
      onSaved={(categoryId) => {
        setIsOpen(false);
        onAdded(categoryId);
      }}
      onCancel={() => {
        setIsOpen(false);
        focusWhenShown(NEW_CATEGORY_BUTTON_ID);
      }}
    />
  );
}
