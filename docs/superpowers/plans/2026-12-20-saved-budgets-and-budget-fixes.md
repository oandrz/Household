# Saved budgets, and four Budget fixes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the four Budget problems the 2026-12-17 persona test found, then let a household save a named budget ("Normal month") and reuse it for any month.

**Architecture:** Part 1 changes the existing Budget screen: two frontend layout/copy fixes, one server field (`uncategorisedSpentMinor` on the month response), and a pure validation module for the Edit budget dialog. Part 2 adds a new slice end to end, shaped like budgets: migration → `domain.BudgetPreset` → `BudgetPresetRepository` port → postgres adapter → `BudgetPresetService` → five routes → a `useBudgetPresets` hook, a `savedBudget` prefill entry, and a `SavedBudgetsModal`. Applying a saved budget only fills the dialog; the month is still saved by the existing `PUT /budgets/{month}`.

**Tech Stack:** Go 1.26 (chi, pgx v5, sqlc, goose, testcontainers), React + TypeScript (Vite, TanStack Query, zod, Vitest + Testing Library), Postgres.

**Spec:** `docs/superpowers/specs/2026-12-20-saved-budgets-and-budget-fixes-design.md`. Read it before starting any task.

## Global Constraints

- Branch `feat/saved-budgets`. Part 1 (Tasks 1–4) lands before Part 2 (Tasks 5–12).
- Clean architecture, enforced by `make lint-arch`: `internal/domain` imports only the standard library; `internal/usecase` adds only `internal/domain`; pgx/HTTP types never leave `internal/adapter/**`. A missing row is `domain.ErrNotFound`.
- Authorisation only at the HTTP edge (ADR 8). No service takes an actor. New routes sit in the existing `requireCapability(domain.CapMoney)` + `requireOwner` group; writes also behind `requireCSRF`.
- Money is `int64` minor units. No `float64` in a money path.
- Every 2xx except 204 carries a JSON body.
- A `switch` over a value from a column or request has a `default` that refuses.
- Names: 1–80 characters, counted with `utf8.RuneCountInString` (`domain.MaxNameLen`, `domain.CheckTextLength`).
- Limits per ADR 13: `LimitBudgetPresets` at `MaxNamedThings` (200), checked with `refuseAtCap` before a create; a reached cap answers 409 `LIMIT_REACHED`.
- Amount ceiling: `domain.MaxAmountMinor` = `100_000_000_000_000`.
- Comments state the rule, never a plan or task number (`make lint-comments`).
- All user-facing copy lives in `web/src/features/money/budgetCopy.ts`. Exact strings from the spec:
  - `Avg saved / month`, `Avg over / month`, `On budget`, `S$X over`, `S$X under` (shown as `${formatMoney(x)} over` / `${formatMoney(x)} under`)
  - `Enter a cap for "Groceries" as a number, or leave it blank for 0.` (unchanged)
  - `A cap can't be negative. Check "Groceries".`
  - `Expected income can't be negative.`
  - `The most a cap can be is S$1,000,000,000,000.00.` (the figure is `formatMoney(MAX_AMOUNT_MINOR, currency, symbol)`; `formatMoney` always prints the two decimals, so the spec's figure gains `.00`)
  - `Uncategorised`
  - `Load a saved budget`, `Save as a named budget…`, `Saved budgets`
  - `Replace this month's caps with 'Normal month'?`
  - `Replace the saved budget 'Normal month'?`
  - `Save budget first, so these category changes are kept.`
  - `Archived since this was saved`
  - `Set up a month the way you like it, then press 'Save as a named budget' in Edit budget.`
- Commands. Go needs `export PATH=/Volumes/Oink_Machine/.local/opt/go-v1.24.2/bin:$PATH`, plus for testcontainers `export DOCKER_HOST=unix:///Volumes/Oink_Machine/.colima/default/docker.sock TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock`. Go tests: `cd api && go test ./internal/<pkg>/ -run <Name> -count=1`. Frontend tests: `cd web && npx vitest run <path>`. Regenerate queries: `make sqlc`.

## Review Focus

1. **A saved budget that names an archived category.** Loading it must never put a cap on that category; the line is dropped and listed under "Archived since this was saved". Test owned by Task 8.
2. **Two names that differ only in case** ("Normal month" vs "normal month"). These must collide: 409 `BUDGET_PRESET_NAME_TAKEN`, then the replace confirm. Tests in Task 5 (database) and Task 10 (the dialog finds the existing one case-insensitively).
3. **Another household's preset id** on PUT, PATCH or DELETE must answer 404, and must change nothing. Test owned by Task 7.
4. **Deleting or changing a saved budget never changes a month.** A month saved from a preset keeps its caps after the preset is replaced and then deleted. Test owned by Task 5, against the real database (fakes can't show a cascade or a shared row).
5. **"Save as a named budget…" pressed while a category change is waiting** must be disabled, so it can never save a line pointing at a category that doesn't exist yet. Test owned by Task 10.

---

## Part 1 — the four fixes

### Task 1: Two-line category rows in Edit budget on a phone

**Files:**
- Modify: `web/src/features/money/BudgetCategoryRow.tsx`
- Test: `web/src/features/money/BudgetModal.test.tsx`

**Interfaces:** none new.

- [ ] **Step 1: Write the failing test.** `it("puts each category name on its own full-width line below the sm breakpoint")`: render the modal with one line; get the name input by its label; assert its wrapper (the input's closest `[data-testid="budget-row-name"]`) has class `basis-full` and `sm:basis-auto`, and the row element (`[data-testid="budget-row"]`) has `flex-wrap` and `sm:flex-nowrap`. jsdom cannot lay out, so this pins the classes; Step 5 measures the real layout.
- [ ] **Step 2: Run it.** `cd web && npx vitest run src/features/money/BudgetModal.test.tsx -t "own full-width line"`. Expected: FAIL (no such test id).
- [ ] **Step 3: Change the row.** Outer div: `flex flex-wrap items-center gap-2 sm:flex-nowrap`, `data-testid="budget-row"`. Name wrapper: `flex min-w-0 basis-full flex-col sm:basis-auto sm:flex-1`, `data-testid="budget-row-name"`. Cap, Archive and ✕ keep their classes; on the second line the cap takes `flex-1 sm:w-28 sm:flex-none` so it uses the spare width. Keep `min-w-0`.
- [ ] **Step 4: Run it.** Same command. Expected: PASS.
- [ ] **Step 5: Measure in a real browser** (`/browse`, http://localhost:5173, signed in as the seed owner, Budget → Edit budget). At widths 320, 360, 375 and 1440 run:
  ```js
  const d = document.querySelector("dialog[open]");
  ({ overflow: d.scrollWidth - d.clientWidth,
     narrowest: Math.min(...[...d.querySelectorAll('[data-testid="budget-row-name"] input')].map(i => i.getBoundingClientRect().width)) })
  ```
  Pass: `overflow` is 0 at every width; `narrowest` ≥ 200 at 320 and 360; "Kids & school" is fully visible in a screenshot at 320.
- [ ] **Step 6: Commit.** `git commit -am "Budget dialog: each category name gets its own line on a phone"`

### Task 2: History says "over" and "under" in words

**Files:**
- Modify: `web/src/features/money/BudgetHistoryModal.tsx` (the signed-result helper that emits `+`, the month row, the avg-saved card)
- Modify: `web/src/features/money/budgetCopy.ts`
- Test: `web/src/features/money/BudgetHistoryModal.test.tsx`

**Interfaces:**
- Produces in `budgetCopy.ts`: `historyAvgSaved: "Avg saved / month"`, `historyAvgOver: "Avg over / month"`, `historyOnBudget: "On budget"`, `historyOver: (amount: string) => \`${amount} over\``, `historyUnder: (amount: string) => \`${amount} under\``.

- [ ] **Step 1: Write the failing tests.**
  - `it("labels an average overspend 'Avg over / month' in red, with a positive figure")`: closed months budgeted 100000 / spent 230450 and budgeted 100000 / spent 100000 (average −65225). Assert label text `Avg over / month`, value `S$652.25` (no `−`, no `-`), value element has `text-danger` and not `text-accent`.
  - `it("labels an average saving 'Avg saved / month' in green")`: one closed month budgeted 100000 / spent 80000. Label `Avg saved / month`, value `S$200.00`, class `text-accent`.
  - `it("says over, under or On budget on each month row")`: three closed months. Rows read `S$1,304.50 over` (`text-danger`), `S$200.00 under` (`text-accent`), `On budget` (`text-ink`). No row text contains `+`.
  - `it("keeps the open month's spent figure muted")`: a month with `closed: false` keeps `text-muted`.
- [ ] **Step 2: Run them.** `cd web && npx vitest run src/features/money/BudgetHistoryModal.test.tsx`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Replace the signed formatter with `historyResult(resultMinor: number, currency: string, symbol?: string): { text: string; className: string }` in `BudgetHistoryModal.tsx`: >0 → `historyOver(formatMoney(resultMinor))`, `text-danger`; <0 → `historyUnder(formatMoney(-resultMinor))`, `text-accent`; 0 → `historyOnBudget`, `text-ink`. The avg card picks label and class from the sign of `avgSavedMinor` (≥0 → saved/`text-accent`, <0 → over/`text-danger`) and shows `Math.abs`.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Prove the first test can fail** (`proving-tests-can-fail`): set the avg card back to `valueClassName="text-accent"` unconditionally, run, see the "Avg over" test go red, revert.
- [ ] **Step 6: Commit.** `git commit -am "Budget history: say over or under in words, coloured to match"`

### Task 3: An "Uncategorised" row, so the categories add up to Spent

**Files:**
- Modify: `api/internal/usecase/budget.go` (`spendTally`, `tallySpend`, `BudgetMonthView`, `Month`)
- Modify: `api/internal/adapter/http/budget_handlers.go` (`budgetMonthResponse`, `toBudgetMonthResponse`)
- Modify: `web/src/features/money/budgetSchemas.ts`, `BudgetCategoryGrid.tsx`, `budgetCopy.ts`
- Test: `api/internal/usecase/budget_test.go`, `api/internal/adapter/http/budget_api_test.go`, `web/src/features/money/BudgetPage.test.tsx`
- Modify: `docs/LEARNING.md`

**Interfaces:**
- Produces: `usecase.BudgetMonthView.UncategorisedSpent domain.Money` (zero Money in the primary currency when none); JSON `uncategorisedSpentMinor: number` on `GET /budgets/{month}`; zod field `uncategorisedSpentMinor: z.number().int()` on `budgetMonthResponseSchema`; `BUDGET_COPY.uncategorised = "Uncategorised"`.

- [ ] **Step 1: Write the failing Go tests** in `budget_test.go`:
  - `TestBudgetMonthCategoryRowsPlusUncategorisedEqualSpent`: expenses of 5000 in Groceries, 2500 in Dining out, 100 with `CategoryID: ""`. Assert `view.UncategorisedSpent.Amount == 100` and that the category rows' `Spent` sum plus `UncategorisedSpent` equals `view.Spent.Amount` (7600).
  - `TestBudgetMonthArchivedCategorySpendStillHasARow`: archive Dining out in the fixture, give it no budget line, add a 2500 expense in it. Assert a row with `CategoryID == "cat-dining"`, `Archived == true`, `Spent.Amount == 2500`, and `UncategorisedSpent.Amount == 0`.
- [ ] **Step 2: Run them.** `cd api && go test ./internal/usecase/ -run 'TestBudgetMonth(CategoryRowsPlus|ArchivedCategorySpend)' -count=1`. Expected: the first FAILS to compile (no field); the second may already pass. Record which in the commit message.
- [ ] **Step 3: Implement.** Add `uncategorised domain.Money` to `spendTally` (start at `zero`); in `tallySpend`, the `t.CategoryID == ""` branch adds to it. Rewrite the comment there: the rows must add up to Spent, so an expense with no category lands in `uncategorised`, the same reason `byPerson` keeps the `""` payer. Carry it to `BudgetMonthView.UncategorisedSpent`.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: HTTP field.** Add `UncategorisedSpentMinor int64 \`json:"uncategorisedSpentMinor"\`` to `budgetMonthResponse` and set it in `toBudgetMonthResponse`. Extend `TestBudgetMonthUnbudgetedStillReportsRealSpend` (or add `TestBudgetMonthReportsUncategorisedSpend`) to post an expense with no category and assert the field equals its amount. Run `cd api && go test ./internal/adapter/http/ -run TestBudgetMonth -count=1`. Expected: PASS.
- [ ] **Step 6: Write the failing frontend test** in `BudgetPage.test.tsx`: `it("shows an Uncategorised row with the spend and no cap when uncategorised spend is above zero")` (mock response with `uncategorisedSpentMinor: 100`; assert a row named `Uncategorised` shows `S$1.00` and no cap figure) and `it("shows no Uncategorised row when there is none")` (`0` → no such row). Add `it("has category rows plus the Uncategorised row that add up to Spent")`: mock categories spending 519350 in total (one of them archived, with no cap) plus `uncategorisedSpentMinor: 100`, `spentMinor: 519450`; sum the spent figure of every rendered `budget-category-row` and assert it equals 519450. The grid renders every category the server sends, archived ones included, and must keep doing so. Add `uncategorisedSpentMinor: 0` to every existing mock month response the schema now requires.
- [ ] **Step 7: Run it.** `cd web && npx vitest run src/features/money/BudgetPage.test.tsx`. Expected: FAIL.
- [ ] **Step 8: Implement** the schema field and, in `BudgetCategoryGrid.tsx`, one last row when `uncategorisedSpentMinor > 0`: name `BUDGET_COPY.uncategorised`, spent figure, no cap, no progress bar, never "over". Not part of Budgeted.
- [ ] **Step 9: Run it.** Same command, then `cd web && npx vitest run src/features/money`. Expected: PASS.
- [ ] **Step 10: Hunt the siblings** (`hunting-sibling-defects`). For each of these, check whether its parts can sum to less than its total, and write the answer down:
  - Cashflow (`api/internal/usecase/cashflow*.go` and its page)
  - The Overview budget card (`web/src/features/overview/BudgetCard.tsx`)
  - Finances / month summary (`TransactionService.MonthSummary` and its page)

  "Import last month" is **not** changed on this branch: it passes `prevMonthBudget.lines` straight through, so a category archived since shows as an archived row and keeps its cap if saved. That is existing behaviour the owner did not ask to change. Record it in `docs/LEARNING.md` as an open item next to the saved-budget rule, so it can be decided separately.

  Fix any that is a small change in this task, with a test. Any larger one goes in `docs/LEARNING.md` as an open item with its file named.
- [ ] **Step 11: LEARNING.** Add this defect as evidence under the existing pattern for a breakdown that silently drops part of its total (Spending by person's "Unattributed" row is the earlier case). Say what the symptom was (rows S$5,193.50, Spent S$5,194.50) and what caught it (a persona adding up the rows).
- [ ] **Step 12: Commit.** `git commit -am "Budget: an Uncategorised row so the categories add up to Spent"`

### Task 4: Clear messages for a bad cap or income, and the bad field takes focus

**Files:**
- Create: `web/src/features/money/budgetModalValidation.ts`
- Create: `web/src/features/money/budgetModalValidation.test.ts`
- Modify: `web/src/features/money/BudgetModal.tsx` (`handleSave`, the income input, the alert paragraph), `BudgetCategoryRow.tsx` (cap input), `budgetCopy.ts`
- Test: `web/src/features/money/BudgetModal.test.tsx`

**Interfaces:**
- Produces, in `budgetModalValidation.ts`:
  ```ts
  export const MAX_AMOUNT_MINOR = 100_000_000_000_000; // domain.MaxAmountMinor; the server refuses above it too
  export type BudgetFieldError = { fieldId: string; message: string };
  export type ValidatedBudget = { expectedIncomeMinor: number | null; rowsWithCaps: { row: BudgetRow; capMinor: number }[] };
  export function validateBudgetInputs(incomeInput: string, rows: BudgetRow[], currency: string):
    { ok: true; value: ValidatedBudget } | { ok: false; error: BudgetFieldError };
  export function capFieldId(rowKey: string): string;   // `budget-cap-${rowKey}`
  export function nameFieldId(rowKey: string): string;  // `budget-name-${rowKey}`
  export const INCOME_FIELD_ID = "budget-modal-income";
  export type ParsedAmount = { kind: "ok"; minor: number } | { kind: "notANumber" } | { kind: "negative" } | { kind: "tooLarge" };
  export function parseBudgetAmount(input: string, currency: string): ParsedAmount;
  ```
  Task 10 reuses `validateBudgetInputs` for "Save as a named budget…".

  `parseBudgetAmount` exists because `toMinorUnits` returns null both for "abc" and for a number too long to hold exactly ("99999999999999999" is past `Number.MAX_SAFE_INTEGER` once in cents), and the person must get the ceiling message for the second. Rule, in order: blank → ok 0 (the caller decides blank income is null); a leading `-` followed by a number shape → negative; `toMinorUnits` gives a number above `MAX_AMOUNT_MINOR` → tooLarge; `toMinorUnits` gives null but the input (commas removed) matches `^\d+(\.\d+)?$` with no more decimals than the currency allows → tooLarge; any other null → notANumber. The ceiling is inclusive: exactly `MAX_AMOUNT_MINOR` is accepted, as `domain.CheckAmountWithinLimit` accepts it.

  `BudgetModal` gains a `symbol?: string` prop, passed by `BudgetPage` (which already has it), so the message reads `S$…` rather than `SGD …`.
- Produces in `budgetCopy.ts`: `capNotANumber(name)` (the unchanged message), `capNegative(name)` → `A cap can't be negative. Check "${name}".`, `incomeNotANumber` (unchanged `Enter income as a number, or leave it blank.`), `incomeNegative` → `Expected income can't be negative.`, `amountTooLarge(max: string)` → `The most a cap can be is ${max}.`, `categoryNeedsName` (unchanged).

- [ ] **Step 1: Write the failing unit tests** in `budgetModalValidation.test.ts`, one per row of this table, each asserting `ok: false`, the exact `message`, and the `fieldId`:

  | input | message | fieldId |
  |---|---|---|
  | cap `abc` on Groceries | `Enter a cap for "Groceries" as a number, or leave it blank for 0.` | `capFieldId(key)` |
  | cap `-50` | `A cap can't be negative. Check "Groceries".` | `capFieldId(key)` |
  | cap `1000000000000.01` (SGD) | `The most a cap can be is S$1,000,000,000,000.00.` | `capFieldId(key)` |
  | cap `99999999999999999` | `The most a cap can be is S$1,000,000,000,000.00.` | `capFieldId(key)` |
  | cap `-99999999999999999` | `A cap can't be negative. Check "Groceries".` | `capFieldId(key)` |
  | a row with a blank name | `Every category needs a name.` | `nameFieldId(key)` |
  | income `abc` | `Enter income as a number, or leave it blank.` | `INCOME_FIELD_ID` |
  | income `-1` | `Expected income can't be negative.` | `INCOME_FIELD_ID` |
  | income `1000000000000.01` | `The most a cap can be is S$1,000,000,000,000.00.` | `INCOME_FIELD_ID` |

  Plus: two bad rows → the error names the first; a blank cap → `capMinor` 0; a blank income → `expectedIncomeMinor: null`; a cap of exactly `1000000000000` (= `MAX_AMOUNT_MINOR`) is accepted; `12.345` in SGD is notANumber (too many decimals). Tests pass `symbol: "S$"`.
- [ ] **Step 2: Run them.** `cd web && npx vitest run src/features/money/budgetModalValidation.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `validateBudgetInputs`.** Order: income, then rows top to bottom; within a row, name before cap. Uses `toMinorUnits`. Above `MAX_AMOUNT_MINOR` uses `amountTooLarge(formatMoney(MAX_AMOUNT_MINOR, currency))`.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Write the failing dialog tests** in `BudgetModal.test.tsx`: `it("focuses the first bad cap and marks it invalid when Save is pressed")`: type `-50` into the second row's cap, press Save budget; assert that input has focus, `aria-invalid="true"`, `aria-describedby` equal to the alert's id, and the alert reads `A cap can't be negative. Check "<name>".`; assert `save` was not called. Same for income `-1`. Then fix the value and press Save: `aria-invalid` is gone.
- [ ] **Step 6: Run them.** `cd web && npx vitest run src/features/money/BudgetModal.test.tsx -t "first bad"`. Expected: FAIL.
- [ ] **Step 7: Wire it in.** `handleSave` calls `validateBudgetInputs`; on error it stores `{fieldId, message}`, then in an effect `document.getElementById(fieldId)` → `scrollIntoView({ block: "center" })` and `focus()`. The alert `<p>` gets `id="budget-modal-error"`. Each cap input gets `id={capFieldId(row.key)}` and each name input `id={nameFieldId(row.key)}`, and the field matching the error gets `aria-invalid="true"`, `aria-describedby="budget-modal-error"` and the red outline class the project's other invalid fields use (`FIELD_CONTROL_CLASS` plus the danger border used by `Field`'s `error`). Editing that field clears the error.
- [ ] **Step 8: Run all dialog tests.** `cd web && npx vitest run src/features/money`. Expected: PASS.
- [ ] **Step 9: Real browser at 360px.** Seed household, Edit budget, scroll to the last row, type `-50`, scroll to the top, press Save budget. Screenshot shows the bad row on screen with a red outline and the cursor in it.
- [ ] **Step 10: Commit.** `git commit -am "Budget dialog: say what is wrong with a cap and put the cursor on it"`

---

## Part 2 — saved budgets

### Task 5: Table, domain type, limit and repository

**Files:**
- Create: `api/migrations/00029_budget_presets.sql`
- Create: `api/internal/domain/budget_preset.go`, `api/internal/domain/budget_preset_test.go`
- Modify: `api/internal/domain/limits.go`, `api/internal/domain/errors.go`
- Modify: `api/internal/usecase/ports_money.go`
- Create: `api/internal/adapter/postgres/queries/budget_preset.sql`
- Modify: `api/internal/adapter/postgres/queries/usage.sql`, `api/internal/adapter/postgres/usage_repo.go`, `api/internal/adapter/postgres/translate.go`
- Create: `api/internal/adapter/postgres/budget_preset_repo.go`, `api/internal/adapter/postgres/budget_preset_repo_test.go`
- Regenerate: `api/internal/adapter/postgres/sqlcgen/` (`make sqlc`)

**Interfaces:**
- Produces in `domain`:
  ```go
  type BudgetPreset struct {
      ID, HouseholdID, Name string
      ExpectedIncome        *Money // nil = not given
      Lines                 []BudgetLine
      CreatedAt, UpdatedAt  time.Time
  }
  func NormaliseBudgetPresetName(raw string) (string, error) // trims; ErrBudgetPresetNameRequired when empty; *TextTooLongError (TextName, MaxNameLen) when over 80
  var ErrBudgetPresetNameTaken, ErrBudgetPresetNameRequired error
  const LimitBudgetPresets LimitKind = "budget_presets" // in CountedLimitKinds; Max() = MaxNamedThings
  ```
- Produces in `usecase/ports_money.go`:
  ```go
  // BudgetPresetRepository stores a household's saved budgets. Every method is
  // scoped by householdID: another household's id is domain.ErrNotFound.
  type BudgetPresetRepository interface {
      List(ctx context.Context, householdID string) ([]domain.BudgetPreset, error)       // newest created first, lines inline
      Get(ctx context.Context, householdID, presetID string) (domain.BudgetPreset, error)
      Create(ctx context.Context, p domain.BudgetPreset) (domain.BudgetPreset, error)     // ErrBudgetPresetNameTaken, ErrBudgetCategoryUnknown
      Replace(ctx context.Context, p domain.BudgetPreset) (domain.BudgetPreset, error)    // name+income+lines wholesale, one transaction; ErrNotFound
      Rename(ctx context.Context, householdID, presetID, name string) (domain.BudgetPreset, error)
      Delete(ctx context.Context, householdID, presetID string) error                     // ErrNotFound when nothing was removed
  }
  ```
  Write the doc comments the way `BudgetRepository`'s are written: the contract, errors included.

- [ ] **Step 1: Domain tests** in `budget_preset_test.go`: `TestNormaliseBudgetPresetNameTrims` (`"  Normal month "` → `"Normal month"`), `...RefusesBlank` (`"   "` → `ErrBudgetPresetNameRequired`), `...CountsCharactersNotBytes` (80 × `"预"` accepted, 81 refused with `errors.Is(err, domain.ErrTextTooLong)`). Extend the existing limits test so `LimitBudgetPresets.Max() == MaxNamedThings` and it is in `CountedLimitKinds`. Run `cd api && go test ./internal/domain/ -count=1`: FAIL, then implement, then PASS.
- [ ] **Step 2: Migration** `00029_budget_presets.sql`, goose `-- +goose Up` / `-- +goose Down`, the columns from the spec's Data section:
  - `budget_presets`: `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `household_id uuid NOT NULL REFERENCES households(id) ON DELETE CASCADE`, `name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80)`, `expected_income_minor bigint CHECK (expected_income_minor >= 0)`, `created_at`/`updated_at timestamptz NOT NULL DEFAULT now()`.
  - `CREATE UNIQUE INDEX budget_presets_household_lower_name_key ON budget_presets (household_id, lower(name));`
  - `budget_preset_lines`: `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`, `preset_id uuid NOT NULL REFERENCES budget_presets(id) ON DELETE CASCADE`, `category_id uuid NOT NULL REFERENCES categories(id)`, `cap_minor bigint NOT NULL CHECK (cap_minor >= 0)`, `UNIQUE (preset_id, category_id)`.
  - A header comment: why a preset is deletable (a plan, not a record; no month refers to it), and why there is no currency column (budgets have none).
- [ ] **Step 3: Queries** in `budget_preset.sql`: `ListBudgetPresets`, `ListBudgetPresetLinesForPresets` (`preset_id = ANY(...)`), `GetBudgetPreset` (by id and household), `ListBudgetPresetLines`, `InsertBudgetPreset`, `UpdateBudgetPreset` (name, income, `updated_at = now()`, `WHERE id AND household_id`, `RETURNING`), `RenameBudgetPreset`, `DeleteBudgetPresetLines`, `InsertBudgetPresetLine`, `DeleteBudgetPreset` (`:execrows`). Each returns the household's primary currency where the row is turned into Money, as `GetBudget` does. Add `CountBudgetPresets` to `usage.sql`, and register it in `HouseholdUsageRepo.counters()`. Run `make sqlc`.
- [ ] **Step 4: Write the failing repository tests** in `budget_preset_repo_test.go` (testcontainers, the `budget_repo_test.go` setup):
  - `TestBudgetPresetCreateThenListNewestFirst`: create "Normal month" then "Holiday month"; List returns Holiday first, each with its lines and income; a nil income round-trips as nil.
  - `TestBudgetPresetNameIsUniqueIgnoringCase`: "Normal month" then "normal MONTH" → `errors.Is(err, domain.ErrBudgetPresetNameTaken)`.
  - `TestBudgetPresetReplaceIsWholesaleAndOneTransaction`: Replace with lines whose last one names another household's category → `ErrBudgetCategoryUnknown`, and Get afterwards still returns the original name, income and lines.
  - `TestBudgetPresetOtherHouseholdIsNotFound`: Get, Replace, Rename and Delete with household B's id on household A's preset each return `domain.ErrNotFound`, and A's preset is unchanged.
  - `TestBudgetPresetDeleteRemovesLines`: Delete, then Get → `ErrNotFound`; a second Delete → `ErrNotFound`.
  - `TestHouseholdUsageCountsBudgetPresets`: two presets → `Count(..., LimitBudgetPresets) == 2`.
  - `TestChangingOrDeletingAPresetLeavesAMonthAlone` (Review Focus 4): create a preset, `BudgetRepo.Upsert` a month with the same lines, Replace the preset with other caps, Delete it; `BudgetRepo.Get` for the month returns the original caps and income.
- [ ] **Step 5: Run them.** `cd api && go test ./internal/adapter/postgres/ -run 'BudgetPreset|CountsBudgetPresets' -count=1`. Expected: FAIL.
- [ ] **Step 6: Implement `BudgetPresetRepo`** (`NewBudgetPresetRepo(db *DB) *BudgetPresetRepo`, `var _ usecase.BudgetPresetRepository = (*BudgetPresetRepo)(nil)`). Create and Replace run in `pgx.BeginFunc` and call the existing `validateLineCategories` first, as `BudgetRepo.Upsert` does. Every error goes through `translate`. Add `"budget_presets_household_lower_name_key": domain.ErrBudgetPresetNameTaken` to `uniqueConstraintErrors`.
- [ ] **Step 7: Run them.** Same command, then `cd api && go test ./internal/adapter/postgres/ -count=1`. Expected: PASS (including any existing test that walks every `CountedLimitKinds` entry).
- [ ] **Step 8: Commit.** `git add -A api && git commit -m "Saved budgets: table, domain type, limit and repository"`

### Task 6: `BudgetPresetService`

**Files:**
- Create: `api/internal/usecase/budget_preset.go`, `api/internal/usecase/budget_preset_test.go`
- Modify: `api/internal/usecase/budget.go` (extract the shared checks), `api/internal/usecase/testdouble_test.go` (a `fakeBudgetPresetRepo`)

**Interfaces:**
- Consumes: `BudgetPresetRepository`, `HouseholdUsage`, `HouseholdRepository`, `refuseAtCap`, `domain.NormaliseBudgetPresetName`.
- Produces:
  ```go
  // in budget.go, used by BudgetService.Save and BudgetPresetService:
  func validateBudgetAmounts(expectedIncomeMinor *int64, lines []BudgetLineInput) error
  func buildBudgetLines(lines []BudgetLineInput, currency string) ([]domain.BudgetLine, error)

  type BudgetPresetInput struct {
      Name                string
      ExpectedIncomeMinor *int64
      Lines               []BudgetLineInput
  }
  type BudgetPresetDeps struct {
      Usage      HouseholdUsage
      Presets    BudgetPresetRepository
      Households HouseholdRepository
  }
  func NewBudgetPresetService(d BudgetPresetDeps) *BudgetPresetService
  func (s *BudgetPresetService) List(ctx context.Context, householdID string) ([]domain.BudgetPreset, error)
  func (s *BudgetPresetService) Create(ctx context.Context, householdID string, in BudgetPresetInput) (domain.BudgetPreset, error)
  func (s *BudgetPresetService) Replace(ctx context.Context, householdID, presetID string, in BudgetPresetInput) (domain.BudgetPreset, error)
  func (s *BudgetPresetService) Rename(ctx context.Context, householdID, presetID, name string) (domain.BudgetPreset, error)
  func (s *BudgetPresetService) Delete(ctx context.Context, householdID, presetID string) error
  ```

- [ ] **Step 1: Extract** `validateBudgetAmounts` (income ≥ 0 and within limit; no duplicate line; each cap ≥ 0 and within limit; same sentinels as today) and `buildBudgetLines` from `BudgetService.Save`. Run `cd api && go test ./internal/usecase/ -run TestBudget -count=1`. Expected: PASS, unchanged.
- [ ] **Step 2: Write the failing service tests:**
  - `TestBudgetPresetCreateTrimsTheNameAndStoresPrimaryCurrency`: name `"  Normal month "`, income 900000, two lines → stored name `Normal month`, every Money in `SGD`.
  - `TestBudgetPresetCreateRefusesBeforeWriting`, table-driven, each asserting the sentinel and that the fake repo saw no write: blank name → `ErrBudgetPresetNameRequired`; 81-character name → `ErrTextTooLong`; negative income → `ErrBudgetIncomeNegative`; negative cap → `ErrBudgetCapNegative`; cap `MaxAmountMinor+1` → `ErrAmountTooLarge`; duplicate category → `ErrBudgetLineDuplicate`.
  - `TestBudgetPresetCreateRefusesAtTheLimit`: usage double at 200 for `LimitBudgetPresets` → `errors.Is(err, domain.ErrLimitReached)`.
  - `TestBudgetPresetReplaceAndRenameValidateTheSameWay`: Replace with a negative cap and Rename to blank are refused.
- [ ] **Step 3: Run them.** `cd api && go test ./internal/usecase/ -run 'BudgetPreset' -count=1`. Expected: FAIL.
- [ ] **Step 4: Implement `BudgetPresetService`.** Create checks the name, then the amounts, then `refuseAtCap(..., domain.LimitBudgetPresets)`, then reads the household's primary currency and builds Money with `buildBudgetLines`. Replace and Rename check the same way, but not the cap. No actor parameter; doc comment says so, as `BudgetService`'s does.
- [ ] **Step 5: Run them.** Same command, then `cd api && go test ./internal/usecase/ -count=1`. Expected: PASS.
- [ ] **Step 6: Mutation check** (`proving-tests-can-fail`): remove the `refuseAtCap` call, run `TestBudgetPresetCreateRefusesAtTheLimit`, see it fail, restore.
- [ ] **Step 7: Commit.** `git add -A api && git commit -m "Saved budgets: service, sharing the budget's amount checks"`

### Task 7: The five routes

**Files:**
- Create: `api/internal/adapter/http/budget_preset_handlers.go`, `api/internal/adapter/http/budget_preset_api_test.go`
- Modify: `api/internal/adapter/http/router.go` (`Deps.BudgetPresets *usecase.BudgetPresetService`; routes in the budget CSRF group), `api/internal/adapter/http/errors.go`, `api/internal/adapter/http/api_test.go` (wire the service), `api/cmd/api/main.go` (wire `postgres.NewBudgetPresetRepo` and the service)
- Modify: `docs/CLI.md` (one `hearthctl api` example)

**Interfaces:**
- Wire shapes (request bodies decoded with `decodeJSONBodyLimit` and `maxBudgetRequestBodyBytes`):
  ```
  budgetPresetDTO = { id, name, expectedIncomeMinor: int|null, lines: [budgetLineDTO], categoryCount: int, totalMinor: int, createdAt, updatedAt }
  GET    /budget-presets        → 200 { "presets": [budgetPresetDTO] }  (always an array, never null)
  POST   /budget-presets        { name, expectedIncomeMinor, lines } → 201 { "preset": budgetPresetDTO }
  PUT    /budget-presets/{id}   { name, expectedIncomeMinor, lines } → 200 { "preset": budgetPresetDTO }
  PATCH  /budget-presets/{id}   { name }                             → 200 { "preset": budgetPresetDTO }
  DELETE /budget-presets/{id}                                        → 204
  ```
  `categoryCount` is `len(lines)`, `totalMinor` the sum of caps, both computed in the handler.
- Error rows added to `errors.go`: `ErrBudgetPresetNameTaken` → 409 `BUDGET_PRESET_NAME_TAKEN` "A saved budget with that name already exists."; `ErrBudgetPresetNameRequired` → 422 `BUDGET_PRESET_NAME_REQUIRED` "A saved budget needs a name.". Add `domain.LimitBudgetPresets: "saved budgets"` to `limitThings` (not to `archivedCounts`: a saved budget is deleted, never archived). The rest (amounts, unknown category, too long, not found) already map.

- [ ] **Step 1: Write the failing API tests** (follow `budget_api_test.go`):
  - `TestBudgetPresetRoutesRequireMoneyAndOwner`: a limited member and a member without money get 403 on all five; signed out gets 401.
  - `TestBudgetPresetWritesRequireCSRF`: POST, PUT, PATCH, DELETE without the token → 403.
  - `TestBudgetPresetRoundTrip`: POST → 201 with `categoryCount` and `totalMinor`; GET lists it; PUT replaces lines; PATCH renames; DELETE → 204 with empty body; GET → `"presets": []`.
  - `TestBudgetPresetDuplicateNameIs409`: POST "Normal month" twice (second as `normal month`) → 409 `BUDGET_PRESET_NAME_TAKEN`.
  - `TestBudgetPresetLimitMessageNamesSavedBudgets`: `limitReachedMessage(&domain.LimitReachedError{Kind: domain.LimitBudgetPresets, Limit: 200})` == `This household has reached Hearth's limit of 200 saved budgets.`
  - `TestBudgetPresetOtherHouseholdIs404` (Review Focus 3): household B's owner PUTs, PATCHes and DELETEs household A's id → 404 each; A's GET is unchanged.
- [ ] **Step 2: Run them.** `cd api && go test ./internal/adapter/http/ -run BudgetPreset -count=1`. Expected: FAIL.
- [ ] **Step 3: Implement** the handlers, the error rows, the routes (reads next to `txn.Get("/budgets/history", ...)`; writes in the `requireCSRF` group with `PUT /budgets/{month}`), and the wiring in `main.go` and `api_test.go`.
- [ ] **Step 4: Run them.** Same command, then `cd api && go test ./internal/adapter/http/ -count=1`. Expected: PASS.
- [ ] **Step 5: Mutation check:** move the POST route out of the `requireCSRF` group, see `TestBudgetPresetWritesRequireCSRF` fail, restore.
- [ ] **Step 6: CLI doc.** Add one line under the API section of `docs/CLI.md`: `hearthctl api GET /api/v1/budget-presets` lists the household's saved budgets.
- [ ] **Step 7: Commit.** `git add -A api docs/CLI.md && git commit -m "Saved budgets: five routes, owner-only behind money and CSRF"`

### Task 8: Frontend data hook, schemas and the `savedBudget` prefill

**Files:**
- Create: `web/src/features/money/budgetPresetSchemas.ts`, `web/src/features/money/useBudgetPresets.ts`, `web/src/features/money/useBudgetPresets.test.ts`
- Modify: `web/src/features/money/budgetModalPrefill.ts`, `budgetModalPrefill.test.ts`, `budgetCopy.ts`, `useBudget.ts` (`useAllCategories`), `BudgetModal.tsx` (use that hook)

**Interfaces:**
- Produces:
  ```ts
  // budgetPresetSchemas.ts
  export const budgetPresetSchema = z.object({ id: z.string(), name: z.string(), expectedIncomeMinor: z.number().int().nullable(),
    lines: z.array(z.object({ categoryId: z.string(), capMinor: z.number().int() })), categoryCount: z.number().int(),
    totalMinor: z.number().int(), createdAt: z.string(), updatedAt: z.string() });
  export type BudgetPreset = z.infer<typeof budgetPresetSchema>;
  export type BudgetPresetBody = { name: string; expectedIncomeMinor: number | null; lines: { categoryId: string; capMinor: number }[] };

  // useBudgetPresets.ts
  export const budgetPresetsQueryKey = () => ["budget-presets"] as const;
  export function useBudgetPresets(): {
    presets: BudgetPreset[]; isLoading: boolean; isError: boolean;
    create(body: BudgetPresetBody): Promise<BudgetPreset>;
    replace(id: string, body: BudgetPresetBody): Promise<BudgetPreset>;
    rename(id: string, name: string): Promise<BudgetPreset>;
    remove(id: string): Promise<void>;
  };
  // Every mutation invalidates budgetPresetsQueryKey() and nothing else: a saved budget never changes a month.

  // budgetModalPrefill.ts
  export type BudgetModalEntry = ... | { kind: "savedBudget"; preset: BudgetPreset };
  export type BudgetModalState = { prefill: TemplatePrefill | null; awaitingIncome: boolean; missingHeading: "template" | "archivedSinceSaved" };
  // TemplatePrefill (budgetTemplates.ts) gains an optional missingCapMinor?: Record<string, number>, keyed by the
  // missing name. Only the savedBudget entry sets it: pressing "Add" on an archived-since line restores the category
  // AND fills in the cap the saved budget had for it. Without it the cap would come back blank and the person would
  // have to remember it. useBudgetRows.addCategoryByName reads it for the new row's capInput.
  // BudgetModalSources gains allCategories: CategoryOption[] (useBudgetRows.ts), the include-archived roster.
  // BudgetPage reads it with the same query BudgetModal uses -- queryKey ["categories", { includeArchived: true }],
  // GET /api/v1/categories?includeArchived=true -- so both share one fetch. Extract that query into a
  // useAllCategories() hook in useBudget.ts rather than writing it twice.
  ```
  `BUDGET_COPY.archivedSinceSaved = "Archived since this was saved"`.

  The string entries stay as they are; only the saved-budget entry carries its preset. Every existing branch returns `missingHeading: "template"`.

- [ ] **Step 1: Write the failing prefill tests** in `budgetModalPrefill.test.ts`:
  - `it("loads a saved budget's income and caps")`: preset with income 900000 and two active-category lines → `prefill.expectedIncomeMinor === 900000`, both lines, `missing: []`, `awaitingIncome: false`.
  - `it("drops a line whose category was archived since and lists it by name")` (Review Focus 1): one line names an archived category "Pets" → that line is absent from `prefill.lines`, `prefill.missing` is `["Pets"]`, `missingHeading === "archivedSinceSaved"`.
  - `it("drops a line whose category no longer exists at all, without listing it")`: unknown id → absent from both.
  - `it("returns null for a saved budget until the include-archived roster has loaded")`: `allCategories: null` → `null`. BudgetPage passes `null` while that query is loading **and** when it has failed. A failed roster must not fall back to the active list here (as BudgetModal does for its own rows), because every archived line would then look unknown and vanish without a notice.
  - `it("keeps the saved cap for an archived-since line")`: the archived "Pets" line at 5000 → `prefill.missingCapMinor` is `{ Pets: 5000 }`.
- [ ] **Step 2: Run them.** `cd web && npx vitest run src/features/money/budgetModalPrefill.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the `savedBudget` branch. An archived category is told apart from an active one with the include-archived roster; the "Add" button that lists it already restores an archived category by name (`useBudgetRows.addCategoryByName`). "Import last month" stays as it is (see Task 3, Step 10).
- [ ] **Step 3b: The restored cap in the dialog.** In `BudgetModal.test.tsx`, `it("restores an archived-since category with its saved cap when Add is pressed")`: open the dialog with a prefill whose `missing` is `["Pets"]` and `missingCapMinor` `{ Pets: 5000 }`; press Add → a Pets row with `action: "restore"` and cap input `50.00`. Run it, see it fail, change `addCategoryByName`, see it pass. Add `useBudgetRows.ts` and `BudgetModal.test.tsx` to this task's commit.
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Hook tests** in `useBudgetPresets.test.ts` (the `useBudget.test.ts` pattern with a mocked `apiFetch`): the list parses through the schema; `create` POSTs to `/api/v1/budget-presets` and invalidates only `budgetPresetsQueryKey()`; a malformed response throws. Run, see FAIL, implement, see PASS.
- [ ] **Step 6: Commit.** `git add -A web && git commit -m "Saved budgets: data hook, schemas, and loading one into the dialog"`

### Task 9: Saved-budget cards on an empty month

**Files:**
- Modify: `web/src/features/money/BudgetPage.tsx` (empty state, `openModal`), `budgetCopy.ts`
- Test: `web/src/features/money/BudgetPage.test.tsx`

**Interfaces:**
- Consumes: `useBudgetPresets().presets`, the `savedBudget` entry.
- Produces: `openModal(entry: BudgetModalEntry)` accepts the object entry. `BudgetModal` gets a `missingHeading` prop passed from `BudgetModalState`, which picks the heading over the missing list (`suggestedByTemplate` or `archivedSinceSaved`).

- [ ] **Step 1: Write the failing tests:** `it("lists saved budgets after the built-in templates, newest first, with category count and total")` (two presets; assert order after "50 / 30 / 20" and "Import last month", each card shows `10 categories` and `S$3,790.00`); `it("opens Edit budget filled with the saved budget when its card is pressed")` (dialog income field shows the preset's income; nothing was PUT); `it("shows only the built-in cards when there are no saved budgets")`; `it("shows saved-budget cards disabled until the category list has loaded")` (roster pending → cards have `aria-disabled="true"` and pressing one opens nothing; roster failed → the same, plus the page's usual load-error line for categories).
- [ ] **Step 2: Run them.** `cd web && npx vitest run src/features/money/BudgetPage.test.tsx -t "saved budget"`. Expected: FAIL.
- [ ] **Step 3: Implement**, reusing the template card's markup and classes. Card text: the name, `${n} categories` (`1 category` for one), the total via `formatMoney`.
- [ ] **Step 4: Run them.** Same command, then all money tests. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "Saved budgets: cards on an empty month"`

### Task 10: "Load a saved budget" and "Save as a named budget…" in Edit budget

**Files:**
- Modify: `web/src/features/money/BudgetModal.tsx`, `BudgetPage.tsx` (remount the dialog on load), `budgetCopy.ts`
- Create: `web/src/features/money/SaveAsNamedBudget.tsx` (the name field, its buttons, the replace confirm)
- Test: `web/src/features/money/BudgetModal.test.tsx`

**Interfaces:**
- Consumes: `validateBudgetInputs` (Task 4), `useBudgetPresets` (Task 8), `useConfirmAction` (`web/src/components/useConfirmAction.ts`, in-page confirm; never `window.confirm`).
- Produces: `BudgetModal` props `onLoadSavedBudget(preset: BudgetPreset): void`. BudgetPage handles it by resolving the `savedBudget` entry and setting `modal` to the result with a new React `key`, so the dialog's state starts fresh from the preset. This is how "replaces every row" works: the dialog's fields are initialised once from `initial`.
- `hasPendingCategoryChange(rows: BudgetRow[]): boolean`, exported from `useBudgetRows.ts`: true when any row has `action === "create"` or `"restore"`, `queuedArchive`, or `name.trim() !== originalName`.

- [ ] **Step 1: Write the failing tests:**
  - `it("loads a saved budget straight away when nothing has been changed")`: pick "Holiday month" in the `Load a saved budget` select → rows and income now match it; no confirm shown.
  - `it("asks before replacing rows the person has changed")`: change a cap, pick a saved budget → `Replace this month's caps with 'Holiday month'?` shows; Cancel keeps the edited cap; confirming loads the preset.
  - `it("saves the dialog's income and caps as a named budget without saving the month")`: press `Save as a named budget…`, type `Normal month`, confirm → `create` called with the dialog's income and lines; the month's `save` was **not** called; the dialog stays open.
  - `it("leaves caps on archived categories out of the saved budget")`: a row with `archived: true` is absent from the `create` body.
  - `it("asks to replace when the name is already taken, matching case-insensitively")` (Review Focus 2): `create` rejects with `ApiError` code `BUDGET_PRESET_NAME_TAKEN`; existing preset is "Normal month", typed name `normal month` → `Replace the saved budget 'Normal month'?`; yes → `replace(existingId, body)`.
  - `it("greys out Save as a named budget while a category change is waiting")` (Review Focus 5): queue an archive (or add a new category) → the button is disabled and `Save budget first, so these category changes are kept.` shows; change only a cap → enabled.
  - `it("checks caps the same way Save budget does")`: a `-50` cap → `A cap can't be negative. Check "...".`, focus on that cap, `create` not called.
- [ ] **Step 2: Run them.** `cd web && npx vitest run src/features/money/BudgetModal.test.tsx -t "saved budget|named budget"`. Expected: FAIL.
- [ ] **Step 3: Implement.** The picker sits at the top of the dialog and renders only when `presets.length > 0`. "Changed" for the confirm means income input or any row's name/cap/archive differs from `initial`, or rows were added or removed. `SaveAsNamedBudget` sits beside `ModalActions`; its button is visually secondary so it cannot be mistaken for `Save budget`.
- [ ] **Step 4: Run them.** Same command, then all money tests. Expected: PASS.
- [ ] **Step 5: Mutation check:** make `hasPendingCategoryChange` return `false`, see the greyed-out test fail, restore.
- [ ] **Step 6: Commit.** `git add -A web && git commit -m "Saved budgets: load one into Edit budget, or save the dialog as one"`

### Task 11: The Saved budgets dialog (list, rename, delete)

**Files:**
- Create: `web/src/features/money/SavedBudgetsModal.tsx`, `web/src/features/money/SavedBudgetsModal.test.tsx`
- Modify: `web/src/features/money/BudgetPage.tsx` (header button next to History), `budgetCopy.ts`

**Interfaces:**
- Consumes: `useBudgetPresets`, `useConfirmAction`, the shared `Modal`.
- Produces: `SavedBudgetsModal({ currency, onClose }: { currency: string; onClose: () => void })`.

- [ ] **Step 1: Write the failing tests:** lists each preset with name, category count and total; `it("renames a saved budget")` (rename → `rename(id, "Usual month")`; a 409 shows the name-taken message inline); `it("asks before deleting, then deletes")` (Delete → confirm shown → confirm → `remove(id)`; Cancel → nothing); `it("says how to make one when there are none")` shows `Set up a month the way you like it, then press 'Save as a named budget' in Edit budget.`; a BudgetPage test that the `Saved budgets` header button opens it.
- [ ] **Step 2: Run them.** `cd web && npx vitest run src/features/money/SavedBudgetsModal.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Touch targets at least 44px on a phone (`min-h-11`), the same as the rest of the page. The header row must still fit at 320px; check it in Task 12's walk.
- [ ] **Step 4: Run them.** Same command, then all money tests. Expected: PASS.
- [ ] **Step 5: Commit.** `git add -A web && git commit -m "Saved budgets: a dialog to rename and delete them"`

### Task 12: Docs, full suite and the real-browser walk

**Files:**
- Modify: `docs/FEATURE_TRACKER.md`, `docs/LEARNING.md`, `docs/SYSTEM_DESIGN.md`

- [ ] **Step 1: Feature tracker.** Add a "Saved budgets" row under Budget, ✅ (or 🟡 with the gap named). If Task 3 fixed a breakdown that had a row, update it. Recount the summary table so its columns sum to the stated totals.
- [ ] **Step 2: System design** (`maintaining-system-design` skill): the two tables in the data diagram, `BudgetPresetRepository` and `BudgetPresetService` in the component diagram, the five routes and their guards, `uncategorisedSpentMinor` on the budget month. Update the prose under each diagram.
- [ ] **Step 3: LEARNING.** Anything this work taught that Task 3 didn't already record. If the rows re-ordering while editing was seen during any walk, note it here (not fixed, per the spec).
- [ ] **Step 4: Full suite.** `make lint && make test`. Expected: both green. Paste the last lines of each into the PR body.
- [ ] **Step 5: Restart the stack on this branch** so the browser walk runs the new code (`make dev`; check `lsof -i :5173` names the colima engine, not Docker Desktop). Confirm migration 00029 ran: `docker exec hearth-postgres-1 psql -U hearth -d hearth -c '\d budget_presets'`.
- [ ] **Step 6: The walk** (`/browse`, http://localhost:5173, the seed owner), at 360px and again at 1440px:
  1. Go to September 2026, Edit budget, `Save as a named budget…` "Normal month". The month's caps are unchanged.
  2. Go to an empty December 2026. The "Normal month" card shows its count and total. Press it; the dialog shows its income and caps. Change one cap; Save budget.
  3. Open History; note September's and December's figures.
  4. Saved budgets → rename "Normal month" to "Usual month"; then delete it (confirm).
  5. December still shows the caps saved in step 2, and History's figures match step 3.
  6. Repeat Task 1's width measurement and Task 4's bad-cap check on this build.
  7. At 320px the header (month chip, History, Saved budgets, Edit budget) does not scroll sideways.
  Save screenshots to the scratchpad, not the repo.
- [ ] **Step 6b: Replay the persona tests.** Problems 1 and 2 changed copy and layout the 2026-12-17 tests recorded. Run `sh web-agent-testers/wat.sh compile --check`; if a trace checks the old History text (`+S$…`, "Avg saved" on an overspend), edit that checkpoint in `web-agent-testers/traces/*.trace.json` to the new text and run `sh web-agent-testers/wat.sh compile`. Then replay: `set -a; . web-agent-testers/.env.local; set +a; BASE_URL=http://localhost:5173 npx playwright test web-agent-testers/tests --trace off --reporter=list`. Never print the env values. Expected: all pass; known-bug annotations for problems 1 and 2 now read "bug fixed".
- [ ] **Step 7: Clean up the local data** the walk made (the December budget, any saved budgets), so `make seed` output still matches the docs.
- [ ] **Step 8: Commit.** `git add docs && git commit -m "Docs: saved budgets and the Budget fixes in the tracker, learning log and system design"`
