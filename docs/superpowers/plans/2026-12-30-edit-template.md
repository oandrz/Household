# Edit a Template Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an owner edit one of their own budget templates, then add its new categories' caps to this month and later months that already have caps.

**Architecture:** The editor is a new view inside the Templates dialog and saves through the existing `PUT /budget-presets/{id}`. The offer uses two new `BudgetService` routes: one reads the months ahead, one fills missing caps in a single transaction. Template writes and month writes stay separate.

**Tech Stack:** Go (chi, pgx, sqlc), Postgres, React + TypeScript, TanStack Query, zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-edit-template-design.md`

## Global Constraints

- No migration. `PUT /budget-presets/{id}` does not change.
- Money is `int64` minor units; never `float64`.
- `make lint-arch`: `domain` imports only the standard library; `usecase` adds only `domain`.
- "This month" is `scope.Today`'s month, never the month on screen.
- A past month, an existing cap, and a month with no caps are never written.
- Comments say why. No plan numbers or line numbers in them (`make lint-comments`).
- What a person reads says "template", never "preset" or "saved budget".
- Touch targets use `min-h-11` with the `lg:min-h-0` pattern in `templateClasses.ts`. Nothing scrolls sideways at 320px.
- Go needs `export PATH=/Volumes/Oink_Machine/.local/opt/go-v1.24.2/bin:$PATH`, and database tests need the two Docker exports in `CLAUDE.md`.
- `docs/SKILL_TRACKER.md` is staged and is not part of this work. Commit by naming paths: `git commit -m "…" -- <paths>`.

## Review Focus

1. **Save or Add pressed twice quickly:** one request is sent. (Tasks 4, 5)
2. **A category removed, then added back in one edit:** it is not new, so it is not offered. (Task 3)
3. **A template renamed on another device while it is being edited:** the new name survives the save. (Task 4)
4. **A currency with no cents (IDR), or `1,200.50`:** read by the same rules as the Budget page. (Task 3)
5. **Escape with the category list open:** closes the list, not the dialog, so the edit is kept. (Task 6, browser)

## Files

| File | Job |
|---|---|
| `api/internal/usecase/ports_money.go` | Two methods on `BudgetRepository`, two types |
| `api/internal/adapter/postgres/queries/budget.sql`, `budget_repo.go` | The SQL and the transaction |
| `api/internal/usecase/budget_missing_caps.go` (new) | `Upcoming` and `AddMissingCaps` on `BudgetService` |
| `api/internal/adapter/http/budget_missing_caps_handlers.go` (new), `router.go` | The two routes |
| `web/src/features/money/templateDraft.ts` (new) | Pure rules: draft → body, what changed, what is new |
| `web/src/features/money/monthOffer.ts` (new) | Pure rules: which months are offered which caps |
| `web/src/features/money/useMissingCaps.ts` (new) | Read the months ahead, send the write |
| `web/src/features/money/TemplateEditor.tsx` (new) | The editing screen |
| `web/src/features/money/AddCapsToMonths.tsx` (new) | The offer screen |
| `TemplatesModal.tsx`, `YourTemplates.tsx`, `budgetCopy.ts`, `useBudget.ts` | Wiring, copy, shared exports |

---

### Task 1: Read the months ahead and fill their gaps in Postgres

**Files:**
- Modify: `api/internal/usecase/ports_money.go`, `api/internal/adapter/postgres/queries/budget.sql`, `api/internal/adapter/postgres/budget_repo.go`, `api/internal/usecase/testdouble_test.go`
- Test: `api/internal/adapter/postgres/budget_missing_caps_test.go` (new)

**Interfaces:**
- Produces, in package `usecase`:

```go
// MonthCategories names some of one month's categories. Month is its first day.
type MonthCategories struct {
	Month       time.Time
	CategoryIDs []string
}

type MissingCaps struct {
	HouseholdID string
	Months      []time.Time // oldest first, no repeats
	Caps        []domain.BudgetLine
}

