// The Budget screen (spec's "Set state," decision-table row 2): four stat
// cards, the Categories grid, Spending by person and an insight card.
// Follows FinancesPage.tsx/TransactionsPage.tsx's own shape -- this page
// only composes; fetch orchestration lives in useBudget.ts (spec decision
// 11), and every card component below takes already-parsed props and does
// no fetching of its own.
//
// Month state lives here, not in the hook: useBudget(month) is called with
// whatever this page currently has selected, so a month change is just a
// state update that flows into the hook's own query key -- useBudget.ts's
// own comment on why ["budget", month] makes a month switch impossible to
// show one month's figures under another month's label.
//
// The empty state (`budget: null`) is the design's real "Create your first
// budget" panel plus its two live templates ("Family of four", "50 / 30 /
// 20") and the conditional third ("Import last month"). Template math lives
// in budgetTemplates.ts, kept pure and tested on its own -- this file's job
// is only to wire a click to a prefill and hand it off to the modal. The
// household's saved budgets follow the built-in cards, in the server's
// newest-first order, and open the same modal filled with their caps.
//
// The modal itself is Task 14's. Until then, a template click (or "Create
// your first budget") opens `modal` state below and renders a minimal
// stub branch carrying the prefill's line count in a testid -- the seam
// Task 14 replaces, not something this task tries to half-build.
import { useState } from "react";
import { ApiError } from "../../api/client";
import { useCurrencies } from "../auth/useAuth";
import { Modal } from "../../components/Modal";
import { PageContainer } from "../../components/PageContainer";
import { BudgetHistoryModal } from "./BudgetHistoryModal";
import { BudgetModal } from "./BudgetModal";
import { SavedBudgetsModal } from "./SavedBudgetsModal";
import { BUDGET_COPY } from "./budgetCopy";
import { BudgetByPerson } from "./BudgetByPerson";
import { BudgetCategoryGrid } from "./BudgetCategoryGrid";
import { BudgetRolloverCard } from "./BudgetRolloverCard";
import { BudgetStatCards } from "./BudgetStatCards";
import { formatPercentUsed } from "./percentUsedCopy";
import { resolveTemplatePrefill, type BudgetModalEntry, type BudgetModalState } from "./budgetModalPrefill";
import { formatMoney } from "./formatMoney";
import { monthLabel } from "./month";
import { useHouseholdZone } from "../auth/useHouseholdZone";
import { monthIn } from "../../lib/householdDate";
import { useAllCategories, useBudget } from "./useBudget";
import { useBudgetHistory } from "./useBudgetHistory";
import { useBudgetPresets } from "./useBudgetPresets";
import { useCategories } from "./useTransactions";
import type { BudgetMonthResponse } from "./budgetSchemas";

// Every card in the empty month's grid, built-in or saved. flex-col puts the
// text at the top of the card: a grid row stretches every card to its tallest
// one, and a button centres its content by default, so a saved budget whose
// name wraps would otherwise push the other titles in its row down.
const TEMPLATE_CARD_CLASS =
  "flex flex-col rounded-[10px] border border-hairline p-3.5 text-left hover:border-accent hover:bg-callout";

// The line under the saved-budget cards that says why they are disabled.
const SAVED_BUDGETS_ERROR_ID = "budget-saved-budgets-error";

