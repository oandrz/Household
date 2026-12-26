import { describe, expect, it } from "vitest";
import { familyOfFourCaps, fiftyThirtyTwentyCaps } from "./budgetTemplates";

const byName = (caps: { name: string; capMinor: number }[]) =>
  Object.fromEntries(caps.map(({ name, capMinor }) => [name, capMinor]));
const total = (caps: { capMinor: number }[]) => caps.reduce((sum, { capMinor }) => sum + capMinor, 0);

describe("familyOfFourCaps", () => {
  it("is the ten starter caps", () => {
    expect(byName(familyOfFourCaps())).toEqual({
      Groceries: 80000,
      "Dining out": 45000,
      "Kids & school": 60000,
      Insurance: 42000,
      Utilities: 32000,
      Transport: 30000,
      Petrol: 25000,
      Household: 25000,
      Giving: 20000,
      "Fun & hobbies": 20000,
    });
  });
});

describe("fiftyThirtyTwentyCaps", () => {
  it("has no caps while there is no income to split", () => {
    expect(fiftyThirtyTwentyCaps(0)).toEqual([]);
  });

  it("leaves at least a fifth of the income free", () => {
    expect(total(fiftyThirtyTwentyCaps(500000))).toBeLessThanOrEqual(400000);
  });

  // 333333 * 0.3 is 99999.90000000001 as a float, so this income tells whole
  // numbers from decimals. Every cap is rounded down, so they cannot add up to
  // more than the income.
  it("splits an awkward income exactly, in whole cents", () => {
    const caps = fiftyThirtyTwentyCaps(333333);
    expect(byName(caps)).toEqual({
      Groceries: 45351,
      Utilities: 18140,
      Transport: 17006,
      Insurance: 23809,
      "Kids & school": 34013,
      Household: 14172,
      Petrol: 14172,
      "Dining out": 52940,
      "Fun & hobbies": 23529,
      Giving: 23529,
    });
    expect(total(caps)).toBe(266661);
  });

  // It is among the needs, but the starter caps have no figure to weigh it by.
  it("has no cap for Health", () => {
    expect(byName(fiftyThirtyTwentyCaps(500000))).not.toHaveProperty("Health");
  });
});