// on BudgetRepository
MonthsWithCapsFrom(ctx context.Context, householdID string, from time.Time) ([]MonthCategories, error)
AddMissingCaps(ctx context.Context, m MissingCaps) ([]MonthCategories, error)
```

Contracts for the doc comments:
- `MonthsWithCapsFrom`: oldest first, `from`'s month included. A month is listed only if it has a cap on a live category, the rule `LatestWithCapsBefore` uses. `CategoryIDs` holds **every** capped category, archived ones too. None is an empty slice.
- `AddMissingCaps`: one transaction. Never changes an existing cap, never creates a month, skips a month with no cap on a live category. Answers only months that gained a cap. `ErrBudgetCategoryUnknown` for a foreign category, and then nothing is written.

- [ ] **Step 1: Write the failing tests**, using the helpers in `budget_repo_test.go` (`openTestDB`, `insertTestHousehold`, `insertTestCategory`, `month2026`, `moneyOf`, `mustGetBudget`, `assertCaps`):

  - `TestMonthsWithCapsFrom`: caps in June, July and September; August has only an income; October has only an archived category's cap; another household has July. From July → July and September, in that order. Give July an extra archived cap and assert both ids are listed.
  - `TestAddMissingCapsFillsOnlyGaps`: July {groceries 80000}; August {groceries 80000, pets 5000}; September has no row; October has a row with an income and no caps. Add pets 8000 to all four. Assert the answer is exactly `[{July, [pets]}]`, July gains pets 8000 and keeps groceries 80000, August's pets stays 5000, `Get(September)` is `ErrNotFound`, and October has no lines.
  - `TestAddMissingCapsKeepsIncomeAndRolloverStamp`: use `rolloverFixture` and `RollOverToGoal`, then add a cap to that month. Income and `budgetRolloverStamp` are unchanged.
  - `TestAddMissingCapsIsOneTransaction`: two months, caps `[{pets, 8000}, {gym, -1}]`; the table's CHECK refuses the negative one. Assert an error, and that neither month gained a cap.
  - `TestAddMissingCapsRefusesAnotherHouseholdsCategory`: `errors.Is(err, domain.ErrBudgetCategoryUnknown)` and no month changed.
  - `TestAddMissingCapsLeavesAnotherHouseholdsMonthAlone`: both households have July with caps; only the caller's changes.
  - `TestAddMissingCapsSkipsAMonthClearedWhileItWaited`: hold July's row in a transaction that deletes its lines, start `AddMissingCaps`, `waitForBlockedQueries(t, db, 1)`, commit the holder. July has no lines and the answer is empty.

- [ ] **Step 2: Run them and see them fail**

Run: `cd api && go test ./internal/adapter/postgres/ -run 'MissingCaps|MonthsWithCapsFrom'`
Expected: does not compile, `repo.AddMissingCaps undefined`.

- [ ] **Step 3: Add the SQL, then `make sqlc`**

  - `ListMonthsWithCapsFrom :many`: `month, category_id` for the household from a month on, where the budget has a line on a category with `archived_at IS NULL`; ordered by month, category_id.
  - `BudgetHasLiveCap :one`: `SELECT EXISTS(…)` for one `budget_id`.
  - `InsertMissingBudgetLine :execrows`: insert `(budget_id, category_id, cap_minor)` with `ON CONFLICT (budget_id, category_id) DO NOTHING`.

- [ ] **Step 4: Implement both methods in `budget_repo.go`**

`AddMissingCaps`, inside `pgx.BeginFunc`: `validateLineCategories`, then for each month in the order given: `LockBudget` (no row → skip), `BudgetHasLiveCap` (false → skip), then one `InsertMissingBudgetLine` per cap, recording those that inserted a row.

Two reasons to put in comments: the live-cap check is its own statement **after** the lock, because folded into the locking query it would read the lines as they were before the wait; and the fixed month order stops two calls deadlocking. Don't use `EnsureBudget`: it creates the month.

- [ ] **Step 5: Add both methods to `fakeBudgetRepo`**, following its `LatestWithCapsBefore`, so the `usecase` tests compile.

- [ ] **Step 6: Run the tests**

Run: `cd api && go test ./internal/adapter/postgres/ ./internal/usecase/`
Expected: PASS.

- [ ] **Step 7: Prove two can fail.** Change `DO NOTHING` to `DO UPDATE SET cap_minor = EXCLUDED.cap_minor` (regenerate) and see `FillsOnlyGaps` go red. Restore. Remove the live-cap check and see `SkipsAMonthClearedWhileItWaited` go red. Restore.

- [ ] **Step 8: Commit** `Budget: read the months ahead and fill missing caps in one transaction`

---

### Task 2: The service rules and the two routes

**Files:**
- Create: `api/internal/usecase/budget_missing_caps.go`, `api/internal/adapter/http/budget_missing_caps_handlers.go`
- Modify: `api/internal/adapter/http/router.go`
- Test: `api/internal/usecase/budget_missing_caps_test.go`, `api/internal/adapter/http/budget_missing_caps_api_test.go` (new), `api/internal/adapter/http/budget_api_test.go`

**Interfaces:**
- Consumes: Task 1's types and methods.
- Produces:

```go
func (s *BudgetService) Upcoming(ctx context.Context, householdID string, today time.Time) ([]MonthCategories, error)
func (s *BudgetService) AddMissingCaps(ctx context.Context, householdID string, months []time.Time, caps []BudgetLineInput, today time.Time) ([]MonthCategories, error)
```

```
GET  /api/v1/budgets/upcoming      → {"months":[{"month":"2027-01","cappedCategoryIds":["…"]}]}
POST /api/v1/budgets/missing-caps  {"months":["2027-01"],"caps":[{"categoryId":"…","capMinor":8000}]}
                                   → {"added":[{"month":"2027-01","categoryIds":["…"]}]}
