// The categories a template caps that the household cannot use yet, each with
// a button that adds or restores it, or a line saying why neither can be done.
// Once a category is added the list refreshes, and its row moves to the
// template's caps by itself.
import { useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { BUDGET_COPY } from "./budgetCopy";
import { TEMPLATE_BUTTON_CLASS } from "./templateClasses";

type MissingCategory = { name: string; capMinor: number } & (
  | { act: () => Promise<unknown> }
  // Why there is no button.
  | { unavailable: string }
);

export function MissingCategories({
  heading,
  actionLabel,
  categories,
  money,
  disabled,
  onBusyChange,
}: {
  heading: string;
  actionLabel: string;
  categories: MissingCategory[];
  money: (amountMinor: number) => string;
  // True while any category is being added or the month is being saved.
  disabled: boolean;
  onBusyChange: (isBusy: boolean) => void;
}) {
  // Only one button works at a time, so only the last attempt can have failed.
  const [failure, setFailure] = useState<{ name: string; message: string } | null>(null);

  async function run(name: string, act: () => Promise<unknown>) {
    setFailure(null);
    onBusyChange(true);
    try {
      await act();
    } catch (err) {
      setFailure({ name, message: apiErrorMessage(err, BUDGET_COPY.templates.somethingWentWrong) });
    } finally {
      onBusyChange(false);
    }
  }

  if (categories.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <h4 className="text-xs font-semibold text-label">{heading}</h4>
      <ul className="flex flex-col gap-2">
        {categories.map((category) => (
          <li key={category.name} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3 text-[13px] text-muted">
              <div className="min-w-0">
                <p>{category.name}</p>
                <p className="tabular text-[11.5px]">{money(category.capMinor)}</p>
              </div>
              {"act" in category && (
                <button
                  type="button"
                  aria-label={`${actionLabel} ${category.name}`}
                  disabled={disabled}
                  onClick={() => void run(category.name, category.act)}
                  className={`${TEMPLATE_BUTTON_CLASS} flex-none`}
                >
                  {actionLabel}
                </button>
              )}
            </div>
            {"unavailable" in category && (
              <p className="text-xs leading-snug text-muted">{category.unavailable}</p>
            )}
            {failure?.name === category.name && (
              <p role="alert" className="text-xs leading-snug text-danger">
                {failure.message}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
