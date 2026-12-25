// Holds back every move away from the month on screen, to another month or to
// another page, until the amounts typed on it are saved.
//
// Good numbers are saved and the move goes on. When one cannot be saved, a
// move to another month just stops, and the field says why. A move to another
// page asks first, because it would throw the number away.
import { useCallback, useEffect, useState } from "react";
import { useBlocker } from "@tanstack/react-router";
import { focusById } from "./sheetFields";
import { useUnsavedAmounts } from "./UnsavedAmounts";

type LeaveGuard = {
  // The amount to ask about, or null while there is nothing to ask.
  unsavedLabel: string | null;
  stay(): void;
  leave(): void;
};

export function useLeaveGuard(): LeaveGuard {
  const { flush, hasUnsaved } = useUnsavedAmounts();
  const [refused, setRefused] = useState<{ id: string; label: string } | null>(null);

  // One function for the life of the page: the router signs the guard in
  // again each time this changes.
  const shouldBlockFn = useCallback(async () => {
    const flushed = await flush();
    setRefused(flushed.ok ? null : flushed);
    return !flushed.ok;
  }, [flush]);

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
  const refusedId = refused?.id;
  useEffect(() => {
    if (!isBlocked || refusedId === undefined) return;
    return () => {
      focusById(refusedId);
    };
  }, [isBlocked, refusedId]);

  return {
    unsavedLabel: isBlocked && !isMonthChange && refused ? refused.label : null,
    stay: () => blocker.reset?.(),
    leave: () => blocker.proceed?.(),
  };
}
