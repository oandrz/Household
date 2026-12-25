// Holds back every move away from the month on screen, to another month or to
// another page, until the amounts typed on it are saved.
//
// Good numbers are saved and the move goes on. When one cannot be saved, a
// move to another month just stops, and the field says why. A move to another
// page asks first, because it would throw the number away.
//
// A move that follows the end of a session must pass `ignoreBlocker`. The
// question belongs to this page, which is gone by then, so the move would be
// held for an answer nobody can give.
import { useCallback, useEffect, useRef, useState } from "react";
import { type ShouldBlockFn, useBlocker } from "@tanstack/react-router";
import { focusById } from "./sheetFields";
import { useUnsavedAmounts } from "./UnsavedAmounts";

type LeaveGuard = {
  // The amount to ask about, or null while there is nothing to ask.
  unsavedLabel: string | null;
  stay(): void;
  leave(): void;
};

// Where the cursor is, and the text there.
type Place = { element: Element | null; text: string | null };

function placeNow(): Place {
  const element = document.activeElement;
  return { element, text: element instanceof HTMLInputElement ? element.value : null };
}

// Someone typing in a field is left there: moving them would save the number
// they are in the middle of.
function isTypingSince(before: Place): boolean {
  const { element, text } = placeNow();
  return text !== null && (element !== before.element || text !== before.text);
}

export function useLeaveGuard(): LeaveGuard {
  const { flush, hasUnsaved } = useUnsavedAmounts();
  const [refused, setRefused] = useState<{ id: string; label: string; from: Place } | null>(null);
  const newestBrowserMove = useRef(0);

  // One function for the life of the page: the router signs the guard in
  // again each time this changes.
  const shouldBlockFn = useCallback<ShouldBlockFn>(
    async ({ action, current, next }) => {
      // Back and Forward have already moved the browser when they ask, and the
      // router undoes each one it is told to hold. Pressed again while a save
      // is out, both would be undone, and the address would end up on a month
      // that is not the one on screen. So only the newest is ever answered: its
      // undo is measured from the month on screen and covers the others.
      const isBrowserMove = action !== "PUSH" && action !== "REPLACE";
      const move = isBrowserMove ? ++newestBrowserMove.current : null;

      // Back, and then Forward to where it started. Don't hold it: undoing a
      // move of no distance reloads the page.
      if (next.pathname === current.pathname && JSON.stringify(next.search) === JSON.stringify(current.search)) {
        return false;
      }

      const from = placeNow();
      const flushed = await flush();
      if (move !== null && move !== newestBrowserMove.current) return new Promise<never>(() => {});
      setRefused(flushed.ok ? null : { id: flushed.id, label: flushed.label, from });
      return !flushed.ok;
    },
    [flush],
  );

  // hasUnsaved is passed on, not called. Typing does not draw the page again,
  // so an answer worked out here would be out of date by the time of a refresh.
  const blocker = useBlocker({ shouldBlockFn, withResolver: true, enableBeforeUnload: hasUnsaved });

  const isBlocked = blocker.status === "blocked";
  const isMonthChange = isBlocked && blocker.next.pathname === blocker.current.pathname;
  const { reset } = blocker;
  useEffect(() => {
    if (isMonthChange) reset?.();
  }, [isMonthChange, reset]);

  // Once the move is off, back to the number that stopped it: it can be far
  // down the list from the button that was pressed. As the clean-up of being
  // blocked, it runs after a closing dialog has put focus back itself.
  useEffect(() => {
    if (!isBlocked || refused === null) return;
    return () => {
      if (!isTypingSince(refused.from)) focusById(refused.id);
    };
  }, [isBlocked, refused]);

  return {
    unsavedLabel: isBlocked && !isMonthChange && refused ? refused.label : null,
    stay: () => blocker.reset?.(),
    leave: () => blocker.proceed?.(),
  };
}
