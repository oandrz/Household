// The category field every money form shares: type to search the household's
// categories, and create or restore one without leaving the form.
//
// It follows the ARIA combobox pattern. Focus never leaves the input; the
// arrow keys move an "active" row that aria-activedescendant names, and Enter
// picks it.
import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { apiErrorMessage } from "../../api/errorMessage";
import { MAX_NAME_LENGTH } from "../../api/textLimits";
import { FIELD_CONTROL_CLASS } from "../../components/fieldClasses";
import { BUDGET_COPY } from "./budgetCopy";
import { comparable, matchCategories, type PickerAction } from "./categoryMatch";
import { useAllCategories } from "./useBudget";
import { useCategoryWrites } from "./useCategoryWrites";

type CategoryPickerProps = {
  id: string;
  kind: "expense" | "income";
  value: string; // category id, "" for none
  onChange(id: string): void;
  // The choice of no category. Left out where one has to be picked.
  noneLabel?: string;
  // true while the form saves the choice, which cannot be changed until then.
  isSaving?: boolean;
  // The id of something else on the form that is about this field, such as why
  // it was not saved. Read out with the field, after its own message.
  describedById?: string;
  // Said on the row that creates or restores a category, for a form whose
  // Cancel would not undo it.
  createNote?: string;
  // true while creating or restoring. The form must not be saved meanwhile:
  // it would go without the category the person just asked for.
  onBusyChange?(busy: boolean): void;
};

// Keyed by kind, so switching a transaction from Expense to Income starts a
// fresh field: no half-typed text, no old message, and an expense category
// still being created is never picked on what is now an income.
export function CategoryPicker(props: CategoryPickerProps) {
  return <CategoryCombobox key={props.kind} {...props} />;
}

type Row = { key: string; label: string; note?: string; pick: () => void };

const COPY = BUDGET_COPY.categoryPicker;

// A clash is explained under the field and not offered as a row, because
// there is nothing to pick.
function clashMessage(action: PickerAction): string | null {
  return action?.kind === "clash" ? COPY.nameClash(action.category.name, action.category.kind) : null;
}

