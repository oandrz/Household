# Budget as a sheet — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Budget page itself the editor: caps typed in the rows, categories created wherever one is picked, a new month started in one press, and no Edit budget dialog.

**Architecture:** Tasks 1–5 add the server pieces (a merge write, `hasCap`, `copyableMonth`, suggestions, category kinds, an uncategorised filter) without changing any screen. Tasks 6–11 change the frontend one working piece at a time: the category picker, the Templates dialog, amount editing, the sheet that replaces the dialog, suggestions, and sorting. Tasks 12–14 fix the neighbouring screens, update the docs and verify in a real browser. No migration and no new dependency.

**Tech Stack:** Go (chi, pgx v5, sqlc, testcontainers), React 19 + TypeScript (TanStack Query and Router, zod, Vitest + Testing Library), Postgres.

**Spec:** `docs/superpowers/specs/2026-12-24-budget-sheet-design.md`. Read it before starting any task.

## Global Constraints

- Branch `feat/budget-sheet`. One PR into `main`.
- **Nothing writes a budget unless an owner acts.** Reading any month, past, current or future, stores nothing.
- `internal/domain` imports only the standard library; `internal/usecase` adds only `internal/domain`. A missing row is `domain.ErrNotFound`.
- Authorisation only at the HTTP edge. New routes join the existing `requireCapability(domain.CapMoney)` + `requireOwner` group in `router.go`; writes also behind `requireCSRF`.
- Money is `int64` minor units, never `float64`. Every 2xx except 204 has a JSON body.
- "Today" is `Scope.Today` on the server and `lib/householdDate.ts` with `useHouseholdZone()` in the browser.
- Blank cap = not budgeted (no line). `0` = spend nothing (a line of 0).
- Ceiling `domain.MaxAmountMinor` = `MAX_AMOUNT_MINOR` = `100_000_000_000_000`. Names 1–80 characters.
- User-facing copy lives in `web/src/features/money/budgetCopy.ts` (Settings and Overview keep their own copy files).
- `formatMoney` always prints two decimals, so the spec's "S$75" appears as `S$75.00`.
- Touch targets at least 44px below `lg` (`min-h-11`, `min-w-11`). Text fields use `FIELD_CONTROL_CLASS` so the iOS 16px rule applies.
- Comments say why, never a task, plan or line number (`make lint-comments`).
- Every commit leaves `make lint` green, unused exports included. End commit messages with the session's `Claude-Session:` line.
- Shell setup for Go: `export PATH=/Volumes/Oink_Machine/.local/opt/go-v1.24.2/bin:$PATH DOCKER_HOST=unix:///Volumes/Oink_Machine/.colima/default/docker.sock TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock`.
- Go tests: `cd api && go test ./internal/<pkg>/ -run '<Name>' -count=1`. Web tests: `cd web && npx vitest run <path>`. Queries: `make sqlc`.

## Review Focus

1. **Typing on while the last save is still running.** The reply must not overwrite the new typing, and both numbers must end up stored. Task 8.
2. **The network drops during a save.** The number stays in the field with a message, and Enter tries again. Task 8.
3. **Escape inside the category picker.** It closes the list only. The transaction dialog and what was typed in it stay. Task 6.
4. **Pressing Enter twice on "Create".** One category is created and no "name taken" error appears. Task 6.
5. **An 80-character category name on a 320px phone.** It wraps; the cap field and the menu stay on screen. Task 9.

---

### Task 1: Tell "no cap" from "a cap of 0", and find a month to copy

**Files:**
- Modify: `api/internal/usecase/ports_money.go`, `api/internal/usecase/budget.go`, `api/internal/adapter/postgres/queries/budget.sql`, `api/internal/adapter/postgres/budget_repo.go`, `api/internal/adapter/http/budget_handlers.go`, `api/internal/usecase/testdouble_test.go`
- Test: `api/internal/usecase/budget_test.go`, `api/internal/adapter/postgres/budget_repo_test.go`, `api/internal/adapter/http/budget_api_test.go`

**Interfaces — Produces:**
- `BudgetRepository.LatestWithCapsBefore(ctx context.Context, householdID string, month time.Time) (time.Time, error)`: first day of the latest earlier month holding a line on a non-archived category; `domain.ErrNotFound` when none.
- `BudgetCategoryView.HasCap bool`, `BudgetMonthView.CopyableMonth *time.Time`.
- Wire: `categories[].hasCap: bool`, `copyableMonth: "YYYY-MM" | null`.

