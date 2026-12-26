import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Modal } from "../../components/Modal";
import { stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import type { Category } from "./budgetSchemas";
import { CategoryPicker } from "./CategoryPicker";

const ROSTER_ROUTE = "GET /api/v1/categories?includeArchived=true";

const GROCERIES: Category = { id: "cat-groceries", name: "Groceries", kind: "expense", archived: false };
const RENT: Category = { id: "cat-rent", name: "Rent", kind: "expense", archived: false };
const PET_FOOD: Category = { id: "cat-pet", name: "Pet food", kind: "expense", archived: true };
const GIFTS: Category = { id: "cat-gifts", name: "Gifts", kind: "expense", archived: false };
const SALARY: Category = { id: "cat-salary", name: "Salary", kind: "income", archived: false };
const TOYS: Category = { id: "cat-toys", name: "Toys", kind: "expense", archived: false };
const HINT = "Type a new name to add a category.";
const ALL = [GROCERIES, RENT, PET_FOOD, GIFTS, SALARY];

function roster(categories: Category[]): RouteResponse {
  return { status: 200, body: { categories } };
}

afterEach(() => vi.unstubAllGlobals());

// The picker inside a real Modal and form, holding its value the way the
// transaction and bill forms do.
function renderPicker({
  kind = "expense" as "expense" | "income",
  value: initialValue = "",
  mustPick = false,
  isSaving = false,
  routes = {} as Record<string, RouteResponse | RouteResponse[]>,
} = {}) {
  const onChange = vi.fn();
  const onBusyChange = vi.fn();
  const onClose = vi.fn();
  const onSubmit = vi.fn();
  const fetchMock = stubFetchRoutes({ [ROSTER_ROUTE]: roster(ALL), ...routes });

  function Form({ kind }: { kind: "expense" | "income" }) {
    const [value, setValue] = useState(initialValue);
    return (
      <Modal open onClose={onClose} title="A form">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(value);
          }}
        >
          <label htmlFor="picker">Category</label>
          <CategoryPicker
            id="picker"
            kind={kind}
            value={value}
            onChange={(id) => {
              onChange(id);
              setValue(id);
            }}
            noneLabel={mustPick ? undefined : "No category"}
            isSaving={isSaving}
            onBusyChange={onBusyChange}
          />
          <button type="button">Elsewhere</button>
          <button type="submit">Save</button>
        </form>
      </Modal>
    );
  }

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const form = (kind: "expense" | "income") => (
    <QueryClientProvider client={queryClient}>
      <Form kind={kind} />
    </QueryClientProvider>
  );
  const view = render(form(kind));
  return {
    ...view,
    switchTo: (kind: "expense" | "income") => view.rerender(form(kind)),
    queryClient,
    onChange,
    onBusyChange,
    onClose,
    onSubmit,
    fetchMock,
  };
}

function field() {
  return screen.getByRole("combobox", { name: "Category" });
}

function type(text: string) {
  fireEvent.change(field(), { target: { value: text } });
}

// Opens the list and waits for the household's categories to be in it.
async function openList() {
  act(() => field().focus());
  fireEvent.click(field());
  await screen.findByRole("option", { name: "No category" });
}

function optionNames() {
  return screen.queryAllByRole("option").map((option) => option.textContent);
}

// The option a keyboard or screen-reader user is on.
function activeOption() {
  const id = field().getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.textContent : null;
}

function requests(fetchMock: ReturnType<typeof stubFetchRoutes>, method: string) {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === method).map(([url]) => String(url));
}

// Holds every POST until the test answers it, so that it can look at the field
// while a category is being saved. Everything else is still answered at once.
function holdPosts(fetchMock: ReturnType<typeof stubFetchRoutes>) {
  const answers: ((response: Response) => void)[] = [];
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
    init?.method === "POST"
      ? new Promise<Response>((resolve) => answers.push(resolve))
      : fetchMock(url, init),
  );
  return {
    sent: (count: number) => waitFor(() => expect(answers).toHaveLength(count)),
    // Answers one POST, then lets the refresh that follows it finish.
    answer: (index: number, body: unknown) =>
      act(async () => {
        answers[index](new Response(JSON.stringify(body), { status: 201 }));
        await new Promise((resolve) => setTimeout(resolve, 20));
      }),
  };
}

