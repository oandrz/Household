// Copy for the Budget screen, in a plain .ts module for the same reason
// transactionCopy.ts/copy.ts are: eslint's react-refresh/only-export-components
// rule never has to think about a file that mixes components with other
// exports.

// The "N transactions are/is not counted: no exchange rate." fact, shared by
// BUDGET_COPY.excludedNoRate (the page's own footer note) and
// BUDGET_COPY.rolloverExcludedNoRateNote (Task 15's follow-up, the rollover
// card's own note) below -- one wording for one fact, not two sentences that
// could drift apart. Kept private to this module: nothing outside
// BUDGET_COPY's own two call sites needs it by name.
function excludedNoRateFragment(count: number): string {
  return `${count} ${count === 1 ? "transaction is" : "transactions are"} not counted: no exchange rate.`;
}

export const BUDGET_COPY = {
  title: "Budget",

  daysLeftInMonth: (days: number, month: string) =>
    `${days} day${days === 1 ? "" : "s"} left in ${month}`,

  history: "History",

  budgeted: "Budgeted",
  // "so far" is dropped for a past month -- daysLeft reaching 0 is the
  // server's own signal for that (spec's formulas table: days left is 0 for
  // a past month), and "Spent so far" for a month that finished weeks ago
  // reads as if the screen doesn't know it's over. A future month still has
  // daysLeft > 0, so it keeps "so far" -- spec-consistent, since a month
  // that hasn't started yet hasn't finished either.
  spentSoFar: "Spent so far",
  spent: "Spent",
  remaining: "Remaining",
  dailyPace: "Daily pace",
  perDayLeft: "/day left",

  categories: "Categories",
  // Matches AccountsPanel.tsx's own "(archived)" marker shape -- one
  // convention for "this still shows because history stays true, but you
  // can't pick it again" across the app.
  archivedMarker: "(archived)",
  // The Categories card's last row: spend saved with no category, so the
  // rows add up to Spent.
  uncategorised: "Uncategorised",

  spendingByPerson: "Spending by person",
  byPersonEmpty: "No spending logged this month yet. Each person's share shows here once there is.",
  // The row for `membershipId: ""` -- spend the server could not attach to
  // any member, either a hand-entered transaction saved without a payer or
  // (once Bills ships) a bill with no "Paid by". Copy for it lives here, not
  // in Go (BudgetPersonView's own comment): budget.go sends an empty name,
  // BudgetByPerson.tsx supplies both strings below so a household seeing the
  // row on screen never has to guess it isn't a bug.
  unattributed: "Unattributed",
  unattributedExplanation:
    'Spending with nobody recorded as the payer — bills without a "Paid by", and transactions saved without one.',

  onPaceToSave: (amount: string) => `On pace to save ${amount}`,
  // The over-category sentence, derived from `overCount` (decision: the
  // server's own count is the single source of truth for "how many," so the
  // page never re-derives a second count by filtering the category list --
  // see BudgetPage.tsx's overCategorySentence comment). Deliberately no
  // second sentence about unspent budget moving anywhere -- the design's own
  // "Unspent budget rolls into the Bali trip goal at month end" is the
  // rollover feature spec decision 1 defers to Goals, whole. It does not
  // ship stubbed or dormant, so this copy must never grow that sentence back
  // in from a future copy-paste of the design.
  onlyCategoryOver: (categoryName: string) => `${categoryName} is the only category over.`,
  categoriesOver: (count: number) => `${count} categories are over.`,

  // Same shape as transactionCopy.ts's TRANSACTIONS_COPY.excludedNoRate, but
  // without a currency list -- budgetSchemas.ts's own comment on
  // `excludedNoRate` says why: this screen has no ledger rows to name the
  // currencies against, only the count.
  excludedNoRate: excludedNoRateFragment,

  // The Money check-in's words for a month nobody has budgeted.
  emptyHeadline: (month: string) => `No budget set for ${month} yet`,

  templateFamilyOfFour: "Family of four",
  // The design's own card reads "10 categories · SGD" -- spec decision 6
  // is explicit that the "· SGD" is seed-data storytelling, not a currency
  // rule, so this takes the household's real currency code as an argument
  // rather than hard-coding SGD.
  templateFamilyOfFourSubtitle: (currency: string) => `10 categories · ${currency}`,
  templateFiftyThirtyTwenty: "50 / 30 / 20",
  templateFiftyThirtyTwentySubtitle: "Needs · wants · savings",
  // One of the household's own templates, on one line like the built-in ones.
  savedBudgetSubtitle: (count: number, total: string) =>
    `${count === 1 ? "1 category" : `${count} categories`} · ${total}`,
  // The 50/30/20 preview before there is an income to split.
  fiftyThirtyTwentyPrompt: "Enter your expected income and we'll split it 50/30/20",

  loadError: "Couldn't load your budget.",
  // GET /budgets/{month} is money AND owner-gated exactly like GET /goals
  // (router.go's own comment on the whole `txn` group), so a limited member
  // holding money reaches this route (the sidebar link and the /money route
  // guard both check only the capability, never the role) and the request
  // answers 403. GoalsPage.tsx's identical guard already distinguishes this
  // from a genuine failure with its own ownerOnlyHeading/ownerOnlyBody; this
  // page had not been given the same branch until Bills' Task 18 walk found
  // the identical gap in BillsPage.tsx and swept for the class rather than
  // stopping at the one instance (docs/LEARNING.md pattern 1).
  ownerOnlyHeading: "Owner only",
  ownerOnlyBody: "Budget is visible to the household owner. Ask them if you'd like to see where things stand.",

  expectedIncome: "Expected income",
  cancel: "Cancel",
  // Said before the name is sent. The server's own refusal does not name it.
  categoryNameTaken: (name: string) => `"${name}" is already a category name in this household.`,
  // Why an amount was refused. Each says what is wrong rather than one "enter a
  // number" for every refusal, so a person who typed a real number is never
  // told to type a number.
  capNotANumber: (name: string) => `Enter a cap for "${name}" as a number, or leave it blank for no cap.`,
  capNegative: (name: string) => `A cap can't be negative. Check "${name}".`,
  incomeNotANumber: "Enter income as a number, or leave it blank.",
  incomeNegative: "Expected income can't be negative.",
  amountTooLarge: (max: string) => `The most a cap can be is ${max}.`,

  // A month that can be looked at and not changed. The server decides which;
  // this only says its rule in words.
  monthNotEditable: (month: string) =>
    `No budget can be set for ${month}. Budgets go from January 2000 up to two years ahead.`,

  // The page's own income bar. Budgeted there is the same figure, and the same
  // word, as the card below it.
  leftToBudget: "Left to budget",
  incomeTooLarge: (max: string) => `The most income can be is ${max}.`,
  overIncome: (amount: string) => `${amount} over your income`,
  // Under an amount field whose save failed with no reason from the server.
  amountSaveError: "Something went wrong. Please try again.",

  // The list of categories, where caps are typed and categories are managed.
  sheet: {
    category: "Category",
    cap: "Cap",
    spent: "Spent",
    left: "Left",
    // The same two figures as words, on a phone, where there are no headings.
    spentWord: "spent",
    leftWord: "left",
    over: (amount: string) => `${amount} over`,
    noFigure: "–",
    capFor: (name: string) => `Cap for ${name}`,
    // What an empty cap field says, so that it reads as something to do.
    setCap: "Set cap",
    // Offered as the cap, from what the last three months cost.
    usuallySpend: (amount: string) => `You usually spend about ${amount}.`,
    useIt: "Use it",
    newCategory: "+ New category",
    newCategoryName: "New category name",
    add: "Add",
    moreActionsFor: (name: string) => `More actions for ${name}`,
    rename: "Rename",
    archive: "Archive",
    restore: "Restore",
    restoreNamed: (name: string) => `Restore ${name}`,
    newNameFor: (name: string) => `New name for ${name}`,
    saveName: "Save name",
    saveError: "Something went wrong. Please try again.",
    archivedCategories: (count: number) => `Archived categories (${count})`,
    incomeCategories: (count: number) => `Income categories (${count})`,
  },

  // Giving the month's uncategorised spending a category.
  sortUncategorised: {
    open: "Sort these",
    title: (month: string) => `Uncategorised in ${month}`,
    howItSaves: "Pick a category and it is saved straight away.",
    // Names the expense, because every row has the same field.
    categoryFor: (description: string, date: string, amount: string) =>
      `Category for ${description}, ${date}, ${amount}`,
    loading: "Loading…",
    allSorted: "All sorted",
    loadMore: "Load more",
    loadError: "Couldn't load these expenses.",
    saving: "Saving…",
    saveError: "Something went wrong. Please try again.",
    noLongerThere: "This expense is no longer there. It may have been deleted on another device.",
    refreshList: "Refresh the list",
    refreshing: "Refreshing…",
    refreshError: "Couldn't refresh the list. Please try again.",
  },

  // The ways to start a month that has no caps yet.
  startMonth: {
    startWith: "Start with:",
    copy: (month: string) => `Copy ${month}`,
    nothingToCopy: (month: string) => `${month} has no caps left to copy.`,
    useUsualSpending: "Use my usual spending",
    noUsualSpendingLeft: "No categories left to fill in from your usual spending.",
    startError: "Something went wrong. Please try again.",
  },

  leaveUnsaved: {
    title: "Leave this page?",
    // `label` is the field's own name, "Cap for Groceries", put mid-sentence.
    isNotSaved: (label: string) => `Your ${label.charAt(0).toLowerCase()}${label.slice(1)} isn't saved.`,
    stay: "Stay",
    leave: "Leave without saving",
  },

  // The category field in the transaction and bill forms (CategoryPicker.tsx).
  categoryPicker: {
    listLabel: "Categories",
    newNameHint: "Type a new name to add a category.",
    choose: "Choose a category",
    loading: "Loading…",
    create: (name: string) => `+ Create "${name}"`,
    restore: (name: string) => `Restore "${name}"`,
    creating: "Creating…",
    restoring: "Restoring…",
    archivedName: (name: string) => `${name} (archived)`,
    // A category is chosen but its name is not known, usually because the
    // list could not be loaded. Never the "no category" text: that is untrue.
    keptUnnamed: "Current category kept",
    nameClash: (name: string, kind: "expense" | "income") =>
      `"${name}" is already an ${kind} category. Choose another name.`,
    notSaved: (text: string) => `"${text}" was not saved as a category. Open the list to pick it or create it.`,
    loadError: "Couldn't load your categories.",
    saveError: "Something went wrong. Please try again.",
  },

  // Saving the month as a template, when the name is taken. The "no" button
  // says what it does, rather than being a second Cancel in the same dialog.
  replace: "Replace",
  chooseAnotherName: "Choose another name",
  notNow: "Not now",
  savedAsNamedBudget: (name: string) => `Saved as '${name}'.`,

  // The Templates dialog, opened from the page header, and its button.
  templates: {
    title: "Templates",
    loading: "Loading…",
    tryAgain: "Try again",
    somethingWentWrong: "Something went wrong. Please try again.",

    // The household's own templates.
    yours: "Your templates",
    loadError: "Couldn't load your templates.",
    empty: "No templates of your own yet. Set up a month the way you like it, then save it as a template.",
    use: "Use",
    rename: "Rename",
    newName: (name: string) => `New name for '${name}'`,
    saveName: "Save name",
    remove: "Delete",
    // Says the delete is permanent, and that no month loses its caps: each
    // month keeps its own copy of whatever it was filled from.
    removeConfirm: (name: string) =>
      `Delete the template '${name}'? This can't be undone. Months that used it keep their caps.`,
    keepIt: "Keep it",
    removeIt: "Delete it",
    // Someone else in the household deleted it first. It names the template
    // because its row is gone by the time this shows.
    alreadyDeleted: (name: string) => `'${name}' was already deleted.`,

    // Saving the month on screen as a template.
    saveMonthAs: (monthName: string) => `Save ${monthName} as a template…`,
    nothingToSave: (monthName: string) => `${monthName} has no caps to save yet.`,
    name: "Template name",
    save: "Save template",
    replaceConfirm: (name: string) => `Replace '${name}'?`,

    // Editing one of them.
    edit: "Edit",
    editTitle: (name: string) => `Edit "${name}"`,
    // The Budget page's messages say a cap can be left blank. Here it cannot.
    capBlank: (name: string) => `Enter a cap for "${name}", or remove it.`,
    // `example` is an amount as it is written in the household's currency.
    capNotAnAmount: (name: string, example: string) =>
      `That is not an amount. Write the cap for "${name}" like ${example}, or remove it.`,
    removeCap: (name: string) => `Remove ${name}`,
    removeCapShort: "Remove",
    addCategory: "Add a category",
    // Beside "+ Create" in the list of categories.
    createdAtOnce: "Added to your household straight away, even if you cancel this edit.",
    leaveTitle: "Leave without saving?",
    changesNotSaved: (name: string) => `Your changes to "${name}" are not saved.`,
    keepEditing: "Keep editing",
    total: (amount: string) => `Total ${amount}`,
    needsACap: "A template needs at least one cap.",
    saved: (name: string) => `'${name}' is saved.`,
    savedOnly: (name: string) => `'${name}' is saved. Your months have not changed.`,

    // Offering its new caps to this month and later ones.
    addToMonths: {
      question: (count: number) => `Also add ${count === 1 ? "this cap" : "these caps"} to these months?`,
      whichMonths:
        "Only this month and later ones that already have caps are listed. Other changes to the template don't affect these months.",
      // A month that has some of the new caps already.
      monthWithSome: (month: string, names: string) => `${month}: ${names} only`,
      // `onlyCap` is the category's name when there is just one new cap.
      alreadyHas: (months: string, isOneMonth: boolean, onlyCap: string | null) => {
        const what = onlyCap === null ? "every one of these caps" : `a cap for ${onlyCap}`;
        return isOneMonth
          ? `${months} already has ${what}, so it stays as it is.`
          : `${months} already have ${what}, so they stay as they are.`;
      },
      no: "No, only the template",
      add: (count: number) => (count === 0 ? "Choose a month" : `Add to ${count} ${count === 1 ? "month" : "months"}`),
      added: (months: string) => `Added to ${months}.`,
      nothingToAdd: "No month needed a change. Each one already has the cap, or no longer has a budget.",
      loadError: "The template is saved, but your months couldn't be checked.",
      unconfirmed: "We couldn't confirm that the caps were added. Trying again is safe.",
      listChanged: "The list of months has changed. Check it and try again.",
    },

    // The preview shown before a template is used.
    back: "Back to templates",
    caps: "Caps",
    useFor: (month: string) => `Use for ${month}`,
    incomeChanges: (from: string, to: string) => `Expected income changes from ${from} to ${to}.`,
    incomeNotANumber: "Enter income as a number.",
    incomeZero: "Enter an income above 0.",
    incomeTooSmall: "This income is too small to split.",
    replacesCaps: (monthName: string, count: number) =>
      `This replaces ${monthName}'s ${count} ${count === 1 ? "cap" : "caps"}.`,
    toAdd: "Not in your categories",
    add: "Add",
    toRestore: "Archived categories",
    restore: "Restore",
    // Using a template with no caps would only empty the month, so Use is
    // disabled and one of these says why.
    addOrRestoreFirst: "Add or restore a category to use this template.",
    noUsableCaps: "This template has no caps you can use.",
  },

  // BudgetHistoryModal.tsx (Task 15) copy below.
  historyModalTitle: "Budget history",
  historyModalSubtitle: (months: number, currency: string) =>
    `Spent vs. budgeted, last ${months} months · ${currency}`,
  historyAvgSpend: "Avg monthly spend",
  historyAvgSaved: "Avg saved / month",
  historyAvgOver: "Avg over / month",
  // A month's result is worded, never signed: a bare "+" or "−" next to a
  // figure leaves the reader to work out which direction is good.
  historyOnBudget: "On budget",
  historyOver: (amount: string) => `${amount} over`,
  historyUnder: (amount: string) => `${amount} under`,
  historyMonthsUnderBudget: "Months under budget",
  // "N of D" -- D is closed *budgeted* months only (see
  // BudgetHistoryModal.tsx's own comment on why the current month and any
  // month with a zero-cap budget are excluded from both this and the two avg
  // cards). "0 of 0" is a real, renderable value for a brand-new household
  // with no closed months yet, not an error state.
  historyMonthsUnderBudgetValue: (under: number, of: number) => `${under} of ${of}`,
  historySoFar: "so far",
  // The design's own footnote (Household Dashboard.dc.html's Budget history
  // modal), naming the current month the same way BudgetPage.tsx's
  // `monthNameOnly` does -- month only, no year.
  historyFootnote: (monthName: string) => `* ${monthName} is still in progress. Click any month to open its full breakdown.`,
  // Shown instead of the summary cards and table when `months` is empty --
  // a brand-new household with no history yet, not a fetch failure (the page
  // already has its own `loadError` for that). Matches emptyBody's plain,
  // explanatory tone rather than a bare "Nothing here."
  historyEmpty: "No budget history yet. Once a month closes, it shows up here.",
  noValue: "—",

  // Task 15's own copy: BudgetRolloverCard.tsx, the manual half of "Roll
  // unspent into savings" (see onPaceToSave's own comment above on why the
  // design's automatic version does not ship). Every string here is worded
  // as a one-time, clicked action -- "unspent," "Move," "moved" -- never
  // the design's own present-tense "rolls into," so BudgetPage.test.tsx's
  // own guard has nothing to falsely trip on once this real copy is on
  // screen.
  rolloverOffer: (amount: string, monthName: string) => `${amount} unspent in ${monthName}`,
  moveIntoGoal: "Move it into a goal",
  chooseAGoal: "Choose a goal…",
  // Spec decision 11: budgets carry no currency column of their own and are
  // implicitly the household's primary currency, while a goal carries an
  // explicit one -- converting inside a rollover would store a rate nobody
  // can audit, so only a primary-currency goal can receive one. A goal in
  // another currency is still listed in the picker, disabled, with this
  // reason right on its own option -- never silently filtered away.
  rolloverIneligibleOption: (goalName: string, goalCurrency: string, primaryCurrency: string) =>
    `${goalName} (${goalCurrency} — only ${primaryCurrency} goals can receive a rollover)`,
  rolloverNoGoalsYet: "You don't have any savings goals yet.",
  rolloverNoPrimaryCurrencyGoal: (currency: string) =>
    `None of your goals are in ${currency}, the only currency a rollover can move money into.`,
  rolloverLoadError: "Couldn't load your goals.",
  // The destination sentence, once the month carries the stamp for good.
  // Past tense, naming one action already taken -- never "rolls into,"
  // which reads as automatic and recurring.
  rolledOverDone: (amount: string, goalName: string) => `${amount} moved into ${goalName}.`,
  // The same sentence without a name, for the edge case where the goal a
  // past rollover named can no longer be found in the live goals list this
  // render fetched (GET /goals, no include_archived -- BudgetRolloverCard.tsx's
  // own header comment on why that is the cheaper, still-honest answer
  // rather than a second archived-inclusive fetch just to resolve a name).
  rolledOverDoneUnknown: (amount: string) => `${amount} moved into a goal.`,
  // Owner ruling, 2026-08-01: `remainingMinor` (the figure the offer above
  // names) is Budgeted minus Spent, and Spent excludes any expense with no
  // available exchange rate -- the same `excludedNoRate` count this page's
  // own footer already names. On a month with exclusions, "unspent" can
  // therefore read higher than what the household truly had left, and a
  // rollover would earmark money that was, in fact, already spent. The
  // ruling is to say so at the moment of the decision, not to block the
  // move -- the button stays enabled; this is information, not a refusal.
  // Reuses excludedNoRateFragment for the fact itself (the same wording this
  // page's footer and transactionCopy.ts's TRANSACTIONS_COPY.excludedNoRate
  // already use for "N transactions couldn't be converted"), and adds only
  // the one clause specific to a rollover: what that fact means for this
  // figure.
  rolloverExcludedNoRateNote: (count: number) =>
    `${excludedNoRateFragment(count)} The unspent amount above may be higher than what was actually left.`,
} as const;