- [ ] **Step 1: Write the failing service tests**
  - `TestBudgetMonthTellsNoCapFromACapOfZero`: Groceries has a line of 0, Transport has none, both have 500 spent. Assert Groceries `HasCap == true && Over == true`; Transport `HasCap == false && Over == false`.
  - `TestBudgetMonthOffersTheLatestMonthWithCaps`: budgets in May (cap) and June (income only, no lines). July → `CopyableMonth` is May. After July gets a line → nil.
  - `TestBudgetHistoryLeavesOutMonthsWithNoCaps`: June income only, July one cap → History returns July only.
- [ ] **Step 2: Write the failing repository test** `TestLatestWithCapsBeforeSkipsArchivedAndEmptyMonths`: April caps Groceries; May caps only a category then archived; June has no lines; another household caps June. Asked before July → April. Asked before April → `domain.ErrNotFound`.
- [ ] **Step 3: Write the failing API test** `TestReadingABudgetMonthStoresNothing`: with a budget in the previous month, GET the current month, the next month and a past unbudgeted month; assert `SELECT count(*) FROM budgets` is unchanged, `budget` is null, `copyableMonth` names the budgeted month where it is earlier.
- [ ] **Step 4: Run them.** Expected: compile failure on the new names.
- [ ] **Step 5: Implement.** `Month` calls `LatestWithCapsBefore` only when the month has no lines, and treats `ErrNotFound` as nil. `History` skips budgets with no lines. The fake repository needs the archived category ids; give it an `archivedCategoryIDs map[string]bool` field.
- [ ] **Step 6: Run the three packages' budget tests.** Expected: PASS, including the untouched ones.
- [ ] **Step 7: Add `hasCap` and `copyableMonth` to `budgetSchemas.ts`** (`z.boolean()`, `z.string().nullable()`) and to every test fixture that builds a `BudgetMonthResponse`. Run `npx vitest run src/features` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 8: Commit** `feat(budget): tell no cap from a cap of 0, and name the month to copy`

---

### Task 2: Save one cap without touching the others

**Files:** as Task 1, plus `api/internal/domain/errors.go`, `api/internal/adapter/http/errors.go`, `api/internal/adapter/http/router.go`, `api/internal/adapter/http/amount_limit_api_test.go`

**Interfaces — Produces:**

```go
// usecase
type BudgetMerge struct {
	HouseholdID string
	Month       time.Time
	SetIncome   *domain.Money
	ClearIncome bool
	SetCaps     []domain.BudgetLine
	ClearCaps   []string
}
// BudgetRepository
Merge(ctx context.Context, m BudgetMerge) error

type BudgetMergeInput struct {
	ExpectedIncomeMinor *int64
	ClearExpectedIncome bool
	Caps                []BudgetLineInput
	ClearCaps           []string
}
func (s *BudgetService) Merge(ctx context.Context, householdID string, month time.Time, in BudgetMergeInput, today time.Time) (BudgetMonthView, error)

// domain
ErrBudgetChangeInvalid = errors.New("a budget change must name something, and cannot set and clear the same thing")
```

- Wire: `PATCH /api/v1/budgets/{month}` with `{expectedIncomeMinor?, clearExpectedIncome?, caps?: [{categoryId, capMinor}], clearCaps?: [id]}` → 200 with the same body as `GET`. `ErrBudgetChangeInvalid` → 422 `INVALID_BUDGET_CHANGE`, "That change could not be read. Reload the page and try again."

- [ ] **Step 1: Write the failing repository tests**
  - `TestBudgetMergeKeepsWhatItDoesNotName`: month with income 650000, Groceries 80000, Transport 30000. Merge Groceries 90000 → income and Transport unchanged. Merge `ClearCaps: [Transport]` → only Groceries is left. Merge `ClearIncome` → income nil, Groceries unchanged.
  - `TestBudgetMergeCreatesTheMonthOnlyWhenItSetsSomething`: on a month with no row, a merge with only clears leaves no row; a merge with one cap creates it.
  - `TestTwoMergesAtOnceKeepBothCaps`: hold the budget row with `SELECT … FOR UPDATE` in a test transaction, start two merges for different categories, confirm through `pg_stat_activity` that both are waiting on a lock, release, assert both caps are stored. Repeat without a lock on a month with no row.
  - `TestBudgetMergeRefusesAnotherHouseholdsCategory`: one good and one foreign category → `domain.ErrBudgetCategoryUnknown`, and nothing is written.
