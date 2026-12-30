// Asks before an edit in a dialog is thrown away, however the person leaves:
// a button in the dialog, the ✕, a press outside, Escape, a link, or the
// browser's Back. With nothing changed, every one of them just goes ahead.
//
// While the question shows, leaving again means "keep editing": nothing typed
// is lost by accident.
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type BlockerFn, useRouter } from "@tanstack/react-router";

export function useAskBeforeLeaving({
  isUnsaved,
  dialogContentRef,
  onClose,
}: {
  isUnsaved: boolean;
  // Anything inside the dialog.
  dialogContentRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const router = useRouter();
  // What the person was about to do, or null while nothing is asked.
  const [pending, setPending] = useState<{ leave: () => void } | null>(null);
  const cameFrom = useRef<Element | null>(null);
  const isAsking = pending !== null;

  function ask(leave: () => void) {
    if (!isAsking) cameFrom.current = document.activeElement;
    setPending({ leave });
  }

  function keepEditing() {
    setPending(null);
  }

  function attempt(leave: () => void) {
    if (isUnsaved) ask(leave);
    else leave();
  }

  function close() {
    if (isAsking) keepEditing();
    else attempt(onClose);
  }

  // The listeners below outlive a render, and need what is true now.
  const latest = useRef({ isUnsaved, isAsking, ask, close, onClose });
  useLayoutEffect(() => {
    latest.current = { isUnsaved, isAsking, ask, close, onClose };
  });

  // Back to the field or button the question took the keyboard from. In an
  // effect, because until this is drawn the editor is still hidden.
  const wasAsking = useRef(false);
  useEffect(() => {
    if (wasAsking.current && !isAsking && cameFrom.current instanceof HTMLElement) cameFrom.current.focus();
    wasAsking.current = isAsking;
  }, [isAsking]);

  useEffect(() => {
    const blockerFn: BlockerFn = ({ currentLocation, nextLocation }) => {
      // Back and then Forward to where it started. Don't stop it: putting the
      // address back by no distance reloads the page.
      const isGoingNowhere = currentLocation.href === nextLocation.href;
      if (!latest.current.isUnsaved || isGoingNowhere) return false;
      // This move is over. "Leave" starts a new one to the same place, so
      // nothing is half done while the question waits.
      latest.current.ask(() => void router.navigate({ href: nextLocation.href, ignoreBlocker: true }));
      return true;
    };
    return router.history.block({ blockerFn, enableBeforeUnload: () => latest.current.isUnsaved });
  }, [router]);

  useEffect(() => {
    // Refusing the key is what keeps the dialog open. The dialog's own cancel
    // event is not enough: Chrome lets a page refuse it once, and a second
    // Escape with no other press between closes the dialog whatever we say.
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      if (!latest.current.isUnsaved) return;
      event.preventDefault();
      latest.current.close();
    }
    // Android's Back sends no key, so a second one can still close the dialog.
    // Follow it, or the page would believe a hidden dialog is open.
    function handleClosedByBrowser(event: Event) {
      if (event.target instanceof HTMLDialogElement && !event.target.open) latest.current.onClose();
    }
    const dialog = dialogContentRef.current?.closest("dialog");
    document.addEventListener("keydown", handleEscape);
    dialog?.addEventListener("close", handleClosedByBrowser);
    return () => {
      document.removeEventListener("keydown", handleEscape);
      dialog?.removeEventListener("close", handleClosedByBrowser);
    };
  }, [dialogContentRef]);

  return {
    isAsking,
    attempt,
    close,
    keepEditing,
    leave: () => {
      setPending(null);
      cameFrom.current = null;
      pending?.leave();
    },
  };
}
