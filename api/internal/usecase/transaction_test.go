package usecase_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// transactionFixture wires a service whose accounts span two households --
// "house-1", the one every test acts as, and "other-house", which lets a
// test plant an account that is real, just not the caller's, rather than
// leaning on an id nobody registered at all.
func transactionFixture(t *testing.T) (*usecase.TransactionService, *fakeTransactionRepo) {
	t.Helper()
	return newTransactionFixture(t, nil)
}

// transactionFixtureWithAccount is transactionFixture plus one extra account
// under "house-1", for a test that needs a currency the FX double cannot
// convert (e.g. USD) without inventing a second, differently-wired fixture.
func transactionFixtureWithAccount(t *testing.T, accountID, currency string) (*usecase.TransactionService, *fakeTransactionRepo) {
	t.Helper()
	return newTransactionFixture(t, map[string]fakeAccountRecord{
		accountID: {householdID: "house-1", currency: currency},
	})
}

func newTransactionFixture(t *testing.T, extraAccounts map[string]fakeAccountRecord) (*usecase.TransactionService, *fakeTransactionRepo) {
	t.Helper()
	return newTransactionFixtureWithFX(t, extraAccounts, newFXDouble())
}

// newTransactionFixtureWithFX is newTransactionFixture with the FX double
// chosen by the test, the same shape as bill_test.go's newBillServiceWithFX.
func newTransactionFixtureWithFX(t *testing.T, extraAccounts map[string]fakeAccountRecord, fx usecase.FXRateProvider) (*usecase.TransactionService, *fakeTransactionRepo) {
	t.Helper()
	return buildTransactionFixture(t, extraAccounts, fx, newUsageDouble())
}

// transactionFixtureWithArchivedCategories is transactionFixture with the
// named categories archived, for a test about records made before the
// archive.
func transactionFixtureWithArchivedCategories(t *testing.T, ids ...string) (*usecase.TransactionService, *fakeTransactionRepo) {
	t.Helper()
	return buildTransactionFixture(t, nil, newFXDouble(), newUsageDouble(), ids...)
}

// transactionFixtureWithUsage is transactionFixture plus a handle on the
// usage double, for a test that puts the household at a cap.
func transactionFixtureWithUsage(t *testing.T) (*usecase.TransactionService, *fakeTransactionRepo, *usageDouble) {
	t.Helper()
	usage := newUsageDouble()
	svc, repo := buildTransactionFixture(t, nil, newFXDouble(), usage)
	return svc, repo, usage
}

// buildTransactionFixture is the one place the fixtures above build the
// service.
func buildTransactionFixture(t *testing.T, extraAccounts map[string]fakeAccountRecord, fx usecase.FXRateProvider, usage usecase.HouseholdUsage, archivedCategories ...string) (*usecase.TransactionService, *fakeTransactionRepo) {
	t.Helper()
	repo := &fakeTransactionRepo{}
	categories := &fakeCategoryLookup{kinds: map[string]domain.CategoryKind{
		"cat-groceries": domain.CategoryExpense,
		"cat-dining":    domain.CategoryExpense,
		"cat-income":    domain.CategoryIncome,
	}}
	categories.archive(archivedCategories...)
	households := newHouseholdDouble()
	households.put(domain.Household{ID: "house-1", PrimaryCurrency: "SGD"})

	accounts := map[string]fakeAccountRecord{
		"dbs":           {householdID: "house-1", currency: "SGD"},
		"ocbc":          {householdID: "house-1", currency: "SGD"},
		"bca":           {householdID: "house-1", currency: "IDR"},
		"someone-elses": {householdID: "other-house", currency: "SGD"},
	}
	for id, record := range extraAccounts {
		accounts[id] = record
	}

	svc := usecase.NewTransactionService(usecase.TransactionDeps{
		Transactions: repo,
		Categories:   categories,
		Accounts: &fakeAccountLookup{
			accounts: accounts,
			memberships: map[string]string{
				"m-1":             "house-1",
				"someone-elses-m": "other-house",
			},
		},
		Households: households,
		FX:         fx,
		Usage:      usage,
	})
	return svc, repo
}

// transactionToday is the household's calendar day every test here writes
// on, unless it says otherwise. The fixtures are dated two days before it.
var transactionToday = time.Date(2026, 7, 20, 0, 0, 0, 0, time.UTC)

func expenseInput() usecase.NewTransaction {
	return usecase.NewTransaction{
		HouseholdID:   "house-1",
		Kind:          "expense",
		OccurredOn:    time.Date(2026, 7, 18, 0, 0, 0, 0, time.UTC),
		Description:   "Cold Storage",
		CategoryID:    "cat-groceries",
		FromAccountID: "dbs",
		AmountMinor:   5230,
	}
}