- [ ] **Step 2: Write the failing service test** `TestBudgetMergeValidates`, a table: nothing named, and income both set and cleared → `ErrBudgetChangeInvalid`; a category twice in `Caps`, twice in `ClearCaps`, or in both → `ErrBudgetLineDuplicate`; cap −1 → `ErrBudgetCapNegative`; income −1 → `ErrBudgetIncomeNegative`; over the ceiling → `domain.ErrAmountTooLarge` (use the sentinel `CheckAmountWithinLimit` returns); month outside the window → `ErrBudgetMonthOutOfRange`.
- [ ] **Step 3: Write the failing API tests:** PATCH answers the month view with the new cap; a limited member gets 403; a missing CSRF header is refused; a rolled-over month keeps its `rolloverAmountMinor` after a cap changes. Add PATCH caps and income to `amount_limit_api_test.go`'s table. The two guard-walk tests find new routes by themselves; if either needs an expectation for this one, add it, never an exemption.
- [ ] **Step 4: Run them.** Expected: compile failure.
- [ ] **Step 5: Implement.** One transaction: `validateLineCategories` on `SetCaps`; when something is set, `INSERT … ON CONFLICT (household_id, month) DO UPDATE SET updated_at = now() RETURNING id`, which also takes the row lock; when only clearing, `SELECT id … FOR UPDATE` and stop if there is no row; then update income, upsert each cap on `(budget_id, category_id)`, delete the cleared ones. Every error goes through `translate`. The service reuses `validateBudgetAmounts` and `buildBudgetLines`, then returns `s.Month(...)`.
- [ ] **Step 6: Run the budget tests in all three packages.** Expected: PASS.
- [ ] **Step 7: Prove the concurrency test can fail:** replace the merge body with a call to `Upsert` of a read-modify-write, watch `TestTwoMergesAtOnceKeepBothCaps` lose a cap, restore.
- [ ] **Step 8: Commit** `feat(budget): PATCH a month, changing only the caps it names`

---

### Task 3: Categories of either kind, and names that ignore capitals

**Files:**
- Modify: `api/internal/usecase/category.go`, `api/internal/adapter/http/category_handlers.go`
- Test: `api/internal/usecase/category_test.go`, `api/internal/adapter/http/budget_api_test.go`

**Interfaces — Produces:** `CategoryService.Create(ctx context.Context, householdID, name string, kind domain.CategoryKind) (domain.Category, error)`. Wire: `POST /categories` accepts optional `kind`; absent means `"expense"`.

- [ ] **Step 1: Write the failing tests**
  - Replace `TestCreateCategoryIsAlwaysExpenseKind` with `TestCreateCategoryTakesTheKindItIsGiven` (expense and income) and an API test that omits `kind` and gets `expense`, and sends `"spending"` and gets 422.
  - `TestCategoryNamesCollideIgnoringCapitals`: with "Pet food", creating "pet FOOD" → `ErrCategoryNameTaken`; the same when "Pet food" is archived, and when it is the other kind.
  - `TestRenameMayChangeOnlyItsOwnCapitals`: "pet food" → "Pet food" on the same category succeeds; renaming another category to "PET FOOD" is refused.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** One helper in `category.go`, `nameHeldByAnother(categories []domain.Category, name, exceptID string) bool`, using `strings.EqualFold` over `repo.List(ctx, householdID, true)`. The handler calls `domain.ParseCategoryKind` when `kind` is present. Update the comments that say categories are always expense.
- [ ] **Step 4: Run** the category, budget API and Telegram command tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(categories): create income categories, and refuse names that differ only in capitals`

---

### Task 4: Suggest caps from real spending

**Files:**
- Create: `api/internal/usecase/budget_suggestions.go`, `api/internal/usecase/budget_suggestions_test.go`
- Modify: `api/internal/adapter/http/budget_handlers.go`, `api/internal/adapter/http/router.go`
- Test: also `api/internal/adapter/http/budget_api_test.go`

**Interfaces — Produces:**

```go
type BudgetSuggestion struct {
	CategoryID string
	Cap        domain.Money
}
func (s *BudgetService) Suggestions(ctx context.Context, householdID string, month, today time.Time) ([]BudgetSuggestion, error)
```

- Wire: `GET /budgets/{month}/suggestions` → `{"suggestions": [{"categoryId": "…", "capMinor": 7500}]}`, an empty list and never null.

- [ ] **Step 1: Write the failing tests**, with today 2026-07-15:
  - `TestSuggestionsAverageTheLastThreeFullMonths`: Groceries 10000, 20000, 30010 in April, May, June → average 20003.33 minor → `20100`. A July expense changes nothing.
  - `TestSuggestionsSkipAMonthNobodyLogged`: April empty, May 10000, June 20000 → 15000. A month that has transactions but none in Groceries still counts as a month.
  - `TestSuggestionsLeaveOut`: archived categories, income categories, uncategorised spending, and amounts with no rate give no suggestion.
  - `TestSuggestionsAreEmptyForAPastMonth` and `TestSuggestionsAreEmptyWithNoFullMonth`.
- [ ] **Step 2: Run them.** Expected: compile failure.
- [ ] **Step 3: Implement**, reusing `tallySpend` per month. Rounding up to a whole unit, integers only: with `unit = 10^domain.MinorUnitsFor(primary)` and `d = months * unit`, the cap is `(total + d - 1) / d * unit`. Do not call this from `Month`: the digest, Overview and Retros use `Month` and do not need it; say so in the doc comment.
- [ ] **Step 4: Add the route and an API test** (owner gets the list; limited member gets 403). Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(budget): suggest a cap from the last three months`

