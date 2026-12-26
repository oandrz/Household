import { describe, expect, it } from "vitest";
import { MAX_AMOUNT_MINOR, parseBudgetAmount, type ParsedAmount } from "./budgetAmount";

describe("parseBudgetAmount", () => {
  it.each<[string, ParsedAmount]>([
    ["", { kind: "blank" }],
    ["  ", { kind: "blank" }],
    ["0", { kind: "ok", minor: 0 }],
    ["1,200.50", { kind: "ok", minor: 120050 }],
    [",", { kind: "notANumber" }],
    ["S$800", { kind: "notANumber" }],
    ["-50", { kind: "negative" }],
    ["99999999999999999", { kind: "tooLarge" }],
  ])("reads %j as %j", (typed, expected) => {
    expect(parseBudgetAmount(typed, "SGD")).toEqual(expected);
  });

  it("accepts exactly the most the server stores, and refuses a cent more", () => {
    expect(parseBudgetAmount("1000000000000", "SGD")).toEqual({ kind: "ok", minor: MAX_AMOUNT_MINOR });
    expect(parseBudgetAmount("1000000000000.01", "SGD")).toEqual({ kind: "tooLarge" });
  });

  it("treats a too-long whole number in a no-decimal currency as too large, not as a typo", () => {
    expect(parseBudgetAmount("99999999999999999", "IDR")).toEqual({ kind: "tooLarge" });
  });

  it("treats a decimal point in a no-decimal currency as not a number", () => {
    expect(parseBudgetAmount("99999999999999999.5", "IDR")).toEqual({ kind: "notANumber" });
  });
});