// TestTransactionKeepsItsArchivedCategoryWhenEdited: archiving a category must
// not lock the transactions that already use it. Choosing an archived
// category, or keeping it under a kind it does not fit, is still refused.
func TestTransactionKeepsItsArchivedCategoryWhenEdited(t *testing.T) {
	ctx := context.Background()
	// The record is written straight to the repository: it was made while
	// its category was live, and the fixture's category is already archived.
	setup := func(t *testing.T, kind domain.TransactionKind) (*usecase.TransactionService, string) {
		svc, repo := transactionFixtureWithArchivedCategories(t, "cat-groceries", "cat-dining", "cat-income")
		category := "cat-groceries"
		if kind == domain.TransactionIncome {
			category = "cat-income"
		}
		seeded := domain.Transaction{
			HouseholdID: "house-1", Kind: kind, Description: "Cold Storage",
			OccurredOn: time.Date(2026, 7, 18, 0, 0, 0, 0, time.UTC),
			CategoryID: category, Amount: domain.Money{Amount: 5230, Currency: "SGD"},
		}
		if kind == domain.TransactionIncome {
			seeded.ToAccountID = "dbs"
		} else {
			seeded.FromAccountID = "dbs"
		}
		created, err := repo.Create(ctx, seeded)
		if err != nil {
			t.Fatalf("seed: %v", err)
		}
		return svc, created.ID
	}

	t.Run("changing only the amount succeeds and keeps the category", func(t *testing.T) {
		svc, id := setup(t, domain.TransactionExpense)
		amount := int64(6000)
		updated, err := svc.Update(ctx, "house-1", id, usecase.TransactionUpdate{AmountMinor: &amount}, transactionToday)
		if err != nil {
			t.Fatalf("update: %v", err)
		}
		if updated.Amount.Amount != 6000 || updated.CategoryID != "cat-groceries" {
			t.Fatalf("got amount %d category %q, want 6000 and cat-groceries", updated.Amount.Amount, updated.CategoryID)
		}
	})

	t.Run("resending the same category id succeeds", func(t *testing.T) {
		svc, id := setup(t, domain.TransactionExpense)
		same, desc := "cat-groceries", "Fairprice"
		updated, err := svc.Update(ctx, "house-1", id, usecase.TransactionUpdate{CategoryID: &same, Description: &desc}, transactionToday)
		if err != nil {
			t.Fatalf("update: %v", err)
		}
		if updated.CategoryID != "cat-groceries" || updated.Description != "Fairprice" {
			t.Fatalf("got category %q description %q", updated.CategoryID, updated.Description)
		}
	})

	t.Run("moving to a different archived category is refused", func(t *testing.T) {
		svc, id := setup(t, domain.TransactionExpense)
		other := "cat-dining"
		_, err := svc.Update(ctx, "house-1", id, usecase.TransactionUpdate{CategoryID: &other}, transactionToday)
		if !errors.Is(err, domain.ErrCategoryKindMismatch) {
			t.Fatalf("err = %v, want domain.ErrCategoryKindMismatch", err)
		}
	})

	t.Run("keeping the category while changing expense to income is refused", func(t *testing.T) {
		svc, id := setup(t, domain.TransactionExpense)
		kind, to, noFrom := "income", "dbs", ""
		_, err := svc.Update(ctx, "house-1", id, usecase.TransactionUpdate{Kind: &kind, ToAccountID: &to, FromAccountID: &noFrom}, transactionToday)
		if !errors.Is(err, domain.ErrCategoryKindMismatch) {
			t.Fatalf("err = %v, want domain.ErrCategoryKindMismatch", err)
		}
	})

	t.Run("keeping the category while changing to a transfer is refused", func(t *testing.T) {
		svc, id := setup(t, domain.TransactionExpense)
		kind, to := "transfer", "ocbc"
		_, err := svc.Update(ctx, "house-1", id, usecase.TransactionUpdate{Kind: &kind, ToAccountID: &to}, transactionToday)
		if !errors.Is(err, domain.ErrCategoryKindMismatch) {
			t.Fatalf("err = %v, want domain.ErrCategoryKindMismatch", err)
		}
	})
}

