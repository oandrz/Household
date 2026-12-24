# Budget as a sheet — design

2026-12-24. Status: **waiting for the product owner's approval.** Nothing is built yet.

## Why

The product owner, using Budget as a person would, said the experience is very bad: "I can't
add my own category" and "I can't create my own budget".

Both are possible today, and both are hidden:

- The only place in the web app that creates a category is the last option of a dropdown
  inside the Edit budget dialog.
- "Create your first budget" opens a dialog titled "Edit budget" with an income box and that
  dropdown. "Start from a template" opens the same blank dialog.
- Every month starts empty, so this work comes back each month.

So the fix is not more features. It is to remove the dialog and the empty month.

## Goals

An owner of the household can:

1. Set a cap by clicking the number on the Budget page. No dialog.
2. Add their own category from Budget, Transactions or Bills, at the moment they need it.
3. Rename, archive and restore a category from the Budget page.
4. Open a new month and find last month's caps already there and counting.
5. See what they usually spend on a category and use it as the cap in one press.
6. Give uncategorised spending a category without leaving Budget.
7. Save a month as a template and use a template for any month.

## Non-goals

- Category groups (Needs / Wants), category order, category icons.
- Filling caps from Bills.
- Carrying one category's leftover into next month, or moving money between categories.
- Merging two categories.
- Telegram replies such as "Groceries: 80% used".
- New `hearthctl` subcommands. `hearthctl api` reaches the new routes.
- Budget for limited members. It stays owner-only.

## Anti-goals: what makes this a failure even if it works

- A past month's caps change, or a past month gains a budget nobody had.
- Browsing months creates budgets.
- One owner's save erases another owner's cap.
- A typed number is lost without a message.
- A cap nobody chose is presented as if the household chose it.

---

## Approaches

| | What it is | Trade-off | Verdict |
|---|---|---|---|
| A. Fix the friction | Keep the dialog. Add a Categories screen, better titles, "+ Create" in pickers | Smallest and safest, but budgeting stays inside a dialog and months stay empty | Rejected: it hides the problem better instead of removing it |
| **B. The page is the editor** | Caps are edited in the rows, categories are created wherever one is picked, months copy forward | Rewrites the Budget page and reverses the "never automatic" decision | **Chosen by the product owner** |
| C. Every dollar gets a job | Zero-based budgeting with money moved between categories | Powerful, but a different way of thinking about money and far beyond the complaint | Rejected |

---

## What the person sees

Desktop:

```
Budget                                   ‹ January 2027 ›   [Templates] [History]
Copied from December.  Start empty instead

Expected income  S$8,000        Budgeted S$5,200        Left to budget S$2,800
[ Budgeted ] [ Spent so far ] [ Remaining ] [ Daily pace ]        ← today's four cards

Category            Cap            Spent       Left
Groceries           [ 800.00 ]     S$310       S$490       ⋯
Dining out          [ 300.00 ]     S$340       S$40 over   ⋯
Pet food            [ Set cap ]    S$62        –           ⋯
                    You usually spend about S$75. Use it
Uncategorised       –              S$45        –           Sort these
+ New category
Archived categories (2)
Income categories (1)
```

Phone (below `sm`): two lines per category, so the name is never squeezed.

```
Groceries                              ⋯
[ 800.00 ]      S$310 spent · S$490 left
```

Spending by person, the insight card, the rollover card and the History dialog stay as they are.

### Editing a cap

- Click or tab into the cap and type. **Enter** saves and moves to the next cap. Leaving the
  field saves. **Escape** puts the old number back.
- Nothing is sent while typing, and nothing is sent when the number did not change.
- **Blank means "not budgeted". 0 means "spend nothing here"**, so any spending shows as over.
- A refused save keeps what was typed, marks the field, and puts the message under it. The
  December messages for "below zero" and "above the ceiling" are reused. "Not a number" ends
  differently, because blank no longer means 0: `Enter a cap for "Groceries" as a number, or
  leave it blank for no cap.` The parser that turns blank into 0 changes with it.
- Saves run one at a time, in order. A reply never overwrites a field the person is typing in.
- Changing the month saves the open field into the month it was typed in. If that save is
  refused, the page stays on the month and shows why.
- Leaving the page any other way while a number is unsaved or refused asks first: "Your cap for
  Groceries isn't saved." **Stay** or **Leave without saving**.

