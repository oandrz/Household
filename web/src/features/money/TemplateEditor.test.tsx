// Editing one of the household's own templates, from the Templates dialog.
// Every request is stubbed, so each test says exactly what was sent.
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { holdReplies } from "../../test/fetchStub";
import {
  capField,
  DINING,
  GROCERIES,
  GYM,
  NORMAL_MONTH,
  ok,
  openEditor,
  PETS,
  pickCategory,
  presets,
  PRESETS_URL,
  PUT_NORMAL,
  recording,
  refusal,
  renderTemplates,
  roster,
  ROSTER_URL,
  save,
  TRANSPORT,
  type,
} from "./templateEditorFixtures";

afterEach(() => {
  vi.unstubAllGlobals();
});

const UPCOMING_NONE = { "GET /api/v1/budgets/upcoming": ok({ months: [] }) };
const income = () => screen.getByLabelText<HTMLInputElement>("Expected income");
const capNames = () => screen.getAllByLabelText(/^Cap for /).map((field) => field.getAttribute("aria-label"));
const editButton = () => screen.getByRole("button", { name: "Edit" });

describe("TemplateEditor", () => {
  it("shows what the template holds, archived categories included, and sends nothing", async () => {
    const { writes } = renderTemplates();
    await openEditor();

    expect(screen.getByRole("heading", { name: 'Edit "Normal month"' })).toHaveFocus();
    expect(income().value).toBe("9500.00");
    expect(capNames()).toEqual(["Cap for Groceries", "Cap for Transport", "Cap for Pet food"]);
    expect(["Groceries", "Transport", "Pet food"].map((name) => capField(name).value)).toEqual(["900.00", "0.00", "50.00"]);
    expect(screen.getByText("Pet food (archived)")).toBeInTheDocument();
    expect(screen.getByText("Total S$900.00")).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it("saves the whole template, keeping the archived cap it was not asked to remove", async () => {
    const put = recording(ok({ preset: NORMAL_MONTH }));
    const { writes } = renderTemplates({ [PUT_NORMAL]: put.route });
    await openEditor();
    type(capField("Groceries"), "1,000");
    expect(screen.getByText("Total S$1,000.00")).toBeInTheDocument();
    fireEvent.click(save());

    expect(await screen.findByRole("status")).toHaveTextContent("'Normal month' is saved.");
    expect(put.sent).toEqual([
      {
        name: "Normal month",
        expectedIncomeMinor: 950000,
        lines: [
          { categoryId: GROCERIES.id, capMinor: 100000 },
          { categoryId: TRANSPORT.id, capMinor: 0 },
          { categoryId: PETS.id, capMinor: 5000 },
        ],
      },
    ]);
    expect(writes()).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Your templates" })).toHaveFocus();
  });

  it("sends no income when the field is cleared", async () => {
    const put = recording(ok({ preset: NORMAL_MONTH }));
    renderTemplates({ [PUT_NORMAL]: put.route });
    await openEditor();
    type(income(), "");
    fireEvent.click(save());
    await screen.findByRole("status");
    expect(put.sent).toEqual([expect.objectContaining({ expectedIncomeMinor: null })]);
  });

  it("asks for a cap that was left blank, and goes to it", async () => {
    const { writes } = renderTemplates();
    await openEditor();
    type(capField("Transport"), "");
    fireEvent.click(save());

    expect(screen.getByRole("alert")).toHaveTextContent('Enter a cap for "Transport", or remove it.');
    expect(capField("Transport")).toHaveFocus();
    expect(capField("Transport")).toHaveAccessibleDescription('Enter a cap for "Transport", or remove it.');
    expect(writes()).toEqual([]);

    type(capField("Transport"), "5");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says what is wrong with an income", async () => {
    const { writes } = renderTemplates();
    await openEditor();
    type(income(), "-5");
    fireEvent.click(save());
    expect(screen.getByRole("alert")).toHaveTextContent("Expected income can't be negative.");
    expect(income()).toHaveFocus();
    expect(writes()).toEqual([]);
  });

  // The Budget page's caps move on with Enter. A half-typed template must not
  // be saved by someone used to that.
  it("moves to the next field on Enter and does not save", async () => {
    const { writes } = renderTemplates();
    await openEditor();
    act(() => income().focus());
    for (const next of ["Groceries", "Transport", "Pet food"]) {
      fireEvent.keyDown(document.activeElement!, { key: "Enter" });
      expect(capField(next)).toHaveFocus();
    }
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    expect(screen.getByLabelText("Add a category")).toHaveFocus();
    expect(writes()).toEqual([]);
  });

  it("adds a picked category at the end, and goes to the cap of one already there", async () => {
    renderTemplates();
    await openEditor();
    pickCategory("Dining out");
    await waitFor(() => expect(capField("Dining out")).toHaveFocus());
    expect(capNames().at(-1)).toBe("Cap for Dining out");
    expect(capField("Dining out").value).toBe("");

    pickCategory("Groceries");
    await waitFor(() => expect(capField("Groceries")).toHaveFocus());
    expect(capNames()).toHaveLength(4);
  });

  it("creates a category, and cannot be saved until it is there", async () => {
    renderTemplates({
      // Read by the dialog, again by the category field, and once more after
      // the category is created.
      [`GET ${ROSTER_URL}`]: [
        roster(GROCERIES, TRANSPORT, PETS),
        roster(GROCERIES, TRANSPORT, PETS),
        roster(GROCERIES, TRANSPORT, PETS, GYM),
      ],
      "POST /api/v1/categories": { status: 201, body: { category: GYM } },
    });
    await openEditor();
    const release = holdReplies((method) => method === "POST");
    pickCategory("Gym", '+ Create "Gym"');
    await waitFor(() => expect(save()).toBeDisabled());
    await act(async () => release());

    await waitFor(() => expect(capField("Gym")).toHaveFocus());
    expect(save()).toBeEnabled();
  });

  it("removes caps, moving on to the next one, and needs one to save", async () => {
    renderTemplates();
    await openEditor();
    const remove = (name: string) => screen.getByRole("button", { name: `Remove ${name}` });
    const press = (button: HTMLElement) => {
      act(() => button.focus());
      fireEvent.click(button);
    };

    press(remove("Groceries"));
    expect(remove("Transport")).toHaveFocus();
    press(remove("Pet food"));
    expect(remove("Transport")).toHaveFocus();
    press(remove("Transport"));
    expect(screen.getByLabelText("Add a category")).toHaveFocus();

    expect(save()).toBeDisabled();
    expect(save()).toHaveAccessibleDescription("A template needs at least one cap.");
  });

  it("sends nothing when nothing changed", async () => {
    const { writes } = renderTemplates();
    await openEditor();
    type(capField("Groceries"), "900");
    fireEvent.click(save());
    await waitFor(() => expect(editButton()).toHaveFocus());
    expect(writes()).toEqual([]);
  });

  it.each(["Cancel", "Back to templates"])("drops the changes on %s and goes back to Edit", async (button) => {
    const { writes } = renderTemplates();
    await openEditor();
    type(capField("Groceries"), "1");
    fireEvent.click(screen.getByRole("button", { name: button }));
    expect(editButton()).toHaveFocus();
    expect(writes()).toEqual([]);

    await openEditor();
    expect(capField("Groceries").value).toBe("900.00");
  });

  it("keeps what was typed when the save is refused, and says why", async () => {
    renderTemplates({ [PUT_NORMAL]: refusal(422, "AMOUNT_TOO_LARGE", "That amount is too large.") });
    await openEditor();
    type(capField("Groceries"), "1000");
    fireEvent.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent("That amount is too large.");
    expect(capField("Groceries").value).toBe("1000");
    expect(save()).toBeEnabled();
  });

  it("goes back to the list when the template was deleted elsewhere", async () => {
    renderTemplates({
      [`GET ${PRESETS_URL}`]: [presets(NORMAL_MONTH), presets(NORMAL_MONTH), presets()],
      [PUT_NORMAL]: refusal(404, "NOT_FOUND", "That could not be found."),
    });
    await openEditor();
    type(capField("Groceries"), "1000");
    fireEvent.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent("'Normal month' was already deleted.");
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("saves once when Save is pressed twice", async () => {
    const { writes } = renderTemplates();
    await openEditor();
    type(capField("Groceries"), "1000");
    act(() => {
      save().click();
      save().click();
    });
    await screen.findByRole("status");
    expect(writes()).toEqual([PUT_NORMAL]);
  });

  it("keeps a new name given to the template on another device meanwhile", async () => {
    const put = recording(ok({ preset: NORMAL_MONTH }));
    const { requests } = renderTemplates({
      [`GET ${PRESETS_URL}`]: [presets(NORMAL_MONTH), presets({ ...NORMAL_MONTH, name: "Usual month" })],
      [PUT_NORMAL]: put.route,
    });
    await openEditor();
    type(capField("Groceries"), "1000");
    await waitFor(() => expect(requests().filter((request) => request === `GET ${PRESETS_URL}`)).toHaveLength(2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    fireEvent.click(save());
    await screen.findByRole("status");
    expect(put.sent).toEqual([expect.objectContaining({ name: "Usual month" })]);
  });

  it("keeps what was typed when the category list is read again", async () => {
    const { queryClient } = renderTemplates();
    await openEditor();
    type(capField("Groceries"), "1000");
    await act(() => queryClient.invalidateQueries({ queryKey: ["categories"] }));
    expect(capField("Groceries").value).toBe("1000");
  });

  it("saves a template that gained a category", async () => {
    const put = recording(ok({ preset: NORMAL_MONTH }));
    renderTemplates({ [PUT_NORMAL]: put.route, ...UPCOMING_NONE });
    await openEditor();
    pickCategory("Dining out");
    type(capField("Dining out"), "80");
    fireEvent.click(save());
    expect(await screen.findByRole("status")).toHaveTextContent("'Normal month' is saved.");
    expect(put.sent).toEqual([
      expect.objectContaining({
        lines: [...NORMAL_MONTH.lines, { categoryId: DINING.id, capMinor: 8000 }],
      }),
    ]);
  });
});