// The service derives the currency from the account. A request cannot name
// one -- NewTransaction has no currency field at all, which stops a handler
// accepting a value it never persists. The income case here is the one that
// actually proves it: it has no FromAccountID, so it is the only shape
// exercising the toCurrency branch. Drop that branch and every expense test
// here would still pass while income silently recorded an empty currency.
func TestCreateTakesTheAccountsCurrency(t *testing.T) {
	svc, _ := transactionFixture(t)

	created, err := svc.Create(context.Background(), expenseInput(), transactionToday)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if created.Amount.Currency != "SGD" {
		t.Fatalf("currency = %q, want the account's SGD", created.Amount.Currency)
	}

	idrExpense := expenseInput()
	idrExpense.FromAccountID = "bca"
	created, err = svc.Create(context.Background(), idrExpense, transactionToday)
	if err != nil {
		t.Fatalf("create on an IDR account: %v", err)
	}
	if created.Amount.Currency != "IDR" {
		t.Fatalf("currency = %q, want the account's IDR", created.Amount.Currency)
	}

	income := usecase.NewTransaction{
		HouseholdID: "house-1", Kind: "income",
		OccurredOn:  time.Date(2026, 7, 18, 0, 0, 0, 0, time.UTC),
		Description: "Interest", ToAccountID: "bca",
		CategoryID: "cat-income", AmountMinor: 15000,
	}
	created, err = svc.Create(context.Background(), income, transactionToday)
	if err != nil {
		t.Fatalf("create income on an IDR account: %v", err)
	}
	if created.Amount.Currency != "IDR" {
		t.Fatalf("income currency = %q, want the destination account's IDR", created.Amount.Currency)
	}
}

func TestCreateRefusesTheWrongAccountsForItsKind(t *testing.T) {
	svc, _ := transactionFixture(t)
	ctx := context.Background()

	cases := map[string]func(usecase.NewTransaction) usecase.NewTransaction{
		"an expense with a destination": func(in usecase.NewTransaction) usecase.NewTransaction {
			in.ToAccountID = "ocbc"
			return in
		},
		"an expense with no source": func(in usecase.NewTransaction) usecase.NewTransaction {
			in.FromAccountID = ""
			return in
		},
		"a transfer with one leg": func(in usecase.NewTransaction) usecase.NewTransaction {
			in.Kind, in.CategoryID = "transfer", ""
			return in
		},
		"a transfer to and from the same account": func(in usecase.NewTransaction) usecase.NewTransaction {
			in.Kind, in.CategoryID = "transfer", ""
			in.ToAccountID = in.FromAccountID
			return in
		},
		// This account genuinely exists -- fakeAccountLookup knows its
		// currency -- just under "other-house", not "house-1". If the lookup
		// ever stopped scoping by household, this is the case that would start
		// passing where it should not; an unregistered id could not tell the
		// difference.
		"an account in another household": func(in usecase.NewTransaction) usecase.NewTransaction {
			in.FromAccountID = "someone-elses"
			return in
		},
		"paid by a membership in another household": func(in usecase.NewTransaction) usecase.NewTransaction {
			in.PaidByMembershipID = "someone-elses-m"
			return in
		},
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := svc.Create(ctx, mutate(expenseInput()), transactionToday)
			if !errors.Is(err, domain.ErrTransactionAccountsInvalid) {
				t.Fatalf("create = %v, want ErrTransactionAccountsInvalid", err)
			}
		})
	}
}

// Required across currencies, so what arrived is recorded rather than
// guessed at a rate we don't have. Permitted within one currency, so a
// transfer fee is recordable. Refused on anything that is not a transfer,
// where it would have nothing to mean.
func TestTheReceivedAmountFollowsTheCurrencies(t *testing.T) {
	svc, _ := transactionFixture(t)
	ctx := context.Background()

	crossCurrency := usecase.NewTransaction{
		HouseholdID: "house-1", Kind: "transfer",
		OccurredOn:  time.Date(2026, 6, 29, 0, 0, 0, 0, time.UTC),
		Description: "To BCA", FromAccountID: "dbs", ToAccountID: "bca",
		AmountMinor: 50000,
	}
	if _, err := svc.Create(ctx, crossCurrency, transactionToday); !errors.Is(err, domain.ErrReceivedAmountRequired) {
		t.Fatalf("cross-currency transfer with no received amount = %v, want ErrReceivedAmountRequired", err)
	}

	received := int64(620000000)
	crossCurrency.ReceivedAmountMinor = &received
	created, err := svc.Create(ctx, crossCurrency, transactionToday)
	if err != nil {
		t.Fatalf("cross-currency transfer: %v", err)
	}
	if created.ReceivedAmount == nil || created.ReceivedAmount.Currency != "IDR" {
		t.Fatalf("received amount = %v, want 620000000 IDR", created.ReceivedAmount)
	}

	// Same currency, with a fee. Accepted.
	fee := int64(49800)
	sameCurrency := crossCurrency
	sameCurrency.ToAccountID = "ocbc"
	sameCurrency.ReceivedAmountMinor = &fee
	if _, err := svc.Create(ctx, sameCurrency, transactionToday); err != nil {
		t.Fatalf("same-currency transfer with a fee: %v", err)
	}

	// An expense cannot carry one.
	expense := expenseInput()
	expense.ReceivedAmountMinor = &fee
	if _, err := svc.Create(ctx, expense, transactionToday); !errors.Is(err, domain.ErrReceivedAmountNotAllowed) {
		t.Fatalf("expense with a received amount = %v, want ErrReceivedAmountNotAllowed", err)
	}
}