Expected income works the same way. With no income, "Left to budget" is hidden. When caps add
up to more than income, it reads "S$200 over your income".

### Categories

- **+ New category** opens a name field at the end of the list. Enter creates it and moves to
  its cap.
- The **⋯** menu on a row has Rename and Archive.
- Archiving needs no confirm, because **Archived categories** at the end of the list restores
  it. A cap already set for that category stays in the months that have it, marked
  "(archived)", and is not copied to later months.
- **Income categories** sit in their own closed section below the archived ones, with the same
  Rename, Archive and Restore. They have no caps. Without this, a mistyped income category
  could never be fixed.
- An archived category is listed in a month only if it has a cap or spending there. Today
  every archived category is listed forever.

### Picking a category anywhere (Transactions, Bills, Sort these)

The dropdown becomes one shared control, `CategoryPicker`:

```
Category  [ pet f            ]
          ┌──────────────────────┐
          │ + Create "pet f"     │
          └──────────────────────┘
```

- Typing filters the list. "No category" stays available where it is today.
- **Create** appears only when no category has that name, ignoring capitals.
- If an archived category has the name, the option is **Restore "Pet food"** instead.
- One name belongs to one category, income and expense together, as the database already
  requires. Typing "Gifts" on an Income transaction when it is an expense category says
  "'Gifts' is already an expense category. Choose another name." It offers neither Create nor
  Restore.
- The new category is real straight away, even if the transaction is then cancelled.
- On an Income transaction it creates an income category. Bills and expenses create an
  expense category.
- It follows the standard keyboard and screen-reader pattern for a combobox, and works inside
  the app's native `<dialog>` at 320px without being cut off.
- The category *filter* on the Transactions page stays a dropdown. You cannot create there.

### Suggested caps

- A category with no cap shows "You usually spend about S$75. Use it". The same hint shows
  while editing a cap that is already set.
- When a month has no caps at all, one button, **Use my usual spending**, sets every
  suggestion at once.
- Nothing is applied without a press.

### A month with no caps

There is no separate empty screen. The categories are listed with blank caps, and one line
above them offers the ways to start:

```
Start with:  [Use my usual spending]  [Copy October]  [Templates]
```

Each button shows only when it can do something.

### Sort these

A dialog listing that month's expenses with no category, newest first, each with a
`CategoryPicker`. Picking one saves that transaction and removes the row. When none are left
it says "All sorted". A refused save stays on its row with the reason.

### Templates

"Saved budgets" becomes **Templates**, one dialog holding the built-in ones (Family of four,
50 / 30 / 20) and the household's own.

- **Use** shows the template's income and caps first, then **Use for January 2027**. If the
  month already has caps, it says "This replaces January's 9 caps."
- **Income is never erased by a template that has none.** Family of four has no income, so the
  month keeps its own. A template with a different income says so in the preview: "Expected
  income changes from S$8,000 to S$9,500."
- 50 / 30 / 20 uses the month's income, and asks for it in the preview when there is none.
- Categories the household lacks, or has archived, are listed in the preview with **Add** or
  **Restore**. They are never added silently.
- **Save January as a template…** asks for a name. A name already in use asks "Replace
  'Normal month'?".
- Rename and Delete stay as they are.

The API and tables keep the name `budget-presets`. Renaming them would change nothing a
person sees.

---

## How a month starts

This is the riskiest part, so the rules are exact. "Current" always means the household's own
day (ADR 12).

| Month | With no budget stored | Written when |
|---|---|---|
| **Past** | Shows blank caps. Never filled in. | An owner sets something |
| **Current** | Copied from the source month and counts straight away | An owner opens any screen that reads it (Overview does), or the daily digest runs |
| **Future** | Shows a preview of the copy | An owner sets something. The copy and the edit are saved together |

**The source** is the latest earlier month that has a stored budget, however long ago.

**What is copied:** expected income, and every cap whose category is not archived. The
rollover stamp is never copied.

**When the source is empty** (no income and no usable caps), nothing is written. So a household
that chose "Start empty" and never set a cap stays empty, instead of its old caps coming back a
month later. **Copy October** then offers the latest month that does have usable caps.

**The copy is a real copy.** Once January exists, changing December does not change January.

**"Copied from December"** shows until the first change to that month's caps or income. **Start
empty instead** shows with it, and only then, so it can never throw away an edit. It clears
income as well as caps, works on a future month's preview too, and stores a budget with
nothing in it, which is how the month remembers not to copy again.