```

Both arrays are `[]` when empty, never `null`.

- [ ] **Step 1: Write the failing service tests** with `newBudgetFixture` and today = 2026-07-15:

  - `TestAddMissingCapsValidates`, a table like `TestBudgetMergeValidates`, asserting nothing stored after each refusal: no months → `ErrBudgetChangeInvalid`; no caps → `ErrBudgetChangeInvalid`; June 2026 → `ErrBudgetMonthOutOfRange`; June and July together → `ErrBudgetMonthOutOfRange`; August 2028 (25 months ahead) → `ErrBudgetMonthOutOfRange`; same category twice → `ErrBudgetLineDuplicate`; −1 → `ErrBudgetCapNegative`; `MaxAmountMinor + 1` → `ErrAmountTooLarge`.
  - `TestAddMissingCapsAcceptsThisMonthAndTheLastAllowedOne`: July 2026 and July 2028, both with caps, are both filled in SGD.
  - `TestAddMissingCapsCountsARepeatedMonthOnce`: `[September, July, July]` answers July then September, once each.
  - `TestUpcomingStartsAtTodaysMonth`: caps in June, July, August → July and August.

- [ ] **Step 2: Run them.** `cd api && go test ./internal/usecase/ -run 'MissingCaps|Upcoming'`. Expected: does not compile.

- [ ] **Step 3: Implement the service.** Order: empty lists, every month's range, `validateBudgetAmounts(nil, caps)`, then the household read and `buildBudgetLines`. A month is allowed when it is not before the first of today's month and `domain.BudgetMonthAllowed` agrees. Normalise months to their first day, sort, and drop repeats before the repository sees them.

- [ ] **Step 4: Run them.** Expected: PASS.

- [ ] **Step 5: Write the failing HTTP tests**

  - Add `GET /api/v1/budgets/upcoming` (owner 200) and `POST /api/v1/budgets/missing-caps` (owner 400, bodyless) to `TestBudgetRoutesRequireMoneyAndOwner`, and the POST to `TestBudgetWriteRouteRequiresCSRF`.
  - `TestMissingCapsRoundTrip`: PUT caps for this month and next month; GET upcoming lists both; POST a second category; reply names both months; GET each month shows the new cap and the old one; POST again answers exactly `{"added":[]}`.
  - `TestUpcomingIsAnEmptyListForANewHousehold`: body is exactly `{"months":[]}`.
  - `TestMissingCapsRefusals`: last month → 422 `BUDGET_MONTH_OUT_OF_RANGE`; `"2026-7"` → 400 `INVALID_MONTH`; `{"months":[],"caps":[]}` → 422 `INVALID_BUDGET_CHANGE`.

- [ ] **Step 6: Implement the handlers and routes.** Follow `handlePatchBudgetMonth`: `scope.Today`, `decodeJSONBodyLimit` with `maxBudgetRequestBodyBytes`, `MapDomainError`. Parse each month with `parseTimeOrRefuse` and `parseBudgetMonth`'s arguments. The GET goes beside `GET /budgets/history`; the POST goes in the budget CSRF group.

- [ ] **Step 7: Run** `cd api && go test ./...` and `make lint-arch lint-comments`. Expected: PASS.

- [ ] **Step 8: Prove one can fail.** Drop the "not before this month" check, see the June rows go red, restore.

- [ ] **Step 9: Commit** `Budget: routes to list the months ahead and add missing caps`

---

### Task 3: The rules in the browser

**Files:**
- Create: `web/src/features/money/templateDraft.ts`, `monthOffer.ts`, `useMissingCaps.ts`
- Modify: `web/src/features/money/useBudget.ts` (export `MONTH_WRITE_OPTIONS` and `withinTimeLimit`), `budgetSchemas.ts`
- Test: `templateDraft.test.ts`, `monthOffer.test.ts`, `useMissingCaps.test.ts` beside them

**Interfaces:**
- Consumes: `BudgetPreset`, `BudgetPresetBody`, `Category`, `parseBudgetAmount`, `minorUnitsToInputValue`; Task 2's routes.
- Produces:

```ts
// templateDraft.ts
export type CapRow = { categoryId: string; text: string };
export type TemplateDraft = { incomeText: string; rows: CapRow[] };
export type DraftProblem = Exclude<ParsedAmount["kind"], "ok">;
export type ReadDraft =
  | { ok: true; contents: Omit<BudgetPresetBody, "name"> }
  | { ok: false; income: DraftProblem | null; caps: Map<string, DraftProblem> };