function CategoryCombobox({
  id,
  kind,
  value,
  onChange,
  noneLabel,
  isSaving = false,
  describedById,
  createNote,
  onBusyChange,
}: CategoryPickerProps) {
  const roster = useAllCategories();
  const writes = useCategoryWrites();

  // What has been typed since the list opened; null while it is closed. The
  // chosen category's name is never copied in here: it is looked up from
  // `value` on every render, so it cannot fall behind a rename or a reset.
  const [draft, setDraft] = useState<string | null>(null);
  // The row the arrow keys moved to. Held by key, not position, so a list
  // that reloads while open cannot put Enter on a different category.
  const [movedToKey, setMovedToKey] = useState<string | null>(null);
  // Why the last attempt did not pick a category: the server refused it, or
  // the field was left with a name that is not one.
  const [notice, setNotice] = useState<string | null>(null);
  // The list as it stood when a create or restore began, shown until that
  // ends. The refreshed list arrives a moment earlier, and without this the
  // row being saved would vanish and another would become active.
  const [savingRows, setSavingRows] = useState<Row[] | null>(null);
  const isBusy = savingRows !== null;
  const isLocked = isBusy || isSaving;

  // A ref beside isBusy because a second Enter can arrive before React has
  // re-rendered with the state the first one set.
  const isWriting = useRef(false);
  const isMounted = useRef(true);
  // What a mouse press outside the field landed on, until its release.
  const pressedElsewhere = useRef<EventTarget | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const isOpen = draft !== null;
  const typed = draft ?? "";
  const { options, action } = matchCategories(roster.data ?? [], kind, typed);
  const rows = isOpen && roster.data ? (savingRows ?? buildRows()) : [];
  const activeRow = rows.find((row) => row.key === movedToKey) ?? startingRow();
  const isListShown = rows.length > 0;
  // "+ Create" only appears once a new name is typed, so say that one can be.
  // Not tied to the rows: with no category to list, it matters most.
  const isHintShown = isOpen && roster.data !== undefined;

  const selected = roster.data?.find((c) => c.id === value);
  const selectedName = selected ? (selected.archived ? COPY.archivedName(selected.name) : selected.name) : "";
  // A list that only failed to refresh still works, so that is said only to
  // someone who has it open: a page can hold one of these fields per row.
  const loadError = roster.isError && (isOpen || !roster.data) ? COPY.loadError : null;
  // With no list at all, the load error comes first: a notice would advise
  // opening a list that cannot open.
  const message =
    (roster.data ? null : loadError) ?? notice ?? loadError ?? (isOpen ? clashMessage(action) : null);

  const listId = `${id}-list`;
  const messageId = `${id}-message`;
  const hintId = `${id}-hint`;
  const rowId = (row: Row) => `${id}-option-${row.key}`;
  const activeRowId = activeRow ? rowId(activeRow) : undefined;

  // With nothing typed, the row of the current choice, so that opening the
  // list and pressing Enter changes nothing. An archived choice has no row,
  // and where one must be picked there is no row for none: then no row is
  // active. Once something is typed, the first match.
  function startingRow(): Row | undefined {
    if (typed.trim() === "") return rows.find((row) => row.key === (value || "none"));
    return rows[0];
  }

  function placeholder(): string {
    if (value === "") return noneLabel ?? COPY.choose;
    if (roster.isPending) return COPY.loading;
    return selectedName || COPY.keptUnnamed;
  }

  function buildRows(): Row[] {
    const found = options.map((c) => ({ key: c.id, label: c.name, pick: () => choose(c.id) }));
    if (typed.trim() === "") {
      return noneLabel === undefined ? found : [{ key: "none", label: noneLabel, pick: () => choose("") }, ...found];
    }
    if (action?.kind === "create") {
      const { name } = action;
      const create = () =>
        void chooseAfter("create", COPY.creating, async () => (await writes.create(name, kind)).id);
      return [...found, { key: "create", label: COPY.create(name), note: createNote, pick: create }];
    }
    if (action?.kind === "restore") {
      const { category } = action;
      const restore = () =>
        void chooseAfter("restore", COPY.restoring, async () => {
          await writes.restore(category.id);
          return category.id;
        });
      return [...found, { key: "restore", label: COPY.restore(category.name), note: createNote, pick: restore }];
    }
    return found;
  }

  function open(text: string) {
    // A press can outlive the list it started on, and its release then goes
    // unseen.
    pressedElsewhere.current = null;
    setDraft(text);
    setMovedToKey(null);
    setNotice(null);
  }

  function close() {
    setDraft(null);
    setMovedToKey(null);
  }

  function choose(categoryId: string) {
    close();
    if (categoryId !== value) onChange(categoryId);
  }

  // Every pick by the person comes through here. While a category is being
  // saved it is already the choice, so a second one is refused rather than
  // shown and then overwritten when the save ends.
  function pickRow(row: Row) {
    if (!isWriting.current) row.pick();
  }

  // Runs a create or restore, then picks the category it answers.
  async function chooseAfter(rowKey: string, savingLabel: string, write: () => Promise<string>) {
    isWriting.current = true;
    setSavingRows(rows.map((row) => (row.key === rowKey ? { ...row, label: savingLabel } : row)));
    setMovedToKey(rowKey);
    setNotice(null);
    try {
      const categoryId = await write();
      if (isMounted.current) choose(categoryId);
    } catch (err) {
      setNotice(apiErrorMessage(err, COPY.saveError));
    } finally {
      isWriting.current = false;
      setSavingRows(null);
    }
  }

  function moveActive(step: 1 | -1) {
    if (rows.length === 0) return;
    // From no active row, down goes to the first row and up to the last.
    const from = activeRow ? rows.indexOf(activeRow) : step === 1 ? -1 : 0;
    setMovedToKey(rows[(from + step + rows.length) % rows.length].key);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Enter and Escape belong to the input method while it is composing a
    // word, as they do when typing Chinese or Japanese.
    if (event.nativeEvent.isComposing) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (isWriting.current || isSaving) return;
      if (isOpen) moveActive(event.key === "ArrowDown" ? 1 : -1);
      else open("");
    } else if (event.key === "Enter" && (isOpen || isWriting.current || event.repeat)) {
      // Without this the browser would submit the form around the field. A
      // held Enter repeats, and its first press may have closed the list, so
      // a repeat is refused even then.
      event.preventDefault();
      if (event.repeat) return;
      if (activeRow) pickRow(activeRow);
      else if (typed.trim() === "") close();
    } else if (event.key === "Escape" && isOpen) {
      // Refusing the key is what stops the browser cancelling the dialog.
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  // Text that is exactly a category's name is a choice. Anything else is
  // dropped and the field shows what is really chosen, so say so. Answers
  // whether a typed name was dropped.
  function leaveField(): boolean {
    // The typed name is on its way in, and is picked when the save ends.
    if (isWriting.current) {
      close();
      return false;
    }
    const text = typed.trim();
    const named = options.find((c) => comparable(c.name) === comparable(text));
    if (named) {
      choose(named.id);
      return false;
    }
    close();
    if (text === "") return false;
    setNotice(COPY.notSaved(text));
    return true;
  }

  // For listeners that outlive a render: it needs the latest text and options.
  const latestLeaveField = useRef(leaveField);
  useLayoutEffect(() => {
    latestLeaveField.current = leaveField;
  });

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  // The clean-up is what reports idle, so it is reported once however the
  // save ends: finished, refused, or the field removed halfway. A field that
  // is gone then says nothing more about the one that replaced it.
  useEffect(() => {
    if (!isBusy) return;
    onBusyChange?.(true);
    return () => onBusyChange?.(false);
  }, [isBusy, onBusyChange]);

  // A dialog can be cancelled with no key press to refuse: Android's Back
  // button does it. Listening in the capture phase runs before the dialog's
  // own handler, which would close the whole form.
  useEffect(() => {
    const dialog = inputRef.current?.closest("dialog");
    if (!isOpen || !dialog) return;
    function closeListInstead(event: Event) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    dialog.addEventListener("cancel", closeListInstead, { capture: true });
    return () => dialog.removeEventListener("cancel", closeListInstead, { capture: true });
  }, [isOpen]);

  // Closing the list moves everything below it. When a press on Save is what
  // took focus, closing at once would slide Save out from under the pointer
  // and drop the release on the backdrop, which closes the form unsaved. So
  // the field is only left once the press is released. A <select> is the
  // exception: its menu can swallow the release, and the list would stay.
  //
  // On Save itself the field is left later still, at the click: that is the
  // one event a mouse, a finger and a screen reader all send, and refusing it
  // stops the form from saving without a name the person typed. flushSync,
  // so that when the text did name a category, the form saves that one.
  //
  // The listeners stay on for as long as the list is open, and reach the latest
  // leaveField through a ref. Don't put them on again at every render: a page
  // that redraws on a press would swap them halfway through it, and the press
  // would be missed.
  useEffect(() => {
    if (!isOpen) return;
    // The submit button of the form around this field that `target` is on.
    function saveButtonAt(target: EventTarget | null): HTMLButtonElement | null {
      const button = target instanceof Element ? target.closest("button") : null;
      return button?.type === "submit" && button.form === inputRef.current?.form ? button : null;
    }
    function handlePress(event: MouseEvent) {
      const onSelect = event.target instanceof Element && event.target.closest("select") !== null;
      const isElsewhere = event.button === 0 && event.target !== inputRef.current && !onSelect;
      pressedElsewhere.current = isElsewhere ? event.target : null;
    }
    function handleRelease(event: MouseEvent) {
      const pressed = pressedElsewhere.current;
      if (!pressed) return;
      pressedElsewhere.current = null;
      const save = saveButtonAt(pressed);
      const clickFollows = save !== null && save === saveButtonAt(event.target);
      if (!clickFollows && document.activeElement !== inputRef.current) latestLeaveField.current();
    }
    function handleClick(event: MouseEvent) {
      if (!saveButtonAt(event.target)) return;
      if (flushSync(() => latestLeaveField.current())) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    document.addEventListener("mousedown", handlePress, { capture: true });
    document.addEventListener("mouseup", handleRelease, { capture: true });
    document.addEventListener("click", handleClick, { capture: true });
    return () => {
      document.removeEventListener("mousedown", handlePress, { capture: true });
      document.removeEventListener("mouseup", handleRelease, { capture: true });
      document.removeEventListener("click", handleClick, { capture: true });
    };
  }, [isOpen]);

  // The list is part of the form, so near the bottom of a small screen it
  // opens out of sight. First bring in the list, then the active row in it.
  // Optional calls: jsdom has no scrollIntoView.
  useEffect(() => {
    if (!isListShown) return;
    listRef.current?.scrollIntoView?.({ block: "nearest" });
    if (activeRowId) document.getElementById(activeRowId)?.scrollIntoView?.({ block: "nearest" });
  }, [isListShown, activeRowId]);

  // On a small screen Save can be a scroll away from this field, and a press
  // that is held back must show why.
  useEffect(() => {
    if (notice) document.getElementById(messageId)?.scrollIntoView?.({ block: "nearest" });
  }, [notice, messageId]);

  return (
    <div className="flex flex-col gap-1.5">
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={isListShown}
        aria-controls={isListShown ? listId : undefined}
        aria-activedescendant={activeRowId}
        // Why a name was refused is read out instead of the hint, not after it.
        aria-describedby={[message ? messageId : isHintShown && hintId, describedById].filter(Boolean).join(" ") || undefined}
        aria-busy={isLocked || undefined}
        // readOnly rather than disabled, which would throw focus out of the
        // field while the category is being created or the choice saved.
        readOnly={isLocked}
        maxLength={MAX_NAME_LENGTH}
        value={draft ?? selectedName}
        placeholder={placeholder()}
        onChange={(event) => open(event.target.value)}
        onClick={() => {
          if (!isOpen && !isLocked) open("");
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          if (!pressedElsewhere.current) leaveField();
        }}
        className={FIELD_CONTROL_CLASS}
      />
      {isHintShown && (
        // Above the list, which can fill what is left of a phone's screen. It
        // stays while typing: going would move the rows up under a finger. And
        // it is not one of the rows, or Enter could pick it.
        <p id={hintId} onMouseDown={(event) => event.preventDefault()} className="text-xs leading-snug text-muted">
          {COPY.newNameHint}
        </p>
      )}
      {isListShown && (
        // In the normal flow, not floating over the form: a dialog clips what
        // floats past its edge, but can always scroll to what is inside it.
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={COPY.listLabel}
          // Pressing a row must not take focus from the input: leaving the
          // field closes the list before the click arrives.
          onMouseDown={(event) => event.preventDefault()}
          className="max-h-60 overflow-y-auto rounded-lg border border-hairline bg-card py-1"
        >
          {rows.map((row) => (
            <li
              key={row.key}
              id={rowId(row)}
              role="option"
              aria-selected={row === activeRow}
              // The note describes the row; without this it would be part of
              // the row's name.
              aria-label={row.note && row.label}
              aria-describedby={row.note && `${rowId(row)}-note`}
              onClick={() => pickRow(row)}
              className={`flex min-h-11 cursor-pointer items-center px-3.5 py-2 text-[13.5px] lg:min-h-0 ${
                row === activeRow ? "bg-accent text-white" : "text-ink hover:bg-canvas"
              }`}
            >
              <span className="min-w-0 break-words">
                {row.label}
                {row.note && (
                  <span id={`${rowId(row)}-note`} className="mt-0.5 block text-xs leading-snug">
                    {row.note}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {message && (
        <p id={messageId} role="alert" className="text-xs leading-snug text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