---

### Task 5: List transactions with no category

**Files:**
- Modify: `api/internal/usecase/ports_money.go`, `api/internal/adapter/postgres/queries/transaction.sql`, `api/internal/adapter/postgres/transaction_repo.go`, `api/internal/adapter/http/transaction_handlers.go`, `api/internal/usecase/testdouble_test.go`
- Test: `api/internal/adapter/postgres/transaction_repo_test.go`, `api/internal/adapter/http/transactions_api_test.go`

**Interfaces — Produces:** `TransactionFilter.Uncategorised bool`; wire `GET /transactions?category_id=none`.

- [ ] **Step 1: Write the failing tests.** `TestListTransactionsUncategorised` (Postgres): one categorised and two uncategorised expenses, plus a transfer; with `Uncategorised: true, Kind: "expense"` only the two come back, and paging with `Limit: 1` returns each exactly once. API: `category_id=none&kind=expense&month=2026-07` works; `category_id=nonsense` still answers 422 `INVALID_CATEGORY_FILTER`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** with `AND (NOT sqlc.arg('uncategorised')::boolean OR t.category_id IS NULL)` in `ListTransactions`; run `make sqlc`.
- [ ] **Step 4: Run** the transaction tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(transactions): filter to transactions with no category`

---

### Task 6: Create a category wherever you pick one

**Files:**
- Create in `web/src/features/money/`: `useCategoryWrites.ts`, `categoryMatch.ts`, `categoryMatch.test.ts`, `CategoryPicker.tsx`, `CategoryPicker.test.tsx`
- Modify: `useBudget.ts` (its category mutations move out), `BudgetModal.tsx`, `TransactionModal.tsx`, `BillModal.tsx`, and their tests

**Interfaces — Produces:**

```ts
// useCategoryWrites.ts. Every write refreshes ["categories"] and ["budget"] (all months).
export function useCategoryWrites(): {
  create(name: string, kind: "expense" | "income"): Promise<Category>;
  rename(id: string, name: string): Promise<void>;
  archive(id: string): Promise<void>;
  restore(id: string): Promise<void>;
};

// categoryMatch.ts, pure
export type PickerAction =
  | { kind: "create"; name: string }
  | { kind: "restore"; category: Category }
  | { kind: "clash"; category: Category }
  | null;
export function matchCategories(all: Category[], kind: "expense" | "income", typed: string):
  { options: Category[]; action: PickerAction };

// CategoryPicker.tsx
export function CategoryPicker(props: {
  id: string;
  kind: "expense" | "income";
  value: string;                       // category id, "" for none
  onChange(id: string): void;
  noneLabel: string;
  onBusyChange?(busy: boolean): void;  // true while creating or restoring
}): JSX.Element;
```

`Category` here is `budgetSchemas.ts`'s, which has `archived`. The list comes from `useAllCategories()`.

- [ ] **Step 1: Write the failing `matchCategories` tests:** `""` → every live category of the kind, no action; `"gro"` → Groceries, action create "gro"; `" groceries "` → Groceries, no action; an archived "Pet food" typed as "pet food" → restore; "Gifts" existing as the other kind → clash, live or archived; blank spaces → no action.
- [ ] **Step 2: Write the failing `CategoryPicker` tests:** typing filters; ArrowDown and Enter pick; "Create" posts `{name, kind}` and calls `onChange` with the new id; Enter twice sends one POST (Review Focus 4); Escape closes the list, the enclosing `Modal`'s `onClose` is not called, and a second Escape does call it (Review Focus 3); leaving the field with unmatched text puts the selected name back; a 409 `LIMIT_REACHED` shows the server's sentence under the field; an archived selected value shows as `Pet food (archived)`; roles are `combobox` with `aria-expanded`, `aria-controls`, `aria-activedescendant`, and `listbox`/`option`.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.** Render the list in normal flow under the input with `max-h-60 overflow-y-auto`, not absolutely positioned, so a dialog can scroll it and never clips it. Stop the Escape both on `keydown` and on the native dialog's `cancel` event while the list is open. Clash copy: `"Gifts" is already an expense category. Choose another name.` (or `an income category`).
- [ ] **Step 5: Use it in `TransactionModal` and `BillModal`** in place of the category selects. Submit is disabled while the picker is busy. Changing the transaction's kind still clears the category. `BillModal` keeps sending `clearCategory` for "". The Transactions page's category *filter* stays a select.
- [ ] **Step 6: Run** `npx vitest run src/features/money src/features/overview` and `npx tsc --noEmit`. Expected: PASS after updating tests that drove the old selects.
- [ ] **Step 7: Check in a real browser** at 320px and 1440px: open Add transaction, type a new name, create it, save; the same for a bill. The list is not cut off and the dialog does not scroll sideways.
- [ ] **Step 8: Commit** `feat(categories): create one from the transaction and bill forms`

---

### Task 7: Templates

**Files:**
- Create in `web/src/features/money/`: `templatePreview.ts`, `templatePreview.test.ts`, `TemplatesModal.tsx`, `TemplatesModal.test.tsx`, `TemplatePreview.tsx`, `SaveAsTemplate.tsx`
- Delete: `SavedBudgetsModal.tsx`, `SavedBudgetsModal.test.tsx`
- Modify: `budgetTemplates.ts`, `budgetCopy.ts`, `BudgetPage.tsx` (the header button opens `TemplatesModal`)

**Interfaces**
- Consumes: `useCategoryWrites` (Task 6), `useBudgetPresets`, `useBudget(month).save` (the existing `PUT`).
- Produces:

```ts
// templatePreview.ts, pure
export type TemplateChoice =
  | { kind: "familyOfFour" }
  | { kind: "fiftyThirtyTwenty" }
  | { kind: "saved"; preset: BudgetPreset };
