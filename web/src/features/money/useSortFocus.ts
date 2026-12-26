// Keeps a keyboard's place in the "Sort these" dialog. Rows leave as they are
// sorted, and the browser says nothing when what has focus goes away: it is
// just nowhere, and Tab starts again from the top.
//
// Focus is only ever moved when it is nowhere, on Close because there was
// nothing else to be on, or on the button that asked for more rows. Someone who
// has gone on to another row is left there.
import { type RefObject, useEffect, useRef } from "react";
import { focusById } from "./sheetFields";

export function sortFieldId(expenseId: string): string {
  return `sort-category-${expenseId}`;
}

// The first row after `id` that is still there, or else the last before it.
function nearestLeft(id: string | null, before: string[], now: string[]): string {
  const place = id === null ? -1 : before.indexOf(id);
  const isLeft = (each: string) => now.includes(each);
  if (id !== null && isLeft(id)) return id;
  return before.slice(place + 1).find(isLeft) ?? before.slice(0, place + 1).findLast(isLeft) ?? now[0];
}

// `rowIds` are the rows on screen, in order.
export function useSortFocus(rowIds: string[]) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const loadMoreButton = useRef<HTMLButtonElement>(null);
  const drawnBefore = useRef<string[]>([]);
  const lastRow = useRef<string | null>(null);
  // The dialog opens before it has any rows, so it starts out waiting for one.
  const isWaitingForRow = useRef(true);
  // The rows there were when more were asked for.
  const askedFrom = useRef<string[] | null>(null);

  // No dependency list: any render may be the one that took the row away.
  useEffect(() => {
    const before = drawnBefore.current;
    drawnBefore.current = rowIds;
    const focused = document.activeElement;
    const isNowhere = focused === null || focused === document.body;
    const isOn = (button: RefObject<HTMLButtonElement | null>) => button.current !== null && focused === button.current;

    if (rowIds.length === 0) {
      if (!isNowhere) return;
      isWaitingForRow.current = true;
      closeButton.current?.focus();
      return;
    }

    const asked = askedFrom.current;
    const firstNew = asked && rowIds.find((id) => !asked.includes(id));
    if (firstNew) {
      askedFrom.current = null;
      if (isNowhere || isOn(loadMoreButton)) focusById(sortFieldId(firstNew));
      return;
    }

    // Until it has a row to give, a dialog may focus itself instead of Close.
    const isIdle = isNowhere || isOn(closeButton) || focused === closeButton.current?.closest("dialog");
    if (isWaitingForRow.current ? isIdle : isNowhere) {
      focusById(sortFieldId(nearestLeft(lastRow.current, before, rowIds)));
    }
    isWaitingForRow.current = false;
  });

  return {
    closeButton,
    loadMoreButton,
    handleRowFocus(id: string) {
      lastRow.current = id;
      isWaitingForRow.current = false;
    },
    handleLoadMore() {
      askedFrom.current = rowIds;
    },
  };
}