// Shifts a "YYYY-MM" string by whole months, for the ‹ › picker below. Built
// through Date's own (year, monthIndex, 1) constructor -- the day is fixed
// at 1, so there is no "day 31 doesn't exist next month" edge to handle the
// way a calendar-day shift would have.
function shiftMonth(month: string, delta: number): string {
  const [year, monthNum] = month.split("-").map(Number);
  const shifted = new Date(year, monthNum - 1 + delta, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, "0")}`;
}

// "2026-06" -> "June". The design's own wording (Household Dashboard.dc.html
// line 438: "No budget set for July yet"; the Import card's own "Copy
// June's caps") names only the month, both times, not the year -- "this
// month"/"last month" read as unambiguous without one. monthLabel above
// stays the year-qualified label everywhere else on this screen (the
// header's month chip and its "N days left in July 2026" line), where a
// household scrolling through history needs the year to tell which July
// it's on.
function monthNameOnly(month: string): string {
  const [year, monthNum] = month.split("-").map(Number);
  return new Date(year, monthNum - 1, 2).toLocaleDateString("en-US", { month: "long" });
}

// The insight card's over-category sentence, derived from `overCount` --
// the server's own computed figure (BudgetService.Month) -- rather than a
// second count taken by filtering `categories` for `over` here. The two
// would usually agree, but overCount is the one number this screen treats
// as ground truth everywhere else (the four stat cards, the pace figures),
// so this stays consistent with that rather than opening a second seam that
// could quietly disagree with it.
function overCategorySentence(
  overCount: number,
  categories: BudgetMonthResponse["categories"],
): string | null {
  if (overCount === 0) return null;
  if (overCount === 1) {
    const overCategory = categories.find((c) => c.over);
    return overCategory ? BUDGET_COPY.onlyCategoryOver(overCategory.name) : null;
  }
  return BUDGET_COPY.categoriesOver(overCount);
}

export function BudgetPage() {
  // The page opens on the household's current month. null means "nobody has
  // stepped to another month yet", and the current month is then worked out
  // on every render rather than stored at mount, so the page is on the
  // household's month even if the household's zone arrives after it mounts.
  const householdMonth = monthIn(useHouseholdZone());
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const month = chosenMonth ?? householdMonth;
  const budget = useBudget(month);
  const currencies = useCurrencies();
  // Unconditional, not gated behind `data.budget === null`: React's rules of
  // hooks forbid calling it only inside the empty-state branch below (that
  // branch doesn't exist yet at this point in the render), and the template
  // cards need this list ready the instant a household clicks one, not a
  // second request kicked off only after the click. This is deliberately
  // `useCategories()`'s plain, non-archived list -- not `data.categories`
  // (useBudget's per-month view, which includes archived categories so an
  // old cap still renders on its own row). A template should never offer to
  // prefill a cap onto a category the household archived; `data.categories`
  // would let one leak through, and it uses `categoryId`, not the `id` the
  // templates key their name-matching on.
  const categories = useCategories();
  // The include-archived roster a saved budget is checked against. Passed on
  // as null while it loads and after it failed, never swapped for the active
  // list: that would make every archived line look unknown and drop it with
  // no notice. Same key as BudgetModal's own read, so the two share one fetch.
  const allCategories = useAllCategories();
  // Called on every visit, like the lists above: the empty state needs the
  // saved budgets ready the moment it renders. If this fetch fails, `presets`
  // is empty and the page offers the built-in cards only.
  const { presets } = useBudgetPresets();
  // Task 14 owns the real modal; this page only decides what it should
  // open pre-filled with. `null` means no modal is open.
  const [modal, setModal] = useState<BudgetModalState | null>(null);
  // The modal's React key, counted up on every open. Loading a saved budget
  // from inside the open dialog must start it afresh, because the dialog reads
  // `initial` only once. A counter, not the preset's id, so loading the same
  // saved budget again over edits still resets them.
  const [modalKey, setModalKey] = useState(0);
  // The History modal (Task 15). `useBudgetHistory`'s own `enabled` gate is
  // this flag directly -- opening History is the only reason this page ever
  // needs the /budgets/history request, so closing it stops the query
  // mattering rather than firing on every Budget screen visit.
  const [historyOpen, setHistoryOpen] = useState(false);
  const history = useBudgetHistory(historyOpen);
  const [savedBudgetsOpen, setSavedBudgetsOpen] = useState(false);

  if (budget.loading) {
    return <p className="p-9 text-xs text-muted">Loading…</p>;
  }
  if (budget.error) {
    // GET /budgets/{month} is money AND owner-gated, identically to GET
    // /goals (router.go's own comment on the whole `txn` group) -- a
    // limited member holding money reaches this route (the sidebar link
    // and the /money route guard both check only the capability, never the
    // role) and the request answers 403. Branching on the real status, not
    // a second useMe() role check -- GoalsPage.tsx's own comment on its
    // identical branch: a role check here would be a second source of
    // truth that could disagree with what the server actually decided.
    const status = budget.error instanceof ApiError ? budget.error.status : undefined;
    if (status === 403) {
      return (
        <section data-testid="budget-owner-only" className="m-9 rounded-xl border border-hairline bg-card p-[22px]">
          <h1 className="text-[23px] font-semibold tracking-[-0.02em] text-ink">{BUDGET_COPY.title}</h1>
          <h2 className="mt-4 text-xs text-muted">{BUDGET_COPY.ownerOnlyHeading}</h2>
          <p className="mt-1.5 text-[13px] text-ink">{BUDGET_COPY.ownerOnlyBody}</p>
        </section>
      );
    }
    return (
      <p role="alert" data-testid="budget-load-error" className="p-9 text-xs text-danger">
        {BUDGET_COPY.loadError}
      </p>
    );
  }
  // budget.error is null and budget.loading is false here, so data is
  // present -- TanStack Query's own contract. This guards the type only,
  // the same defensive shape GoalsPage.tsx's `!goals.data` guard uses.
  if (!budget.data) {
    return null;
  }

  const data = budget.data;
  const symbol = currencies.data?.currencies.find((c) => c.code === data.currency)?.symbol;
  // daysLeft is 0 for a past month (spec's formulas table); a future or the
  // current month both have at least today itself left to spend in. Reused
  // for both the "so far" wording below and the header's own days-left line.
  const spentSoFar = data.daysLeft > 0;
  const overSentence = overCategorySentence(data.overCount, data.categories);
  const categoryList = categories.data ?? [];
  // The server's own answer to "is this month closed" (spec's formulas
  // table: daysLeft is 0 for a past month, never for the current or a
  // future one) -- passed straight through to BudgetRolloverCard.tsx as
  // `closed` rather than letting that component recompute the same fact a
  // second way (that file's own header comment explains why: an earlier
  // version did, and it silently disagreed with this exact figure).
  const monthClosed = data.daysLeft === 0;
  // Whether BudgetRolloverCard.tsx could show anything at all -- purely to
  // decide the surrounding `budget-insight` box's own visibility (a closed
  // month with dailyPaceOk false and no over-category otherwise has nothing
  // to put in that box). Checked against `rolloverAmountMinor`, not
  // `rolloverGoalId` -- the two move together, but BudgetRolloverCard.tsx's
  // own "done" branch is gated on the amount now (Finding 1's fix), so this
  // visibility check uses the same field rather than a second one that
  // happens to agree with it.
  const rolloverMayShow = monthClosed && (data.remainingMinor > 0 || data.rolloverAmountMinor !== null);
  // null while the include-archived roster loads and after it failed. A saved
  // budget can't be checked for archived lines without it, so its card is
  // disabled and resolveTemplatePrefill returns null for it: pressing the
  // card opens nothing. Read from `data` alone, not isLoading/isError, so the
  // card and the prefill can never disagree about whether the roster is here.
  const roster = allCategories.data ?? null;
  // A failure, unlike a load still in progress, is shown: a disabled card
  // that never says why looks broken. The cards point at the line with
  // aria-describedby, so a screen reader reads the reason on the card.
  const rosterFailed = roster === null && allCategories.isError;

  function openModal(entry: BudgetModalEntry) {
    const next = resolveTemplatePrefill(entry, {
      categories: categoryList,
      allCategories: roster,
      budget: data.budget,
      prevMonthBudget: budget.prevMonthBudget,
    });
    if (!next) return;
    setModalKey((key) => key + 1);
    setModal(next);
  }

  return (
    <PageContainer data-testid="budget-page">
      {/* flex-wrap: the same header-row overflow BillsPage.tsx's own header
          comment describes -- the month picker plus History and Edit budget
          never had room beside the title at 320px. Not caught before this
          task because no browser walk had a real budget (with History and
          Edit budget both rendering) at a phone width until now. flex-wrap
          only acts once a line overflows its width, so it changes nothing
          at 1440, where this cluster already fits beside the title. */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[23px] font-semibold tracking-[-0.02em] text-ink">{BUDGET_COPY.title}</h1>
          {/* Always names the month (spec screen state 4: "the header still
              names the month," even for a spend-without-budget or past-month
              view) -- monthText below is never empty, so a past month with a
              real budget (percentOk true, daysLeft 0) still reads "66% used
              · July 2026" instead of losing the month name entirely. */}
          <p data-testid="budget-subtitle" className="mt-1 text-[13px] text-muted">
            {/* Budgeted = 0 hides the percent figure rather than showing
                NaN/Infinity (spec's formulas table, "66% used" row) -- this
                just reads the server's own percentOk flag instead of
                re-deriving the same guard from budgetedMinor here. */}
            {data.percentOk && (
              <span data-testid="budget-percent-used">{formatPercentUsed(data.percentUsed, data.spentMinor)}</span>
            )}
            {data.percentOk && " · "}
            {spentSoFar
              ? BUDGET_COPY.daysLeftInMonth(data.daysLeft, monthLabel(data.month))
              : monthLabel(data.month)}
          </p>
        </div>
        {/* The design's header row groups the picker chip with History and
            Edit budget in one flex container -- the picker itself stays
            visible in every state (a household should be able to navigate
            to a month with a budget from one that has none, e.g. to reach
            "Import last month"'s source month), but History and Edit budget
            only render once there is a budget to show history against or
            edit -- matching the design's own mockup, which has no header
            controls at all on the empty-state screen. */}
        {/* flex-wrap: these controls never fit one line on a phone. Without
            wrapping they were flex-shrunk instead, which broke "September
            2026" and "Edit budget" each onto two lines inside their own
            control and at 320px still overflowed the viewport, which the
            mobile plan's floor forbids. Wrapping moves the controls that
            don't fit onto the next row instead and leaves every label on one
            line. Between phone and laptop widths the whole cluster may sit
            on its own line under the title (the outer row wrapping); from
            about 768px it sits beside the title on one line.

            Saved budgets is shown whether or not the month has a budget:
            saved budgets belong to no month, and an empty month is where
            their cards are offered. */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-3.5 rounded-lg border border-hairline bg-card px-3.5 py-2 text-[13px] text-muted">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setChosenMonth(shiftMonth(month, -1))}
              // Height only, no width change: this row (month chip, History,
              // Edit budget) is tight enough at 375px that even a few extra
              // pixels of width on this glyph pushed "Edit budget" into
              // wrapping onto two lines -- measured and screenshotted before
              // settling here. The 44px floor is a height requirement in
              // this codebase's own examples (sign-out, nav rows, filter
              // selects are all width-unconstrained text/icons); the width
              // half of the guideline loses to a visible layout break in a
              // chip this narrow. Restores at `lg`, matching every other
              // control on this row. The ::before layer widens the tap
              // area 12px each side instead, which moves no layout.
              className="relative grid h-11 place-items-center text-muted before:absolute before:-inset-x-3 before:inset-y-0 before:content-[''] lg:h-auto"
            >
              ‹
            </button>
            <span className="font-semibold text-ink">{monthLabel(data.month)}</span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setChosenMonth(shiftMonth(month, 1))}
              className="relative grid h-11 place-items-center text-muted before:absolute before:-inset-x-3 before:inset-y-0 before:content-[''] lg:h-auto"
            >
              ›
            </button>
          </div>
          {data.budget !== null && (
            <button
              type="button"
              data-testid="budget-history-button"
              onClick={() => setHistoryOpen(true)}
              // min-h-11/lg:min-h-0 on this and the two buttons after it:
              // TransactionFilters.tsx's own SELECT_CLASS comment has the
              // measured reason py-2 alone falls short of the 44px floor
              // on a phone.
              className="min-h-11 rounded-lg border border-hairline bg-card px-3.5 py-2 text-[13px] font-semibold text-muted lg:min-h-0"
            >
              {BUDGET_COPY.history}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSavedBudgetsOpen(true)}
            className="min-h-11 rounded-lg border border-hairline bg-card px-3.5 py-2 text-[13px] font-semibold text-muted lg:min-h-0"
          >
            {BUDGET_COPY.savedBudgets}
          </button>
          {data.budget !== null && (
            <button
              type="button"
              data-testid="budget-edit-button"
              onClick={() => openModal("editBudget")}
              className="min-h-11 rounded-lg bg-accent px-3.5 py-2 text-[13px] font-semibold text-white lg:min-h-0"
            >
              {BUDGET_COPY.editBudget}
            </button>
          )}
        </div>
      </div>

      {data.budget === null ? (
        <div
          data-testid="budget-empty-state"
          className="rounded-xl border border-hairline bg-card p-16 text-center"
        >
          <div className="text-[19px] font-semibold tracking-[-0.01em] text-ink">
            {BUDGET_COPY.emptyHeadline(monthNameOnly(data.month))}
          </div>
          <p className="mx-auto mt-2 max-w-[420px] text-[13.5px] leading-relaxed text-muted">
            {BUDGET_COPY.emptyBody}
          </p>
          <div className="mt-6 flex justify-center gap-2.5">
            <button
              type="button"
              data-testid="budget-create-blank"
              onClick={() => openModal("blank")}
              className="min-h-11 rounded-lg bg-accent px-5 py-2.5 text-[13px] font-semibold text-white lg:min-h-0"
            >
              {BUDGET_COPY.createFirstBudget}
            </button>
            {/* The design's own markup wires both buttons to the same
                `openBudget` handler -- the template cards are already
                rendered below, not hidden behind this button, so "Start
                from a template" is a second, lower-emphasis way into the
                same blank modal rather than a distinct flow of its own. */}
            <button
              type="button"
              data-testid="budget-start-from-template"
              onClick={() => openModal("blank")}
              className="min-h-11 rounded-lg border border-callout-border bg-callout px-5 py-2.5 text-[13px] font-semibold text-accent lg:min-h-0"
            >
              {BUDGET_COPY.startFromTemplate}
            </button>
          </div>

          <div
            data-testid="budget-template-cards"
            className="mx-auto mt-6 grid max-w-[560px] grid-cols-1 gap-2.5 text-left sm:grid-cols-3"
          >
            <button
              type="button"
              data-testid="budget-template-family-of-four"
              onClick={() => openModal("familyOfFour")}
              className={TEMPLATE_CARD_CLASS}
            >
              <div className="text-[13px] font-semibold text-ink">{BUDGET_COPY.templateFamilyOfFour}</div>
              <div className="mt-0.5 text-[11.5px] text-muted">
                {BUDGET_COPY.templateFamilyOfFourSubtitle(data.currency)}
              </div>
            </button>
            <button
              type="button"
              data-testid="budget-template-fifty-thirty-twenty"
              onClick={() => openModal("fiftyThirtyTwenty")}
              className={TEMPLATE_CARD_CLASS}
            >
              <div className="text-[13px] font-semibold text-ink">{BUDGET_COPY.templateFiftyThirtyTwenty}</div>
              <div className="mt-0.5 text-[11.5px] text-muted">
                {BUDGET_COPY.templateFiftyThirtyTwentySubtitle}
              </div>
            </button>
            {/* "Import last month" is the one card that isn't always
                offered: spec decision 4, a new month starts unset, and this
                card only makes sense once there's a previous month's budget
                to copy. `prevMonthHasBudget` is read as exactly `true` here
                (never on the `undefined` still-loading state), so the card
                cannot flash in and then disappear once the request settles. */}
            {budget.prevMonthHasBudget === true && (
              <button
                type="button"
                data-testid="budget-template-import-last-month"
                onClick={() => openModal("importLastMonth")}
                className={TEMPLATE_CARD_CLASS}
              >
                <div className="text-[13px] font-semibold text-ink">{BUDGET_COPY.templateImportLastMonth}</div>
                <div className="mt-0.5 text-[11.5px] text-muted">
                  {BUDGET_COPY.templateImportLastMonthSubtitle(monthNameOnly(budget.prevMonth))}
                </div>
              </button>
            )}
            {/* The same card as a template's. aria-disabled, not disabled:
                the card stays focusable and is announced as unavailable.
                While the roster loads nothing more is said; once it has
                failed, the line below the cards says why. min-w-0 and
                break-words keep an 80-character name inside a third-width
                card. */}
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`budget-saved-budget-${preset.id}`}
                aria-disabled={roster === null ? "true" : undefined}
                aria-describedby={rosterFailed ? SAVED_BUDGETS_ERROR_ID : undefined}
                onClick={() => openModal({ kind: "savedBudget", preset })}
                className={`${TEMPLATE_CARD_CLASS} min-w-0 break-words aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:border-hairline aria-disabled:hover:bg-transparent`}
              >
                <div className="text-[13px] font-semibold text-ink">{preset.name}</div>
                <div className="mt-0.5 text-[11.5px] text-muted">
                  {BUDGET_COPY.savedBudgetSubtitle(
                    preset.categoryCount,
                    formatMoney(preset.totalMinor, data.currency, symbol),
                  )}
                </div>
              </button>
            ))}
          </div>
          {rosterFailed && presets.length > 0 && (
            <p id={SAVED_BUDGETS_ERROR_ID} role="alert" className="mx-auto mt-3 max-w-[560px] text-xs text-danger">
              {BUDGET_COPY.savedBudgetsCategoriesLoadError}
            </p>
          )}

        </div>
      ) : (
        <>
          <BudgetStatCards
            currency={data.currency}
            symbol={symbol}
            budgetedMinor={data.budgetedMinor}
            spentMinor={data.spentMinor}
            remainingMinor={data.remainingMinor}
            dailyPaceMinor={data.dailyPaceMinor}
            dailyPaceOk={data.dailyPaceOk}
            spentSoFar={spentSoFar}
          />

          {/* xl, not the shell's lg: at 1024 this column would be 441px, and
              BudgetCategoryGrid's own sm:grid-cols-2 (a viewport breakpoint,
              not a container query) still goes two-up inside it regardless --
              measured 180px-ish sub-columns where "Kids & school" and its
              amount both wrapped their own text. BillsPage's identical
              [1.7fr_1fr] row keeps lg: its left column is a single-column
              list with nothing to compound with. */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.7fr_1fr]">
            <div className="rounded-xl border border-hairline bg-card p-[22px]">
              <div className="mb-[18px] flex items-baseline justify-between">
                <h2 className="text-sm font-semibold text-ink">{BUDGET_COPY.categories}</h2>
              </div>
              <BudgetCategoryGrid
                categories={data.categories}
                uncategorisedSpentMinor={data.uncategorisedSpentMinor}
                currency={data.currency}
                symbol={symbol}
              />
            </div>

            <div className="flex flex-col gap-4">
              <div className="rounded-xl border border-hairline bg-card p-[22px]">
                <h2 className="mb-4 text-sm font-semibold text-ink">{BUDGET_COPY.spendingByPerson}</h2>
                <BudgetByPerson people={data.byPerson} currency={data.currency} symbol={symbol} />
              </div>

              {(data.dailyPaceOk || overSentence || rolloverMayShow) && (
                // Same panel shape, same missing border, same fix as
                // BillsPage.tsx's bills-all-caught-up -- a callout-tinted panel
                // last in a right rail whose sibling above it is a bordered
                // card. Swept with it rather than after it: the two carried a
                // byte-identical class string, so fixing one and not the other
                // would have made the app disagree with itself in a new place
                // while closing the old one.
                <div
                  data-testid="budget-insight"
                  className="rounded-xl border border-callout-border bg-callout px-5 py-[18px]"
                >
                  {data.dailyPaceOk && (
                    <p className="text-[13px] font-semibold text-accent">
                      {BUDGET_COPY.onPaceToSave(formatMoney(data.remainingMinor, data.currency, symbol))}
                    </p>
                  )}
                  {overSentence && (
                    <p className="mt-1.5 text-[12px] leading-relaxed text-accent-dark">{overSentence}</p>
                  )}
                  {rolloverMayShow && (
                    <div className="mt-1.5">
                      <BudgetRolloverCard
                        month={data.month}
                        closed={monthClosed}
                        remainingMinor={data.remainingMinor}
                        rolloverAmountMinor={data.rolloverAmountMinor}
                        currency={data.currency}
                        rolledOverTo={data.rolloverGoalId}
                        symbol={symbol}
                        excludedNoRate={data.excludedNoRate}
                        // No-op: useBudget.ts's own rollOver mutation
                        // already invalidates this month and /goals on
                        // success (its own comment) -- `data` above already
                        // flows from the same query that refetch updates,
                        // so this page has nothing further to do once it
                        // fires.
                        onRolledOver={() => {}}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {data.excludedNoRate > 0 && (
            <p data-testid="budget-excluded-no-rate" className="text-xs text-muted">
              {BUDGET_COPY.excludedNoRate(data.excludedNoRate)}
            </p>
          )}
        </>
      )}

      {/* Shared across both branches above -- a template/blank click from
          the empty state and an Edit-budget click from the populated state
          both open the same modal, so it renders once here rather than
          twice (one copy per branch would drift). BudgetModal.tsx's own
          header comment explains why `initial` is always a
          `TemplatePrefill`, never `null`: "Create your first budget" and
          Edit budget (budgetModalPrefill.ts's editBudget case) both normalise into the
          same shape rather than the modal branching on a union internally --
          there is no behavioural difference between "no prefill" and "a
          prefill with zero lines and nothing missing." */}
      {modal && (
        <BudgetModal
          key={modalKey}
          month={data.month}
          initial={modal.prefill ?? { expectedIncomeMinor: null, lines: [], missing: [] }}
          categories={categoryList}
          awaitingIncome={modal.awaitingIncome}
          missingHeading={modal.missingHeading}
          filledFrom={modal.filledFrom}
          symbol={symbol}
          onClose={() => setModal(null)}
          onSaved={() => setModal(null)}
          onLoadSavedBudget={(preset) => openModal({ kind: "savedBudget", preset })}
        />
      )}

      {/* The History modal (Task 15). Rendered only while `historyOpen` is
          true -- `useBudgetHistory`'s own `enabled: historyOpen` above means
          the request that backs it hasn't even fired before this point, so
          a loading branch is real, not theoretical, on every open (never
          served from a warm cache the way `useBudget`'s prevMonth query
          sometimes is). Picking a row both switches this page's own month
          state and closes the modal -- "the design's full breakdown is the
          page itself" (this file's own header comment), not a second view
          inside the modal. */}
      {historyOpen &&
        (history.error ? (
          <Modal open onClose={() => setHistoryOpen(false)} title={BUDGET_COPY.historyModalTitle}>
            <p role="alert" className="text-xs text-danger" data-testid="budget-history-error">
              {BUDGET_COPY.loadError}
            </p>
          </Modal>
        ) : history.data ? (
          <BudgetHistoryModal
            months={history.data.months}
            currency={data.currency}
            symbol={symbol}
            onPickMonth={(pickedMonth) => {
              setChosenMonth(pickedMonth);
              setHistoryOpen(false);
            }}
            onClose={() => setHistoryOpen(false)}
          />
        ) : (
          <Modal open onClose={() => setHistoryOpen(false)} title={BUDGET_COPY.historyModalTitle}>
            <p className="text-xs text-muted" data-testid="budget-history-loading">
              Loading…
            </p>
          </Modal>
        ))}
      {savedBudgetsOpen && (
        <SavedBudgetsModal currency={data.currency} symbol={symbol} onClose={() => setSavedBudgetsOpen(false)} />
      )}
    </PageContainer>
  );
}
