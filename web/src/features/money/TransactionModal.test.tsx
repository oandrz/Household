import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import { meRoute } from "../../test/meFixture";
import { TransactionModal, type TransactionFormValues } from "./TransactionModal";
import type { Account } from "./schemas";
import type { Category } from "./budgetSchemas";
import type { Transaction } from "./transactionSchemas";

const ORIGINAL_TZ = process.env.TZ;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

// Full Account objects, not the brief's flattened { id, nickname, currency }
// guess -- schemas.ts's accountSchema nests currency under `balance`, and a
// fixture missing every other required field (type, ownerMembershipId,
// countTowardNetWorth, archivedAt, ...) would only work by accident with a
// component that never reads them. "ocbc" exists here specifically so the
// same-currency half of the received-amount test below selects a real,
// different account rather than silently no-op'ing on a destination that was
// never registered -- the brief's own version selected "ocbc" without ever
// defining it.
function account(overrides: Partial<Account> & Pick<Account, "id" | "nickname" | "balance">): Account {
  return {
    type: "cash",
    ownerMembershipId: null,
    ownerName: null,
    balanceAsOf: "2026-07-01",
    countTowardNetWorth: true,
    visibleToLimitedMembers: false,
    archivedAt: null,
    ...overrides,
  };
}

// Each carries an openingBalance as well as a balance, because a real
// accountDTO does (account_handlers.go). This component reads only the
// currency off either, but a fixture that omits a field the server always
// sends is how the next reader concludes the field is optional in practice.
const DBS = account({ id: "dbs", nickname: "DBS Everyday", balance: { amountMinor: 500000, currency: "SGD" }, openingBalance: { amountMinor: 400000, currency: "SGD" } });
const OCBC = account({ id: "ocbc", nickname: "OCBC 360", balance: { amountMinor: 200000, currency: "SGD" }, openingBalance: { amountMinor: 200000, currency: "SGD" } });
const BCA = account({ id: "bca", nickname: "BCA Tahapan", balance: { amountMinor: 900000000, currency: "IDR" }, openingBalance: { amountMinor: 900000000, currency: "IDR" } });
const ACCOUNTS = [DBS, OCBC, BCA];

const MEMBERS = [
  { id: "m1", name: "Christine" },
  { id: "m2", name: "Andreas" },
];

const CATEGORIES: Category[] = [
  { id: "cat-groceries", name: "Groceries", kind: "expense", archived: false },
  { id: "cat-salary", name: "Salary", kind: "income", archived: false },
];

const EXPENSE_TRANSACTION: Transaction = {
  id: "t1",
  kind: "expense",
  occurredOn: "2026-07-18",
  description: "Cold Storage",
  categoryId: null,
  categoryName: null,
  paidByMembershipId: null,
  paidByName: null,
  fromAccountId: "dbs",
  fromAccountName: "DBS Everyday",
  toAccountId: null,
  toAccountName: null,
  amount: { amountMinor: 5230, currency: "SGD" },
  receivedAmount: null,
  beforeFromAccountOpeningBalance: false,
  beforeToAccountOpeningBalance: null,
};

