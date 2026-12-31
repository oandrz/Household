// After a template gains a category: offering the same cap to this month and
// later ones. Every request is stubbed, so each test says what was sent.
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RouteResponse } from "../../test/fetchStub";
import {
  capField,
  DINING,
  GROCERIES,
  GYM,
  ok,
  openEditor,
  PETS,
  pickCategory,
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

const UPCOMING = "GET /api/v1/budgets/upcoming";
const ADD = "POST /api/v1/budgets/missing-caps";
const upcoming = (months: Record<string, string[]>) =>
  ok({ months: Object.entries(months).map(([month, cappedCategoryIds]) => ({ month, cappedCategoryIds })) });
const added = (...months: string[]) => ok({ added: months.map((month) => ({ month, categoryIds: [DINING.id] })) });

const THREE_MONTHS = upcoming({
  "2027-01": [GROCERIES.id],
  "2027-02": [GROCERIES.id],
  "2027-03": [GROCERIES.id],
  "2027-04": [GROCERIES.id, DINING.id],
});
const SAVED = "'Normal month' is saved.";
const addTo = (count: string) => screen.getByRole("button", { name: `Add to ${count}` });
const month = (name: string) => screen.getByRole("checkbox", { name });

// Gives the template a cap of 80 for dining out, and saves it.
async function saveWithDining(routes: Record<string, RouteResponse | RouteResponse[]>) {
  const view = renderTemplates(routes);
  await openEditor();
  pickCategory("Dining out");
  type(capField("Dining out"), "80");
  fireEvent.click(save());
  return view;
}

const theOffer = () => screen.findByText("Also add this cap to these months?");

describe("AddCapsToMonths", () => {
  it("offers the cap to each month that lacks it, and adds it only when asked", async () => {
    const post = recording(added("2027-01", "2027-02", "2027-03"));
    const { writes } = await saveWithDining({ [UPCOMING]: THREE_MONTHS, [ADD]: post.route });
    await theOffer();

    expect(screen.getByRole("heading", { name: SAVED })).toHaveFocus();
    expect(screen.getByText("Dining out").closest("li")).toHaveTextContent("Dining out S$80.00");
    expect(
      screen.getByText(
        "Only this month and later ones that already have caps are listed. Other changes to the template don't affect these months.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    for (const name of ["January 2027", "February 2027", "March 2027"]) expect(month(name)).toBeChecked();
    expect(
      screen.getByText("April 2027 already has a cap for Dining out, so it stays as it is."),
    ).toBeInTheDocument();
    expect(writes()).toEqual([PUT_NORMAL]);

    fireEvent.click(addTo("3 months"));
    expect(await screen.findByRole("status")).toHaveTextContent("Added to January, February and March 2027.");
    expect(post.sent).toEqual([
      { months: ["2027-01", "2027-02", "2027-03"], caps: [{ categoryId: DINING.id, capMinor: 8000 }] },
    ]);
    expect(screen.getByRole("heading", { name: "Your templates" })).toHaveFocus();
  });

  it("leaves out a month that is unticked, and needs one to add to", async () => {
    const post = recording(added("2027-01", "2027-03"));
    await saveWithDining({ [UPCOMING]: THREE_MONTHS, [ADD]: post.route });
    await theOffer();

    fireEvent.click(month("January 2027"));
    fireEvent.click(month("February 2027"));
    expect(addTo("1 month")).toBeEnabled();
    fireEvent.click(month("March 2027"));
    expect(screen.getByRole("button", { name: "Choose a month" })).toBeDisabled();
    fireEvent.click(month("January 2027"));
    fireEvent.click(month("March 2027"));
    fireEvent.click(addTo("2 months"));

    await screen.findByRole("status");
    expect(post.sent).toEqual([expect.objectContaining({ months: ["2027-01", "2027-03"] })]);
  });

  it("changes no month when only the template is wanted", async () => {
    const { writes } = await saveWithDining({ [UPCOMING]: THREE_MONTHS });
    await theOffer();
    fireEvent.click(screen.getByRole("button", { name: "No, only the template" }));
    expect(screen.getByRole("status")).toHaveTextContent(`${SAVED} Your months have not changed.`);
    expect(writes()).toEqual([PUT_NORMAL]);
  });

  it.each([
    ["no month has caps", {}],
    ["every month has the cap already", { "2027-01": [DINING.id] }],
  ])("asks nothing when %s", async (_, months) => {
    await saveWithDining({ [UPCOMING]: upcoming(months) });
    expect(await screen.findByRole("status")).toHaveTextContent(`${SAVED} Your months have not changed.`);
    expect(screen.queryByText("Also add this cap to these months?")).not.toBeInTheDocument();
  });

  it("does not even look at the months when only a cap changed", async () => {
    const { requests } = renderTemplates();
    await openEditor();
    type(capField("Groceries"), "1000");
    fireEvent.click(save());
    await screen.findByRole("status");
    expect(requests()).not.toContain(UPCOMING);
  });

  it("says which caps a month will get when it has some of them", async () => {
    renderTemplates({
      [`GET ${ROSTER_URL}`]: roster(GROCERIES, DINING, TRANSPORT, PETS, GYM),
      [UPCOMING]: upcoming({
        "2027-01": [GROCERIES.id],
        "2027-02": [GYM.id],
        "2027-03": [GYM.id, DINING.id],
        "2027-04": [GYM.id, DINING.id],
      }),
    });
    await openEditor();
    for (const name of ["Dining out", "Gym"]) {
      pickCategory(name);
      type(capField(name), "80");
    }
    fireEvent.click(save());
    await screen.findByText("Also add these caps to these months?");
    expect(month("January 2027")).toBeChecked();
    expect(month("February 2027: Dining out only")).toBeChecked();
    expect(
      screen.getByText("March and April 2027 already have every one of these caps, so they stay as they are."),
    ).toBeInTheDocument();
  });

  it("reports what the server did, not what was asked", async () => {
    await saveWithDining({ [UPCOMING]: THREE_MONTHS, [ADD]: added("2027-01") });
    await theOffer();
    fireEvent.click(addTo("3 months"));
    expect(await screen.findByRole("status")).toHaveTextContent("Added to January 2027.");
  });

  it("says so when no month needed the cap after all", async () => {
    await saveWithDining({ [UPCOMING]: THREE_MONTHS, [ADD]: added() });
    await theOffer();
    fireEvent.click(addTo("3 months"));
    expect(await screen.findByRole("status")).toHaveTextContent("No month needed a change.");
  });

  it("says the template is saved when the months cannot be read, and tries again", async () => {
    await saveWithDining({ [UPCOMING]: [refusal(500, "INTERNAL", "Broken."), THREE_MONTHS] });
    expect(await screen.findByText("The template is saved, but your months couldn't be checked.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to templates" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await theOffer();
  });

  it("shows why it was refused and keeps the ticks", async () => {
    await saveWithDining({
      [UPCOMING]: THREE_MONTHS,
      [ADD]: refusal(422, "BUDGET_CATEGORY_UNKNOWN", "That category is not in this household."),
    });
    await theOffer();
    fireEvent.click(month("February 2027"));
    fireEvent.click(addTo("2 months"));
    expect(await screen.findByRole("alert")).toHaveTextContent("That category is not in this household.");
    expect(month("February 2027")).not.toBeChecked();
    expect(addTo("2 months")).toBeEnabled();
  });

  it("does not claim nothing was added when no answer came back", async () => {
    await saveWithDining({ [UPCOMING]: THREE_MONTHS, [ADD]: refusal(502, "UNKNOWN", "Bad gateway.") });
    await theOffer();
    fireEvent.click(addTo("3 months"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't confirm that the caps were added. Trying again is safe.",
    );
    expect(addTo("3 months")).toBeEnabled();

    // They may have been added, so it must not say that they were not.
    fireEvent.click(screen.getByRole("button", { name: "No, only the template" }));
    expect(screen.getByRole("status").textContent).toBe(SAVED);
  });

  it("reads the months again when the offer outlived its first month", async () => {
    await saveWithDining({
      [UPCOMING]: [THREE_MONTHS, upcoming({ "2027-02": [GROCERIES.id] })],
      [ADD]: refusal(422, "BUDGET_MONTH_OUT_OF_RANGE", "Budgets go from January 2000."),
    });
    await theOffer();
    fireEvent.click(addTo("3 months"));
    await waitFor(() => expect(addTo("1 month")).toBeEnabled());
    expect(screen.getByRole("alert")).toHaveTextContent("The list of months has changed. Check it and try again.");
    expect(month("February 2027")).toBeChecked();
  });

  it("adds once when Add is pressed twice", async () => {
    const { writes } = await saveWithDining({ [UPCOMING]: THREE_MONTHS, [ADD]: added("2027-01") });
    await theOffer();
    act(() => {
      addTo("3 months").click();
      addTo("3 months").click();
    });
    await screen.findByRole("status");
    expect(writes()).toEqual([PUT_NORMAL, ADD]);
  });
});
