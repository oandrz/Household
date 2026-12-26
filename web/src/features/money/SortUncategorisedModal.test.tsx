// "Sort these": the month's expenses with no category, each given one in place.
//
// The server here is a small ledger, not a list of canned replies. It answers
// with whatever has no category at that moment, a page at a time from a
// cursor, so a row that is repeated or skipped shows up as it would for real.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Category } from "./budgetSchemas";
import { SortUncategorisedModal } from "./SortUncategorisedModal";
import type { Transaction } from "./transactionSchemas";

const GROCERIES: Category = { id: "cat-groceries", name: "Groceries", kind: "expense", archived: false };
const TAXI: Category = { id: "cat-taxi", name: "Taxi", kind: "expense", archived: false };
const PETS: Category = { id: "cat-pets", name: "Pet food", kind: "expense", archived: true };

// Newest first, as the server sends them.
function expense(description: string, day: number, amountMinor = 1000, currency = "SGD"): Transaction {
  return {
    id: `tx-${description.toLowerCase()}`,
    kind: "expense",
    occurredOn: `2026-07-${String(day).padStart(2, "0")}`,
    description,
    categoryId: null,
    categoryName: null,
    paidByMembershipId: null,
    paidByName: null,
    fromAccountId: "acc-1",
    fromAccountName: "Current",
    toAccountId: null,
    toAccountName: null,
    amount: { amountMinor, currency },
    receivedAmount: null,
    beforeFromAccountOpeningBalance: false,
    beforeToAccountOpeningBalance: null,
  };
}

const named = (...names: string[]) => names.map((name, index) => expense(name, 28 - index));

type Sent = { method: string; url: string; body: unknown };
type Refusal = { status: number; message: string };

