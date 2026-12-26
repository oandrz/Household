// Holds back every move away from the month on screen, to another month or to
// another page, until the amounts typed on it are saved.
//
// Good numbers are saved and the move goes on. When one cannot be saved, a
// move to another month just stops, and the field says why. A move to another
// page asks first, because it would throw the number away. By then that move
// has already been stopped: "Leave" starts a new one to the same place, so
// nothing is half done while the question waits for its answer.
//
// A move that follows the end of a session must pass `ignoreBlocker`. The
// question belongs to this page, which is gone by then, so the move would be
// stopped with nobody to ask.
import { useCallback, useEffect, useRef, useState } from "react";
import { type BlockerFn, useRouter } from "@tanstack/react-router";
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

type Stopped = {
  id: string;
  label: string;
  // Where the person was when they pressed.
  from: Place;
  // The page to ask about leaving for, or null when there is nothing to ask.
  leavingFor: string | null;
};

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

function nextLanding(): Promise<void> {
  return new Promise((resolve) => window.addEventListener("popstate", () => resolve(), { once: true }));
}

export function useLeaveGuard(): LeaveGuard {
  const { flush, hasUnsaved } = useUnsavedAmounts();
  const router = useRouter();
  const [stopped, setStopped] = useState<Stopped | null>(null);
  const presses = useRef({
    count: 0,
    // Which of them was the last Back or Forward.
    newestBrowserMove: 0,
    // Back or Forward has moved the browser, and has not been answered yet.
    isBrowserAhead: false,
  });
  const isMounted = useRef(true);

  // Set again in the set-up: StrictMode runs the clean-up once, in development,
  // while the page is still there.
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  // Answers whether to stop the move. The newest press decides, and one that
  // has been overtaken never moves the page.
  //
  // Back and Forward have already moved the browser when they ask. Told to
  // stop, the router puts the address back by the distance from the month on
  // screen. Links and month buttons have moved nothing yet.
  const shouldStop = useCallback(
    async ({ action, currentLocation, nextLocation }: Parameters<BlockerFn>[0]): Promise<boolean> => {
      const isBrowserMove = action !== "PUSH" && action !== "REPLACE";
      const press = ++presses.current.count;
      // It may be about somewhere the person is no longer going.
      setStopped(null);

      // Back, and then Forward to where it started. Don't stop it: putting the
      // address back by no distance reloads the page.
      const isSamePage = nextLocation.pathname === currentLocation.pathname;
      const isGoingNowhere = isSamePage && nextLocation.search === currentLocation.search;
      const undone = !isBrowserMove && presses.current.isBrowserAhead ? nextLanding() : null;
      if (isBrowserMove) {
        presses.current.newestBrowserMove = press;
        presses.current.isBrowserAhead = !isGoingNowhere;
      }
      if (isGoingNowhere) return false;

      const from = placeNow();
      const flushed = await flush();
      // A new page goes on top of whichever entry the browser is on, so it has
      // to wait until the Back it overtook has been undone.
      if (flushed.ok) await undone;

      // Never answered once this page has gone, as when the session ends during
      // the save. The address belongs to the sign-in page by then: a link would
      // open a page over it, and undoing a Back would put this page's back.
      const neverAnswered = () => new Promise<never>(() => {});
      if (!isMounted.current) return neverAnswered();
      if (isBrowserMove) {
        // Nor when a newer Back or Forward is waiting: that one is put back by
        // the whole distance, and both would go too far.
        if (press !== presses.current.newestBrowserMove) return neverAnswered();
        presses.current.isBrowserAhead = false;
      }
      if (press !== presses.current.count) return true;
      if (flushed.ok) return false;
      setStopped({
        id: flushed.id,
        label: flushed.label,
        from,
        leavingFor: isSamePage ? null : nextLocation.href,
      });
      return true;
    },
    [flush],
  );

  // Not useBlocker, which is the same call with less said about where the move
  // is going: it drops the hash, and "Leave" has to go to the exact place.
  //
  // hasUnsaved is passed on, not called. Typing does not draw the page again,
  // so an answer worked out here would be out of date by the time of a refresh.
  useEffect(
    () => router.history.block({ blockerFn: shouldStop, enableBeforeUnload: hasUnsaved }),
    [router, shouldStop, hasUnsaved],
  );

  // Back to the number that stopped it: it can be far down the list from the
  // button that was pressed. In an effect, so that it runs after a closing
  // dialog has put focus back itself.
  useEffect(() => {
    if (stopped?.leavingFor === null && !isTypingSince(stopped.from)) focusById(stopped.id);
  }, [stopped]);

  return {
    unsavedLabel: stopped?.leavingFor ? stopped.label : null,
    stay: () => setStopped((now) => now && { ...now, leavingFor: null }),
    leave: () => {
      setStopped(null);
      if (stopped?.leavingFor) void router.navigate({ href: stopped.leavingFor, ignoreBlocker: true });
    },
  };
}