export function draftOf(preset: BudgetPreset, all: Category[], currency: string): TemplateDraft;
export function readDraft(draft: TemplateDraft, currency: string): ReadDraft;
export function isUnchanged(preset: BudgetPreset, contents: Omit<BudgetPresetBody, "name">): boolean;
export function newCaps(before: BudgetPreset, contents: Omit<BudgetPresetBody, "name">): NewCap[];
export type NewCap = { categoryId: string; capMinor: number };

// monthOffer.ts
export type UpcomingMonth = { month: string; cappedCategoryIds: string[] };
export type OfferedMonth = { month: string; missing: NewCap[] };
export function offerFor(caps: NewCap[], upcoming: UpcomingMonth[]): { offered: OfferedMonth[]; complete: string[] };
export function monthList(months: string[]): string;

// useMissingCaps.ts
export function useUpcomingMonths(): UseQueryResult<UpcomingMonth[]>;
export function useAddMissingCaps(): (body: { months: string[]; caps: NewCap[] }) => Promise<{ month: string; categoryIds: string[] }[]>;
export function wasRefused(err: unknown): boolean;
```

- [ ] **Step 1: Write the failing tests**

`templateDraft.test.ts`:
  - `draftOf` puts rows in the category list's order, **keeps archived categories**, and writes 80000 SGD as `800.00`, 80000 IDR as `800`, and a null income as `""`.
  - `readDraft`: `"1,200.50"` → 120050; `"0"` → 0; blank income → `null`; blank cap → problem `"blank"`; `"abc"`, `"-5"` and an amount over `MAX_AMOUNT_MINOR` → `notANumber`, `negative`, `tooLarge`; `"1.5"` in IDR → `notANumber`. Every bad field is reported, not only the first.
  - `isUnchanged`: true for the same caps in another order; false when an income goes from `null` to 0.
  - `newCaps`: only ids absent from `before`; a changed cap gives `[]`; removed then added back gives `[]`.

`monthOffer.test.ts`:
  - With new caps Pets and Gym: January has neither → both missing; February has Pets → Gym only; April has both → in `complete`.
  - `monthList(["2027-01"])` → `January 2027`; three months of 2027 → `January, February and March 2027`; `["2026-12","2027-01"]` → `December 2026 and January 2027`.

`useMissingCaps.test.ts`, using `stubFetchRoutes` as in `useBudgetPresets.test.ts`:
  - POSTs exactly `{months, caps}` and answers `added`.
  - Marks `["budget", …]` and `["budget-history"]` stale after success **and** after failure.
  - Waits behind a month write already in flight (copy the shape of "sends a second change only once the first has been answered").
  - `wasRefused`: true for an `ApiError` with status 422; false for 502, an `AbortError` and a `TypeError`.
  - `useUpcomingMonths` asks the server again each time it is mounted.

- [ ] **Step 2: Run them.** `cd web && npx vitest run src/features/money/templateDraft.test.ts src/features/money/monthOffer.test.ts src/features/money/useMissingCaps.test.ts`. Expected: FAIL, modules not found.

- [ ] **Step 3: Implement.** The write uses `...MONTH_WRITE_OPTIONS` and `withinTimeLimit`, and refreshes in `onSettled`, because a request with no answer may have been saved. The query uses `gcTime: 0` and `staleTime: 0`: an old list would offer months that have changed. Add zod schemas for both replies to `budgetSchemas.ts`.

- [ ] **Step 4: Run them.** Expected: PASS.

- [ ] **Step 5: Commit** `Budget: browser rules for editing a template and offering its new caps`

---

### Task 4: The editor

**Files:**
- Create: `web/src/features/money/TemplateEditor.tsx`
- Modify: `TemplatesModal.tsx`, `YourTemplates.tsx`, `budgetCopy.ts`
- Test: `web/src/features/money/TemplateEditor.test.tsx` (new), rendered through `TemplatesModal`

**Interfaces:**
- Consumes: Task 3's `templateDraft.ts`; `CategoryPicker`; `useBudgetPresets().replace`; `isAlreadyDeleted`.
- Produces:

```ts
export function TemplateEditor(props: {
  preset: BudgetPreset;                 // as it was when Edit was pressed
  currency: string;
  symbol?: string;
  roster: ReturnType<typeof useAllCategories>;
  onBack: () => void;
  onSaved: (added: NewCap[]) => void;   // [] when nothing is new, or nothing changed
  onAlreadyDeleted: () => void;
}): JSX.Element;
```

`TemplatesModal` replaces `choice` with one state, and takes over `notice` from `YourTemplates` (new props `notice`, `onNotice`, `onEdit(preset, event)`):

```ts
type View =
  | { kind: "list" }
  | { kind: "preview"; choice: TemplateChoice }
  | { kind: "edit"; preset: BudgetPreset };   // Task 5 adds "offer"
