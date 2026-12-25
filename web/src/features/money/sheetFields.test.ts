import { afterEach, describe, expect, it, vi } from "vitest";
import { focusById } from "./sheetFields";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

// jsdom has no layout, so where the field is, is made up here. That Safari
// needs this at all can only be seen in WebKit.
function fieldAt(top: number) {
  const field = document.createElement("input");
  field.id = "cap";
  field.value = "abc";
  document.body.append(field);
  vi.spyOn(field, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 100, 44));
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = scrolled;
  return { field, scrolled };
}

describe("focusById", () => {
  it.each([
    ["below", window.innerHeight + 900],
    ["above", -900],
  ])("brings a field %s the window into view, with its text selected", (_, top) => {
    const { field, scrolled } = fieldAt(top);
    expect(focusById("cap")).toBe(true);
    expect(field).toHaveFocus();
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 3]);
    expect(scrolled).toHaveBeenCalledWith({ block: "center" });
  });

  it("moves nothing when the field can be seen already", () => {
    const { field, scrolled } = fieldAt(200);
    focusById("cap");
    expect(field).toHaveFocus();
    expect(scrolled).not.toHaveBeenCalled();
  });
});
