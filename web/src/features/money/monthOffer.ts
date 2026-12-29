// Which months a template's new caps are offered to, and how months are named
// together. The server decides again when the offer is taken: this only says
// what to show.
import type { UpcomingMonth } from "./budgetSchemas";
import { monthLabel, monthNameOnly } from "./month";
import type { NewCap } from "./templateDraft";

type OfferedMonth = { month: string; missing: NewCap[] };

export function offerFor(caps: NewCap[], upcoming: UpcomingMonth[]): { offered: OfferedMonth[]; complete: string[] } {
  const offered: OfferedMonth[] = [];
  const complete: string[] = [];
  for (const { month, cappedCategoryIds } of upcoming) {
    const missing = caps.filter(({ categoryId }) => !cappedCategoryIds.includes(categoryId));
    if (missing.length > 0) offered.push({ month, missing });
    else complete.push(month);
  }
  return { offered, complete };
}

// "January, February and March 2027": the year is said once, after the last
// month that is in it. `months` must be oldest first.
export function monthList(months: string[]): string {
  const yearOf = (month: string | undefined) => month?.slice(0, 4);
  return listed(
    months.map((month, i) => (yearOf(months[i + 1]) === yearOf(month) ? monthNameOnly(month) : monthLabel(month))),
  );
}

// "A", "A and B", "A, B and C".
export function listed(names: string[]): string {
  return new Intl.ListFormat("en-GB", { type: "conjunction" }).format(names);
}