```

New copy in `BUDGET_COPY.templates`:

| Key | Text |
|---|---|
| `edit` | `Edit` |
| `editTitle(name)` | `Edit "${name}"` |
| `capBlank(name)` | `Enter a cap for "${name}", or remove it.` |
| `removeCap(name)` | `Remove ${name}` (accessible name; the button shows `Remove`) |
| `addCategory` | `Add a category` |
| `total(amount)` | `Total ${amount}` |
| `needsACap` | `A template needs at least one cap.` |
| `saved(name)` | `'${name}' is saved.` |

`BUDGET_COPY.capNotANumber` says "or leave it blank for no cap", which is wrong here. Use `capBlank` for a cap that is not a number too.

- [ ] **Step 1: Write the failing tests** (fixtures as in `TemplatesModal.test.tsx`: Normal month holds Groceries 900.00, Transport 0.00 and archived Pet food 50.00)

  - Opens with those three caps and income 9,500.00; Pet food is marked "(archived)"; the total is S$900.00; nothing has been sent.
  - Changing Groceries to 1,000 and saving sends one PUT to `/api/v1/budget-presets/preset-normal` with `name: "Normal month"`, income 950000 and all three lines, **the archived 5000 included**. The list shows with "'Normal month' is saved."
  - A blank Groceries cap sends nothing, shows `Enter a cap for "Groceries", or remove it.`, and moves the cursor to that field.
  - Clearing the income sends `expectedIncomeMinor: null`.
  - Picking Dining out adds a row at the end with the cursor in its cap; picking Groceries adds no row and moves the cursor to its cap.
  - Creating "Gym" in the picker adds its row; Save is disabled while it is being created.
  - Removing every row disables Save and shows `A template needs at least one cap.`
  - Removing a row moves the cursor to the next row's Remove, or to the category field when none is left.
  - Save with nothing changed sends nothing and returns to the list.
  - Cancel and Back send nothing. Focus returns to that row's Edit button.
  - A 422 keeps the editor open with the typed numbers and the reason. A 404 returns to the list with `'Normal month' was already deleted.`
  - Two quick presses of Save send one PUT.
  - The list is refetched with the template renamed to "Usual month" while the editor is open: the PUT carries `"Usual month"`.

- [ ] **Step 2: Run them.** `cd web && npx vitest run src/features/money/TemplateEditor.test.tsx`. Expected: FAIL, no Edit button.

- [ ] **Step 3: Implement.** Points the tests do not settle:
  - Use plain controlled inputs. **Not `AmountField`**: it saves on blur and registers with the page's unsaved-amounts guard.
  - Problems appear when Save is pressed, and a field's own problem goes when it is edited.
  - Load and error states for the category list are drawn as `TemplatePreviewPanel` does. The draft is made once, when the list first arrives, so a refetch cannot wipe typing.
  - Total leaves out archived rows and any cap that cannot be read.
  - Guard a second press with a ref, as `CategoryPicker` does with `isWriting`.
  - Do not call `onSaved` after unmounting.

- [ ] **Step 4: Run** `cd web && npx vitest run src/features/money`, then `make typecheck lint-web`. Expected: PASS, with `TemplatesModal.test.tsx` unchanged.

- [ ] **Step 5: Prove one can fail.** Leave archived rows out of `draftOf`, see the archived test go red, restore.

- [ ] **Step 6: Commit** `Templates: edit a template's caps and income`

