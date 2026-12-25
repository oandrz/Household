import { act, fireEvent, render, screen } from "@testing-library/react";
import { type ComponentProps, StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { AmountField } from "./AmountField";
import { UnsavedAmountsProvider, useUnsavedAmounts } from "./UnsavedAmounts";

type FieldProps = ComponentProps<typeof AmountField>;

const PROPS: FieldProps = {
  id: "cap-groceries",
  label: "Groceries",
  valueMinor: 80000,
  currency: "SGD",
  messageFor: (problem) => `Problem: ${problem}`,
  onSave: async () => {},
};

let unsaved: ReturnType<typeof useUnsavedAmounts>;

// Hands the register to the test, the way a page uses it to guard leaving.
function Page({ fields }: { fields: FieldProps[] }) {
  unsaved = useUnsavedAmounts();
  return fields.map((props) => <AmountField key={props.id} {...props} />);
}

function page(...fields: Partial<FieldProps>[]) {
  // StrictMode, as in the real app: it registers every field twice.
  return (
    <StrictMode>
      <UnsavedAmountsProvider>
        <Page fields={fields.map((field) => ({ ...PROPS, ...field }))} />
      </UnsavedAmountsProvider>
    </StrictMode>
  );
}

const field = (label = "Groceries") => screen.getByLabelText<HTMLInputElement>(label);

function type(text: string, label?: string) {
  act(() => field(label).focus());
  fireEvent.change(field(label), { target: { value: text } });
}

const press = (key: string, options = {}) => fireEvent.keyDown(field(), { key, ...options });
const leave = () => act(async () => field().blur());

// An onSave whose answers the test gives, in whatever order it likes.
function saveOnDemand() {
  const answers: { accept: () => void; refuse: (reason: unknown) => void }[] = [];
  const onSave = vi.fn<FieldProps["onSave"]>(
    () =>
      new Promise<void>((resolve, reject) => {
        answers.push({ accept: resolve, refuse: reject });
      }),
  );
  return {
    onSave,
    accept: (index: number) => act(async () => answers[index].accept()),
    refuse: (index: number, reason: unknown) => act(async () => answers[index].refuse(reason)),
  };
}

const acceptingSave = () => vi.fn<FieldProps["onSave"]>(async () => {});

const REFUSAL = new ApiError(422, "INVALID", "The server said no.");

describe("AmountField saving", () => {
  it("saves once on Enter and moves on; the blur that follows sends nothing more", async () => {
    const { onSave, accept } = saveOnDemand();
    // Moving to the next field takes focus away in the middle of the key press.
    const onEnter = vi.fn(() => field().blur());
    render(page({ onSave, onEnter }));

    type("900");
    press("Enter");
    await accept(0);

    expect(onSave.mock.calls).toEqual([[90000]]);
    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(field()).toHaveValue("900.00");
  });

  it("saves when the field is left", async () => {
    const onSave = acceptingSave();
    render(page({ onSave }));
    type("1,200.50");
    await leave();
    expect(onSave.mock.calls).toEqual([[120050]]);
  });

  it("sends nothing while typing", () => {
    const onSave = acceptingSave();
    render(page({ onSave }));
    type("9");
    type("90");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("sends nothing when the amount did not change, however it was typed", async () => {
    const onSave = acceptingSave();
    render(page({ onSave }));
    type("800");
    await leave();
    expect(onSave).not.toHaveBeenCalled();
    expect(field()).toHaveValue("800.00");
  });

  it("saves blank as no amount, and 0 as 0", async () => {
    const onSave = acceptingSave();
    render(page({ onSave }));
    type("  ");
    await leave();
    type("0");
    await leave();
    expect(onSave.mock.calls).toEqual([[null], [0]]);
    expect(field()).toHaveValue("0.00");
  });

  it("puts the old number back on Escape and sends nothing", async () => {
    const onSave = acceptingSave();
    render(page({ onSave }));
    type("900");
    press("Escape");
    expect(field()).toHaveValue("800.00");
    await leave();
    expect(onSave).not.toHaveBeenCalled();
  });

  // Enter moves to the next field, so a held key would run down the whole list.
  it("ignores the repeats of a held Enter", () => {
    const onSave = acceptingSave();
    const onEnter = vi.fn();
    render(page({ onSave, onEnter }));
    type("900");
    press("Enter", { repeat: true });
    expect(onSave).not.toHaveBeenCalled();
    expect(onEnter).not.toHaveBeenCalled();
  });
});

describe("AmountField refusing", () => {
  it("does not send a bad number, marks the field and says why", async () => {
    const onSave = acceptingSave();
    const onEnter = vi.fn();
    render(page({ onSave, onEnter }));
    type("abc");
    press("Enter");
    await leave();

    expect(onSave).not.toHaveBeenCalled();
    expect(onEnter).not.toHaveBeenCalled();
    expect(field()).toHaveValue("abc");
    expect(field()).toHaveAttribute("aria-invalid", "true");
    expect(field()).toHaveAccessibleDescription("Problem: notANumber");
  });

  it("drops the message once the text changes", () => {
    render(page({}));
    type("-5");
    press("Enter");
    expect(field()).toHaveAccessibleDescription("Problem: negative");
    type("5");
    expect(field()).not.toHaveAttribute("aria-invalid", "true");
    expect(field()).not.toHaveAccessibleDescription();
  });

  it("keeps the text when the save is refused, and sends it again on Enter", async () => {
    const { onSave, accept, refuse } = saveOnDemand();
    render(page({ onSave }));
    type("900");
    press("Enter");
    await refuse(0, REFUSAL);
    expect(field()).toHaveValue("900");
    expect(field()).toHaveAttribute("aria-invalid", "true");
    expect(field()).toHaveAccessibleDescription("The server said no.");

    press("Enter");
    await accept(1);
    expect(onSave.mock.calls).toEqual([[90000], [90000]]);
    expect(field()).toHaveValue("900.00");
    expect(field()).not.toHaveAccessibleDescription();
  });

  it("says something when the save fails without a reason", async () => {
    const { onSave, refuse } = saveOnDemand();
    render(page({ onSave }));
    type("900");
    press("Enter");
    await refuse(0, new TypeError("Failed to fetch"));
    expect(field()).toHaveAccessibleDescription("Something went wrong. Please try again.");
  });

  // Escape drops what is being typed, not a number already sent: if that one
  // is then refused, the person must still hear about it.
  it("goes back to the number being saved on Escape, and says so if that one is refused", async () => {
    const { onSave, refuse } = saveOnDemand();
    render(page({ onSave }));
    type("900");
    press("Enter");
    type("950");
    press("Escape");
    expect(field()).toHaveValue("900");
    await refuse(0, REFUSAL);
    expect(field()).toHaveValue("900");
    expect(field()).toHaveAccessibleDescription("The server said no.");
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("tells of a number refused under newer typing once that typing is dropped", async () => {
    const { onSave, refuse } = saveOnDemand();
    render(page({ onSave }));
    type("900");
    press("Enter");
    type("95");
    await refuse(0, REFUSAL);
    // Not while typing: the refusal is not about "95".
    expect(field()).toHaveValue("95");
    expect(field()).not.toHaveAccessibleDescription();

    press("Escape");
    expect(field()).toHaveValue("900");
    expect(field()).toHaveAccessibleDescription("The server said no.");

    press("Escape");
    expect(field()).toHaveValue("800.00");
    expect(field()).not.toHaveAccessibleDescription();
  });

  it("does not bring back a refused number once a later one has been saved", async () => {
    const { onSave, accept, refuse } = saveOnDemand();
    render(page({ onSave }));
    type("900");
    press("Enter");
    type("950");
    await refuse(0, REFUSAL);
    press("Enter");
    await accept(1);
    type("1");
    press("Escape");
    expect(field()).toHaveValue("950.00");
  });
});

describe("AmountField while a save is pending", () => {
  it("keeps newer typing when the first answer arrives, and sends both in order", async () => {
    const { onSave, accept } = saveOnDemand();
    const { rerender } = render(page({ onSave }));
    type("900");
    press("Enter");
    type("950");
    await accept(0);
    rerender(page({ onSave, valueMinor: 90000 }));
    expect(field()).toHaveValue("950");

    press("Enter");
    await accept(1);
    expect(onSave.mock.calls).toEqual([[90000], [95000]]);
    expect(field()).toHaveValue("950.00");
  });

  // "900.0" is still 900, but it is on its way to "900.05". Tidying it to
  // "900.00" under the cursor would turn the next key into "900.005".
  it("leaves text alone that was edited after sending, even when it is the same amount", async () => {
    const { onSave, accept } = saveOnDemand();
    render(page({ onSave }));
    type("900");
    press("Enter");
    type("900.0");
    await accept(0);
    expect(field()).toHaveValue("900.0");

    type("900.05");
    press("Enter");
    await accept(1);
    expect(onSave.mock.calls).toEqual([[90000], [90005]]);
    expect(field()).toHaveValue("900.05");
  });

  // Left, so nobody is typing any more: text kept here would hide every later
  // value from the server.
  it("tidies such text once the field has been left", async () => {
    const { onSave, accept } = saveOnDemand();
    const { rerender } = render(page({ onSave }));
    type("900");
    press("Enter");
    type("900.0");
    await leave();
    await accept(0);
    expect(field()).toHaveValue("900.00");
    rerender(page({ onSave, valueMinor: 70000 }));
    expect(field()).toHaveValue("700.00");
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("ignores the first answer once a second save has been sent", async () => {
    const { onSave, accept, refuse } = saveOnDemand();
    render(page({ onSave }));
    type("900");
    press("Enter");
    type("950");
    press("Enter");
    await refuse(0, REFUSAL);
    expect(field()).toHaveValue("950");
    expect(field()).not.toHaveAccessibleDescription();
    // The second save is still out, so leaving the field must not repeat it.
    await leave();
    expect(onSave.mock.calls).toEqual([[90000], [95000]]);
    await accept(1);
    expect(field()).toHaveValue("950.00");
  });

  // Unchanged is measured from what was last sent, not from the number the
  // page still holds: 800 is a change once 900 is on its way.
  it("sends the old number again when it is typed back over a pending save", async () => {
    const { onSave, accept } = saveOnDemand();
    render(page({ onSave }));
    type("900");
    press("Enter");
    type("800");
    press("Enter");
    await accept(0);
    await accept(1);
    expect(onSave.mock.calls).toEqual([[90000], [80000]]);
    expect(field()).toHaveValue("800.00");
  });
});

describe("AmountField and new values from the server", () => {
  it("shows a new value in an idle field, focused or not", () => {
    const { rerender } = render(page({}));
    act(() => field().focus());
    rerender(page({ valueMinor: 70000 }));
    expect(field()).toHaveValue("700.00");
    rerender(page({ valueMinor: null, placeholder: "Set cap" }));
    expect(field()).toHaveValue("");
    expect(field()).toHaveAttribute("placeholder", "Set cap");
  });

  it("never shows a new value over unsaved text", () => {
    const { rerender } = render(page({}));
    type("950");
    rerender(page({ valueMinor: 70000 }));
    expect(field()).toHaveValue("950");
  });

  // The page's own copy of the value can arrive a moment after the save ends.
  it("does not flash the old number between the answer and the new value", async () => {
    const { onSave, accept } = saveOnDemand();
    const { rerender } = render(page({ onSave }));
    type("900");
    press("Enter");
    await accept(0);
    expect(field()).toHaveValue("900.00");
    rerender(page({ onSave, valueMinor: 90000 }));
    rerender(page({ onSave, valueMinor: 80000 }));
    expect(field()).toHaveValue("800.00");
  });
});

// Using one, by mouse and by keyboard, is in BudgetSuggestedCaps.test.tsx.
describe("AmountField suggestion", () => {
  const SENTENCE = "You usually spend about S$75.00.";
  const offered = (isAlwaysShown: boolean) => ({ suggestion: { minor: 7500, sentence: SENTENCE, isAlwaysShown } });
  const isShown = () => screen.queryByText(SENTENCE) !== null;

  it("shows only while the field is being edited", () => {
    render(page(offered(false)));
    expect(isShown()).toBe(false);
    act(() => field().focus());
    expect(field()).toHaveAccessibleDescription(SENTENCE);
    act(() => field().blur());
    expect(isShown()).toBe(false);
  });

  // What is usually spent is worked out again after any change to the ledger,
  // and there may then be nothing to offer. The browser says nothing when the
  // button a person is on goes away, so the text would be left behind unsaved.
  it("takes the person back to the field when it goes away under them", async () => {
    const onSave = acceptingSave();
    const { rerender } = render(page({ onSave, ...offered(true) }));
    type("950");
    act(() => screen.getByRole("button", { name: "Use it" }).focus());
    rerender(page({ onSave, suggestion: null }));
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue("950");
    expect(onSave).not.toHaveBeenCalled();
    await leave();
    expect(onSave).toHaveBeenCalledExactlyOnceWith(95000);
  });

  it("moves nobody to the field when it goes away while they are elsewhere", () => {
    const { rerender } = render(page(offered(true)));
    rerender(page({ suggestion: null }));
    expect(field()).not.toHaveFocus();
  });

  it("always shows when told to", () => {
    render(page(offered(true)));
    expect(isShown()).toBe(true);
  });

  // The rows below would move from under the pointer, and the press would miss.
  it.each(["mouseUp", "dragEnd", "contextMenu", "keyDown"] as const)(
    "stays, and so does what is said below the field, until a press ends with %s",
    async (end) => {
      render(page(offered(false)));
      type("abc");
      fireEvent.mouseDown(document.body);
      await leave();
      expect(isShown()).toBe(true);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();

      await act(async () => {
        fireEvent[end](document.body);
        // Still there for the click, which comes straight after.
        expect(isShown()).toBe(true);
        await new Promise((resolve) => setTimeout(resolve));
      });
      expect(isShown()).toBe(false);
      expect(screen.getByRole("alert")).toHaveTextContent("Problem: notANumber");
    },
  );
});

it("places its message as a cell of the grid it sits in, when told where", () => {
  render(page({ noteClassName: "col-span-full" }));
  type("abc");
  press("Enter");
  expect(screen.getByRole("alert")).toHaveClass("col-span-full");
  expect(screen.getByRole("alert").parentElement).toHaveClass("contents");
});

describe("the register of unsaved amounts", () => {
  const DINING = { id: "cap-dining", label: "Dining out" };

  // Starts a flush without waiting for it: some tests type or answer first.
  function startFlush() {
    let flushed!: ReturnType<typeof unsaved.flush>;
    act(() => {
      flushed = unsaved.flush();
    });
    return flushed;
  }

  it("counts text that differs from the saved amount, and a save still being answered", async () => {
    const { onSave, accept } = saveOnDemand();
    render(page({ onSave }));
    expect(unsaved.hasUnsaved()).toBe(false);
    type("800");
    expect(unsaved.hasUnsaved()).toBe(false);
    type("900");
    expect(unsaved.hasUnsaved()).toBe(true);
    press("Enter");
    expect(unsaved.hasUnsaved()).toBe(true);
    await accept(0);
    expect(unsaved.hasUnsaved()).toBe(false);
  });

  it("flush saves every unsaved field, and names the first that refuses", async () => {
    const saveGroceries = acceptingSave();
    const saveDining = acceptingSave();
    render(page({ onSave: saveGroceries }, { ...DINING, onSave: saveDining }));
    type("abc", "Dining out");
    type("900");

    await act(async () => expect(await unsaved.flush()).toEqual({ ok: false, id: "cap-dining", label: "Dining out" }));
    expect(saveGroceries).toHaveBeenCalledWith(90000);

    type("50", "Dining out");
    await act(async () => expect(await unsaved.flush()).toEqual({ ok: true }));
    expect(saveDining).toHaveBeenCalledWith(5000);
  });

  it("flush waits for a save already sent, and reports its refusal", async () => {
    const { onSave, refuse } = saveOnDemand();
    render(page({ onSave }));
    type("900");
    press("Enter");
    const flushed = startFlush();
    await refuse(0, REFUSAL);
    expect(await flushed).toEqual({ ok: false, id: "cap-groceries", label: "Groceries" });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  // Typing the original number back is the hard case: it matches the value the
  // page last rendered, but not what has just been saved.
  it("flush also saves what is typed while it is waiting", async () => {
    const { onSave, accept } = saveOnDemand();
    render(page({ onSave }));
    type("900");
    const flushed = startFlush();
    type("800");
    await accept(0);
    await accept(1);
    expect(await flushed).toEqual({ ok: true });
    expect(onSave.mock.calls).toEqual([[90000], [80000]]);
  });

  // Vitest fails the run on an unhandled rejection, which is what a refusal
  // with nobody left to hear it would be.
  it.each(["accept", "refuse"] as const)("forgets a field that goes while its save is pending (%s)", async (answer) => {
    const logged = vi.spyOn(console, "error");
    const { onSave, accept, refuse } = saveOnDemand();
    const { rerender } = render(page({ onSave }, DINING));
    type("900");
    press("Enter");
    expect(unsaved.hasUnsaved()).toBe(true);

    rerender(page(DINING));
    expect(unsaved.hasUnsaved()).toBe(false);
    await (answer === "accept" ? accept(0) : refuse(0, REFUSAL));

    expect(unsaved.hasUnsaved()).toBe(false);
    expect(await unsaved.flush()).toEqual({ ok: true });
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it("forgets a field that has gone", () => {
    const { rerender } = render(page({}, DINING));
    type("abc", "Dining out");
    expect(unsaved.hasUnsaved()).toBe(true);
    rerender(page({}));
    expect(unsaved.hasUnsaved()).toBe(false);
  });
});
