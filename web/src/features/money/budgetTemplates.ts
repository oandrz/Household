// Pure data and maths for the two built-in templates, "Family of four" and
// "50 / 30 / 20". Nothing here fetches or writes.
//
// A template names a job ("Groceries", "Dining out"...), never a category id.
// familyOfFourCaps and fiftyThirtyTwentyCaps answer those names with their
// caps, and templatePreview.ts matches them to the household's categories.

// The design's own Budget screen numbers (Household Dashboard.dc.html),
// carried here as primary-currency minor units. This table is also the
// weight 50/30/20 (below) splits proportionally from: a needs/wants name
// with no entry here (only "Health" today -- see NEEDS's own comment)
// simply has no seat at this table, i.e. weight zero, not a crash or a
// guessed number.
const FAMILY_OF_FOUR_CAPS: Record<string, number> = {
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
};

// The needs/wants sets 50/30/20 splits its two pools across. "Health" is a
// need, but there is no starter number for it above, so splitPool gives it no
// cap.
const NEEDS = [
  "Groceries",
  "Utilities",
  "Transport",
  "Insurance",
  "Kids & school",
  "Household",
  "Petrol",
  "Health",
];
const WANTS = ["Dining out", "Fun & hobbies", "Giving"];

type TemplateCap = { name: string; capMinor: number };

// The ten starter caps as they are: no income needed, just a round number to
// start from.
export function familyOfFourCaps(): TemplateCap[] {
  return Object.entries(FAMILY_OF_FOUR_CAPS).map(([name, capMinor]) => ({ name, capMinor }));
}

// splitPool divides one pool of money (50% or 30% of income) across `names`
// proportionally to their FAMILY_OF_FOUR_CAPS weight, flooring every line to
// a whole minor unit. Flooring (never rounding) is what keeps the promise
// "the split never exceeds income": summing floored shares of a pool can
// only come in at or under that pool, never over it, regardless of how the
// weights divide.
function splitPool(names: string[], poolMinor: number): TemplateCap[] {
  const weightOf = (name: string) => FAMILY_OF_FOUR_CAPS[name] ?? 0;
  const totalWeight = names.reduce((sum, name) => sum + weightOf(name), 0);
  if (totalWeight <= 0) return [];
  return (
    names
      .map((name) => ({ name, capMinor: Math.floor((poolMinor * weightOf(name)) / totalWeight) }))
      // A name with no weight has no job to fund from this pool -- NEEDS's own
      // comment says why "Health" always goes this way.
      .filter((cap) => cap.capMinor > 0)
  );
}

// fiftyThirtyTwentyCaps splits `incomeMinor` 50% needs / 30% wants, leaving
// 20% as unallocated savings headroom. With no income there is nothing to
// split, so there are no caps.
export function fiftyThirtyTwentyCaps(incomeMinor: number): TemplateCap[] {
  if (incomeMinor <= 0) return [];
  // Integer division, not `* 0.5`/`* 0.3` -- CLAUDE.md's money rule is
  // absolute: float never appears in a monetary path. `incomeMinor * 0.3` is
  // not always exact (333333 * 0.3 === 99999.90000000001 in IEEE 754), which
  // would hand splitPool a fractional pool it then floors from the wrong
  // starting point. `incomeMinor * 3` stays an exact integer for any income
  // a household could plausibly enter, so dividing that by 10 and flooring
  // is exact where the float route wasn't.
  return [
    ...splitPool(NEEDS, Math.floor(incomeMinor / 2)),
    ...splitPool(WANTS, Math.floor((incomeMinor * 3) / 10)),
  ];
}