---

### Task 5: The offer

**Files:**
- Create: `web/src/features/money/AddCapsToMonths.tsx`
- Modify: `TemplatesModal.tsx`, `budgetCopy.ts`
- Test: `web/src/features/money/AddCapsToMonths.test.tsx` (new), rendered through `TemplatesModal`

**Interfaces:**
- Consumes: `offerFor`, `monthList`, `useUpcomingMonths`, `useAddMissingCaps`, `wasRefused`; Task 4's `onSaved(added)`.
- Produces:

```ts
export function AddCapsToMonths(props: {
  templateName: string;
  caps: NewCap[];
  all: Category[];
  currency: string;
  symbol?: string;
  onDone: (notice: string) => void;   // back to the list, saying this
}): JSX.Element;
```

`View` gains `{ kind: "offer"; templateName: string; caps: NewCap[] }`, entered from `onSaved` when `added` is not empty.

New copy in `BUDGET_COPY.templates.addToMonths`:

| Key | Text |
|---|---|
| `question` | `Also add these caps?` |
| `only(names)` | `${names} only` |
| `alreadyHas(months, isOne)` | `${months} already has every one of these caps, so it stays as it is.` / `…already have every one of these caps, so they stay as they are.` |
| `no` | `No, only the template` |
| `add(count)` | `Add to 1 month` / `Add to ${count} months` |
| `added(months)` | `Added to ${months}.` |
| `nothingToAdd` | `No month needed a change. Each one already has the cap, or no longer has a budget.` |
| `loadError` | `The template is saved, but your months couldn't be checked.` |
| `unconfirmed` | `We couldn't confirm that the caps were added. Trying again is safe.` |
| `listChanged` | `The list of months has changed. Check it and try again.` |

With one new category, `alreadyHas` names it instead: `April 2027 already has a cap for Pet food, so it stays as it is.`

