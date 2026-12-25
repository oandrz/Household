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
  routes = {} as Record<string, RouteResponse | RouteResponse[]>,
} = {}) {
  const onChange = vi.fn();
  const onBusyChange = vi.fn();
  const onClose = vi.fn();
  const fetchMock = stubFetchRoutes({ [ROSTER_ROUTE]: roster(ALL), ...routes });

  function Form() {
    const [value, setValue] = useState(initialValue);
    return (
      <Modal open onClose={onClose} title="A form">
        <label htmlFor="picker">Category</label>
        <CategoryPicker
          id="picker"
          kind={kind}
          value={value}
          onChange={(id) => {
            onChange(id);
            setValue(id);
          }}
          noneLabel="No category"
          onBusyChange={onBusyChange}
        />
        <button type="button">Elsewhere</button>
      </Modal>
    );
  }

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <Form />
    </QueryClientProvider>,
  );
  return { ...view, onChange, onBusyChange, onClose, fetchMock };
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

// What a browser does with Escape in a dialog: the key goes to the focused
// field, and unless something there refuses it, the dialog gets a `cancel`.
function pressEscape() {
  const reachedTheBrowser = fireEvent.keyDown(field(), { key: "Escape" });
  if (reachedTheBrowser) sendCancel();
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
    expect(activeOption()).toBe("Groceries");

    fireEvent.keyDown(field(), { key: "ArrowUp" });
    expect(activeOption()).toBe("No category");
    fireEvent.keyDown(field(), { key: "ArrowUp" });
    expect(activeOption()).toBe("Gifts");
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(activeOption()).toBe("No category");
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

  it("puts the chosen name back when the field is left with text that matches nothing", async () => {
    const { onChange } = renderPicker({ value: "cat-rent" });
    await openList();
    type("something else");

    act(() => screen.getByRole("button", { name: "Elsewhere" }).focus());

    expect(field()).toHaveValue("Rent");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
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

  it("says so when the categories cannot be loaded, and offers nothing to create", async () => {
    renderPicker({
      routes: { [ROSTER_ROUTE]: { status: 500, body: { error: { code: "INTERNAL", message: "Broken." } } } },
    });

    expect(await screen.findByText("Couldn't load your categories.")).toBeInTheDocument();
    type("Toys");
    expect(optionNames()).toEqual([]);
  });
});
