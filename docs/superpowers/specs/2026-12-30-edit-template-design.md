# Edit a template, and add its new categories to the months ahead — design

2026-12-30. Branch `feat/edit-template`. No database change.

"Template" here means one of the household's own. The code and routes call it a budget
preset. The two built-in templates (Family of four, 50 / 30 / 20) are not editable.

## Why

The product owner asked to update an existing template, and gave this example: "I need a new
category on all of the months for my budget."

Today a template has Use, Rename and Delete. To change one cap in it you must change a real
month, then save that month under the template's name and answer "Replace?".

Editing the template alone would not meet the example. A month keeps its own copy of the caps,
so months already set up would still lack the new category's cap. So this does two things:

1. **Edit** a template's income and caps.
2. After a save that added categories, **offer** to add those caps to this month and later
   months that already have caps.

## Goals

- Change a template without touching a month.
- Give a new category a cap in the template and every month already set up, in one go.

## Non-goals

- Editing the built-in templates.
- Starting from a month's page ("also add this to other months"). It can come later and use
  the same route.
- Linking months to templates. A month does not remember which template filled it.

## It has failed if

- a past month changes;
- a cap someone typed into a month is overwritten;
- an empty month gets a budget nobody asked for;
- a month changes without a press that named it.

## Approaches

| | What | Trade-off | |
|---|---|---|---|
| **1. Start from the template** | Edit on each template, then an offer to add new categories to months | Covers any change to a template; you must remember to start in Templates | **Chosen by the product owner** |
| 2. Start from the month | After a cap is set on a month's page, offer to copy it to other months and a template | Quickest for the example, but a template still cannot be opened and fixed, and the offer shows up for one-off caps too | Not now |
| 3. Months follow their template | An edit reaches every month filled from it | Would rewrite past months and hand-typed caps, and reverses "each month keeps its own copy" | Ruled out |

## Decided by the product owner

- Approach 1.
- The offer covers **this month and later ones**, never past months. Months that already have
  a cap for the category are skipped. Empty months stay empty.

---

## Part 1 — the editor

**Edit** sits between Use and Rename. It replaces the list inside the Templates dialog, the
way the Use preview does, with "Back to templates" at the top.

```
‹ Back to templates
Edit "Normal month"

Expected income   [ 6,000.00 ]
Caps
  Groceries       [   800.00 ]  Remove
  Transport       [   200.00 ]  Remove
  Old gym         [    50.00 ]  Remove      (archived)
  Pet food        [    80.00 ]  Remove
  Add a category  [ type a name        ]
Total S$1,130.00

[Cancel]  [Save template]
```

- **Nothing is sent until Save template.** This differs from the Budget page, where each cap
  saves itself: here a half-finished change should not become the template.
- **Order:** the household's own category order. Newly added rows go at the end.
- **Adding** uses the shared `CategoryPicker` (expense categories), so a new category can be
  created or an archived one restored on the spot. That category is real straight away, even if
  the edit is cancelled, as everywhere else. Picking one already listed moves the cursor to its
  cap. Otherwise the cursor goes to the new row's cap.
- **Amounts** are read by `parseBudgetAmount`, with the same messages as the page. `0` is a cap.
- **A blank cap is refused:** `Enter a cap for "Pet food", or remove it.` Treating blank as
  "remove" would silently drop a category someone had just added.
- **Blank income** is allowed and means the template has none.
- **At least one cap is needed.** With none, Save is disabled and a line says why.
- **Archived categories in the template are shown**, marked "(archived)". Saving replaces the
  whole template, so hiding them would delete their caps without a word. They are not in the
  Total, matching the count and total on the card.
- **The name** is not here. Rename already does it. The save sends the name the list now holds.
- **Unchanged:** Save closes the editor and sends nothing.
- **Leaving:** Cancel, Back, Escape and closing the dialog all drop the edit without asking.
  The dialog cannot reliably refuse Escape (see `TemplatesModal`).
- **Refusals** stay in the editor with everything typed kept. If the template was deleted
  elsewhere, go back to the list with the existing "was already deleted" message.
- **Two owners editing one template:** the later save wins. A lock is not worth its cost for a
  plan that changes no month.

It uses the existing `PUT /budget-presets/{id}`, which is not changed.

## Part 2 — the offer

**New categories** are those in the saved template that were not in it when the editor opened.
Changed and removed caps are never offered: a month may have its own number on purpose.

**Months offered:** from the current month on, each month that has at least one cap on a
category still in use, and lacks a cap for at least one new category. The current month is
today's in the household's calendar (ADR 12), **not** the month on screen. It covers every such
month, not only those filled from this template, because no month remembers that.