export type TemplatePreview = {
  expectedIncomeMinor: number | null;  // what the month will hold after Use
  incomeChange: { fromMinor: number; toMinor: number } | null;
  needsIncome: boolean;
  lines: { categoryId: string; name: string; capMinor: number }[];
  toAdd: { name: string; capMinor: number }[];
  toRestore: { categoryId: string; name: string; capMinor: number }[];
};
export function previewTemplate(choice: TemplateChoice, all: Category[], monthIncomeMinor: number | null): TemplatePreview;
export function liveTotals(preset: BudgetPreset, all: Category[]): { categoryCount: number; totalMinor: number };

export function TemplatesModal(props: { month: BudgetMonthResponse; symbol?: string; onClose(): void }): JSX.Element;
```

- [ ] **Step 1: Write the failing `previewTemplate` tests:** Family of four on a month with income 800000 keeps 800000 and has `incomeChange: null`; a saved template with income 950000 gives `{fromMinor: 800000, toMinor: 950000}`; 50/30/20 with no month income has `needsIncome: true` and no lines, and with 800000 its caps add to at most 640000; a template category that is archived goes to `toRestore`, one that does not exist to `toAdd`, neither to `lines`; built-in names match ignoring capitals. `liveTotals` leaves out archived categories.
- [ ] **Step 2: Write the failing `TemplatesModal` tests**
  - Use shows caps first and sends nothing; `Use for July 2026` then PUTs exactly the previewed lines and income and closes.
  - With 9 caps in the month it says `This replaces July's 9 caps.`; with an income change, `Expected income changes from S$8,000.00 to S$9,500.00.`
  - Add creates the category and moves its line into the preview; Restore does the same for an archived one.
  - `Save July as a template…` stores only caps on live categories. It is disabled when the month has no caps.
  - A name already in use asks `Replace 'Normal month'?` before any request, so it works at 200 templates.
  - A rename refused after Cancel does not show its error again.
  - A delete answered 404 removes the row and says it was already deleted.
  - A failed list load shows an alert and a **Try again** button.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement**, keeping `SavedBudgetConfirm` and the rename and delete behaviour of the deleted dialog. Copy: title and button `Templates`; empty list `No templates of your own yet. Set up a month the way you like it, then save it as a template.` Remove copy nothing uses.
- [ ] **Step 5: Run** `npx vitest run src/features/money`, `npx tsc --noEmit`, `make lint-dead`. Expected: PASS.
- [ ] **Step 6: Commit** `feat(budget): Templates, with a preview before anything is saved`

---

### Task 8: Type an amount and have it saved

**Files:**
- Create in `web/src/features/money/`: `budgetAmount.ts`, `budgetAmount.test.ts`, `AmountField.tsx`, `AmountField.test.tsx`, `UnsavedAmounts.tsx`, `BudgetIncomeBar.tsx`
- Modify: `useBudget.ts`, `useBudget.test.ts`, `budgetModalValidation.ts` (uses `budgetAmount.ts` until Task 9 deletes it), `BudgetPage.tsx`, `BudgetPage.test.tsx`

**Interfaces — Produces:**