- [ ] **Step 1: Write the failing tests.** Each edits Normal month to add Dining out at 80.00, with `GET /budgets/upcoming` stubbed:

  - January, February and March lack it and April has it: the three are ticked, the April line shows, nothing is posted. Pressing `Add to 3 months` POSTs exactly `{months:["2027-01","2027-02","2027-03"], caps:[{Dining out, 8000}]}`, and the list says `Added to January, February and March 2027.`
  - Unticking February changes the button to `Add to 2 months` and leaves it out of the POST. Unticking all disables it.
  - `No, only the template` posts nothing and shows `'Normal month' is saved.`
  - No month to offer: straight to the list with `'Normal month' is saved.` Changing only an existing cap never asks for the upcoming months.
  - Two new categories where February has one: its row says which it will get, `Dining out only`.
  - The reply names only January: `Added to January 2027.` The reply is empty: `nothingToAdd`.
  - The months fail to load: `loadError`, with `Try again` and `Back to templates`.
  - A 422 other than `BUDGET_MONTH_OUT_OF_RANGE` shows its reason and keeps the ticks. A dropped connection shows `unconfirmed` and keeps the ticks. `BUDGET_MONTH_OUT_OF_RANGE` asks for the months again and shows `listChanged`.
  - Two quick presses of Add send one POST.
  - Focus is on the `"Normal month" is saved.` heading when the offer opens, and on "Your templates" when it closes.

- [ ] **Step 2: Run them.** `cd web && npx vitest run src/features/money/AddCapsToMonths.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement.** Keep the **unticked** months in state, so a refetched list starts ticked and keeps earlier choices. Each checkbox is a native input in a `min-h-11` label.

- [ ] **Step 4: Run** `make test-web typecheck lint-web lint-dead`. Expected: PASS.

- [ ] **Step 5: Commit** `Templates: offer to add new categories to the months ahead`

---

### Task 6: Documents and the real browser

**Files:**
- Modify: `docs/GUIDE.md`, `CONTEXT.md`, `docs/SYSTEM_DESIGN.md`, `docs/FEATURE_TRACKER.md`, `docs/LEARNING.md`, `docs/CLI.md`, `docs/HANDOVER.md`; header comments in `YourTemplates.tsx`, `TemplatesModal.tsx` and `useBudgetPresets.ts`

- [ ] **Step 1: Walk it with `/browse`** at http://localhost:5173. First check which Docker engine holds port 5173 (`lsof -i :5173`), so the build walked is this branch.

  Set-up: this month and the next two have caps, last month has caps, the fourth month is empty.
  1. Edit the template, create a new category at 80, accept. The three months gain it. Last month has not changed and the fourth is still empty.
  2. Give the fourth month a cap for an existing category the others lack. Add that category to the template and accept. The fourth keeps its own number.
  3. Repeat 1 with last month on screen.
  4. Repeat 1 by keyboard alone, pressing Escape once with the category list open: the list closes and the edit is still there.
  5. Repeat 1 at 320px with an 80-character category name. The dialog's own `scrollWidth` equals its `clientWidth`.

- [ ] **Step 2: Fix what the walk finds**, each with a test that fails first.

- [ ] **Step 3: Update the documents.**
  - `SYSTEM_DESIGN.md` (use the `maintaining-system-design` skill): two rows in the route table, the CSRF group paragraph, the Templates sequence diagram with the edit and the offer, and the prose saying a template edit cannot change a month: still true, because the offer is a separate request.
  - `FEATURE_TRACKER.md`: add a row "Edit a template, and add its new categories to the months ahead (no mockup)". Fix "Saving under a name in use" where it implies that is the only way to change one. Recount the summary by script.
  - `GUIDE.md` "Use a template": an **Edit** bullet and one for the offer. Reword "Changing or deleting a template later never changes a month."
  - `CONTEXT.md` Template: "changing the template later changes no month, unless you accept the offer to add its new categories."
  - `CLI.md`: `hearthctl api POST /budgets/missing-caps --data='{"months":["2027-01"],"caps":[{"categoryId":"<id>","capMinor":8000}]}'`
  - `LEARNING.md`: what this work actually taught, under an existing pattern if one fits.

- [ ] **Step 4: Run** `make lint && make test`. Expected: both green. Read the output; do not infer it.

- [ ] **Step 5: Commit** `Docs: editing templates and adding their new caps to months`
