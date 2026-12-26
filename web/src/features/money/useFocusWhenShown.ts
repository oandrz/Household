// Moves focus to a control that is not on the page yet. Adding, archiving or
// restoring a category moves it to a row that appears only once the list has
// been drawn again, and the control that was pressed often goes away: a
// keyboard would then be back at the top of the page.
import { useEffect, useReducer, useRef } from "react";
import { focusById } from "./sheetFields";

export function useFocusWhenShown() {
  const waiting = useRef<{ id: string; fromId?: string } | null>(null);
  const [, drawAgain] = useReducer((count: number) => count + 1, 0);

  // No dependency list: any render may be the one that drew the control.
  useEffect(() => {
    if (!waiting.current) return;
    const { id, fromId } = waiting.current;
    if (!document.getElementById(id)) return;
    waiting.current = null;
    // Someone who has gone on to another field is left there. Moving them
    // would also save the half-typed number they were in the middle of.
    const focused = document.activeElement;
    const from = fromId === undefined ? null : document.getElementById(fromId);
    const isStillThere = focused === null || focused === document.body || from?.contains(focused);
    if (isStillThere) focusById(id);
  });

  // `fromId` is the control that was pressed, or what it is part of, when that
  // can still be on the page.
  return (id: string, fromId?: string) => {
    waiting.current = { id, fromId };
    // The control may be there already, with no other render to come.
    drawAgain();
  };
}
