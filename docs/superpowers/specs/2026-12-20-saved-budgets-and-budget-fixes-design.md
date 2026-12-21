# Saved budgets, and four Budget fixes — design

2026-12-20. Two parts that ship in this order on one branch (`feat/saved-budgets`):

1. **Four fixes** to problems the persona test of 2026-12-17 found on the Budget page
   (`web-agent-testers/REPORT.md`, problems 1–4).
2. **Saved budgets**: a household names a budget ("Normal month", "Holiday month") and
   reuses it for any month.

## Why

The product owner, as a user, wants to see the budgets they have already built and use one
for the month in front of them. Today the only reuse is the empty month's "Import last
month" card, which appears only when the month just before has a budget. A household that
budgeted in September and skipped October and November cannot reuse September in December
without retyping every cap. The persona test also hit this: it took four presses of
"Previous month" to find the only budget.

The four fixes come first because they make the page that the new feature lives on
trustworthy. Today the Edit budget dialog hides category names on a phone, and History
shows an overspend as good news.

---

## Part 1 — the four fixes

### 1. Category names are hidden in Edit budget on a phone

**Today.** `BudgetCategoryRow` is one flex row: name (`flex-1 min-w-0`), cap (`w-28`, 112px),
"Archive", ✕ (`w-11`). At 320px the name field gets about 24px and shows nothing; at 360px
it shows four letters. The persona tester typed caps into name fields and renamed two
categories by mistake.

**Change.** Below the `sm` breakpoint (640px), each row becomes two lines: the name field
across the full width, then the cap, "Archive" and ✕ on a line underneath. At `sm` and above
the row stays as it is today. The `min-w-0` that stops the row overflowing the dialog stays.

**Done when.** In a real browser at 320px and 360px, every name field in the dialog is at
least 200px wide and shows the whole of "Kids & school". The dialog never scrolls sideways
at 320px, 375px or 1440px. The check measures the dialog's own `scrollWidth`, not the
document's, because a native `<dialog>` paints in the top layer (the Mobile-responsive row
of the feature tracker explains why the document's check cannot see it).

**Not in scope.** The rows re-ordering while you edit. One tester reported it, but no
screenshot shows it and the modal does not sort. If the builder sees it happen, note it in
LEARNING; don't fix it here.

### 2. Budget history shows the same overspend as good and bad news

**Today.** The "Avg saved / month" card is always green (`text-accent`), so a negative
average (−S$1,304.50) reads as good news. Each month's row shows Spent − Budgeted with a
sign, so the same overspend is "+S$1,304.50" in red.

**Change.** One rule across the whole History dialog: no `+` or `−` on these figures.
Each figure says in words which way it went, and uses colour to match.

- Summary card: when the average is zero or more, the label is "Avg saved / month" with the
  amount in green. When it is below zero, the label is "Avg over / month" with the amount
  shown as a positive figure in red.
- Month row: "S$1,304.50 over" in red, or "S$200.00 under" in green. An exact match reads
  "On budget" in the normal text colour.
- The month still open keeps today's muted colour for its spent figure.

**Done when.** A unit test renders a history with one month over and one under, and checks
each label, figure and colour class. The test is shown to fail when the green class is put
back on a negative average.

### 3. The category rows don't add up to Spent