```
"Normal month" is saved.

Also add these caps?   Pet food S$80.00
  [x] January 2027
  [x] February 2027
  [x] March 2027
April 2027 already has a cap for Pet food, so it stays as it is.

[No, only the template]  [Add to 3 months]
```

- All months start ticked. The button counts them, and is disabled at none.
- With several new categories, a month that lacks only some of them says which it will get:
  "February 2027: Gym only".
- No new category, or no month to offer: skip this and return to the list with "Saved".
- If the months cannot be loaded, say the template is saved but the months could not be
  checked, with "Try again" and "Back to templates".
- If the server refuses, nothing was added: say so, keep the ticks, and allow another try.
- If no answer comes back (a timeout or a lost connection), the caps may have been added all the
  same. Say it could not be confirmed and that trying again is safe, and refresh the months.
- If the reply's `added` is empty, say no month needed a change: each already has the cap, or no
  longer has a budget.
- If the offer was left open past the end of a month, its first month is now a past one and the
  server refuses it. Load the months again and say the list has changed, not the usual
  "from January 2000" message.
- Afterwards, return to the list with what really happened, from the server's reply:
  "Added to January, February and March 2027."
- Once dismissed, the offer does not come back. The caps can still be typed in each month.

## Server

Two routes, owner-only, in the same guard groups as the other budget routes. The write is in
the budget CSRF group. Both belong to `BudgetService`, not `BudgetPresetService`: the months are
what they read and change, and a template write still never changes a month.

**`GET /api/v1/budgets/upcoming`**

```json
{ "months": [ { "month": "2027-01", "cappedCategoryIds": ["…"] } ] }
```

Current month onwards, oldest first, only months with a cap on a live category. This is the
rule `LatestBudgetMonthWithCapsBefore` already uses; keep the two the same.

**`POST /api/v1/budgets/missing-caps`**

```json
{ "months": ["2027-01", "2027-02"], "caps": [ { "categoryId": "…", "capMinor": 8000 } ] }
```

replies 200 with only what changed:

```json
{ "added": [ { "month": "2027-01", "categoryIds": ["…"] } ] }
```

- **One transaction:** every month or none.
- **Only fills gaps.** The insert does nothing when the cap exists, so a cap typed since the
  offer was drawn survives. That month is left out of `added`.
- **Never creates a month.** It must not use `EnsureBudget`, which creates rows. A month that has
  lost all its caps since the offer is skipped.
- **The months are not trusted.** One before the current month, or past the 24-month window, is
  `ErrBudgetMonthOutOfRange` and nothing is written. An empty list of months or caps is
  `ErrBudgetChangeInvalid`. Repeated months count once.
- Amounts follow `validateBudgetAmounts`. A category from another household is
  `ErrBudgetCategoryUnknown`.
- Month rows are locked in date order, so two of these at once cannot deadlock.
- Expected income and the rollover stamp are not touched.

No new stored-data limit (ADR 13): it adds at most one line per category to months that exist.

In the browser the write joins the queue `useBudget` uses for month writes, then refreshes every
month and History.

---

## Earlier decisions this changes

| Decision | Now |
|---|---|
| 2026-12-20: only "Replace?" edits a template's contents | **Reversed.** Edit does too. "Replace?" stays |
| 2026-12-20: each month keeps its own copy | Unchanged. Months change only through the separate offer |
| A new month is never filled automatically | Unchanged. Empty months are never offered |

## Documents and wording to update

- `docs/GUIDE.md`, "Use a template": add Edit and the offer.
- `CONTEXT.md`, Template: changing one changes no month unless you accept the offer.
- Header comments in `YourTemplates.tsx` and `useBudgetPresets.ts`.
- `docs/SYSTEM_DESIGN.md`: the two routes and the repository methods.
- `docs/FEATURE_TRACKER.md`: the Templates row, and a recount. `docs/LEARNING.md`: what it taught.
- `docs/CLI.md`: one `hearthctl api` example. No new subcommand.

The delete question ("Months that used it keep their caps") is still true and stays.

## Done when

- `make lint && make test` are green, and at least one new test has been seen to fail.
- Database tests show: a past month is refused; an existing cap survives; an empty month gets no
  row; a failure part-way writes nothing; another household's months and categories are untouched.
- A test shows an archived category's cap survives an edit.
- In a real browser, with December (past), January (current), February and March set up and May
  empty:
  1. Edit the template, create a brand-new category at S$80 and accept. January to March get it;
     December is unchanged and May is still empty.
  2. Give April a cap for an existing category that the template and January to March lack. Add
     that category to the template and accept. January to March get it and April keeps its own.
  3. Repeat the first with a past month on screen.
- The first walk works by keyboard alone, and at 320px with nothing scrolling sideways inside the
  dialog.

## Left to the builder

File and component names, exact copy where not quoted, SQL shape, and how the rows share code
with the Budget page.