**Copy October** follows the same copying rules and saves through the existing `PUT`.

**After a change of primary currency** the copy carries the same numbers, now read in the new
currency. That is already true of the current month's caps the moment the currency changes
(migration `00006` accepts it), so the owner meets it there first. The currency setting says
nothing about it today, so it gains a line: "Budget caps keep their numbers. Check them after
changing currency." Tracking a currency per budget was considered and rejected: `00006` warns
against it, and it would not fix the current month.

**Two requests at once** produce one copy: the row is inserted with `ON CONFLICT DO NOTHING` on
`(household_id, month)`, and its caps in the same transaction.

### Options considered for storing the copy

| Option | Problem | Verdict |
|---|---|---|
| Work it out on every read, store nothing | January would vanish from History and rollover in February, and editing December would change January | Rejected |
| A nightly job for every household | A missed run leaves everyone empty, and it writes months for households that left | Rejected |
| **Write once, when the current month is first read** | A read that writes. Categories already do this (`EnsureSeeded`) | **Chosen** |

**Known limit:** if nobody opens Hearth and the digest is off for a whole month, that month has
no budget in History. That is honest: nobody was budgeting.

---

## Backend

### Data

Migration `00030`: `budgets.copied_from_month date NULL`. It is set by the automatic copy and
cleared by the first change. Nothing else changes, so the previous build still runs against it.

### Domain and ports

- `domain.Budget` gains `CopiedFrom *time.Time`.
- `BudgetRepository` gains three methods:
  - **LatestBefore**: the source month's budget.
  - **Start**: write the copy, or do nothing if the month exists.
  - **Merge**: set and clear only the named caps and income, in one transaction. If the month
    has no row it creates one, applying the copy first for a current or future month.
- `Upsert` keeps its full-replace contract and clears `copied_from_month`. It now serves
  templates and existing `PUT` callers.
- `TransactionFilter` gains `Uncategorised bool`.

### Services

- `BudgetService.Month` stays a pure read. For a current or future month with no row it returns
  the preview, marked as not stored.
- `BudgetService.StartMonth(householdID, today)` writes the current month's copy. The HTTP
  handler calls it before reading the current month. The digest calls it too.
- **The digest's day.** The digest runs on `NUDGES_TIMEZONE`, which may be a day ahead of the
  household. It must work out the household's day with `domain.TodayIn` before calling
  `StartMonth`, or February could be created from January while January is still open. A failed
  start is logged and the digest is still sent.
- `BudgetService.Suggestions`, separate from `Month`, because Overview, the digest and Retros
  all call `Month` and none of them needs it.
- `CategoryService.Create` takes a kind. Create and Rename refuse a name that matches another
  category ignoring capitals. The database already refuses an exact match across all of a
  household's categories, archived and income included; this extends that rule to "pet food"
  and "Pet food", which look the same in a list and make `/spend` refuse when both are live.
  Changing only the capitals of a category's own name is allowed. Existing duplicates are left alone. Two requests in the same instant could still
  create one; the database's exact-name rule is unchanged.

### How a suggestion is worked out

- Take the three full months before the household's current month. Skip any before the
  household's first transaction.
- For each category, add up expenses exactly as Budget's Spent does (converted, and leaving out
  amounts with no rate), and divide by the number of months counted.
- Round up to a whole dollar (whole unit of the primary currency).
- No suggestion when the result is zero or less, when no full month exists, or for a past month.

### Routes

All stay behind the same money + owner guards, with CSRF on writes.

| Route | Change |
|---|---|
| `GET /budgets/{month}` | Starts the current month. Adds `stored`, `copiedFrom`, `copyableMonth`, and `hasCap` on each category |
| `PATCH /budgets/{month}` | **New.** `expectedIncomeMinor`, `clearExpectedIncome`, `caps`, `clearCaps`. Changes only what is named. Answers with the full month view |
| `POST /budgets/{month}/start-empty` | **New.** Answers `409 BUDGET_ALREADY_CHANGED` if the month was edited since the copy, and for past months |
| `GET /budgets/{month}/suggestions` | **New** |
| `PUT /budgets/{month}` | Unchanged |
| `POST /categories` | Optional `kind`, default `expense` |
| `GET /transactions` | `category_id=none` |

