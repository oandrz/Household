// Arriving at a Settings section from a link (#change-password,
// #your-sign-in): the browser's own jump to the anchor happens before the
// sections above it have loaded, and their late layout pushes it back out of
// view. So keep the element where the reader expects it until the page stops
// growing, a few seconds at most, or until the person scrolls themselves.

// How long after arriving we keep re-placing the element while the sections
// above it finish loading.
const SETTLE_MS = 3000;

// keepInViewUntilSettled places element now and again on every layout change
// until the page settles. It returns the function that stops early, for an
// effect's cleanup.
export function keepInViewUntilSettled(element: Element, block: ScrollLogicalPosition): () => void {
  const place = () => element.scrollIntoView({ block });
  place();
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
  observer?.observe(document.body);
  const stop = () => {
    observer?.disconnect();
    window.clearTimeout(timer);
    window.removeEventListener("wheel", stop);
    window.removeEventListener("touchmove", stop);
    window.removeEventListener("keydown", stop);
  };
  const timer = window.setTimeout(stop, SETTLE_MS);
  window.addEventListener("wheel", stop);
  window.addEventListener("touchmove", stop);
  window.addEventListener("keydown", stop);
  return stop;
}
