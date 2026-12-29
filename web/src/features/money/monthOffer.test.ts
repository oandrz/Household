import { describe, expect, it } from "vitest";
import { monthList, offerFor } from "./monthOffer";

const PETS = { categoryId: "pets", capMinor: 8000 };
const GYM = { categoryId: "gym", capMinor: 3000 };

describe("offerFor", () => {
  it("offers each month only the caps it lacks, and sets apart those that lack none", () => {
    expect(
      offerFor(
        [PETS, GYM],
        [
          { month: "2027-01", cappedCategoryIds: ["groceries"] },
          { month: "2027-02", cappedCategoryIds: ["groceries", "pets"] },
          { month: "2027-04", cappedCategoryIds: ["gym", "pets"] },
        ],
      ),
    ).toEqual({
      offered: [
        { month: "2027-01", missing: [PETS, GYM] },
        { month: "2027-02", missing: [GYM] },
      ],
      complete: ["2027-04"],
    });
  });
});

describe("monthList", () => {
  it.each([
    [["2027-01"], "January 2027"],
    [["2027-01", "2027-02"], "January and February 2027"],
    [["2027-01", "2027-02", "2027-03"], "January, February and March 2027"],
    [["2026-12", "2027-01"], "December 2026 and January 2027"],
  ])("writes %j as %s", (months, text) => {
    expect(monthList(months)).toBe(text);
  });
});