- `hasCap` exists because the API sends 0 today both for "no cap" and "a cap of 0".
- A `PATCH` that names a category twice, names it in both lists, or changes nothing is refused
  with 422.
- One edit is one request, since the reply is the whole month. That is well inside ADR 14's
  allowance of 60 requests refilling at 10 a second.

---

## What else in Hearth this touches

| Area | Effect |
|---|---|
| Overview budget card | Must handle a month with no caps: "No caps set yet" with a link, not "0% used of S$0.00" |
| Overview setup checklist | Its budget step is done when the month has at least one cap, not when a row exists |
| Daily digest | Warns from the 1st. Starts the month when nobody has opened Hearth yet |
| Goals rollover | No code change. More closed months qualify, because more months have a budget |
| History | Automatically copied months appear, because the household was living by those caps |
| Retros money check-in | Same data. Checked, with a test for a month with no caps |
| Telegram `/spend` | New categories work at once, because it reads names each time |
| Bills and Transactions | The new `CategoryPicker` |
| Settings, primary currency | One line warning that caps keep their numbers |
| `hearthctl` | `PUT` still works. `docs/CLI.md` gains one `PATCH` example |

---

## Earlier decisions this changes

| Decision | Now |
|---|---|
| July 4: a new month is never filled automatically | Reversed for the current month. Its worry, inexact history, is met by storing a real copy and never filling past months |
| July 5: categories are managed inside the Edit budget dialog | Managed on the page, and created from any picker |
| July 6: templates fill a dialog and never write directly | Kept in spirit: the preview replaces the dialog, so nobody saves caps they have not seen |
| December: "Save as a named budget" is greyed out while a category change waits | No longer needed. Category changes save at once |
| December: no automatic use of a **saved budget** in a new month | Unchanged. Months copy the last month, never a template |
| December: each month keeps its own copy | Unchanged |

The five known gaps in the tracker's Saved budgets row are closed here: a cancelled rename's
error coming back; a deleted-elsewhere row staying on screen; silence when the list fails to
load; "Replace?" being unreachable at 200; counts including archived categories.

---

## Also fixed while the page is rewritten

- The month is in the address (`?month=2027-01`), so Back, refresh and shared links work.
- The ‹ › arrows get a full 44px touch area.

## What is removed

`BudgetModal` and the files only it uses, plus the template cards on the empty page. No dead
code is left behind.

## My calls, for the owner to check

1. The latest budget is copied however old it is. The "Copied from …" line shows its age.
2. "Start empty" sticks for later months until a cap is set.
3. Enter moves to the next cap, like a spreadsheet.
4. "Saved budgets" is renamed "Templates" on screen.
5. Archiving a category has no confirm step.
6. Old caps of 0 stay 0. The old dialog saved a blank as 0, and the two cannot be told apart
   now. Those rows already show as over today.
7. After deploy, the first time an owner opens Hearth, the current month is copied from their
   latest budget if it has none.
8. A template with no income keeps the month's income.
9. Income categories are managed from a closed section on Budget, because no other screen
   lists them.
10. After a currency change, caps keep their numbers, with a new warning in Settings.
11. Leaving the page with an unsaved number asks first.

## Left to the builder

File layout, component names, exact spacing, and the order of commits. No new dependency.

## Done when

- `make lint && make test` is green, and the month-start, merge and "Start empty" tests are each
  proven able to fail.
- Tests run against real Postgres for: two first reads at once make one budget; stepping six
  months ahead stores nothing; two owners saving different caps at once keep both; changing
  December leaves January alone; a stopped budget stays stopped; an archived category is not
  copied; a digest running a day ahead does not start the next month.
- Walked in a real browser at 320, 360, 768 and 1440px, with keyboard only as well:
  - a new household sets its first cap without opening a dialog;
  - a category is created from Budget, a transaction and a bill, then used by `/spend`;
  - a month is opened after a skipped month;
  - uncategorised spending is sorted until the row disappears;
  - a bad number is typed, then the month arrow, Back and a sidebar link are each tried;
  - a template is saved, used and deleted, and History is unchanged.
- The persona test is run again on the new page, and what it finds is fixed or recorded.
- `FEATURE_TRACKER`, `LEARNING`, `SYSTEM_DESIGN`, `GUIDE`, `CLI` and `CONTEXT.md` (Cap,
  Template, Copied month) are updated, and a new ADR records how a month starts.