```ts
// budgetAmount.ts
export const MAX_AMOUNT_MINOR = 100_000_000_000_000;
export type ParsedAmount =
  | { kind: "blank" } | { kind: "ok"; minor: number }
  | { kind: "notANumber" } | { kind: "negative" } | { kind: "tooLarge" };
export function parseBudgetAmount(input: string, currency: string): ParsedAmount;

// useBudget.ts
export type MergeBudgetBody = {
  expectedIncomeMinor?: number; clearExpectedIncome?: true;
  caps?: { categoryId: string; capMinor: number }[]; clearCaps?: string[];
};
// on the hook's result: merge(body: MergeBudgetBody): Promise<void>

// UnsavedAmounts.tsx
export function UnsavedAmountsProvider(props: { children: ReactNode }): JSX.Element;
export function useUnsavedAmounts(): {
  register(id: string, field: { label: string; hasUnsaved(): boolean; commit(): Promise<boolean> }): () => void;
  flush(): Promise<{ ok: true } | { ok: false; label: string }>;
  hasUnsaved(): boolean;
};

// AmountField.tsx
export function AmountField(props: {
  id: string; label: string; valueMinor: number | null; currency: string;
  placeholder?: string; hint?: ReactNode;                     // hint shows while focused
  messageFor(problem: "notANumber" | "negative" | "tooLarge"): string;
  onSave(minor: number | null): Promise<void>;                // null = blank
  onEnter?(): void;
}): JSX.Element;
```

- [ ] **Step 1: Write the failing `parseBudgetAmount` tests:** `""` and `"  "` → blank; `"0"` → ok 0; `"1,200.50"` → ok 120050; `","` and `"S$800"` → notANumber; `"-50"` → negative; `"99999999999999999"` → tooLarge.
- [ ] **Step 2: Write the failing `AmountField` tests**
  - Enter saves once and calls `onEnter`; the blur that follows sends nothing more.
  - Blur saves; an unchanged value sends nothing; clearing the field calls `onSave(null)`.
  - Escape puts the old number back and sends nothing.
  - A bad number is not sent, sets `aria-invalid`, and shows its message in an element the field's `aria-describedby` names.
  - Typing "900" and then "950" while the first save is pending: the first reply leaves "950" in the field, and both saves are sent in order (Review Focus 1).
  - A rejected save keeps the text and shows the reason; Enter sends it again (Review Focus 2).
  - A new `valueMinor` from the server updates an idle field and never a field with unsaved text.
- [ ] **Step 3: Write the failing `useBudget` tests:** two `merge` calls run one after the other; the reply replaces the cached month without a second GET; other months and `["budget-history"]` are marked stale; a GET already in flight cannot overwrite the reply.
- [ ] **Step 4: Run them.** Expected: FAIL.
- [ ] **Step 5: Implement.** `merge` is a mutation with `scope: { id: "budget-merge" }`, which TanStack Query runs in order. On success: `cancelQueries` for the month, `setQueryData`, then invalidate the others. `flush` commits every field with unsaved text and names the first that refuses. Copy: `Enter a cap for "${name}" as a number, or leave it blank for no cap.`; the income, negative and too-large messages stay as they are.
- [ ] **Step 6: Put `BudgetIncomeBar` on the Budget page** above the stat cards: the expected income field, `Budgeted`, and `Left to budget`. With no income the last is hidden; when caps exceed income it reads `S$200.00 over your income`. Page tests: saving income PATCHes `{expectedIncomeMinor: 800000}`; clearing it PATCHes `{clearExpectedIncome: true}`.
- [ ] **Step 7: Run** the money tests, `tsc` and `make lint-dead`. Expected: PASS.
- [ ] **Step 8: Commit** `feat(budget): edit expected income on the page`

---

### Task 9: The sheet replaces the dialog

The empty page's template cards and "Import last month" go with the dialog; `StartMonthBar` and `TemplatesModal` take over from them.

**Files:**
- Create in `web/src/features/money/`: `BudgetSheet.tsx`, `BudgetSheetRow.tsx`, `CategoryRowMenu.tsx`, `NewCategoryRow.tsx`, `CategorySection.tsx`, `StartMonthBar.tsx`, `LeaveUnsavedDialog.tsx`, `BudgetSheet.test.tsx`
- Modify: `BudgetPage.tsx`, `BudgetPage.test.tsx`, `BudgetHistoryModal.tsx` if it needs the new month callback, `useBudget.ts`, `budgetCopy.ts`, `web/src/routes/router.tsx`, `web/src/routes/router.test.tsx`
- Delete, with their tests: `BudgetModal.tsx`, `BudgetCategoryRow.tsx`, `BudgetCategoryGrid.tsx`, `useBudgetRows.ts`, `budgetModalPrefill.ts`, `budgetModalValidation.ts`, `LoadSavedBudgetPicker.tsx`, `SaveAsNamedBudget.tsx`

**Interfaces**
- Consumes: `AmountField`, `useUnsavedAmounts`, `merge`, `useCategoryWrites`, `TemplatesModal`, `hasCap`, `copyableMonth`.
- Produces:

```ts
export function BudgetPage(props: { month: string; onMonthChange(month: string): void }): JSX.Element;
export function BudgetSheet(props: { data: BudgetMonthResponse; symbol?: string; merge(body: MergeBudgetBody): Promise<void> }): JSX.Element;
```

- Route: `/money/budget?month=YYYY-MM`, checked with `wellFormedMonth` in both places the Transactions route does. No `month` means the household's current month. Changing month pushes history, so Back returns to the month before.

- [ ] **Step 1: Write the failing `BudgetSheet` tests**
  - A blank cap shows placeholder `Set cap` and no "Left"; a cap of 0 shows `0.00`, and spending against it reads as over.
  - Left reads `S$490.00` or `S$40.00 over`; the bar, over colour and `(archived)` marker carry over from the old grid.
  - Saving a cap PATCHes `{caps: [{categoryId, capMinor}]}`; clearing it PATCHes `{clearCaps: [id]}`.
  - Enter moves to the next row's cap; on the last row focus stays.
  - `+ New category`, a name, Enter → POST, then focus in the new row's cap. An archived match offers `Restore "Pet food"`; an income clash shows the clash message.
  - The row menu has Rename and Archive, closes on Escape and outside click, and returns focus to its button. A refused rename shows its reason beside the field.
  - `Archived categories (2)` and `Income categories (1)` are closed at first. Archived rows offer Restore; income rows Rename and Archive, and archived income rows Restore. Each section is hidden when empty.
  - An archived category with no cap and no spending this month has no row in the main list.
  - Rows plus Uncategorised still add up to Spent.
- [ ] **Step 2: Write the failing `BudgetPage` and router tests**
  - A month with no budget lists the categories, hides the four figure cards, and sends only GETs.
  - `Copy May` shows when `copyableMonth` is `2026-05`. Pressing it reads May and PATCHes the caps on live categories, plus May's income only when the month has none. It is hidden once a cap exists.
  - `?month=2026-05` opens May; `?month=nonsense` opens the current month; ‹ and › change the address.
  - With a valid unsaved cap, › saves it to the month it was typed in and then moves. With "abc", the month does not change and the message shows.
  - With "abc" typed, a sidebar link opens `Your cap for Groceries isn't saved.` with **Stay** and **Leave without saving**, and each does what it says.
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.** One `useBlocker({ shouldBlockFn, withResolver: true, enableBeforeUnload: hasUnsaved })` covers both cases: it awaits `flush()`, lets the move go on `ok`, and otherwise blocks. When the next address is the same path it resets the block and stays; otherwise it opens `LeaveUnsavedDialog`. Give each `AmountField` a key of month plus category so text never carries into another month. The ‹ › buttons become `min-h-11 min-w-11`; let the header wrap at 320px.
- [ ] **Step 5: Lay out for a phone.** Below `sm`, a row is two lines: name and ⋯, then cap and `S$310.00 spent · S$490.00 left`. Names use `min-w-0 break-words`, the cap field has a fixed width, the menu button never shrinks.
- [ ] **Step 6: Delete the old files.** Move any old test whose behaviour still exists into the new test files before deleting it; list in the commit message each old test dropped and why.
- [ ] **Step 7: Run** the whole web suite, `tsc`, `make lint`. Expected: PASS.
- [ ] **Step 8: Check in a real browser** at 320, 360, 768 and 1440px: set, change and clear caps with the mouse and with only the keyboard; add an 80-character category and measure that the page does not scroll sideways and the cap field and menu are inside the viewport (Review Focus 5); try ›, Back, a sidebar link and refresh with "abc" typed.
- [ ] **Step 9: Commit** `feat(budget): edit the budget on the page, and remove the dialog`

---

### Task 10: "You usually spend about S$75"

**Files:**
- Create: `web/src/features/money/useBudgetSuggestions.ts`
- Modify: `budgetSchemas.ts`, `BudgetSheet.tsx`, `BudgetSheetRow.tsx`, `StartMonthBar.tsx`, `BudgetPage.tsx`, their tests

**Interfaces — Produces:** `useBudgetSuggestions(month: string): Map<string, number>` (category id → cap in minor units; empty while loading and on failure). Query key `["budget-suggestions", month]`.

