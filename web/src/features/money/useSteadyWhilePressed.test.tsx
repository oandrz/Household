// What a press does to the page is tested with the pages that use the hook.
// This is only about a press that comes at one exact moment.
import { act, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSteadyWhilePressed } from "./useSteadyWhilePressed";

function Page({ onShow }: { onShow: (show: (figure: string) => void) => void }) {
  const [figure, setFigure] = useState("old figure");
  onShow(setFigure);
  return <p>{useSteadyWhilePressed(figure)}</p>;
}

describe("useSteadyWhilePressed", () => {
  afterEach(() => vi.unstubAllGlobals());

  // The observer hears of the new figure as soon as it is on the page. React
  // may not have run its ordinary effects by then. act() would run them first,
  // so this one change is made without it.
  it("holds the figure on the page when the press comes right after it changed", async () => {
    let show!: (figure: string) => void;
    render(<Page onShow={(set) => (show = set)} />);
    const pressed = new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        document.dispatchEvent(new MouseEvent("mousedown"));
        resolve();
      });
      observer.observe(document.body, { subtree: true, characterData: true });
    });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
    show("new figure");
    await pressed;
    vi.unstubAllGlobals();
    // What the press set off is drawn now.
    await act(async () => {});
    expect(screen.getByText("new figure")).toBeInTheDocument();
  });
});
