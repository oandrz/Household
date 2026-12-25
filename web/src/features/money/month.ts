// Formatting for a "YYYY-MM" month string. Which month it is NOW is not
// decided here: that is the household's month, lib/householdDate.ts's
// monthIn(zone).

// "2026-07" -> "July 2026", for the month headings on TransactionsPage and
// BudgetPage (both receive the month as "YYYY-MM"). Parsed onto day 2 of the
// month, not day 1 -- day 1 at a negative UTC offset can read back as the
// *previous* month once `new Date(year, month, day)` applies the runtime's
// local timezone, and day 2 has no such edge for any real-world offset.
export function monthLabel(month: string): string {
  const [year, monthNum] = month.split("-").map(Number);
  return new Date(year, monthNum - 1, 2).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

// "2026-07" -> "July", where the year is already on screen or could only be
// this one ("No budget set for July yet"). monthLabel is for everywhere a
// person scrolling through months needs the year to tell two Julys apart.
export function monthNameOnly(month: string): string {
  const [year, monthNum] = month.split("-").map(Number);
  return new Date(year, monthNum - 1, 2).toLocaleDateString("en-US", { month: "long" });
}

// "2026-01" and -1 -> "2025-12". Built on day 1 of the month, so there is no
// "day 31 does not exist next month" to go wrong.
export function shiftMonth(month: string, delta: number): string {
  const [year, monthNum] = month.split("-").map(Number);
  const shifted = new Date(year, monthNum - 1 + delta, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, "0")}`;
}
