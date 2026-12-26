// Every user-visible string on Overview, in a plain .ts module for the same
// reason features/money/copy.ts is one: eslint's
// react-refresh/only-export-components rule never has to think about a file
// mixing components with other exports.
export const OVERVIEW_COPY = {
  title: "Overview",

  // Shown to a member whose capabilities do not include money. Not an error
  // and not an empty card: nothing is broken, this household has simply not
  // shared its money with them.
  noMoneyAccess: "You don't have access to Money in this household.",

  // The third render shape, and the one no test caught until a browser walk
  // did. A limited member *with* money reaches this page, gets no summary
  // (the server omits it rather than zeroing it), no budget card and no
  // checklist -- so without this they saw a heading and nothing else. Says
  // what is true and where they can still go, rather than leaving a blank
  // page that reads as broken.
  limitedHeading: "Money",
  limitedNoAmounts:
    "Amounts are hidden for your account. The accounts shared with you are in Finances.",
  limitedGo: "Go to Finances",

  // The design's card reads "▲ 2.1% this month" -- the same figure Finances
  // shows, with the window named, because there is no "Last 12 months"
  // heading here to imply it.
  netWorthChangeNote: "this month",

  budgetHeading: "This month",
  // Covers both a month with no budget row and one whose row holds no caps
  // (only an income typed, or every cap cleared): from here they are the same
  // thing, and the Budget page this links to treats them alike.
  budgetNoCaps: "No caps set yet",
  budgetSetUp: "Set a budget",
  // Under the percentage, which says what the first amount is.
  budgetOf: (spent: string, budgeted: string) => `${spent} of ${budgeted}`,
  // On its own, when there is no percentage.
  budgetSpentOf: (spent: string, budgeted: string) => `${spent} spent of ${budgeted} budgeted`,

  // NextBillCard.tsx. amountLabel/dateLabel are pre-formatted by the caller
  // (formatMoney/monthDayLabel), the same split BudgetCard's own budgetOf
  // follows -- this file's job is which words surround a figure, never the
  // figure's own formatting.
  nextBillHeading: "Next bill",
  nextBillClause: (billName: string, dateLabel: string) => `${billName} · ${dateLabel}`,
  // Overdue replaces the date half of the clause outright rather than
  // sitting beside it -- BillStatCards.tsx's own nextDueOverdueValue rule
  // for the identical figure, restated here: "names it as overdue rather
  // than printing a past date as though upcoming."
  nextBillOverdueClause: (billName: string) => `${billName} · Overdue`,
  // The household has never added a live bill at all -- the same "nothing set
  // up yet" shape as budgetNoCaps above and goalsNone below.
  nextBillNone: "No bills yet",
  nextBillAdd: "Add a bill",
  // Distinct from nextBillNone: summary.billCount > 0 here, so this
  // household has live bills, just none with an upcoming due date -- every
  // one is a settled one-off (paid, no next occurrence). The GoalsCard.tsx
  // achieved-goal fix is the precedent for why this needs its own line
  // rather than falling into the "none yet" branch above: a household with
  // real bills is not bill-less just because none is due next.
  nextBillCaughtUp: "Nothing due right now",

  // GoalsCard.tsx. Mirrors GOAL_COPY's own onTrack/withNoDate pair
  // (features/money/goalCopy.ts) rather than importing them -- a small
  // duplicated pair of one-liners is the established trade-off here
  // (goalCopy.ts's own monthNameOnly comment makes the identical call), not
  // coupling Overview's copy module to Money's for four lines. datedCount
  // === 0 hides goalsOnTrack's figure entirely (the design spec's own "X of
  // Y" rule) rather than this function ever being asked to render "0 of 0".
  goalsHeading: "Goals on track",
  goalsOnTrack: (onTrackCount: number, datedCount: number) => `${onTrackCount} of ${datedCount}`,
  // monthLabel is null exactly when the next goal (which the design's own
  // spec table guarantees is always dated when it exists at all) somehow
  // isn't -- an invariant this function stays fail-closed against rather
  // than trusting, the same reason goalSchemas.ts's own nextGoalSchema
  // leaves targetMonth nullable instead of narrowing it.
  goalsNext: (name: string, monthLabel: string | null) =>
    monthLabel ? `next: ${name} · ${monthLabel}` : `next: ${name}`,
  goalsWithNoDate: (count: number) => `${count} with no date`,
  // The household has no live goals at all yet -- not the same state as
  // datedCount: 0, which still has goals, just none with a date. Mirrors
  // budgetNoCaps/budgetSetUp above: a way in, not a blank card.
  goalsNone: "No goals yet",
  // Every live goal is achieved. Distinct from goalsNone (never had one) and
  // from the dateless case (has goals, none of them dated): both of those
  // still have something left to do, and this household does not.
  goalsAllAchieved: "All goals reached",
  goalsCreate: "Create a goal",

  setupHeading: "Finish setting up",
  setupProgress: (done: number, total: number) => `${done} of ${total} done`,
  setupHousehold: "Create your household",
  setupAccount: "Add an account",
  // The month is read at render time, never written into this string -- a
  // literal "July" is wrong for eleven months of the year.
  setupBudget: (monthName: string) => `Set a budget for ${monthName}`,
  setupGo: "Set up",
  // "Partner", not "member": the step exists to reach the two owners
  // Agreements needs, so a kid's invite does not tick it (partnerStep.ts).
  setupPartner: "Invite your partner",
  setupPartnerInvited: "Invite sent — waiting for your partner",
  setupPartnerSee: "See invite",

  quickAdd: "+ Add",
  quickAddTransaction: "Transaction",
  quickAddAccount: "Account",
  quickAddBill: "Bill",
  // Shared by Transaction and Bill: a transaction attaches to an account,
  // and a bill needs a pay-from account, so both entries open a modal whose
  // account dropdown would be empty with none -- the dead end
  // TransactionsPage's own comment refuses. One string covers both rather
  // than two copies of the same sentence, the same reasoning
  // CADENCE_LABELS (billCopy.ts) gives for deriving instead of duplicating.
  quickAddNeedsAccount: "Add an account first",
  // No precondition, unlike Transaction/Bill above -- the account
  // dependency that shape follows disappeared for goals with decision 6
  // (contributions move no real money), so this entry is never disabled.
  quickAddGoal: "Savings goal",

  // NextRetroCard.tsx. Short strings duplicated locally rather than
  // importing RETRO_COPY (features/marriage/retroCopy.ts) -- the same
  // GoalsCard.tsx/GOAL_COPY trade-off stated above: a few one-liners here,
  // not a coupling from Overview's copy module to Marriage's.
  nextRetroHeading: "Next retro",
  // "August retro" -- monthName comes from marriage/retroCopy.ts's own
  // monthNameOnly, imported directly (a pure formatting function, not a
  // copy string, the same distinction NextBillCard.tsx draws by importing
  // money/billCopy.ts's monthDayLabel directly instead of duplicating it).
  nextRetroTitle: (monthName: string) => `${monthName} retro`,
  nextRetroInProgress: "In progress",
  // openActionCount is retroSummarySchema's own field -- the retro's OPEN
  // action count, count(*) WHERE done_at IS NULL (retro.sql's own
  // open_action_count subquery), not the total actionCount also carries.
  // This card still cannot show WHICH of them are open, a per-action list
  // that only exists behind a second request (GET /retros/{month},
  // useRetro(month)) -- see NextRetroCard.tsx's own header comment for why
  // it does not make one -- but the COUNT it shows is honestly the open
  // one now, not the total. Omitted entirely at zero, the same "never a
  // bare count of nothing" rule nextBillCaughtUp/goalsNone above already
  // follow.
  //
  // monthName names WHEN these actions are carried out, not the retro's own
  // month -- retroCopy.ts's own actionsHeading ("Actions for July" over a
  // June retro) states the same design rule this restates: what a retro
  // decides gets done the month AFTER it. A bare "2 actions" on this card
  // would read as "2 things to do right now," which is wrong for a retro
  // that is still a draft.
  nextRetroActions: (count: number, monthName: string) =>
    `${count} action${count === 1 ? "" : "s"} for ${monthName}`,
  // The way from the card to a retro that is still a draft, this month's or
  // last month's. A finished retro gets no link: there is nothing left in it
  // to continue.
  nextRetroContinue: (monthName: string) => `Continue ${monthName} retro`,
  nextRetroNone: "No retro yet this month",
  // Mirrors RETRO_COPY.startRetro's own "Start X retro" wording -- same
  // local-duplicate trade-off as nextRetroInProgress above.
  nextRetroStart: (monthName: string) => `Start ${monthName} retro`,
  // startMonth is null when there is no month left to start: each of last
  // month and this month either has a retro already or is before the month
  // the household was created in. With no retro this month either, that
  // leaves nothing to name, so this is the plain way in, never a "Start null
  // retro" string built from a month that was not there.
  nextRetroGo: "Go to Retros",

  // VisionCard.tsx. Local duplicates of VISION_COPY's own themeLabel/
  // themeQuote (marriage/visionCopy.ts) -- the same GoalsCard/GOAL_COPY
  // trade-off already stated above: a couple of one-liners here, not a
  // coupling from Overview's copy module to Marriage's.
  visionThemeLabel: (year: number) => `${year} theme`,
  visionThemeQuote: (theme: string) => `“${theme}”`,

  // NextRetroCard.tsx's own check-in strip (design's "Vision check-in:
  // 2026 theme — "Slow down together""). Split into a label and a value
  // rather than one template string, matching the design's own markup
  // (dc.html: a plain "Vision check-in:" followed by a <b> for the rest) --
  // only the value carries emphasis.
  visionCheckInLabel: "Vision check-in:",
  visionCheckInTheme: (year: number, theme: string) => `${year} theme — “${theme}”`,
} as const;

