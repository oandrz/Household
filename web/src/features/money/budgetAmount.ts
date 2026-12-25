// What an amount typed on the Budget screen means. Every field that takes one
// reads it through here, so none of them can disagree about "1,200.50" or a
// lone comma.
import { inputDecimals, toMinorUnits } from "./formatMoney";

// The largest amount the server stores: domain.MaxAmountMinor. The server
// refuses above it too; checking here lets the message sit on the field and
// name the figure.
export const MAX_AMOUNT_MINOR = 100_000_000_000_000;

// "blank" is not 0. For a cap it means "not budgeted" and for income "none";
// 0 means "spend nothing here". The caller must decide what to do with each.
export type ParsedAmount =
  | { kind: "blank" }
  | { kind: "ok"; minor: number }
  | { kind: "notANumber" }
  | { kind: "negative" }
  | { kind: "tooLarge" };

// toMinorUnits returns null both for "abc" and for a figure too long to hold
// exactly (past Number.MAX_SAFE_INTEGER once in cents), so a null alone cannot
// tell "type a number" from "that is too big". A null on something shaped like
// a plain number, with no more decimals than the currency allows, is the
// second. The negative check runs first because a huge negative figure is
// also null from toMinorUnits, and "can't be negative" is the true problem.
export function parseBudgetAmount(input: string, currency: string): ParsedAmount {
  // Blank is tested before commas are removed: a lone "," is a typo, and
  // reading it as blank would clear an amount nobody asked to clear.
  if (input.trim() === "") return { kind: "blank" };
  const cleaned = input.trim().replace(/,/g, "");
  if (/^-\d+(\.\d+)?$/.test(cleaned)) return { kind: "negative" };

  const minor = toMinorUnits(cleaned, currency);
  if (minor !== null) {
    // Inclusive, as domain.CheckAmountWithinLimit is: the ceiling itself is
    // a valid amount.
    return minor > MAX_AMOUNT_MINOR ? { kind: "tooLarge" } : { kind: "ok", minor };
  }

  const plainNumber = /^\d+(?:\.(\d+))?$/.exec(cleaned);
  const decimalsTyped = plainNumber?.[1]?.length ?? 0;
  if (plainNumber && decimalsTyped <= inputDecimals(currency)) return { kind: "tooLarge" };
  return { kind: "notANumber" };
}