// ClearReceivedAmount is the only path that removes a received amount: a
// nil ReceivedAmountMinor alone leaves the figure untouched, since nil
// already means "leave this alone". No other test here reaches the
// clearing branch, so this is the one that would notice if it stopped.
func TestUpdateClearsTheReceivedAmount(t *testing.T) {
	svc, _ := transactionFixture(t)
	ctx := context.Background()

	received := int64(620000000)
	created, err := svc.Create(ctx, usecase.NewTransaction{
		HouseholdID: "house-1", Kind: "transfer",
		OccurredOn:  time.Date(2026, 6, 29, 0, 0, 0, 0, time.UTC),
		Description: "To BCA", FromAccountID: "dbs", ToAccountID: "bca",
		AmountMinor: 50000, ReceivedAmountMinor: &received,
	}, transactionToday)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if created.ReceivedAmount == nil {
		t.Fatal("create did not record the received amount")
	}

	// The transfer no longer crosses currencies once it lands in ocbc, so
	// nothing requires a received amount any more -- clearing it is exactly
	// what a caller making this edit would want.
	toAccount := "ocbc"
	updated, err := svc.Update(ctx, "house-1", created.ID, usecase.TransactionUpdate{
		ToAccountID:         &toAccount,
		ClearReceivedAmount: true,
	}, transactionToday)
	if err != nil {
		t.Fatalf("update: %v", err)
	}
	if updated.ReceivedAmount != nil {
		t.Fatalf("received amount = %v, want nil after clearing", updated.ReceivedAmount)
	}
}

func TestCreateRefusesACategoryOfTheWrongKind(t *testing.T) {
	svc, _ := transactionFixture(t)

	income := usecase.NewTransaction{
		HouseholdID: "house-1", Kind: "income",
		OccurredOn:  time.Date(2026, 7, 16, 0, 0, 0, 0, time.UTC),
		Description: "Bonus", ToAccountID: "dbs",
		CategoryID: "cat-groceries", AmountMinor: 120000,
	}
	if _, err := svc.Create(context.Background(), income, transactionToday); !errors.Is(err, domain.ErrCategoryKindMismatch) {
		t.Fatalf("income categorised as Groceries = %v, want ErrCategoryKindMismatch", err)
	}

	transfer := usecase.NewTransaction{
		HouseholdID: "house-1", Kind: "transfer",
		OccurredOn:  time.Date(2026, 7, 16, 0, 0, 0, 0, time.UTC),
		Description: "To savings", FromAccountID: "dbs", ToAccountID: "ocbc",
		CategoryID: "cat-groceries", AmountMinor: 50000,
	}
	if _, err := svc.Create(context.Background(), transfer, transactionToday); !errors.Is(err, domain.ErrCategoryKindMismatch) {
		t.Fatalf("transfer with a category = %v, want ErrCategoryKindMismatch", err)
	}
}

func TestCreateRefusesAnEmptyDescriptionAndANonPositiveAmount(t *testing.T) {
	svc, _ := transactionFixture(t)
	ctx := context.Background()

	blank := expenseInput()
	blank.Description = "   "
	if _, err := svc.Create(ctx, blank, transactionToday); !errors.Is(err, domain.ErrTransactionDescriptionRequired) {
		t.Fatalf("blank description = %v, want ErrTransactionDescriptionRequired", err)
	}

	for _, amount := range []int64{0, -100} {
		bad := expenseInput()
		bad.AmountMinor = amount
		if _, err := svc.Create(ctx, bad, transactionToday); !errors.Is(err, domain.ErrTransactionAmountNotPositive) {
			t.Fatalf("amount %d = %v, want ErrTransactionAmountNotPositive", amount, err)
		}
	}
}