function startServer(transactions: Transaction[], pageSize = 50) {
  const ledger = [...transactions];
  const categories = [GROCERIES, TAXI, PETS];
  const sent: Sent[] = [];
  // Requests that are answered with an error, by the text in "METHOD url".
  const refusals = new Map<string, Refusal>();
  const holds: { match: string; released: Promise<void> }[] = [];

  function list(url: string) {
    const query = new URLSearchParams(url.split("?")[1]);
    expect([query.get("kind"), query.get("category_id"), query.get("month")]).toEqual(["expense", "none", "2026-07"]);
    const after = query.get("cursor");
    const place = (each: Transaction) => `${each.occurredOn}:${each.id}`;
    const waiting = ledger.filter((each) => each.categoryId === null && (after === null || place(each) < after));
    const page = waiting.slice(0, pageSize);
    return {
      transactions: page,
      nextCursor: waiting.length > pageSize ? place(page[page.length - 1]) : null,
      summary: { currency: "SGD", month: "2026-07", count: 0, spentMinor: 0, excludedNoRate: [] },
    };
  }

  function answer({ method, url, body }: Sent): unknown {
    if (method === "GET" && url.startsWith("/api/v1/transactions?")) return list(url);
    if (method === "GET" && url === "/api/v1/categories?includeArchived=true") return { categories: [...categories] };
    if (method === "GET" && url === "/api/v1/currencies")
      return { currencies: [{ code: "SGD", symbol: "S$", name: "Singapore dollar" }] };
    if (method === "PATCH" && url.startsWith("/api/v1/transactions/")) {
      const index = ledger.findIndex((each) => each.id === url.split("/").pop());
      ledger[index] = { ...ledger[index], ...(body as Partial<Transaction>) };
      return ledger[index];
    }
    if (method === "POST" && url === "/api/v1/categories") {
      const category = { ...(body as Category), id: "cat-new", archived: false };
      categories.push(category);
      return { category };
    }
    if (method === "POST" && url === "/api/v1/categories/cat-pets/restore") {
      categories[2] = { ...PETS, archived: false };
      return {};
    }
    throw new Error(`no answer for ${method} ${url}`);
  }

  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const request: Sent = {
      method: init?.method ?? "GET",
      url: input,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    sent.push(request);
    const key = `${request.method} ${request.url}`;
    const refusal = [...refusals].find(([match]) => key.includes(match))?.[1];
    const hold = holds.find(({ match }) => key.includes(match));
    // A held read says what was true when it was asked. A held write has not
    // been made yet.
    if (hold && request.method !== "GET") await hold.released;
    const reply = refusal ? { error: { code: "REFUSED", message: refusal.message } } : answer(request);
    if (hold) await hold.released;
    return new Response(JSON.stringify(reply), {
      status: refusal?.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  return {
    sent,
    patches: () => sent.filter(({ method }) => method === "PATCH"),
    refuse: (match: string, status: number, message: string) => refusals.set(match, { status, message }),
    accept: (match: string) => refusals.delete(match),
    // Holds matching replies from now on, until the function it answers is called.
    hold(match: string) {
      let release!: () => void;
      const hold = { match, released: new Promise<void>((resolve) => (release = resolve)) };
      holds.unshift(hold);
      return async () => {
        holds.splice(holds.indexOf(hold), 1);
        await act(async () => release());
      };
    },
    remove: (description: string) =>
      ledger.splice(ledger.findIndex((each) => each.description === description), 1),
  };
}

function openDialog() {
  const onClose = vi.fn();
  // The app's own staleTime, so nothing is read again that the app would not.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  render(
    <QueryClientProvider client={queryClient}>
      <SortUncategorisedModal month="2026-07" onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose, queryClient };
}

const rows = () => screen.queryAllByTestId("sort-row");
const shown = () => rows().map((each) => within(each).getByTestId("sort-description").textContent);
function row(description: string): HTMLElement {
  const found = rows().find((each) => within(each).queryByText(description));
  if (!found) throw new Error(`no row for ${description}`);
  return found;
}
const picker = (description: string) => within(row(description)).getByRole("combobox");
const button = (name: string) => screen.getByRole("button", { name });
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
const listed = (...descriptions: string[]) => waitFor(() => expect(shown()).toEqual(descriptions));

// As a person does it: into the field, then on the category in its list.
function pick(description: string, category: string) {
  act(() => picker(description).focus());
  fireEvent.click(picker(description));
  fireEvent.click(within(row(description)).getByRole("option", { name: category }));
}
function typeInto(description: string, text: string) {
  act(() => picker(description).focus());
  fireEvent.change(picker(description), { target: { value: text } });
}

afterEach(() => vi.unstubAllGlobals());

describe("the list", () => {
  it("shows each expense's date, description and amount in its own currency", async () => {
    startServer([expense("Coffee", 12, 450), expense("Hotel", 3, 12050, "EUR")]);
    openDialog();
    await listed("Coffee", "Hotel");
    expect(screen.getByRole("dialog", { name: "Uncategorised in July 2026" })).toBeInTheDocument();
    expect(row("Coffee")).toHaveTextContent("Jul 12");
    await waitFor(() => expect(row("Coffee")).toHaveTextContent("S$4.50"));
    expect(row("Hotel")).toHaveTextContent("Jul 3");
    expect(row("Hotel")).toHaveTextContent("EUR 120.50");
    // Two coffees must not sound the same.
    expect(picker("Coffee")).toHaveAccessibleName("Category for Coffee, Jul 12, S$4.50");
  });

  it("says it is loading, and not that all is sorted", async () => {
    const server = startServer([]);
    const release = server.hold("GET /api/v1/transactions?");
    openDialog();
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    await settle();
    expect(screen.queryByText("All sorted")).not.toBeInTheDocument();
    await release();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("All sorted"));
  });

  it("can be tried again when it does not load", async () => {
    const server = startServer(named("Coffee"));
    server.refuse("GET /api/v1/transactions?", 500, "Broken.");
    openDialog();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load these expenses.");
    expect(screen.queryByText("All sorted")).not.toBeInTheDocument();
    server.accept("GET /api/v1/transactions?");
    fireEvent.click(button("Try again"));
    await listed("Coffee");
  });

  it("can be tried again when the categories do not load, and says so once", async () => {
    const server = startServer(named("Coffee", "Taxi ride"));
    server.refuse("GET /api/v1/categories", 500, "Broken.");
    openDialog();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your categories.");
    server.accept("GET /api/v1/categories");
    fireEvent.click(button("Try again"));
    await listed("Coffee", "Taxi ride");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not offer to leave a row with no category", async () => {
    startServer(named("Coffee"));
    openDialog();
    await listed("Coffee");
    fireEvent.click(picker("Coffee"));
    expect(within(row("Coffee")).getAllByRole("option").map((each) => each.textContent)).toEqual(["Groceries", "Taxi"]);
  });
});

describe("picking a category", () => {
  it("sends that and nothing else, and the row goes", async () => {
    const server = startServer(named("Coffee", "Bread"));
    openDialog();
    await listed("Coffee", "Bread");
    pick("Coffee", "Groceries");
    await listed("Bread");
    expect(server.patches()).toEqual([
      { method: "PATCH", url: "/api/v1/transactions/tx-coffee", body: { categoryId: "cat-groceries" } },
    ]);
  });

  it("shows that the row is saving and holds it, while other rows still work", async () => {
    const server = startServer(named("Coffee", "Bread"));
    const release = server.hold("PATCH /api/v1/transactions/tx-coffee");
    openDialog();
    await listed("Coffee", "Bread");
    // There before it has anything to say: a screen reader only reads out a
    // change to a status it already knows.
    const status = within(row("Coffee")).getByRole("status");
    expect(status).toBeEmptyDOMElement();
    pick("Coffee", "Groceries");

    expect(status).toHaveTextContent("Saving…");
    expect(picker("Coffee")).toHaveValue("Groceries");
    expect(picker("Coffee")).toHaveAttribute("readonly");
    fireEvent.click(picker("Coffee"));
    fireEvent.keyDown(picker("Coffee"), { key: "ArrowDown" });
    expect(within(row("Coffee")).queryByRole("option")).not.toBeInTheDocument();

    pick("Bread", "Taxi");
    await listed("Coffee");
    await release();
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("All sorted"));
    expect(server.patches().map(({ url }) => url)).toEqual([
      "/api/v1/transactions/tx-coffee",
      "/api/v1/transactions/tx-bread",
    ]);
  });

  it("sends a double press once", async () => {
    const server = startServer(named("Coffee"));
    openDialog();
    await listed("Coffee");
    act(() => picker("Coffee").focus());
    fireEvent.click(picker("Coffee"));
    const option = within(row("Coffee")).getByRole("option", { name: "Taxi" });
    // One act, so the second press comes before anything is drawn again.
    act(() => {
      option.click();
      option.click();
    });
    await waitFor(() => expect(rows()).toHaveLength(0));
    expect(server.patches()).toHaveLength(1);
  });

  it("keeps a refused row with the reason, and the same category can be picked again", async () => {
    const server = startServer(named("Coffee", "Bread"));
    server.refuse("PATCH /api/v1/transactions/tx-coffee", 422, "That category is archived.");
    openDialog();
    await listed("Coffee", "Bread");
    pick("Coffee", "Groceries");
    expect(await within(row("Coffee")).findByRole("alert")).toHaveTextContent("That category is archived.");
    expect(picker("Coffee")).toHaveValue("");
    // Read out again to anyone who comes back to the field.
    expect(picker("Coffee")).toHaveAccessibleDescription("That category is archived.");
    expect(picker("Bread")).not.toHaveAttribute("aria-describedby");

    pick("Bread", "Groceries");
    await listed("Coffee");
    expect(within(row("Coffee")).getByRole("alert")).toHaveTextContent("That category is archived.");

    server.accept("PATCH /api/v1/transactions/tx-coffee");
    pick("Coffee", "Groceries");
    await waitFor(() => expect(rows()).toHaveLength(0));
  });

  it("says when the expense was deleted meanwhile, and the list can be read again", async () => {
    const server = startServer(named("Coffee", "Bread"));
    openDialog();
    await listed("Coffee", "Bread");
    server.remove("Coffee");
    server.refuse("PATCH /api/v1/transactions/tx-coffee", 404, "That could not be found.");
    pick("Coffee", "Groceries");
    expect(await within(row("Coffee")).findByRole("alert")).toHaveTextContent("This expense is no longer there.");
    act(() => button("Refresh the list").focus());
    fireEvent.click(button("Refresh the list"));
    await listed("Bread");
    expect(picker("Bread")).toHaveFocus();
  });

  it("says that the list is being refreshed, and when that fails", async () => {
    const server = startServer(named("Coffee", "Bread"));
    openDialog();
    await listed("Coffee", "Bread");
    server.remove("Coffee");
    server.refuse("PATCH /api/v1/transactions/tx-coffee", 404, "That could not be found.");
    pick("Coffee", "Groceries");
    await within(row("Coffee")).findByRole("alert");

    server.refuse("GET /api/v1/transactions?", 500, "Broken.");
    const release = server.hold("GET /api/v1/transactions?");
    const readsBefore = server.sent.length;
    fireEvent.click(button("Refresh the list"));
    expect(within(row("Coffee")).getByRole("status")).toHaveTextContent("Refreshing…");
    fireEvent.click(button("Refresh the list"));
    await release();
    expect(await screen.findByText("Couldn't refresh the list. Please try again.")).toHaveAttribute("role", "alert");
    expect(within(row("Coffee")).getByRole("status")).toBeEmptyDOMElement();
    expect(server.sent.length - readsBefore).toBe(1);

    server.accept("GET /api/v1/transactions?");
    fireEvent.click(button("Refresh the list"));
    expect(screen.queryByText("Couldn't refresh the list. Please try again.")).not.toBeInTheDocument();
    await listed("Bread");
  });

  // A read that was already out can be from before the expense was deleted.
  it("refreshes with a read of its own when another one is out", async () => {
    const server = startServer(named("Coffee", "Bread", "Milk"), 2);
    openDialog();
    await listed("Coffee", "Bread");
    server.refuse("PATCH /api/v1/transactions/tx-coffee", 404, "That could not be found.");
    pick("Coffee", "Groceries");
    await within(row("Coffee")).findByRole("alert");
    const release = server.hold("cursor=");
    fireEvent.click(button("Load more"));
    server.remove("Coffee");
    fireEvent.click(button("Refresh the list"));
    await release();
    await listed("Bread", "Milk");
  });

  it("does not let Load more drop a refresh that is under way", async () => {
    const server = startServer(named("Coffee", "Bread", "Milk", "Rice"), 2);
    openDialog();
    await listed("Coffee", "Bread");
    server.remove("Coffee");
    server.refuse("PATCH /api/v1/transactions/tx-coffee", 404, "That could not be found.");
    pick("Coffee", "Groceries");
    await within(row("Coffee")).findByRole("alert");
    const release = server.hold("GET /api/v1/transactions?");
    fireEvent.click(button("Refresh the list"));
    fireEvent.click(button("Loading…"));
    await release();
    await listed("Bread", "Milk");
    fireEvent.click(button("Load more"));
    await listed("Bread", "Milk", "Rice");
  });

  it("creates a category from a row, then saves the row with it", async () => {
    const server = startServer(named("Coffee", "Bread"));
    openDialog();
    await listed("Coffee", "Bread");
    typeInto("Coffee", "Treats");
    fireEvent.keyDown(picker("Coffee"), { key: "Enter" });
    await listed("Bread");
    expect(server.sent.filter(({ method }) => method !== "GET")).toEqual([
      { method: "POST", url: "/api/v1/categories", body: { name: "Treats", kind: "expense" } },
      { method: "PATCH", url: "/api/v1/transactions/tx-coffee", body: { categoryId: "cat-new" } },
    ]);
  });

  it("restores an archived category from a row, then saves the row with it", async () => {
    const server = startServer(named("Coffee"));
    openDialog();
    await listed("Coffee");
    typeInto("Coffee", "pet food");
    fireEvent.keyDown(picker("Coffee"), { key: "Enter" });
    await waitFor(() => expect(rows()).toHaveLength(0));
    expect(server.patches()[0].body).toEqual({ categoryId: "cat-pets" });
  });

  // The list of categories is read again after one is created. The one already
  // on screen still works, so its failing is no news for every row at once.
  it("does not put a message on every row when the categories fail to refresh", async () => {
    const server = startServer(named("Coffee", "Bread", "Milk"));
    openDialog();
    await listed("Coffee", "Bread", "Milk");
    server.refuse("GET /api/v1/categories", 500, "Broken.");
    typeInto("Coffee", "Treats");
    fireEvent.keyDown(picker("Coffee"), { key: "Enter" });
    await listed("Bread", "Milk");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(picker("Bread"));
    expect(within(row("Bread")).getByRole("alert")).toHaveTextContent("Couldn't load your categories.");
  });

  // Rows below would move from under the pointer, and the press would miss.
  it("does not take its row away while the mouse is pressed on another", async () => {
    const server = startServer(named("Coffee", "Bread"));
    const release = server.hold("PATCH");
    openDialog();
    await listed("Coffee", "Bread");
    pick("Coffee", "Groceries");
    fireEvent.mouseDown(picker("Bread"));
    await release();
    await settle();
    expect(shown()).toEqual(["Coffee", "Bread"]);
    fireEvent.mouseUp(picker("Bread"));
    await listed("Bread");
  });
});