- [ ] **Step 1: Write the failing tests:** a category with no cap shows `You usually spend about S$75.00.` with a **Use it** button that PATCHes 7500; one with a cap shows the hint only while its field is focused; `Use my usual spending` shows only when the month has no caps and there is a suggestion, and sends all of them in one PATCH; a failed suggestions request shows no hint, no button and no error, and the rest of the page works.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Pressing **Use it** while its field is focused must not first save the half-typed text: prevent the default on `mousedown`, and discard the draft.
- [ ] **Step 4: Run** the money tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(budget): offer what you usually spend as the cap`

---

### Task 11: Sort uncategorised spending

**Files:**
- Create: `web/src/features/money/SortUncategorisedModal.tsx`, `SortUncategorisedModal.test.tsx`
- Modify: `useTransactions.ts`, `BudgetSheet.tsx`, `budgetCopy.ts`

**Interfaces — Consumes:** `CategoryPicker`, `GET /transactions?kind=expense&category_id=none&month=…`. `TransactionFilters.categoryId` may be `"none"`. **Produces:** `SortUncategorisedModal(props: { month: string; onClose(): void })`.

- [ ] **Step 1: Write the failing tests:** the Uncategorised row has **Sort these**; the dialog lists date, description and amount in the transaction's own currency; picking a category PATCHes `{categoryId}` and only that, then the row goes; a refused save keeps its row with the reason while other rows still work; when none are left it says `All sorted`; more than one page shows **Load more**, and loading more after sorting some neither repeats nor skips one.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** After a save, invalidate `["budget"]` and `["budget-suggestions"]` as well as the ledger. Do this inside `invalidateLedger`, so an edit made on the Transactions page refreshes Budget too, and add a test for that. After a row goes, move focus to the next row's picker, or to Close.
- [ ] **Step 4: Run** the money tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(budget): give uncategorised spending a category from Budget`

---

### Task 12: The screens around Budget

**Files:**
- Modify: `web/src/features/overview/BudgetCard.tsx`, `OverviewPage.tsx`, `copy.ts`, `web/src/features/settings/CurrencyPanel.tsx`, and their tests; `web/src/features/marriage/MoneyCheckInPanel.test.tsx`

- [ ] **Step 1: Write the failing tests:** Overview's card with a budget row and no lines shows `No caps set yet` and a **Set a budget** link, not `0% used`; the setup checklist's budget step is done only when `budget.lines.length > 0`; Settings shows an owner who can change the currency `Budget caps keep their numbers. Check them after changing currency.`, and nobody else; the money check-in with a budget row and no caps still shows its "no caps yet" line.
- [ ] **Step 2: Run, implement, run again.** Expected: FAIL, then PASS. The check-in needs no code; if its test fails, fix the panel.
- [ ] **Step 3: Commit** `fix(overview): say when a budget has no caps, and warn before a currency change`

---

### Task 13: Documents

**Files:** `docs/FEATURE_TRACKER.md`, `docs/LEARNING.md`, `docs/SYSTEM_DESIGN.md`, `docs/GUIDE.md`, `docs/CLI.md`, `docs/HANDOVER.md`, `CONTEXT.md`

- [ ] **Step 1:** Use the `maintaining-system-design` skill: the new routes, `Merge`, `LatestWithCapsBefore`, `Suggestions`, and the changed edit flow.
- [ ] **Step 2:** Tracker: "Edit budget (modal)" becomes "Edit the budget on the page"; Saved budgets becomes Templates and turns ✅ only if all five gaps are closed; add rows for suggested caps, sorting uncategorised spending, and creating a category from any picker. Recount the summary table; do not adjust it by hand.
- [ ] **Step 3:** GUIDE: how to set a cap, add a category, start a month, use a template. CLI: one `hearthctl api` `PATCH` example. CONTEXT.md: **Cap** (blank is not 0) and **Template** (avoid: saved budget, preset, in anything a person reads).
- [ ] **Step 4:** LEARNING: "a feature the tracker marked ✅ that its owner could not find" as evidence under pattern 15, plus whatever building this taught.
- [ ] **Step 5: Commit** `docs: Budget as a sheet`

---

### Task 14: Prove it

- [ ] **Step 1:** `make lint && make test`. Expected: green. Paste the summary lines into the PR notes.
- [ ] **Step 2:** Break and restore, watching the named test fail each time (`proving-tests-can-fail`): the merge (done in Task 2), `HasCap`, the copy's archived filter, and "a late reply never overwrites typing".
- [ ] **Step 3:** Run `hunting-sibling-defects` on: a query key nobody invalidates, a row with no caps read as a real budget, and a select that still cannot create a category.
- [ ] **Step 4:** With gstack's browser, walk the spec's "Done when" list at 320, 360, 768 and 1440px, and once with only the keyboard. Include a new category used by the Telegram `/spend` path; if no real chat is available, say so and rely on the service test. Take screenshots.
- [ ] **Step 5:** Check the four guards by hand on a limited member: no Budget, 403 on the new routes.
- [ ] **Step 6:** Run the persona test (`web-agent-testers:test-site`) against the local stack. Fix what it finds, or record it with the reason. Remove the data it leaves.
- [ ] **Step 7:** Final whole-branch review by a fresh reviewer; fix what holds up.
- [ ] **Step 8:** Use `superpowers:finishing-a-development-branch`.