**Today.** `BudgetService.tallySpend` adds an uncategorised expense to Spent and to
Spending by person, but not to any category (its comment says "Categories has no
uncategorised row for a transaction to land in"). On the seed household, the rows sum to
S$5,193.50 and Spent says S$5,194.50.

**Change.** The Budget page shows an "Uncategorised" row at the end of the category list
whenever spending with no category is above zero. The row shows the amount spent and no cap.
It is not part of Budgeted. The month's response carries the uncategorised total from the
server; the frontend does not work it out itself.

This is the same mistake Spending by person had before its "Unattributed" row: a breakdown
that silently drops part of its total. Per the `hunting-sibling-defects` skill, the builder
also checks every other breakdown of a total on the money pages (Cashflow, the Overview
budget card, Finances) for the same gap, and fixes or records each one.

**Done when.** A Go test: an expense with no category makes the category rows, plus the
Uncategorised row, equal Spent. Also check that spending in an archived category with no
budget line still appears on some row. If it doesn't, the same rule covers it: no part of
Spent is left out of the list.

### 4. Every bad cap gets the same vague message

**Today.** `BudgetModal.handleSave` gives one message for "abc", "-50" and
"99999999999999999": `Enter a cap for "X" as a number, or leave it blank for 0.` The message
sits at the bottom of a scrolled dialog and the bad row is not marked.

**Change.** Three messages, for caps and for expected income alike:

| Input | Message |
|---|---|
| Not a number ("abc") | `Enter a cap for "Groceries" as a number, or leave it blank for 0.` (unchanged) |
| Below zero ("-50") | `A cap can't be negative. Check "Groceries".` (income: `Expected income can't be negative.`) |
| Above the ceiling | `The most a cap can be is S$1,000,000,000,000.` (the figure is `domain.MaxAmountMinor` in the household's currency, formatted with `formatMoney`) |

The first bad field gets a red outline (`aria-invalid="true"`), is scrolled into view and
takes focus, so the message never sits out of sight. The message stays where it is, and the
field carries `aria-describedby` pointing at it.

**Done when.** Unit tests cover each of the three cases for a cap and for income, and check
that the bad field has focus. A real-browser check at 360px shows the bad row on screen
after pressing Save.

---

## Part 2 — saved budgets

### What the person sees

```
Budget                                      ‹ December 2026 ›  History  Saved budgets  Edit budget

        No budget set for December yet
  [ Create your first budget ]  [ Start from a template ]

  ┌ Family of four ┐ ┌ 50 / 30 / 20 ┐ ┌ Import last month ┐
  ┌ Normal month   ┐ ┌ Holiday month ┐       ← the household's saved budgets
  │ 10 categories  │ │ 7 categories  │
  │ S$3,790        │ │ S$5,200       │
```

- **Using one.** An empty month lists the household's saved budgets as cards, after the
  built-in templates, newest first. Picking one opens Edit budget filled with its income and
  caps, the same way "Family of four" does today. The person can adjust and then presses
  "Save budget". Nothing is written until then.
- **Using one in a month that already has a budget.** Edit budget has a "Load a saved budget"
  picker at the top. Picking one replaces every row in the dialog, after a confirm ("Replace
  this month's caps with 'Normal month'?") whenever the dialog's rows differ from what was
  loaded.
- **Making one.** Edit budget has a "Save as a named budget…" button next to "Save budget".
  It asks for a name and saves the dialog's current income and caps as a saved budget. It
  does **not** save the month itself. That stays "Save budget"'s job, so pressing one never
  quietly does the other.
  - **While a category change is waiting, it is greyed out.** A new category, an archive, a
    rename or a restore only becomes real when "Save budget" is pressed, so until then a saved
    budget has nothing to point at. The button is disabled with the note "Save budget first,
    so these category changes are kept." Changes to caps and income alone never disable it.
  - Caps on categories that are already archived are left out of the saved budget.
- **Updating one.** "Save as a named budget…" with a name that already exists asks "Replace
  the saved budget 'Normal month'?". Yes overwrites its income and caps. Nothing else edits a
  saved budget's contents.
- **Managing them.** A "Saved budgets" button on the Budget page header (next to History)
  opens a dialog listing each one with its category count and total. Rename and delete are
  there. Delete asks first and is permanent: a saved budget is a plan, not a record, and no
  month refers to it.
- **No saved budgets yet.** The empty month shows only the built-in cards, as today. The
  Saved budgets dialog says how to make one: "Set up a month the way you like it, then press
  'Save as a named budget' in Edit budget."

### Decided with the product owner

- Saved budgets have **names** (not "reuse a past month").
- **Each month keeps its own copy.** Applying a saved budget copies its numbers into the
  month. Changing or deleting the saved budget later never changes any month. History stays
  true to what each month actually had.
- **"Save as a named budget" asks you to save first** while category changes are waiting,
  rather than saving the caps and quietly skipping the rest.
- **Storage is two tables of their own**, the same shape as `budgets` + `budget_lines`. The
  options considered:

  | Approach | Trade-off | Verdict |
  |---|---|---|
  | Two new tables, `budget_presets` + `budget_preset_lines` | Most code, but follows an existing pattern; the database refuses a line for a category that doesn't exist | **Chosen** |
  | One table, caps as a JSON list in a column | Less code; the database can no longer check categories, so the code must, which breaks the "refuse at the boundary" pattern | Rejected |
  | Rows in `budgets` with a name and no month | Almost no schema; every budget query (month, History, Overview, rollover) must remember to skip them | Rejected |

### Data

New migration `00029_budget_presets.sql`:

- `budget_presets`
  - `id` uuid primary key
  - `household_id` references `households`, on delete cascade
  - `name` text, not null, 1–80 characters (`CHECK`, like other names)
  - `expected_income_minor` bigint, null when not given, `CHECK >= 0`
  - `created_at`, `updated_at`
  - unique on (`household_id`, `lower(name)`)
- `budget_preset_lines`
  - `id`
  - `preset_id` references `budget_presets`, on delete cascade
  - `category_id` references `categories`
  - `cap_minor` bigint, not null, `CHECK >= 0`
  - unique (`preset_id`, `category_id`)

Amounts are minor units of the household's primary currency, the same as budgets. No
currency column, because budgets don't have one either.

### Backend

- **Domain:** `domain.BudgetPreset` (ID, HouseholdID, Name, ExpectedIncome `*Money`, Lines
  `[]BudgetLine`), with errors for a duplicate name and an empty or over-long name. A new
  `LimitBudgetPresets` kind capped at `MaxNamedThings` (200), counted by `HouseholdUsage` the
  way ADR 13 describes. (In conversation I suggested about 50; the existing 200 for named
  things is used instead, so there is one number to remember.)
- **Port:** `BudgetPresetRepository` in `usecase/ports_money.go`: List, Get, Create, Replace
  (name + income + lines, wholesale, in one transaction, like `BudgetRepository.Upsert`),
  Rename, Delete. A missing row is `domain.ErrNotFound`.
- **Service:** `BudgetPresetService` checks what `BudgetService.Save` checks for income and
  lines: not negative, within `MaxAmountMinor`, no duplicate category, and each category
  belongs to the household. It also checks the name, and the cap through `HouseholdUsage`
  before a create. It takes no actor, per ADR 8.
- **Routes,** in the same `requireCapability(money)` + `requireOwner` group as
  `/budgets/{month}`, with writes behind `requireCSRF`:
  - `GET /budget-presets`: list with each preset's lines, income, category count and total
  - `POST /budget-presets`: create; 409 `BUDGET_PRESET_NAME_TAKEN` on a duplicate name
  - `PUT /budget-presets/{id}`: replace name, income and lines
  - `PATCH /budget-presets/{id}`: rename only
  - `DELETE /budget-presets/{id}`: 204

  Every 2xx except the 204 carries a JSON body. Another household's id answers 404, never
  403.
- **Applying needs no endpoint.** The frontend fills the dialog, and the existing
  `PUT /budgets/{month}` saves the month.

### Frontend

- `useBudgetPresets` (list + mutations), with response shapes checked by zod schemas next
  to `budgetSchemas.ts`.
- `budgetModalPrefill.ts` gains a `savedBudget` entry. Its lines name categories by id.
  When a category has been archived since the budget was saved, its line is dropped, not
  loaded. The dialog then lists it under its own heading, "Archived since this was saved",
  using the same list-with-"Add" component the templates' `missing` notice uses. Pressing
  "Add" restores that category, exactly as it does for a template today. Reusing the list
  but changing the heading was my call: the person can see what was skipped and get it back
  in one press, and "Suggested by template" would be the wrong words here.
- Loading a saved budget replaces the expected income as well as the caps (my call: the
  saved budget is the whole plan).
- Saved-budget cards in `BudgetPage`'s empty state; the picker and "Save as a named
  budget…" in `BudgetModal`; a new `SavedBudgetsModal` for the list, rename and delete.
- Copy lives in `budgetCopy.ts`.

### Non-goals

- No link between a month and the saved budget it came from (decided: each month keeps its
  copy). So nothing like "this month uses Normal month".
- No automatic use of a saved budget when a new month starts.
- No Telegram command and no `hearthctl` subcommand. `hearthctl api` can already reach the
  new routes, and `docs/CLI.md` gets one example line.
- No sharing between households, and no saved budgets for limited members (owners only, the
  same as budgets).

### Anti-goals: what makes this a failure even if it works

- A saved budget changes a month the person didn't save, or deleting one changes History.
- "Save as a named budget" and "Save budget" get mixed up, so one press does both or the
  wrong one.
- A saved budget silently puts a cap on an archived category.

### Left to the builder

- Exact layout and wording of the cards, picker and Saved budgets dialog, within the copy
  above and the existing modal and card components.
- Whether `GET /budget-presets` returns lines inline or needs a second call. Inline is
  expected at 200 presets × about 15 lines.
- Test layout, following the project's existing budget tests.

### Done when (whole branch)

- `make lint && make test` green, and at least one new test mutation-checked
  (`proving-tests-can-fail`).
- The flow walked in a real browser, at 360px and at desktop width: save a budget as
  "Normal month" from September; go to an empty December and use it; change one cap and
  save December; rename and delete "Normal month"; check that December and History are
  unchanged.
- `docs/FEATURE_TRACKER.md` gains a "Saved budgets" row under Budget, with the summary
  table recounted. `docs/LEARNING.md` records the uncategorised-row defect as more evidence
  for the "breakdown silently drops part of its total" pattern. `docs/SYSTEM_DESIGN.md`
  gets the new tables, port, service and routes (`maintaining-system-design`).