// What a browser does with Escape in a dialog: the key goes to the focused
// field, and unless something there refuses it, the dialog gets a `cancel`.
function pressEscape() {
  const reachedTheBrowser = fireEvent.keyDown(field(), { key: "Escape" });
  if (reachedTheBrowser) sendCancel();
}

// A mouse press as a browser delivers it: pressing moves focus, and the click
// only comes after the release.
function press(button: HTMLElement) {
  fireEvent.mouseDown(button);
  act(() => button.focus());
  fireEvent.mouseUp(button);
  fireEvent.click(button);
}

function notSaved(text: string) {
  return `"${text}" was not saved as a category. Open the list to pick it or create it.`;
}

function sendCancel() {
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
}

describe("CategoryPicker", () => {
  it("is closed until it is used, and shows the chosen category's name", async () => {
    renderPicker({ value: "cat-rent" });

    await waitFor(() => expect(field()).toHaveValue("Rent"));
    expect(field()).toHaveAttribute("aria-expanded", "false");
    expect(field()).not.toHaveAttribute("aria-activedescendant");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("opens on every live category of its kind, with no category first", async () => {
    renderPicker();
    await openList();

    expect(optionNames()).toEqual(["No category", "Groceries", "Rent", "Gifts"]);
    expect(field()).toHaveAttribute("aria-expanded", "true");
    expect(field()).toHaveAttribute("aria-controls", screen.getByRole("listbox").id);
  });

  it("says that a new name can be typed for as long as the list is open", async () => {
    renderPicker();
    await waitFor(() => expect(field()).toHaveAttribute("placeholder", "No category"));
    expect(screen.queryByText(HINT)).toBeNull();
    await openList();

    expect(field()).toHaveAccessibleDescription(HINT);
    // Above the list, which can be taller than what is left of a phone's screen.
    const hintIsFirst = screen.getByText(HINT).compareDocumentPosition(screen.getByRole("listbox"));
    expect(hintIsFirst & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It stays while typing: going would move the rows up under a finger.
    type("gro");
    expect(screen.getByText(HINT)).toBeInTheDocument();

    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it("filters as text is typed, and starts on the first matching category", async () => {
    renderPicker();
    await openList();

    type("gro");

    expect(optionNames()).toEqual(["Groceries", '+ Create "gro"']);
    expect(activeOption()).toBe("Groceries");
    expect(screen.getByRole("option", { name: "Groceries" })).toHaveAttribute("aria-selected", "true");
  });

  it("picks the option reached with the arrow keys, without submitting the form", async () => {
    const { onChange } = renderPicker();
    await openList();

    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(activeOption()).toBe("Rent");
    const reachedTheBrowser = fireEvent.keyDown(field(), { key: "Enter" });

    // The browser submits a form from an Enter that nothing has refused.
    expect(reachedTheBrowser).toBe(false);
    expect(onChange).toHaveBeenCalledExactlyOnceWith("cat-rent");
    expect(field()).toHaveValue("Rent");
    expect(field()).toHaveAttribute("aria-expanded", "false");
  });

  it("opens from the keyboard, and goes round from the last option to the first", async () => {
    renderPicker();
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    await screen.findByRole("listbox");
    expect(activeOption()).toBe("No category");

    fireEvent.keyDown(field(), { key: "ArrowUp" });
    expect(activeOption()).toBe("Gifts");
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(activeOption()).toBe("No category");
  });

  it.each([
    ["the chosen category", "cat-rent", "Rent"],
    ["no category when none is chosen", "", "No category"],
  ])("opens on %s, so Enter straight away changes nothing", async (_case, value, name) => {
    const { onChange } = renderPicker({ value });
    await openList();
    expect(activeOption()).toBe(name);

    fireEvent.keyDown(field(), { key: "Enter" });

    expect(field()).toHaveAttribute("aria-expanded", "false");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("opens on no row when the chosen category is archived, and Enter just closes the list", async () => {
    const { onChange } = renderPicker({ value: "cat-pet" });
    await openList();
    expect(field()).not.toHaveAttribute("aria-activedescendant");

    expect(fireEvent.keyDown(field(), { key: "Enter" })).toBe(false);

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(field()).toHaveValue("Pet food (archived)");
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ["ArrowDown", "No category"],
    ["ArrowUp", "Gifts"],
  ])("starts %s from the end of the list when no row is active", async (key, name) => {
    renderPicker({ value: "cat-pet" });
    await openList();

    fireEvent.keyDown(field(), { key });

    expect(activeOption()).toBe(name);
  });

  // The browser submits the form on each repeat of a held Enter, and the
  // first one may just have closed the list.
  it("never lets a held Enter reach the form, or pick twice", async () => {
    const { onChange } = renderPicker();
    await openList();
    type("gro");

    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("cat-groceries");
    expect(fireEvent.keyDown(field(), { key: "Enter", repeat: true })).toBe(false);
    expect(fireEvent.keyDown(field(), { key: "Enter" })).toBe(true);

    type("rent");
    expect(fireEvent.keyDown(field(), { key: "Enter", repeat: true })).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("leaves Enter to the form while the list is closed", async () => {
    renderPicker({ value: "cat-rent" });
    await waitFor(() => expect(field()).toHaveValue("Rent"));

    expect(fireEvent.keyDown(field(), { key: "Enter" })).toBe(true);
  });

  it("clears the category with the no-category option", async () => {
    const { onChange } = renderPicker({ value: "cat-rent" });
    await openList();

    fireEvent.click(screen.getByRole("option", { name: "No category" }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith("");
    expect(field()).toHaveValue("");
    expect(field()).toHaveAttribute("placeholder", "No category");
  });

  it.each(["expense", "income"] as const)("creates an %s category and picks it", async (kind) => {
    let postBody: unknown;
    const created = { ...TOYS, kind };
    const { onChange, onBusyChange } = renderPicker({
      kind,
      routes: {
        [ROSTER_ROUTE]: [roster(ALL), roster([...ALL, created])],
        "POST /api/v1/categories": {
          status: 201,
          body: { category: created },
          capture: (body) => {
            postBody = body;
          },
        },
      },
    });
    await openList();

    type(" Toys ");
    expect(activeOption()).toBe('+ Create "Toys"');
    fireEvent.click(screen.getByRole("option", { name: '+ Create "Toys"' }));
    expect(onBusyChange).toHaveBeenLastCalledWith(true);

    await waitFor(() => expect(onChange).toHaveBeenCalledExactlyOnceWith("cat-toys"));
    expect(postBody).toEqual({ name: "Toys", kind });
    expect(field()).toHaveValue("Toys");
    expect(field()).toHaveAttribute("aria-expanded", "false");
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
  });

  it("creates one category when Enter is pressed twice", async () => {
    const { onChange, fetchMock } = renderPicker({
      routes: {
        [ROSTER_ROUTE]: [roster(ALL), roster([...ALL, TOYS])],
        "POST /api/v1/categories": { status: 201, body: { category: TOYS } },
      },
    });
    await openList();
    type("Toys");

    // Both inside one act, so the second arrives before React has drawn
    // anything the first one changed.
    let secondReachedTheBrowser = true;
    act(() => {
      fireEvent.keyDown(field(), { key: "Enter" });
      secondReachedTheBrowser = fireEvent.keyDown(field(), { key: "Enter" });
    });
    // And one more while the request is still out.
    fireEvent.keyDown(field(), { key: "Enter" });

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("cat-toys"));
    expect(requests(fetchMock, "POST")).toEqual(["/api/v1/categories"]);
    expect(secondReachedTheBrowser).toBe(false);
  });

  it("refuses every other choice while a category is being created", async () => {
    const GRO: Category = { ...TOYS, id: "cat-gro", name: "gro" };
    const { onChange, queryClient, fetchMock } = renderPicker({
      routes: { [ROSTER_ROUTE]: [roster(ALL), roster([...ALL, GRO])] },
    });
    await openList();
    type("gro");
    const posts = holdPosts(fetchMock);
    fireEvent.click(screen.getByRole("option", { name: '+ Create "gro"' }));
    await posts.sent(1);

    fireEvent.click(screen.getByRole("option", { name: "Groceries" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(field()).toHaveValue("gro");

    // The refreshed list can arrive before the save is over. It has no create
    // row any more, and Enter must not fall to another one.
    act(() => queryClient.setQueryData(["categories", { includeArchived: true }], [...ALL, GRO]));
    expect(activeOption()).toBe("Creating…");
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();

    await posts.answer(0, { category: GRO });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("cat-gro");
    expect(field()).toHaveValue("gro");
  });

  it.each([
    ["Creating…", "Toys", '+ Create "Toys"', TOYS],
    ["Restoring…", "pet food", 'Restore "Pet food"', { ...PET_FOOD, archived: false }],
  ])("says %s on the row being saved", async (saving, typed, row, category) => {
    const { fetchMock } = renderPicker();
    await openList();
    type(typed);
    const posts = holdPosts(fetchMock);

    fireEvent.click(screen.getByRole("option", { name: row }));
    await posts.sent(1);
    expect(optionNames()).toEqual([saving]);

    await posts.answer(0, { category });
    expect(screen.queryByText(saving)).not.toBeInTheDocument();
  });

  // Save is held back only while onBusyChange says so. The field left behind
  // by the switch must not speak for the one that replaced it.
  it("stays busy for its own create when one from before a change of kind finishes", async () => {
    const BONUS: Category = { ...SALARY, id: "cat-bonus", name: "Bonus" };
    const { switchTo, onChange, onBusyChange, fetchMock } = renderPicker();
    await openList();
    const posts = holdPosts(fetchMock);
    type("Toys");
    fireEvent.keyDown(field(), { key: "Enter" });
    await posts.sent(1);
    expect(onBusyChange).toHaveBeenLastCalledWith(true);

    switchTo("income");
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
    type("Bonus");
    fireEvent.keyDown(field(), { key: "Enter" });
    await posts.sent(2);

    await posts.answer(0, { category: TOYS });
    expect(onBusyChange).toHaveBeenLastCalledWith(true);

    await posts.answer(1, { category: BONUS });
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
    expect(onChange).toHaveBeenCalledExactlyOnceWith("cat-bonus");
  });

  it("restores an archived category instead of creating a second one", async () => {
    const { onChange, fetchMock } = renderPicker({
      routes: {
        [ROSTER_ROUTE]: [roster(ALL), roster([GROCERIES, { ...PET_FOOD, archived: false }])],
        "POST /api/v1/categories/cat-pet/restore": {
          status: 200,
          body: { category: { ...PET_FOOD, archived: false } },
        },
      },
    });
    await openList();

    type("pet food");
    expect(optionNames()).toEqual(['Restore "Pet food"']);
    fireEvent.keyDown(field(), { key: "Enter" });

    await waitFor(() => expect(onChange).toHaveBeenCalledExactlyOnceWith("cat-pet"));
    expect(field()).toHaveValue("Pet food");
    expect(requests(fetchMock, "POST")).toEqual(["/api/v1/categories/cat-pet/restore"]);
  });

  it.each([
    ["income", "gifts", '"Gifts" is already an expense category. Choose another name.'],
    ["expense", "salary", '"Salary" is already an income category. Choose another name.'],
  ] as const)("explains a name the other kind holds, on an %s form", async (kind, typed, message) => {
    const { onChange } = renderPicker({ kind });
    await openList();

    type(typed);

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(field()).toHaveAccessibleDescription(message);
    expect(optionNames()).toEqual([]);
    // Nothing to pick, and the half-typed name must not submit the form.
    expect(fireEvent.keyDown(field(), { key: "Enter" })).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("closes only the list on the first Escape, and the dialog on the second", async () => {
    const { onClose, onChange } = renderPicker({ value: "cat-rent" });
    await openList();
    type("gro");

    pressEscape();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(field()).toHaveValue("Rent");
    expect(onClose).not.toHaveBeenCalled();

    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  // Android's Back button sends a dialog `cancel` with no key press before it.
  it("closes only the list when the dialog is cancelled without a key press", async () => {
    const { onClose } = renderPicker();
    await openList();

    act(sendCancel);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    sendCancel();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("puts the chosen name back, and says so, when the field is left with text that matches nothing", async () => {
    const { onChange } = renderPicker({ value: "cat-rent" });
    await openList();
    type("something else");

    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());

    expect(field()).toHaveValue("Rent");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(notSaved("something else"));
    expect(field()).toHaveAccessibleDescription(notSaved("something else"));

    fireEvent.click(field());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not submit on the press of Save that left a typed name behind, only on the next", async () => {
    const { onSubmit } = renderPicker({ value: "cat-rent" });
    await openList();
    type("pet foo");

    press(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(notSaved("pet foo"));
    expect(field()).toHaveValue("Rent");

    press(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith("cat-rent");
  });

  // A screen reader can press Save with no mouse and no change of focus.
  it("does the same when Save is activated without a mouse press", async () => {
    const { onSubmit } = renderPicker();
    await openList();
    type("pet foo");

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(notSaved("pet foo"));
  });

  it.each([
    ["the chosen category when nothing was typed", "", "cat-rent"],
    ["a category whose whole name was typed", "groceries", "cat-groceries"],
  ])("submits on the first press of Save with %s", async (_case, text, saved) => {
    const { onSubmit } = renderPicker({ value: "cat-rent" });
    await openList();
    if (text) type(text);

    press(screen.getByRole("button", { name: "Save" }));

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith(saved);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not say a name was dropped while it is being created", async () => {
    const { onChange } = renderPicker({
      routes: {
        [ROSTER_ROUTE]: [roster(ALL), roster([...ALL, TOYS])],
        "POST /api/v1/categories": { status: 201, body: { category: TOYS } },
      },
    });
    await openList();
    type("Toys");
    fireEvent.keyDown(field(), { key: "Enter" });

    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await waitFor(() => expect(onChange).toHaveBeenCalledExactlyOnceWith("cat-toys"));
    expect(field()).toHaveValue("Toys");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("picks a category whose whole name was typed when the field is left", async () => {
    const { onChange } = renderPicker();
    await openList();
    type("groceries");

    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());

    expect(onChange).toHaveBeenCalledExactlyOnceWith("cat-groceries");
    expect(field()).toHaveValue("Groceries");
  });

  // The list pushes the rest of the form down. If it went the moment a press
  // on Save took focus, Save would move out from under the pointer, and the
  // release would land on the backdrop and close the form unsaved.
  it("keeps the list open until a press elsewhere in the form is released", async () => {
    const { onChange } = renderPicker();
    await openList();
    type("groceries");
    const elsewhere = screen.getByRole("button", { name: "Elsewhere" });

    fireEvent.mouseDown(elsewhere);
    act(() => elsewhere.focus());
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    fireEvent.mouseUp(elsewhere);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onChange).toHaveBeenCalledExactlyOnceWith("cat-groceries");
  });

  it("stays open when the press was on the list itself, to scroll it", async () => {
    renderPicker();
    await openList();

    fireEvent.mouseDown(screen.getByRole("listbox"));
    fireEvent.mouseUp(screen.getByRole("listbox"));

    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it("shows the server's reason under the field when it refuses, and lets the person try again", async () => {
    const reason = "This household has reached its limit of 200 categories.";
    const { onChange, onBusyChange } = renderPicker({
      routes: {
        "POST /api/v1/categories": {
          status: 409,
          body: { error: { code: "LIMIT_REACHED", message: reason } },
        },
      },
    });
    await openList();
    type("Toys");
    fireEvent.keyDown(field(), { key: "Enter" });

    expect(await screen.findByRole("alert")).toHaveTextContent(reason);
    expect(field()).toHaveAccessibleDescription(reason);
    expect(field()).toHaveValue("Toys");
    expect(activeOption()).toBe('+ Create "Toys"');
    expect(onChange).not.toHaveBeenCalled();
    expect(onBusyChange).toHaveBeenLastCalledWith(false);

    type("Toy");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // The transaction form drops this field when it becomes a transfer. Save
  // must not stay disabled waiting for a field that is gone.
  it("picks nothing, and still reports itself idle, if it is removed while creating", async () => {
    let answer: (response: Response) => void = () => {};
    const { onChange, onBusyChange, unmount } = renderPicker();
    await openList();
    type("Toys");
    const post = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)));
    vi.stubGlobal("fetch", post);
    fireEvent.keyDown(field(), { key: "Enter" });
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(onBusyChange).toHaveBeenLastCalledWith(true);

    unmount();
    await act(async () => {
      answer(new Response(JSON.stringify({ category: TOYS }), { status: 201 }));
    });
    await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(false));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("marks a chosen category that has been archived, and does not list it", async () => {
    renderPicker({ value: "cat-pet" });
    await waitFor(() => expect(field()).toHaveValue("Pet food (archived)"));

    await openList();
    expect(optionNames()).not.toContain("Pet food");
  });

  it.each([
    ["the chosen one is kept", "cat-rent", "Current category kept"],
    ["none is chosen", "", "No category"],
  ])("says so when the categories cannot be loaded, and that %s", async (_case, value, placeholder) => {
    const { onSubmit } = renderPicker({
      value,
      routes: { [ROSTER_ROUTE]: { status: 500, body: { error: { code: "INTERNAL", message: "Broken." } } } },
    });

    expect(await screen.findByText("Couldn't load your categories.")).toBeInTheDocument();
    expect(field()).toHaveAttribute("placeholder", placeholder);
    type("Toys");
    expect(optionNames()).toEqual([]);

    // There is no list to open, so the advice to open it would be wrong. The
    // press that dropped the text is still held back.
    press(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load your categories.");
    expect(field()).toHaveValue("");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

// "Sort these": every row must get a category, and picking one saves it.
describe("CategoryPicker with no way to choose none", () => {
  it("asks for a category, and starts on none of them", async () => {
    const { onChange } = renderPicker({ mustPick: true });
    expect(field()).toHaveAttribute("placeholder", "Choose a category");
    fireEvent.click(field());
    await waitFor(() => expect(optionNames()).toEqual(["Groceries", "Rent", "Gifts"]));
    // Enter straight after opening must not save whichever is first.
    expect(activeOption()).toBeNull();
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(activeOption()).toBe("Groceries");
  });

  it("says that a new name can be typed when there is no category to list", async () => {
    renderPicker({ mustPick: true, routes: { [ROSTER_ROUTE]: roster([]) } });
    fireEvent.click(field());
    expect(await screen.findByText(HINT)).toBeInTheDocument();
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

it("cannot be opened or changed while the form is saving the choice", async () => {
  renderPicker({ value: "cat-rent", isSaving: true });
  await waitFor(() => expect(field()).toHaveValue("Rent"));
  expect(field()).toHaveAttribute("readonly");
  expect(field()).toHaveAttribute("aria-busy", "true");
  fireEvent.click(field());
  fireEvent.keyDown(field(), { key: "ArrowDown" });
  fireEvent.keyDown(field(), { key: "ArrowUp" });
  expect(optionNames()).toEqual([]);
});

// The browser runs what a listener asked React to draw before it calls the next
// listener. A page that redraws on every press must not make the field miss it.
it("keeps its list open through a press elsewhere, even when the page redraws first", async () => {
  const { switchTo } = renderPicker();
  const redraw = () => switchTo("expense");
  document.addEventListener("mousedown", redraw, true);
  try {
    await openList();
    const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
    // Not fireEvent, which draws nothing until every listener has been called.
    elsewhere.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    act(() => elsewhere.focus());
    expect(optionNames()).not.toEqual([]);
    fireEvent.mouseUp(elsewhere);
    expect(optionNames()).toEqual([]);
  } finally {
    document.removeEventListener("mousedown", redraw, true);
  }
});