// Update validates the merged result, not the incoming fields alone --
// switching kind to transfer and leaving category alone are each legal
// alone, illegal together. The patch touches only Kind/ToAccountID;
// FromAccountID/CategoryID come from the stored expense unchanged.
// Validating the patch alone would fail for an unrelated reason (one leg,
// no category), so this pins the specific sentinel the merge must produce.
func TestUpdateValidatesTheMergedResult(t *testing.T) {
	svc, _ := transactionFixture(t)
	ctx := context.Background()

	created, err := svc.Create(ctx, expenseInput(), transactionToday)
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	kind := "transfer"
	toAccount := "ocbc"
	_, err = svc.Update(ctx, "house-1", created.ID, usecase.TransactionUpdate{
		Kind:        &kind,
		ToAccountID: &toAccount,
	}, transactionToday)
	if !errors.Is(err, domain.ErrCategoryKindMismatch) {
		t.Fatalf("switching an expense to a transfer kept its category = %v, want ErrCategoryKindMismatch", err)
	}
}

// Update merges a patch onto its own copy of the stored transaction and
// validates that copy -- a rejected patch must leave the stored row
// untouched. ReceivedAmount is a pointer, so a naive merge could still
// write through to the repository's value despite the failed validation.
// This patch fails for an unrelated reason (the category), but only after
// validateReceivedAmount re-stamps the currency for the new destination --
// exactly the write that must land on the copy, not on the row Get
// returned.
func TestARejectedUpdateDoesNotMutateTheStoredReceivedAmount(t *testing.T) {
	svc, _ := transactionFixture(t)
	ctx := context.Background()

	received := int64(620000000)
	created, err := svc.Create(ctx, usecase.NewTransaction{
		HouseholdID: "house-1", Kind: "transfer",
		OccurredOn:  time.Date(2026, 6, 29, 0, 0, 0, 0, time.UTC),
		Description: "To BCA", FromAccountID: "dbs", ToAccountID: "bca",
		AmountMinor: 50000, ReceivedAmountMinor: &received,
	}, transactionToday)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if created.ReceivedAmount == nil || created.ReceivedAmount.Currency != "IDR" {
		t.Fatalf("received amount = %v, want 620000000 IDR", created.ReceivedAmount)
	}

	toAccount := "ocbc" // SGD, unlike bca's IDR -- gives validateReceivedAmount a currency to overwrite
	category := "cat-groceries"
	_, err = svc.Update(ctx, "house-1", created.ID, usecase.TransactionUpdate{
		ToAccountID: &toAccount,
		CategoryID:  &category,
	}, transactionToday)
	if !errors.Is(err, domain.ErrCategoryKindMismatch) {
		t.Fatalf("update = %v, want ErrCategoryKindMismatch (so nothing should have been persisted)", err)
	}

	stored, err := svc.Get(ctx, "house-1", created.ID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if stored.Transaction.ReceivedAmount == nil || stored.Transaction.ReceivedAmount.Currency != "IDR" {
		t.Fatalf("stored received amount = %v, want untouched 620000000 IDR", stored.Transaction.ReceivedAmount)
	}
}

// Idempotency: the same key twice hands back the first row and writes
// nothing; the same key for a different transaction is refused; no key
// means two rows, exactly as before the key existed.

func TestCreateOrReplayReturnsTheStoredRowForARepeatedKey(t *testing.T) {
	svc, repo := transactionFixture(t)
	in := expenseInput()
	in.IdempotencyKey = "import-2026-09-08-row-7"

	first, replayed, err := svc.CreateOrReplay(context.Background(), in, transactionToday)
	if err != nil || replayed {
		t.Fatalf("first create: err=%v replayed=%v", err, replayed)
	}
	second, replayed, err := svc.CreateOrReplay(context.Background(), in, transactionToday)
	if err != nil {
		t.Fatalf("second create with the same key: %v", err)
	}
	if !replayed {
		t.Fatalf("the second call must report a replay")
	}
	if second.ID != first.ID {
		t.Fatalf("replay returned %q, want the stored row %q", second.ID, first.ID)
	}
	if len(repo.transactions) != 1 {
		t.Fatalf("stored %d rows, want exactly one", len(repo.transactions))
	}
}

func TestCreateOrReplayRefusesAKeyReusedForADifferentTransaction(t *testing.T) {
	svc, repo := transactionFixture(t)
	in := expenseInput()
	in.IdempotencyKey = "k1"
	if _, _, err := svc.CreateOrReplay(context.Background(), in, transactionToday); err != nil {
		t.Fatal(err)
	}

	changed := in
	changed.AmountMinor = in.AmountMinor + 1
	_, _, err := svc.CreateOrReplay(context.Background(), changed, transactionToday)
	if !errors.Is(err, domain.ErrIdempotencyKeyReused) {
		t.Fatalf("err = %v, want ErrIdempotencyKeyReused", err)
	}
	if len(repo.transactions) != 1 {
		t.Fatalf("a refused reuse must write nothing; stored %d", len(repo.transactions))
	}
}

func TestCreateOrReplayWithoutAKeyWritesEveryTime(t *testing.T) {
	svc, repo := transactionFixture(t)
	for i := 0; i < 2; i++ {
		if _, replayed, err := svc.CreateOrReplay(context.Background(), expenseInput(), transactionToday); err != nil || replayed {
			t.Fatalf("call %d: err=%v replayed=%v", i, err, replayed)
		}
	}
	if len(repo.transactions) != 2 {
		t.Fatalf("stored %d rows, want two: no key means no dedupe", len(repo.transactions))
	}
}

func TestCreateOrReplayRefusesAMalformedKey(t *testing.T) {
	svc, repo := transactionFixture(t)
	for _, key := range []string{"has space", "tab\tkey", strings.Repeat("x", 129), "ünïcode"} {
		in := expenseInput()
		in.IdempotencyKey = key
		if _, _, err := svc.CreateOrReplay(context.Background(), in, transactionToday); !errors.Is(err, domain.ErrIdempotencyKeyInvalid) {
			t.Errorf("key %q: err = %v, want ErrIdempotencyKeyInvalid", key, err)
		}
	}
	if len(repo.transactions) != 0 {
		t.Fatalf("a refused key must write nothing")
	}
}

func TestIdempotencyKeysAreScopedToTheHousehold(t *testing.T) {
	_, repo := transactionFixture(t)
	a := domain.Transaction{HouseholdID: "house-1", IdempotencyKey: "shared"}
	b := domain.Transaction{HouseholdID: "house-2", IdempotencyKey: "shared"}
	if _, err := repo.Create(context.Background(), a); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.Create(context.Background(), b); err != nil {
		t.Fatalf("another household's identical key must not collide: %v", err)
	}
}

// A transaction is a recorded fact, so it may not be dated after the
// household's today: a 2099 expense would lower today's balance, because a
// balance sums every row with no upper bound on the date. Today itself is
// allowed. Every kind is checked, and a refused create writes nothing.
func TestCreateRefusesATransactionDatedAfterTheHouseholdsToday(t *testing.T) {
	tomorrow := transactionToday.AddDate(0, 0, 1)

	inputs := map[string]usecase.NewTransaction{
		"an expense": expenseInput(),
		"an income": {
			HouseholdID: "house-1", Kind: "income", Description: "Salary",
			ToAccountID: "dbs", CategoryID: "cat-income", AmountMinor: 500000,
		},
		"a transfer": {
			HouseholdID: "house-1", Kind: "transfer", Description: "To savings",
			FromAccountID: "dbs", ToAccountID: "ocbc", AmountMinor: 10000,
		},
	}
	for name, in := range inputs {
		t.Run(name, func(t *testing.T) {
			svc, repo := transactionFixture(t)
			ctx := context.Background()

			in.OccurredOn = tomorrow
			if _, err := svc.Create(ctx, in, transactionToday); !errors.Is(err, domain.ErrDateInFuture) {
				t.Fatalf("dated tomorrow: err = %v, want ErrDateInFuture", err)
			}
			if len(repo.transactions) != 0 {
				t.Fatalf("%d row(s) written by a refused create", len(repo.transactions))
			}

			in.OccurredOn = transactionToday
			if _, err := svc.Create(ctx, in, transactionToday); err != nil {
				t.Fatalf("dated today: %v", err)
			}
		})
	}
}

// The keyed create is the path hearthctl's import and the Telegram bot use.
// It is the same rule: a key does not get a future date past it.
func TestCreateOrReplayRefusesAFutureDateBeforeAnythingIsWritten(t *testing.T) {
	svc, repo := transactionFixture(t)

	in := expenseInput()
	in.IdempotencyKey = "import-row-17"
	in.OccurredOn = transactionToday.AddDate(0, 0, 1)

	_, replayed, err := svc.CreateOrReplay(context.Background(), in, transactionToday)
	if !errors.Is(err, domain.ErrDateInFuture) {
		t.Fatalf("err = %v, want ErrDateInFuture", err)
	}
	if replayed {
		t.Fatal("a refused create was reported as a replay")
	}
	if len(repo.transactions) != 0 {
		t.Fatalf("%d row(s) written by a refused create", len(repo.transactions))
	}
}

// An edit that moves a transaction to a later day than today is refused, and
// the stored row keeps the date it had.
func TestUpdateRefusesMovingATransactionIntoTheFuture(t *testing.T) {
	svc, repo := transactionFixture(t)
	ctx := context.Background()

	created, err := svc.Create(ctx, expenseInput(), transactionToday)
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	tomorrow := transactionToday.AddDate(0, 0, 1)
	_, err = svc.Update(ctx, "house-1", created.ID, usecase.TransactionUpdate{OccurredOn: &tomorrow}, transactionToday)
	if !errors.Is(err, domain.ErrDateInFuture) {
		t.Fatalf("moved to tomorrow: err = %v, want ErrDateInFuture", err)
	}
	if got := repo.transactions[0].OccurredOn; !got.Equal(expenseInput().OccurredOn) {
		t.Fatalf("stored date = %v after a refused edit, want it unchanged", got)
	}

	today := transactionToday
	if _, err := svc.Update(ctx, "house-1", created.ID, usecase.TransactionUpdate{OccurredOn: &today}, transactionToday); err != nil {
		t.Fatalf("moved to today: %v", err)
	}
}

// A row already stored with a date after today stays as it is, and can still
// be edited: the date is checked only when the edit changes it. Such a row
// exists without anyone having typed a future date after this rule: it was
// saved before the rule, or the household's zone was moved west afterwards.
//
// The edit form sends every field back, the unchanged date included, so
// "the patch carries a date" must not be read as "the date changed".
func TestUpdateChecksTheDateOnlyWhenTheEditChangesIt(t *testing.T) {
	svc, repo := transactionFixture(t)
	ctx := context.Background()

	// Written on a day when this date was not in the future.
	stored := expenseInput()
	stored.OccurredOn = time.Date(2026, 8, 30, 0, 0, 0, 0, time.UTC)
	created, err := svc.Create(ctx, stored, stored.OccurredOn)
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	description := "Cold Storage, Great World"
	if _, err := svc.Update(ctx, "house-1", created.ID,
		usecase.TransactionUpdate{Description: &description}, transactionToday); err != nil {
		t.Fatalf("an edit that does not name the date: %v", err)
	}

	sameDate := stored.OccurredOn
	amount := int64(6100)
	if _, err := svc.Update(ctx, "house-1", created.ID,
		usecase.TransactionUpdate{OccurredOn: &sameDate, AmountMinor: &amount}, transactionToday); err != nil {
		t.Fatalf("an edit that sends the same date back: %v", err)
	}
	if got := repo.transactions[0]; got.Description != description || got.Amount.Amount != amount {
		t.Fatalf("stored = %q %d, want both edits saved", got.Description, got.Amount.Amount)
	}

	otherFutureDate := stored.OccurredOn.AddDate(0, 0, 1)
	_, err = svc.Update(ctx, "house-1", created.ID,
		usecase.TransactionUpdate{OccurredOn: &otherFutureDate}, transactionToday)
	if !errors.Is(err, domain.ErrDateInFuture) {
		t.Fatalf("an edit to a different future date: err = %v, want ErrDateInFuture", err)
	}
}

func TestCreateRefusesAtTheTotalTransactionCap(t *testing.T) {
	svc, repo, usage := transactionFixtureWithUsage(t)
	usage.set(domain.LimitTransactions, domain.MaxTransactions)

	_, err := svc.Create(context.Background(), expenseInput(), transactionToday)
	var limit *domain.LimitReachedError
	if !errors.As(err, &limit) || limit.Kind != domain.LimitTransactions || limit.Limit != domain.MaxTransactions {
		t.Fatalf("err = %v, want the total transaction cap", err)
	}
	if len(repo.transactions) != 0 {
		t.Fatalf("%d row(s) written past the cap", len(repo.transactions))
	}
}

// One below the cap is the control: without it, a service that refused
// everything would pass the test above.
func TestCreateAllowsTheLastRowBelowTheCap(t *testing.T) {
	svc, _, usage := transactionFixtureWithUsage(t)
	usage.set(domain.LimitTransactions, domain.MaxTransactions-1)
	if _, err := svc.Create(context.Background(), expenseInput(), transactionToday); err != nil {
		t.Fatalf("create one below the cap: %v", err)
	}
}

func TestCreateRefusesAFullMonthAndNamesIt(t *testing.T) {
	svc, _, usage := transactionFixtureWithUsage(t)
	july := time.Date(2026, 7, 1, 0, 0, 0, 0, time.UTC)
	usage.setMonth(july, domain.MaxTransactionsPerMonth)

	_, err := svc.Create(context.Background(), expenseInput(), transactionToday) // dated 18 July
	var limit *domain.LimitReachedError
	if !errors.As(err, &limit) || limit.Kind != domain.LimitTransactionsInMonth || !limit.Month.Equal(july) {
		t.Fatalf("err = %v, want July's monthly cap", err)
	}

	// June is not full: the same transaction dated in June is accepted.
	june := expenseInput()
	june.OccurredOn = time.Date(2026, 6, 30, 0, 0, 0, 0, time.UTC)
	if _, err := svc.Create(context.Background(), june, transactionToday); err != nil {
		t.Fatalf("create in June: %v", err)
	}
}

// The bot and hearthctl resend a keyed transaction when a reply is lost. If
// the first attempt landed and took the last place, the resend must be
// told "already saved", not "limit reached".
func TestAKeyedRetryAtTheCapReplaysTheStoredRow(t *testing.T) {
	svc, _, usage := transactionFixtureWithUsage(t)
	in := expenseInput()
	in.IdempotencyKey = "retry-at-cap"
	first, err := svc.Create(context.Background(), in, transactionToday)
	if err != nil {
		t.Fatalf("first create: %v", err)
	}
	usage.set(domain.LimitTransactions, domain.MaxTransactions)

	again, replayed, err := svc.CreateOrReplay(context.Background(), in, transactionToday)
	if err != nil || !replayed || again.ID != first.ID {
		t.Fatalf("retry at cap: row %q replayed=%v err=%v, want the stored row %q replayed", again.ID, replayed, err, first.ID)
	}

	// A new key at the cap is still refused.
	in.IdempotencyKey = "a-new-key"
	if _, _, err := svc.CreateOrReplay(context.Background(), in, transactionToday); !errors.Is(err, domain.ErrLimitReached) {
		t.Fatalf("new key at cap: err = %v, want ErrLimitReached", err)
	}
}

// Editing a row in a full month must keep working; only moving a row into
// a full month is refused.
func TestUpdateChecksTheMonthOnlyWhenTheRowMovesMonth(t *testing.T) {
	svc, _, usage := transactionFixtureWithUsage(t)
	created, err := svc.Create(context.Background(), expenseInput(), transactionToday) // July
	if err != nil {
		t.Fatal(err)
	}
	july := time.Date(2026, 7, 1, 0, 0, 0, 0, time.UTC)
	june := time.Date(2026, 6, 1, 0, 0, 0, 0, time.UTC)
	usage.setMonth(july, domain.MaxTransactionsPerMonth)
	usage.setMonth(june, domain.MaxTransactionsPerMonth)

	desc := "Cold Storage, corrected"
	if _, err := svc.Update(context.Background(), "house-1", created.ID,
		usecase.TransactionUpdate{Description: &desc}, transactionToday); err != nil {
		t.Fatalf("editing the description in a full month: %v", err)
	}
	sameMonth := time.Date(2026, 7, 2, 0, 0, 0, 0, time.UTC)
	if _, err := svc.Update(context.Background(), "house-1", created.ID,
		usecase.TransactionUpdate{OccurredOn: &sameMonth}, transactionToday); err != nil {
		t.Fatalf("moving within the same full month: %v", err)
	}
	intoJune := time.Date(2026, 6, 15, 0, 0, 0, 0, time.UTC)
	_, err = svc.Update(context.Background(), "house-1", created.ID,
		usecase.TransactionUpdate{OccurredOn: &intoJune}, transactionToday)
	if !errors.Is(err, domain.ErrLimitReached) {
		t.Fatalf("moving into full June: err = %v, want ErrLimitReached", err)
	}
}

func TestADescriptionOverTheLimitIsRefusedOnCreateAndUpdate(t *testing.T) {
	svc, _ := transactionFixture(t)
	long := expenseInput()
	long.Description = strings.Repeat("a", domain.MaxTransactionDescriptionLen+1)
	if _, err := svc.Create(context.Background(), long, transactionToday); !errors.Is(err, domain.ErrTextTooLong) {
		t.Fatalf("create: err = %v, want ErrTextTooLong", err)
	}
	created, err := svc.Create(context.Background(), expenseInput(), transactionToday)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Update(context.Background(), "house-1", created.ID,
		usecase.TransactionUpdate{Description: &long.Description}, transactionToday); !errors.Is(err, domain.ErrTextTooLong) {
		t.Fatalf("update: err = %v, want ErrTextTooLong", err)
	}
	atLimit := expenseInput()
	atLimit.Description = strings.Repeat("中", domain.MaxTransactionDescriptionLen)
	if _, err := svc.Create(context.Background(), atLimit, transactionToday); err != nil {
		t.Fatalf("200 CJK characters refused: %v", err)
	}
}

// A count error must stop the write: an unreachable count is not room.
func TestACountErrorStopsTheWrite(t *testing.T) {
	svc, repo := buildTransactionFixture(t, nil, newFXDouble(), failingUsage{})
	if _, err := svc.Create(context.Background(), expenseInput(), transactionToday); err == nil {
		t.Fatal("create succeeded although the count failed")
	}
	if len(repo.transactions) != 0 {
		t.Fatal("a row was written although the count failed")
	}
}