describe("more than one page", () => {
  const FIVE = ["A", "B", "C", "D", "E"];

  it("loads more after some are sorted, repeating and skipping none", async () => {
    startServer(named(...FIVE), 2);
    openDialog();
    await listed("A", "B");
    pick("A", "Taxi");
    // Read again from the top, the first page now reaches one row further.
    await listed("B", "C");
    fireEvent.click(button("Load more"));
    await listed("B", "C", "D", "E");
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
    pick("D", "Taxi");
    await listed("B", "C", "E");
  });

  it("loads more while the list is being read again, repeating and skipping none", async () => {
    const server = startServer(named(...FIVE), 2);
    openDialog();
    await listed("A", "B");
    const release = server.hold("GET /api/v1/transactions?kind=expense&category_id=none&month=2026-07");
    pick("B", "Taxi");
    await listed("A");
    fireEvent.click(button("Load more"));
    await release();
    await waitFor(() => expect(shown()).toEqual(expect.arrayContaining(["C", "D"])));
    await settle();
    expect(shown()).toEqual(["A", "C", "D"]);
  });

  it("does not lose a Load more when a save ends while it is out", async () => {
    const server = startServer(named(...FIVE), 2);
    openDialog();
    await listed("A", "B");
    const release = server.hold("cursor=");
    fireEvent.click(button("Load more"));
    pick("A", "Taxi");
    await listed("B");
    await release();
    await listed("B", "C", "D");
  });

  it("does not bring a sorted row back with an answer from before it was sorted", async () => {
    const server = startServer(named("A", "B", "C"));
    openDialog();
    await listed("A", "B", "C");
    // The read that saving A starts is asked before B is saved, and answered
    // after.
    const releaseList = server.hold("GET /api/v1/transactions?");
    pick("A", "Taxi");
    await listed("B", "C");
    pick("B", "Taxi");
    await listed("C");
    const everShown = vi.fn();
    const watch = new MutationObserver(() => everShown(shown()));
    watch.observe(document.body, { childList: true, subtree: true });
    await releaseList();
    await settle();
    watch.disconnect();
    expect(everShown.mock.calls.flat(2)).not.toContain("B");
    expect(shown()).toEqual(["C"]);
  });

  it("loads the rest when the rows on screen run out, and only then says all is sorted", async () => {
    const server = startServer(named("A", "B", "C"), 2);
    openDialog();
    await listed("A", "B");
    const release = server.hold("GET /api/v1/transactions?");
    pick("A", "Taxi");
    await listed("B");
    pick("B", "Taxi");
    await waitFor(() => expect(rows()).toHaveLength(0));
    await settle();
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    await release();
    await listed("C");
    pick("C", "Taxi");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("All sorted"));
  });

  // The read was asked for before the save, so all it brings is the sorted row.
  it("loads the rest when a read that was already out brings nothing new", async () => {
    const server = startServer(named("A", "B"), 1);
    const { queryClient } = openDialog();
    await listed("A");
    const release = server.hold("GET /api/v1/transactions?");
    act(() => void queryClient.invalidateQueries({ queryKey: ["uncategorised-expenses"] }));
    pick("A", "Taxi");
    await waitFor(() => expect(rows()).toHaveLength(0));
    await release();
    await listed("B");
  });

  it("says so when the rest does not load, not that all is sorted", async () => {
    const server = startServer(named("A", "B", "C"), 2);
    openDialog();
    await listed("A", "B");
    server.refuse("GET /api/v1/transactions?", 500, "Broken.");
    pick("A", "Taxi");
    pick("B", "Taxi");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load these expenses.");
    await settle();
    expect(screen.queryByText("All sorted")).not.toBeInTheDocument();
    server.accept("GET /api/v1/transactions?");
    fireEvent.click(button("Try again"));
    await listed("C");
  });

  it("says when loading more fails, keeps the rows, and can be pressed again", async () => {
    const server = startServer(named(...FIVE), 2);
    openDialog();
    await listed("A", "B");
    server.refuse("cursor=", 500, "Broken.");
    fireEvent.click(button("Load more"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load these expenses.");
    expect(shown()).toEqual(["A", "B"]);
    server.accept("cursor=");
    fireEvent.click(button("Load more"));
    await listed("A", "B", "C", "D");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("focus", () => {
  it("starts on the first row's field", async () => {
    startServer(named("A", "B"));
    openDialog();
    await listed("A", "B");
    await waitFor(() => expect(picker("A")).toHaveFocus());
  });

  it("goes to the next row, then the nearest one left, then Close", async () => {
    startServer(named("A", "B", "C"));
    openDialog();
    await listed("A", "B", "C");
    pick("B", "Taxi");
    await listed("A", "C");
    await waitFor(() => expect(picker("C")).toHaveFocus());
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    pick("C", "Taxi");
    await listed("A");
    await waitFor(() => expect(picker("A")).toHaveFocus());
    pick("A", "Taxi");
    await waitFor(() => expect(button("Close")).toHaveFocus());
  });

  it("leaves someone alone who has gone on to another row", async () => {
    const server = startServer(named("A", "B", "C"));
    const release = server.hold("PATCH");
    openDialog();
    await listed("A", "B", "C");
    pick("A", "Taxi");
    typeInto("C", "gro");
    await release();
    await listed("B", "C");
    await settle();
    expect(picker("C")).toHaveFocus();
    expect(picker("C")).toHaveValue("gro");
  });

  it("leaves someone alone who has gone to Close", async () => {
    const server = startServer(named("A", "B"));
    const release = server.hold("PATCH");
    openDialog();
    await listed("A", "B");
    pick("A", "Taxi");
    act(() => button("Close").focus());
    await release();
    await listed("B");
    await settle();
    expect(button("Close")).toHaveFocus();
  });

  it("goes to the first of the rows that Load more brings", async () => {
    startServer(named("A", "B", "C", "D", "E"), 2);
    openDialog();
    await listed("A", "B");
    act(() => button("Load more").focus());
    fireEvent.click(button("Load more"));
    await listed("A", "B", "C", "D");
    await waitFor(() => expect(picker("C")).toHaveFocus());
  });

  it("goes from Close to the first row when more rows arrive", async () => {
    const server = startServer(named("A", "B"), 1);
    openDialog();
    await listed("A");
    const release = server.hold("GET /api/v1/transactions?");
    pick("A", "Taxi");
    await waitFor(() => expect(button("Close")).toHaveFocus());
    await release();
    await listed("B");
    await waitFor(() => expect(picker("B")).toHaveFocus());
  });
});