// A small local harness, following AccountModal.test.tsx and
// AccountsPanel.test.tsx's own plain QueryClientProvider render (no router:
// this modal reaches no <Link>). fireEvent, not userEvent -- the brief's own
// sketch imported "@testing-library/user-event", which is not one of this
// project's dependencies (only @testing-library/react and jest-dom are);
// every other modal test here already uses fireEvent, so this follows suit
// rather than adding a new package mid-task.
//
// CategoryPicker fires a real query on every mount, so its route is always
// registered here -- stubFetchRoutes throws on an unregistered route rather
// than silently letting a fetch through unmatched.
function renderModal(
  props: Partial<{
    onSubmit: ReturnType<typeof vi.fn<(values: TransactionFormValues) => Promise<unknown>>>;
    onDelete: () => Promise<unknown>;
    initial: Transaction;
  }> = {},
  categories: Category[] = CATEGORIES,
  householdZone = "Asia/Singapore",
  extraRoutes: Record<string, RouteResponse | RouteResponse[]> = {},
) {
  stubFetchRoutes({
    // The date field defaults to the household's today, read off the me
    // bundle's time zone.
    ...meRoute(householdZone),
    "GET /api/v1/categories?includeArchived=true": { status: 200, body: { categories } },
    ...extraRoutes,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  const onSubmit = props.onSubmit ?? vi.fn().mockResolvedValue(undefined);
  return {
    onClose,
    onSubmit,
    ...render(
      <QueryClientProvider client={queryClient}>
        <TransactionModal
          open
          onClose={onClose}
          onSubmit={onSubmit}
          onDelete={props.onDelete}
          initial={props.initial}
          accounts={ACCOUNTS}
          members={MEMBERS}
        />
      </QueryClientProvider>,
    ),
  };
}

async function pickGroceries() {
  fireEvent.click(screen.getByLabelText(/category/i));
  fireEvent.click(await screen.findByRole("option", { name: "Groceries" }));
  expect(screen.getByLabelText(/category/i)).toHaveValue("Groceries");
}

describe("TransactionModal", () => {
  it("offers a category for an expense and no category at all for a transfer", () => {
    renderModal();

    expect(screen.getByLabelText(/category/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Transfer" }));
    expect(screen.queryByLabelText(/category/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/from account/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/to account/i)).toBeInTheDocument();
  });

  // The field is optional within one currency -- a bank fee -- and required
  // across two, where there is no honest figure to prefill it with.
  it("requires the amount received only when the two accounts differ in currency", () => {
    renderModal();

    fireEvent.click(screen.getByRole("button", { name: "Transfer" }));
    fireEvent.change(screen.getByLabelText(/from account/i), { target: { value: "dbs" } });
    // ocbc is a real, distinct SGD account (unlike the brief's original
    // fixture, which never defined it) -- so this actually changes which
    // account is selected, rather than leaving the destination wherever it
    // already defaulted to.
    fireEvent.change(screen.getByLabelText(/to account/i), { target: { value: "ocbc" } });

    const optional = screen.getByLabelText(/amount received/i);
    expect(optional).not.toBeRequired();

    fireEvent.change(screen.getByLabelText(/to account/i), { target: { value: "bca" } });
    const required = screen.getByLabelText(/amount received/i);
    expect(required).toBeRequired();
    // Labelled with the destination's currency, not the household's.
    expect(screen.getByText(/IDR/)).toBeInTheDocument();
  });

  it("prefills amount received with the amount sent, until touched", () => {
    renderModal();

    fireEvent.click(screen.getByRole("button", { name: "Transfer" }));
    // Exact text, not /^amount/i: once Transfer is showing, "Amount received"
    // also starts with "Amount" and would make that regex ambiguous.
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "120.00" } });
    fireEvent.change(screen.getByLabelText(/from account/i), { target: { value: "dbs" } });
    fireEvent.change(screen.getByLabelText(/to account/i), { target: { value: "ocbc" } });

    expect(screen.getByLabelText(/amount received/i)).toHaveValue("120.00");
  });

  it("sends no currency field at all — the server derives it from the account", async () => {
    const { onSubmit } = renderModal({ onSubmit: vi.fn().mockResolvedValue(undefined) });

    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "Cold Storage" } });
    fireEvent.change(screen.getByLabelText(/^amount/i), { target: { value: "52.30" } });
    fireEvent.change(screen.getByLabelText(/account/i), { target: { value: "dbs" } });
    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));

    // Asserted before inspecting the body -- otherwise "not.toHaveProperty"
    // would pass trivially for a submit handler that was never invoked at
    // all, which is exactly the shape of test that cannot fail.
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const body = onSubmit.mock.calls[0][0];
    expect(body).not.toHaveProperty("currency");
    expect(body).not.toHaveProperty("amountCurrency");
    // Minor units, never a float: 52.30 is 5230 cents.
    expect(body.amountMinor).toBe(5230);
  });

  // Both categories exist in the fixture on purpose: a fixture holding only
  // expense categories would make this filter untestable, since "no income
  // categories shown" would be true whether or not the component actually
  // filters.
  it("only offers categories matching the transaction's kind", async () => {
    renderModal();

    fireEvent.click(screen.getByLabelText(/category/i));
    expect(await screen.findByRole("option", { name: "Groceries" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Salary" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Income" }));
    fireEvent.click(screen.getByLabelText(/category/i));
    expect(await screen.findByRole("option", { name: "Salary" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Groceries" })).not.toBeInTheDocument();
  });

  // Submitting empty used to be intercepted by the browser's own constraint
  // validation, so handleSubmit never ran and the app's own message -- which
  // exists, and is written -- was never shown. What appeared instead was
  // Chrome's bubble, in Chrome's words, with Chrome's blue ring. jsdom
  // implements constraint validation too, so this genuinely covers the
  // interception rather than only the message.
  it("shows its own message on an empty amount rather than deferring to the browser", async () => {
    const { onSubmit } = renderModal();

    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));

    expect(await screen.findByText(/Enter an amount, like/)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  // The other required fields on this form had no check in handleSubmit at
  // all, because nothing ever reached it with one of them empty. Removing the
  // browser's interception without adding these would have let an empty date
  // or description through to the API, which answers 422 -- a server error
  // where the form should have said one word.
  it("refuses an empty date with its own message", async () => {
    const { onSubmit } = renderModal();

    fireEvent.change(screen.getByLabelText(/^amount/i), { target: { value: "52.30" } });
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "Cold Storage" } });
    fireEvent.change(screen.getByLabelText(/date/i), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));

    expect(await screen.findByText(/Pick a date/)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("refuses a blank description with its own message", async () => {
    const { onSubmit } = renderModal();

    fireEvent.change(screen.getByLabelText(/^amount/i), { target: { value: "52.30" } });
    // Whitespace, not empty: `required` treats a space as present, so this is
    // a value the browser would have let through even before noValidate.
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));

    expect(await screen.findByText(/Add a short description/)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  // The server refuses a transaction dated after the household's today. The
  // form has no rule of its own for that: it shows the server's sentence,
  // stays open, and keeps what was typed so only the date needs fixing.
  it("shows the server's own sentence when the date is refused, and keeps the form open", async () => {
    const onSubmit = vi
      .fn<(values: TransactionFormValues) => Promise<unknown>>()
      .mockRejectedValue(new ApiError(422, "INVALID_DATE", "That date is in the future."));
    const { onClose } = renderModal({ onSubmit });

    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "Cold Storage" } });
    fireEvent.change(screen.getByLabelText(/^amount/i), { target: { value: "52.30" } });
    fireEvent.change(screen.getByLabelText(/account/i), { target: { value: "dbs" } });
    fireEvent.change(screen.getByLabelText(/date/i), { target: { value: "2099-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That date is in the future.");
    expect(onSubmit.mock.calls[0][0].occurredOn).toBe("2099-01-01");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/description/i)).toHaveValue("Cold Storage");
    expect(screen.getByLabelText(/^amount/i)).toHaveValue("52.30");
  });

  it("shows no delete control when adding", () => {
    renderModal();
    expect(screen.queryByRole("button", { name: /delete transaction/i })).not.toBeInTheDocument();
  });

  // Never window.confirm: a native dialog blocks every other browser event,
  // which would freeze Task 19's real-browser walk.
  it("confirms deletion in the page, never with a native confirm dialog", async () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    const confirmSpy = vi.spyOn(window, "confirm");
    const { onClose } = renderModal({ onDelete, initial: EXPENSE_TRANSACTION });

    fireEvent.click(screen.getByRole("button", { name: /delete transaction/i }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByText(/permanently deleted/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /yes, delete/i }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  // Sibling of AccountModal's own "names the currency, not the figure" test:
  // logging an expense against an IDR account (bca, in these fixtures -- and
  // the design's own "Transfer to BCA" row) with a figure that still has
  // cents must not tell the person to type back the exact thing they typed.
  it("names the currency, not the figure, when the account takes no cents", () => {
    renderModal();

    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "Warung" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "50000.50" } });
    fireEvent.change(screen.getByLabelText(/account/i), { target: { value: "bca" } });
    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));

    expect(
      screen.getByText("IDR doesn't use cents. Remove the decimal point."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Enter an amount, like 52.30.")).not.toBeInTheDocument();
  });

  // The smaller symptom review finding 2 named alongside the main bug:
  // receivedAmountTouched starts true when editing (so an already-stored
  // transfer's figure is never silently recomputed), but that reasoning does
  // not apply the first time editing a non-transfer switches its kind to
  // Transfer at all -- the brief says the field is "always present, prefilled
  // with the amount sent", and dbs (SGD, this transaction's own account) and
  // ocbc (SGD, the next account in the fixture list) share a currency, so
  // this is the optional/mirrored case, not the required one.
  it("prefills amount received even when editing a non-transfer switches it into one", () => {
    renderModal({ initial: EXPENSE_TRANSACTION });

    fireEvent.click(screen.getByRole("button", { name: "Transfer" }));

    expect(screen.getByLabelText(/amount received/i)).toHaveValue("52.30");
  });

  it("prefills every field from an existing transaction for editing", () => {
    renderModal({ initial: EXPENSE_TRANSACTION });

    expect(screen.getByLabelText(/description/i)).toHaveValue("Cold Storage");
    expect(screen.getByLabelText(/^amount/i)).toHaveValue("52.30");
    expect(screen.getByLabelText(/account/i)).toHaveValue("dbs");
  });

  // A category belongs to one kind. Picking Groceries on Expense and then
  // switching to Income once left "cat-groceries" in state while the field
  // looked empty, and the server refused the save.
  it("does not carry a stale category id across a kind switch", async () => {
    const { onSubmit } = renderModal({ onSubmit: vi.fn().mockResolvedValue(undefined) });

    await pickGroceries();

    fireEvent.click(screen.getByRole("button", { name: "Income" }));
    expect(screen.getByLabelText(/category/i)).toHaveValue("");
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "Salary" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "1000.00" } });
    fireEvent.change(screen.getByLabelText(/account/i), { target: { value: "dbs" } });
    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].categoryId).toBeNull();
  });

  it("saves with a category created in the form, and cannot be saved while it is being created", async () => {
    const pets = { id: "cat-pets", name: "Pet food", kind: "expense" as const, archived: false };
    const { onSubmit } = renderModal({}, CATEGORIES, undefined, {
      "GET /api/v1/categories?includeArchived=true": [
        { status: 200, body: { categories: CATEGORIES } },
        { status: 200, body: { categories: [...CATEGORIES, pets] } },
      ],
      "POST /api/v1/categories": { status: 201, body: { category: pets } },
    });
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "Kibble" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "20.00" } });
    fireEvent.click(screen.getByLabelText(/category/i));
    await screen.findByRole("option", { name: "Groceries" });
    fireEvent.change(screen.getByLabelText(/category/i), { target: { value: "Pet food" } });

    fireEvent.click(screen.getByRole("option", { name: '+ Create "Pet food"' }));
    const save = screen.getByRole("button", { name: /save transaction/i });
    expect(save).toBeDisabled();

    await waitFor(() => expect(save).toBeEnabled());
    expect(screen.getByLabelText(/category/i)).toHaveValue("Pet food");
    fireEvent.click(save);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0].categoryId).toBe("cat-pets");
  });

  it("holds back the press of Save that would drop a typed category name", async () => {
    const { onSubmit, onClose } = renderModal();
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "Kibble" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "20.00" } });
    fireEvent.click(screen.getByLabelText(/category/i));
    await screen.findByRole("option", { name: "Groceries" });
    fireEvent.change(screen.getByLabelText(/category/i), { target: { value: "pet foo" } });

    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));
    expect(screen.getByRole("alert")).toHaveTextContent('"pet foo" was not saved as a category.');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].categoryId).toBeNull();
  });

  it("does not pick an expense category that finishes being created after switching to Income", async () => {
    const pets = { id: "cat-pets", name: "Pet food", kind: "expense" as const, archived: false };
    renderModal();
    fireEvent.click(screen.getByLabelText(/category/i));
    await screen.findByRole("option", { name: "Groceries" });
    fireEvent.change(screen.getByLabelText(/category/i), { target: { value: "Pet food" } });

    let answerPost: (response: Response) => void = () => {};
    const slowPost = vi.fn((_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Promise<Response>((resolve) => (answerPost = resolve))
        : Promise.resolve(new Response(JSON.stringify({ categories: [...CATEGORIES, pets] }), { status: 200 })),
    );
    vi.stubGlobal("fetch", slowPost);
    fireEvent.click(screen.getByRole("option", { name: '+ Create "Pet food"' }));
    await waitFor(() => expect(slowPost).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: "Income" }));
    await act(async () => answerPost(new Response(JSON.stringify({ category: pets }), { status: 201 })));

    await waitFor(() => expect(screen.getByRole("button", { name: /save transaction/i })).toBeEnabled());
    expect(screen.getByLabelText(/category/i)).toHaveValue("");
  });

  // Review finding 2: receivedAmountTouched used to gate both "mirror the
  // amount sent" and "clear + require on a currency mismatch". Typing a bank
  // fee while dbs -> ocbc (both SGD) marks the field touched; changing the
  // destination to bca (IDR) afterward must still clear it, because a figure
  // typed under one currency is never valid to keep once the assumption
  // changes -- left alone, "120.00" would be sent as receivedAmountMinor:
  // 12000, silently reinterpreted as 120 *rupiah* instead of the 120 Singapore
  // dollars it was typed as.
  it("clears a received amount typed under one currency once the destination currency changes", () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderModal({ onSubmit });

    fireEvent.click(screen.getByRole("button", { name: "Transfer" }));
    fireEvent.change(screen.getByLabelText(/from account/i), { target: { value: "dbs" } });
    fireEvent.change(screen.getByLabelText(/to account/i), { target: { value: "ocbc" } });
    fireEvent.change(screen.getByLabelText(/amount received/i), { target: { value: "120.00" } });
    expect(screen.getByLabelText(/amount received/i)).toHaveValue("120.00");

    fireEvent.change(screen.getByLabelText(/to account/i), { target: { value: "bca" } });

    const receivedField = screen.getByLabelText(/amount received/i);
    expect(receivedField).toHaveValue("");
    expect(receivedField).toBeRequired();

    // The stale figure must not be submittable by accident either: without
    // retyping anything, submitting must not carry the discarded "120.00"
    // forward. required+literally-empty means jsdom's own constraint
    // validation refuses the submit event before this component's handler
    // ever runs (the same as a real browser), so onSubmit not being called is
    // exactly what proves the old figure went nowhere. This is a *narrower*
    // claim than "handleSubmit's own required check is dead code" -- it is
    // not: that check also catches a whitespace-only value, which native
    // validation treats as present and lets through (see the dedicated test
    // below), so it fires for real on that path even though it can't fire on
    // this one.
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "Transfer to BCA" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "500.00" } });
    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));

    expect(onSubmit).not.toHaveBeenCalled();
  });

  // Re-review finding: handleKindChange reset categoryId/receivedAmountTouched
  // unconditionally, with no check that the clicked kind differs from the
  // one already active -- and every kind button calls it on every click,
  // including a re-click of the kind already showing. Picking a category,
  // then clicking that same kind's own button again, silently reverted the
  // field to blank.
  it("keeps a chosen category when the already-active kind is clicked again", async () => {
    renderModal();

    await pickGroceries();

    fireEvent.click(screen.getByRole("button", { name: "Expense" }));

    expect(screen.getByLabelText(/category/i)).toHaveValue("Groceries");
  });

  // Same regression, the monetary path: a same-currency transfer's bank-fee
  // figure -- typed by hand, and legitimately different from the amount
  // sent -- must survive a re-click of the "Transfer" button already active,
  // not be silently overwritten by the mirror-to-amount-sent behaviour.
  it("keeps a manually typed received amount when the already-active Transfer kind is clicked again", () => {
    renderModal();

    fireEvent.click(screen.getByRole("button", { name: "Transfer" }));
    fireEvent.change(screen.getByLabelText(/from account/i), { target: { value: "dbs" } });
    fireEvent.change(screen.getByLabelText(/to account/i), { target: { value: "ocbc" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "100.00" } });
    fireEvent.change(screen.getByLabelText(/amount received/i), { target: { value: "98.50" } });
    expect(screen.getByLabelText(/amount received/i)).toHaveValue("98.50");

    fireEvent.click(screen.getByRole("button", { name: "Transfer" }));

    expect(screen.getByLabelText(/amount received/i)).toHaveValue("98.50");
  });

  // Re-review finding: handleSubmit's own required check
  // (receivedAmountInput.trim() === "") is deliberately broader than the
  // field's native `required` attribute, which only blocks a literally empty
  // value -- a browser (and jsdom) lets whitespace through as "present".
  // Without this second check, a whitespace-only value would slip past
  // native validation, reach handleSubmit, and (since toMinorUnits also
  // rejects it) still be refused -- but proving that refusal actually fires
  // is the point: it is what makes the "Enter what actually arrived" text
  // real code, not a message native validation always pre-empts.
  it("refuses a whitespace-only received amount even though native validation lets it through", () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderModal({ onSubmit });

    fireEvent.click(screen.getByRole("button", { name: "Transfer" }));
    fireEvent.change(screen.getByLabelText(/from account/i), { target: { value: "dbs" } });
    fireEvent.change(screen.getByLabelText(/to account/i), { target: { value: "bca" } });
    fireEvent.change(screen.getByLabelText(/amount received/i), { target: { value: "   " } });
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "Transfer to BCA" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "500.00" } });
    fireEvent.click(screen.getByRole("button", { name: /save transaction/i }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/enter what actually arrived/i)).toBeInTheDocument();
  });

  // QA ISSUE-003, the browser's half: the ledger opens on the household's
  // month, so the row this form dates "today" has to be dated the household's
  // today, or it is saved into a month that is not on screen.
  it("a new transaction's date defaults to the household's today, whatever zone the browser is in", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:00 UTC on 30 September: 16:00 that day in Los Angeles, where the
    // browser is, and 07:00 on 1 October in Singapore, where the household is.
    process.env.TZ = "America/Los_Angeles";
    vi.setSystemTime(new Date("2026-09-30T23:00:00Z"));
    renderModal();

    await waitFor(() => expect(screen.getByLabelText(/date/i)).toHaveValue("2026-10-01"));
  });

  // The server refuses a description over 200 characters; the box stops
  // there so nobody types a sentence only to be told it is too long.
  it("stops the description at the server's 200-character limit", () => {
    renderModal();
    expect(screen.getByLabelText(/description/i)).toHaveAttribute("maxLength", "200");
  });
});
