// One category in the budget sheet: its name, which is renamed where it
// stands, and the ⋯ menu that renames, archives or restores it. What else the
// row shows (a cap, what is spent) is passed in as children.
import { type ReactNode, useRef, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { BUDGET_COPY } from "./budgetCopy";
import { CategoryNameForm } from "./CategoryNameForm";
import { CategoryRowMenu } from "./CategoryRowMenu";
import { SHEET_ROW_CLASS } from "./sheetClasses";
import { categoryMenuId, categoryRowId } from "./sheetFields";
import { useCategoryWrites } from "./useCategoryWrites";
import { useFocusWhenShown } from "./useFocusWhenShown";

const COPY = BUDGET_COPY.sheet;

type CategoryRowProps = {
  category: { id: string; name: string; archived: boolean };
  children?: ReactNode;
  // The category is archived, and the lists on the page are up to date.
  onArchived?(): void;
};

export function CategoryRow({ category, children, onArchived }: CategoryRowProps) {
  const { id, name, archived } = category;
  const writes = useCategoryWrites();
  const focusWhenShown = useFocusWhenShown();
  const [isRenaming, setIsRenaming] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  // A second press can come before the first is answered.
  const isWriting = useRef(false);

  async function run(write: (categoryId: string) => Promise<void>, onDone?: () => void) {
    if (isWriting.current) return;
    isWriting.current = true;
    setRefusal(null);
    try {
      await write(id);
      onDone?.();
    } catch (err) {
      setRefusal(apiErrorMessage(err, COPY.saveError));
    } finally {
      isWriting.current = false;
    }
  }

  function endRename() {
    setIsRenaming(false);
    focusWhenShown(categoryMenuId(id));
  }

  // Archiving asks nothing first, because Restore is always one press away.
  const items = archived
    ? [{ label: COPY.restore, onSelect: () => void run(writes.restore) }]
    : [
        { label: COPY.rename, onSelect: () => setIsRenaming(true) },
        { label: COPY.archive, onSelect: () => void run(writes.archive, onArchived) },
      ];

  return (
    <li id={categoryRowId(id)} data-testid="budget-category-row" className={SHEET_ROW_CLASS}>
      <div className="col-span-2 min-w-0 sm:col-span-1">
        {isRenaming ? (
          <CategoryNameForm
            fieldId={`budget-category-name-${id}`}
            label={COPY.newNameFor(name)}
            initialName={name}
            submitLabel={() => COPY.saveName}
            submit={async (newName) => {
              if (newName !== name) await writes.rename(id, newName);
            }}
            onSaved={endRename}
            onCancel={endRename}
          />
        ) : (
          <p className={`break-words ${archived ? "text-muted" : "text-ink"}`}>
            <span>{name}</span>
            {archived && (
              <span data-testid="budget-category-archived" className="ml-1.5 text-[11px] text-muted">
                {BUDGET_COPY.archivedMarker}
              </span>
            )}
          </p>
        )}
      </div>
      {children}
      <CategoryRowMenu
        buttonId={categoryMenuId(id)}
        label={COPY.moreActionsFor(name)}
        items={items}
        className="col-start-3 row-start-1 sm:col-start-5"
      />
      {refusal && (
        <p role="alert" className="col-span-full text-xs leading-snug text-danger">
          {refusal}
        </p>
      )}
    </li>
  );
}
