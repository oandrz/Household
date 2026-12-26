// A closed section under the budget sheet: the archived categories, or the
// income ones. Nothing in it has a cap.
import { useId, useRef, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { ChevronIcon } from "../../components/icons";
import { BUDGET_COPY } from "./budgetCopy";
import { CategoryRow } from "./CategoryRow";
import { SHEET_ROW_CLASS } from "./sheetClasses";
import { restoreButtonId } from "./sheetFields";
import { TEMPLATE_BUTTON_CLASS } from "./templateClasses";
import { useCategoryWrites } from "./useCategoryWrites";

const COPY = BUDGET_COPY.sheet;

type SectionCategory = { id: string; name: string; archived: boolean };

type CategorySectionProps = {
  toggleId: string;
  heading(count: number): string;
  categories: SectionCategory[];
  onArchived?(categoryId: string): void;
  onRestored(categoryId: string): void;
};

export function CategorySection({ toggleId, heading, categories, onArchived, onRestored }: CategorySectionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const listId = useId();
  if (categories.length === 0) return null;

  return (
    <div className="border-t border-hairline">
      <button
        id={toggleId}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className="flex min-h-11 w-full items-center gap-2 text-left text-[13px] font-semibold text-label"
      >
        <ChevronIcon className={`h-3.5 w-3.5 flex-none ${isOpen ? "rotate-90" : ""}`} />
        {heading(categories.length)}
      </button>
      {isOpen && (
        <ul id={listId}>
          {categories.map((category) =>
            category.archived ? (
              <ArchivedRow key={category.id} category={category} onRestored={() => onRestored(category.id)} />
            ) : (
              <CategoryRow key={category.id} category={category} onArchived={() => onArchived?.(category.id)} />
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function ArchivedRow({ category, onRestored }: { category: SectionCategory; onRestored(): void }) {
  const { restore } = useCategoryWrites();
  const [refusal, setRefusal] = useState<string | null>(null);
  // A second press can come before the first is answered.
  const isRestoring = useRef(false);

  async function handleRestore() {
    if (isRestoring.current) return;
    isRestoring.current = true;
    setRefusal(null);
    try {
      await restore(category.id);
      onRestored();
    } catch (err) {
      setRefusal(apiErrorMessage(err, COPY.saveError));
    } finally {
      isRestoring.current = false;
    }
  }

  return (
    <li className={SHEET_ROW_CLASS}>
      <div className="col-span-full flex items-center justify-between gap-3">
        <span className="min-w-0 break-words text-muted">{category.name}</span>
        <button
          id={restoreButtonId(category.id)}
          type="button"
          aria-label={COPY.restoreNamed(category.name)}
          onClick={() => void handleRestore()}
          className={`${TEMPLATE_BUTTON_CLASS} flex-none`}
        >
          {COPY.restore}
        </button>
      </div>
      {refusal && (
        <p role="alert" className="col-span-full text-xs leading-snug text-danger">
          {refusal}
        </p>
      )}
    </li>
  );
}
