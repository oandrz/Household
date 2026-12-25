// Keeps something on the page as it was while a mouse button is held down.
//
// Pressing a button first takes focus from the field being edited. What shows
// under that field changes, and its amount is saved, which can change the page
// again before the button is let go. The button has then moved from under the
// pointer, and the press does nothing. A tap on a phone goes through the same
// mouse events.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Not every press ends in a mouseup: a drag, a right-click or a press on a
// scrollbar may not. A key press is the last resort. Someone typing is not in
// the middle of a click, and must see what is said about what they type.
const PRESS_ENDS = ["mouseup", "dragend", "contextmenu", "keydown"];

export function useSteadyWhilePressed<Shown>(shown: Shown): Shown {
  const latest = useRef(shown);
  const [held, setHeld] = useState<{ shown: Shown } | null>(null);

  // In a layout effect, so it changes together with the page. A press may come
  // before other effects have run, and would bring back what was there before.
  useLayoutEffect(() => {
    latest.current = shown;
  });

  useEffect(() => {
    const hold = () => setHeld({ shown: latest.current });
    // The click comes straight after the mouseup, so let that go first.
    const letGo = () => setTimeout(() => setHeld(null));
    // In the capture phase, to be ahead of the change of focus and of any
    // handler that stops the event.
    document.addEventListener("mousedown", hold, true);
    PRESS_ENDS.forEach((name) => document.addEventListener(name, letGo, true));
    return () => {
      document.removeEventListener("mousedown", hold, true);
      PRESS_ENDS.forEach((name) => document.removeEventListener(name, letGo, true));
    };
  }, []);

  return held ? held.shown : shown;
}
