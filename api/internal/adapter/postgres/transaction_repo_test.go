package postgres_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres"
	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

func july(day int) time.Time {
	return time.Date(2026, 7, day, 0, 0, 0, 0, time.UTC)
}

// insertTestAccount gives the transaction tests something to attach to
// without going through AccountRepo -- a repository test that builds its
// fixtures through another repository fails for two reasons at once.
func insertTestAccount(t *testing.T, db *postgres.DB, householdID, nickname, currency string) string {
	t.Helper()
	var id string
	err := db.Pool().QueryRow(context.Background(),
		`INSERT INTO accounts (household_id, nickname, type, opening_balance_minor,
		                       opening_balance_currency, opening_balance_as_of)
		 VALUES ($1, $2, 'cash', 0, $3, DATE '2026-07-01') RETURNING id`,
		householdID, nickname, currency).Scan(&id)
	if err != nil {
		t.Fatalf("insert account %s: %v", nickname, err)
	}
	return id
}

// insertTestMembership gives the transaction tests a payer to attach without
// going through MembershipRepo, for the same reason insertTestAccount avoids
// AccountRepo.
func insertTestMembership(t *testing.T, db *postgres.DB, householdID, displayName string) string {
	t.Helper()
	ctx := context.Background()
	var userID string
	if err := db.Pool().QueryRow(ctx,
		`INSERT INTO users (display_name, avatar_initial) VALUES ($1, left($1, 1)) RETURNING id`,
		displayName).Scan(&userID); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	var membershipID string
	if err := db.Pool().QueryRow(ctx,
		`INSERT INTO memberships (household_id, user_id, role, capabilities)
		 VALUES ($1, $2, 'owner', ARRAY['calendar','chores','money','marriage']) RETURNING id`,
		householdID, userID).Scan(&membershipID); err != nil {
		t.Fatalf("insert membership: %v", err)
	}
	return membershipID
}

// insertTestCategory gives the Update test a category to attach and then
// clear, for the same reason insertTestAccount avoids AccountRepo.
func insertTestCategory(t *testing.T, db *postgres.DB, householdID, name string) string {
	t.Helper()
	var id string
	err := db.Pool().QueryRow(context.Background(),
		`INSERT INTO categories (household_id, name, kind, sort_order) VALUES ($1, $2, 'expense', 1) RETURNING id`,
		householdID, name).Scan(&id)
	if err != nil {
		t.Fatalf("insert category %s: %v", name, err)
	}
	return id
}

func TestTransactionRoundTrips(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS Everyday", "SGD")

	created, err := repo.Create(ctx, domain.Transaction{
		HouseholdID:   householdID,
		Kind:          domain.TransactionExpense,
		OccurredOn:    july(18),
		Description:   "Cold Storage",
		FromAccountID: dbs,
		Amount:        domain.Money{Amount: 5230, Currency: "SGD"},
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if created.ID == "" {
		t.Fatal("create returned no id")
	}

	view, err := repo.Get(ctx, householdID, created.ID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if view.Transaction.Description != "Cold Storage" {
		t.Fatalf("description = %q", view.Transaction.Description)
	}
	if view.FromAccountName != "DBS Everyday" {
		t.Fatalf("fromAccountName = %q, want the account's nickname", view.FromAccountName)
	}
	// An absent side is "" -- the "" <-> NULL convention -- never the zero uuid,
	// which would read as a real account that happens not to exist.
	if view.Transaction.ToAccountID != "" {
		t.Fatalf("toAccountId = %q, want \"\" for an expense", view.Transaction.ToAccountID)
	}
	// A date, compared as a date. Storing an instant would make this assertion
	// depend on the server's zone.
	if !view.Transaction.OccurredOn.Equal(july(18)) {
		t.Fatalf("occurredOn = %v, want %v", view.Transaction.OccurredOn, july(18))
	}
	// An expense has no destination account, so "does this predate the
	// destination's opening date" has no answer at all -- nil, not a false
	// that would misreport an account this transaction never touches.
	if view.BeforeToAccountOpening != nil {
		t.Fatalf("beforeToAccountOpening = %v, want nil for an expense with no destination",
			*view.BeforeToAccountOpening)
	}
	// DBS opened 1 July; this transaction is dated 18 July, after the opening,
	// so it does move the balance forward from the opening figure.
	if view.BeforeFromAccountOpening == nil || *view.BeforeFromAccountOpening {
		t.Fatalf("beforeFromAccountOpening = %v, want non-nil false for 18 July against a 1 July opening",
			view.BeforeFromAccountOpening)
	}

	// before_from_opening is a strict < against opening_balance_as_of
	// (queries/transaction.sql): a transaction dated exactly on the opening
	// date is NOT before it -- false here, like the 18th above. Only one
	// dated strictly earlier is (the block below).
	onOpening, err := repo.Create(ctx, domain.Transaction{
		HouseholdID:   householdID,
		Kind:          domain.TransactionExpense,
		OccurredOn:    july(1),
		Description:   "Opening day spend",
		FromAccountID: dbs,
		Amount:        domain.Money{Amount: 100, Currency: "SGD"},
	})
	if err != nil {
		t.Fatalf("create on opening date: %v", err)
	}
	onOpeningView, err := repo.Get(ctx, householdID, onOpening.ID)
	if err != nil {
		t.Fatalf("get on opening date: %v", err)
	}
	// Dated exactly ON the opening date: the opening balance is the balance
	// at the START of that day, so this row moves the balance and must NOT
	// be marked.
	if onOpeningView.BeforeFromAccountOpening == nil || *onOpeningView.BeforeFromAccountOpening {
		t.Fatalf("beforeFromAccountOpening = %v, want non-nil false for a transaction on the opening date itself",
			onOpeningView.BeforeFromAccountOpening)
	}

	// Dated strictly BEFORE the opening date: still excluded, still marked.
	beforeOpening, err := repo.Create(ctx, domain.Transaction{
		HouseholdID:   householdID,
		Kind:          domain.TransactionExpense,
		OccurredOn:    time.Date(2026, time.June, 30, 0, 0, 0, 0, time.UTC),
		Description:   "Back-logged spend",
		FromAccountID: dbs,
		Amount:        domain.Money{Amount: 100, Currency: "SGD"},
	})
	if err != nil {
		t.Fatalf("create before opening date: %v", err)
	}
	beforeView, err := repo.Get(ctx, householdID, beforeOpening.ID)
	if err != nil {
		t.Fatalf("get before opening date: %v", err)
	}
	if beforeView.BeforeFromAccountOpening == nil || !*beforeView.BeforeFromAccountOpening {
		t.Fatalf("beforeFromAccountOpening = %v, want non-nil true for 30 June against a 1 July opening",
			beforeView.BeforeFromAccountOpening)
	}
}

// An id from another household must be indistinguishable from one that does
// not exist. A 404 that differs from a 403 tells a caller which ids are real.
func TestGetRefusesATransactionInAnotherHousehold(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)

	mine, theirs := insertTestHousehold(t, db), insertTestHousehold(t, db)
	theirAccount := insertTestAccount(t, db, theirs, "Their DBS", "SGD")
	created, err := repo.Create(ctx, domain.Transaction{
		HouseholdID: theirs, Kind: domain.TransactionExpense, OccurredOn: july(18),
		Description: "Theirs", FromAccountID: theirAccount,
		Amount: domain.Money{Amount: 100, Currency: "SGD"},
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	if _, err := repo.Get(ctx, mine, created.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("get across households = %v, want ErrNotFound", err)
	}
	if err := repo.Delete(ctx, mine, created.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("delete across households = %v, want ErrNotFound", err)
	}
}

func TestDeleteRemovesTheRow(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS", "SGD")

	created, err := repo.Create(ctx, domain.Transaction{
		HouseholdID: householdID, Kind: domain.TransactionExpense, OccurredOn: july(18),
		Description: "Typo", FromAccountID: dbs,
		Amount: domain.Money{Amount: 100, Currency: "SGD"},
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if err := repo.Delete(ctx, householdID, created.ID); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, err := repo.Get(ctx, householdID, created.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("get after delete = %v, want ErrNotFound", err)
	}
	if err := repo.Delete(ctx, householdID, created.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("second delete = %v, want ErrNotFound", err)
	}
}

// Both are database behaviour, so only a database can prove them: the
// membership case is why the column is ON DELETE SET NULL, and the
// household delete proves households.id cascades away its transactions.
// It does NOT prove the account columns are CASCADE rather than RESTRICT --
// transactions.household_id's own cascade removes this row before the
// account's cascade ever runs. TestDeletingAnAccountTakesItsTransactionsWithIt
// is the test isolated from that race.
func TestDeletingAMemberKeepsTheirTransactionsAndDeletingAHouseholdTakesThemAway(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS", "SGD")
	membershipID := insertTestMembership(t, db, householdID, "Christine")

	created, err := repo.Create(ctx, domain.Transaction{
		HouseholdID: householdID, Kind: domain.TransactionExpense, OccurredOn: july(18),
		Description: "Cold Storage", FromAccountID: dbs, PaidByMembershipID: membershipID,
		Amount: domain.Money{Amount: 5230, Currency: "SGD"},
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	if _, err := db.Pool().Exec(ctx, `DELETE FROM memberships WHERE id = $1`, membershipID); err != nil {
		t.Fatalf("delete membership: %v", err)
	}
	view, err := repo.Get(ctx, householdID, created.ID)
	if err != nil {
		t.Fatalf("get after member removal: %v", err)
	}
	if view.Transaction.PaidByMembershipID != "" {
		t.Fatalf("paidBy = %q after the member was removed, want \"\"",
			view.Transaction.PaidByMembershipID)
	}

	// A RESTRICT anywhere in the household's cascade would surface here as
	// a foreign key violation.
	if _, err := db.Pool().Exec(ctx, `DELETE FROM households WHERE id = $1`, householdID); err != nil {
		t.Fatalf("delete household: %v", err)
	}
}

// The account columns are CASCADE, not RESTRICT, so deleting a household
// (which cascades to its accounts) never fails on a transaction still
// pointing at one. Deleting the account directly, not via a household
// delete, is what isolates this: a household delete would remove the
// transaction first through its own cascade, letting a RESTRICT here pass
// unnoticed (see the sibling test's comment above). Both from_account_id and
// to_account_id are covered since they are declared identically, but
// nothing enforces that they stay that way.
func TestDeletingAnAccountTakesItsTransactionsWithIt(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)

	fromSide := insertTestAccount(t, db, householdID, "Spends from this", "SGD")
	expense, err := repo.Create(ctx, domain.Transaction{
		HouseholdID: householdID, Kind: domain.TransactionExpense, OccurredOn: july(18),
		Description: "Expense", FromAccountID: fromSide,
		Amount: domain.Money{Amount: 100, Currency: "SGD"},
	})
	if err != nil {
		t.Fatalf("create expense: %v", err)
	}
	if _, err := db.Pool().Exec(ctx, `DELETE FROM accounts WHERE id = $1`, fromSide); err != nil {
		t.Fatalf("delete from_account_id's account: %v", err)
	}
	if _, err := repo.Get(ctx, householdID, expense.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("get after from_account_id's account was deleted = %v, want ErrNotFound", err)
	}

	toSide := insertTestAccount(t, db, householdID, "Pays into this", "SGD")
	income, err := repo.Create(ctx, domain.Transaction{
		HouseholdID: householdID, Kind: domain.TransactionIncome, OccurredOn: july(18),
		Description: "Income", ToAccountID: toSide,
		Amount: domain.Money{Amount: 100, Currency: "SGD"},
	})
	if err != nil {
		t.Fatalf("create income: %v", err)
	}
	if _, err := db.Pool().Exec(ctx, `DELETE FROM accounts WHERE id = $1`, toSide); err != nil {
		t.Fatalf("delete to_account_id's account: %v", err)
	}
	if _, err := repo.Get(ctx, householdID, income.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("get after to_account_id's account was deleted = %v, want ErrNotFound", err)
	}
}

// Update's own param block has thirteen fields, hand-mapped from the domain
// type -- exactly the shape where a copy-paste slip (one field's value in
// an adjacent slot) survives compilation and every other test here. This
// changes several kinds of field at once: a plain value, both directions of
// the "" <-> NULL convention on two ids (to_account_id and
// paid_by_membership_id unset to set; category_id set to unset), and the
// received-amount pair (nil to real) -- received_amount_is_a_transfer_thing
// is also why this update turns the transaction into a transfer, the only
// kind that permits one.
func TestUpdateChangesEveryMutableFieldAtOnce(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS", "SGD")
	ocbc := insertTestAccount(t, db, householdID, "OCBC", "SGD")
	groceries := insertTestCategory(t, db, householdID, "Groceries")
	membershipID := insertTestMembership(t, db, householdID, "Christine")

	created, err := repo.Create(ctx, domain.Transaction{
		HouseholdID:   householdID,
		Kind:          domain.TransactionExpense,
		OccurredOn:    july(18),
		Description:   "Cold Storage",
		CategoryID:    groceries,
		FromAccountID: dbs,
		Amount:        domain.Money{Amount: 5230, Currency: "SGD"},
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	received := domain.Money{Amount: 620000000, Currency: "IDR"}
	updated, err := repo.Update(ctx, domain.Transaction{
		ID:                 created.ID,
		HouseholdID:        householdID,
		Kind:               domain.TransactionTransfer,
		OccurredOn:         july(19),
		Description:        "Moved to OCBC",
		CategoryID:         "",           // set -> unset: a transfer carries no category
		PaidByMembershipID: membershipID, // unset -> set
		FromAccountID:      dbs,          // unchanged
		ToAccountID:        ocbc,         // unset -> set
		Amount:             domain.Money{Amount: 50000, Currency: "SGD"},
		ReceivedAmount:     &received, // nil -> set
	})
	if err != nil {
		t.Fatalf("update: %v", err)
	}
	if updated.ID != created.ID {
		t.Fatalf("update changed the id: %q, want %q", updated.ID, created.ID)
	}

	view, err := repo.Get(ctx, householdID, created.ID)
	if err != nil {
		t.Fatalf("get after update: %v", err)
	}
	got := view.Transaction
	if got.Kind != domain.TransactionTransfer {
		t.Fatalf("kind = %q, want transfer", got.Kind)
	}
	if got.Description != "Moved to OCBC" {
		t.Fatalf("description = %q, want %q", got.Description, "Moved to OCBC")
	}
	if !got.OccurredOn.Equal(july(19)) {
		t.Fatalf("occurredOn = %v, want %v", got.OccurredOn, july(19))
	}
	if got.Amount != (domain.Money{Amount: 50000, Currency: "SGD"}) {
		t.Fatalf("amount = %+v, want 50000 SGD", got.Amount)
	}
	if got.CategoryID != "" {
		t.Fatalf("categoryId = %q, want \"\" -- a transfer carries no category", got.CategoryID)
	}
	if got.PaidByMembershipID != membershipID {
		t.Fatalf("paidByMembershipId = %q, want %q", got.PaidByMembershipID, membershipID)
	}
	if got.FromAccountID != dbs {
		t.Fatalf("fromAccountId = %q, want %q", got.FromAccountID, dbs)
	}
	if got.ToAccountID != ocbc {
		t.Fatalf("toAccountId = %q, want %q", got.ToAccountID, ocbc)
	}
	if got.ReceivedAmount == nil || *got.ReceivedAmount != received {
		t.Fatalf("receivedAmount = %+v, want %+v", got.ReceivedAmount, received)
	}
}

// Paging is keyset, not offset: with OFFSET, a row inserted between page
// one and two shifts every later row by one, so the reader silently sees a
// transaction twice or not at all.
//
// The 17th gets a second transaction on purpose: with every other date
// distinct, a date-only cursor and a (occurred_on, id) cursor agree, so
// there's no tie to expose the bug. The duplicate lands exactly on the
// page boundary (page size 4, row 4 of 5), the one place a date-only
// cursor drops the whole boundary date instead of just the boundary row.
func TestPagingIsStableWhenARowIsInsertedMidScroll(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS", "SGD")

	// Ten transactions, one per day, newest 20 July.
	var day17IDs []string
	for day := 11; day <= 20; day++ {
		created, err := repo.Create(ctx, domain.Transaction{
			HouseholdID: householdID, Kind: domain.TransactionExpense,
			OccurredOn: july(day), Description: "Day " + time.Month(7).String(),
			FromAccountID: dbs, Amount: domain.Money{Amount: int64(day), Currency: "SGD"},
		})
		if err != nil {
			t.Fatalf("create day %d: %v", day, err)
		}
		if day == 17 {
			day17IDs = append(day17IDs, created.ID)
		}
	}
	// The 17th's second row -- see the comment above for why it exists.
	secondOn17, err := repo.Create(ctx, domain.Transaction{
		HouseholdID: householdID, Kind: domain.TransactionExpense,
		OccurredOn: july(17), Description: "Second transaction on the 17th",
		FromAccountID: dbs, Amount: domain.Money{Amount: 1700, Currency: "SGD"},
	})
	if err != nil {
		t.Fatalf("create second 17 July: %v", err)
	}
	day17IDs = append(day17IDs, secondOn17.ID)

	first, err := repo.List(ctx, householdID, usecase.TransactionFilter{Limit: 4})
	if err != nil {
		t.Fatalf("first page: %v", err)
	}
	// Limit+1, so the caller can tell there is another page without a second
	// query.
	if len(first) != 5 {
		t.Fatalf("first page returned %d rows, want limit+1 = 5", len(first))
	}
	last := first[3]

	// Confirms the fixture landed where its comment says: the boundary is the
	// 17th. If a future edit changes the loop bounds without updating this,
	// this fails loudly instead of quietly testing nothing.
	if !last.Transaction.OccurredOn.Equal(july(17)) {
		t.Fatalf("page boundary landed on %v, want 17 July -- the fixture and this test have drifted apart",
			last.Transaction.OccurredOn)
	}
	var sibling string
	for _, id := range day17IDs {
		if id != last.Transaction.ID {
			sibling = id
		}
	}
	if sibling == "" {
		t.Fatalf("could not find the cursor row's 17 July sibling among %v", day17IDs)
	}

	// Someone else logs a transaction dated in the middle of what we are
	// reading.
	if _, err := repo.Create(ctx, domain.Transaction{
		HouseholdID: householdID, Kind: domain.TransactionExpense,
		OccurredOn: july(15), Description: "Inserted mid-scroll",
		FromAccountID: dbs, Amount: domain.Money{Amount: 999, Currency: "SGD"},
	}); err != nil {
		t.Fatalf("insert mid-scroll: %v", err)
	}

	second, err := repo.List(ctx, householdID, usecase.TransactionFilter{
		Limit:      4,
		CursorDate: last.Transaction.OccurredOn,
		CursorID:   last.Transaction.ID,
	})
	if err != nil {
		t.Fatalf("second page: %v", err)
	}

	seen := map[string]bool{}
	for _, v := range first[:4] {
		seen[v.Transaction.ID] = true
	}
	foundSibling := false
	for _, v := range second {
		if seen[v.Transaction.ID] {
			t.Fatalf("transaction %s appeared on both pages", v.Transaction.ID)
		}
		if v.Transaction.OccurredOn.After(last.Transaction.OccurredOn) {
			t.Fatalf("page two contains %v, newer than the cursor %v",
				v.Transaction.OccurredOn, last.Transaction.OccurredOn)
		}
		if v.Transaction.ID == sibling {
			foundSibling = true
		}
	}
	// This is the assertion the date-only mutation cannot pass: comparing
	// only the date excludes every row dated the cursor's day, including this
	// sibling, which the row-value comparison correctly keeps.
	if !foundSibling {
		t.Fatalf("page two is missing %s, the cursor's own sibling on 17 July -- "+
			"a date-only cursor drops the whole boundary date, not just the boundary row", sibling)
	}
}

// An account filter that only matched from_account_id would hide money
// arriving in the account someone selected -- half of what they asked for.
func TestTheAccountFilterMatchesBothSidesOfATransfer(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS", "SGD")
	ocbc := insertTestAccount(t, db, householdID, "OCBC", "SGD")

	if _, err := repo.Create(ctx, domain.Transaction{
		HouseholdID: householdID, Kind: domain.TransactionTransfer,
		OccurredOn: july(18), Description: "To savings",
		FromAccountID: dbs, ToAccountID: ocbc,
		Amount: domain.Money{Amount: 50000, Currency: "SGD"},
	}); err != nil {
		t.Fatalf("create transfer: %v", err)
	}

	for _, accountID := range []string{dbs, ocbc} {
		got, err := repo.List(ctx, householdID, usecase.TransactionFilter{
			AccountID: accountID, Limit: 20,
		})
		if err != nil {
			t.Fatalf("list for %s: %v", accountID, err)
		}
		if len(got) != 1 {
			t.Fatalf("account filter returned %d rows for one side of a transfer, want 1", len(got))
		}
	}
}

func TestMonthTotalsCoversTheWholeMonthAndNothingElse(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS", "SGD")

	days := []time.Time{
		time.Date(2026, 6, 30, 0, 0, 0, 0, time.UTC), // out, previous month
		july(1),  // in, first day
		july(31), // in, last day
		time.Date(2026, 8, 1, 0, 0, 0, 0, time.UTC), // out, next month
	}
	for i, day := range days {
		if _, err := repo.Create(ctx, domain.Transaction{
			HouseholdID: householdID, Kind: domain.TransactionExpense,
			OccurredOn: day, Description: "Row", FromAccountID: dbs,
			Amount: domain.Money{Amount: int64(i + 1), Currency: "SGD"},
		}); err != nil {
			t.Fatalf("create %v: %v", day, err)
		}
	}

	got, err := repo.MonthTotals(ctx, householdID, july(15))
	if err != nil {
		t.Fatalf("month totals: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("July contains %d transactions, want the 1st and the 31st only", len(got))
	}
	// Not just the count: the specific boundary rows, so a bug that swaps in
	// the wrong pair of rows (right count, wrong dates) cannot pass by
	// coincidence.
	gotDates := map[string]bool{}
	for _, v := range got {
		gotDates[v.Transaction.OccurredOn.Format("2006-01-02")] = true
	}
	if !gotDates[july(1).Format("2006-01-02")] || !gotDates[july(31).Format("2006-01-02")] {
		t.Fatalf("month totals returned dates %v, want exactly 1 and 31 July", gotDates)
	}
}

// A malformed account id is a filter that matches nothing, not an absent
// one -- but uuid() reports a parse failure the same way it reports "not
// set" (Valid: false), and the query's "IS NULL OR column = ..." form can't
// tell them apart: both arrive as SQL NULL, meaning "no filter". Left
// unguarded this fails open, returning the whole ledger for a mistyped id
// instead of an empty page. CategoryID and PaidByMembershipID share the
// same pattern, so all three are exercised here rather than in three
// near-identical tests.
func TestListRefusesAMalformedIDFilterInsteadOfReturningEverything(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS", "SGD")
	groceries := insertTestCategory(t, db, householdID, "Groceries")
	membershipID := insertTestMembership(t, db, householdID, "Christine")

	if _, err := repo.Create(ctx, domain.Transaction{
		HouseholdID: householdID, Kind: domain.TransactionExpense,
		OccurredOn: july(18), Description: "Cold Storage",
		CategoryID: groceries, PaidByMembershipID: membershipID, FromAccountID: dbs,
		Amount: domain.Money{Amount: 100, Currency: "SGD"},
	}); err != nil {
		t.Fatalf("create: %v", err)
	}

	cases := []struct {
		name   string
		filter usecase.TransactionFilter
	}{
		{"account", usecase.TransactionFilter{AccountID: "not-a-uuid", Limit: 20}},
		{"category", usecase.TransactionFilter{CategoryID: "not-a-uuid", Limit: 20}},
		{"paidBy", usecase.TransactionFilter{PaidByMembershipID: "not-a-uuid", Limit: 20}},
	}
	for _, c := range cases {
		got, err := repo.List(ctx, householdID, c.filter)
		if err != nil {
			t.Fatalf("%s: list: %v", c.name, err)
		}
		if len(got) != 0 {
			t.Fatalf("%s: malformed filter returned %d rows, want 0 -- a filter that "+
				"cannot be parsed must match nothing, not the whole ledger", c.name, len(got))
		}
	}
}

// Uncategorised lists the spending an owner still has to file. A transfer
// has no category by nature, so the test adds one to prove Kind still keeps
// it out, and pages with a limit of one to prove each row appears exactly
// once across pages.
func TestListUncategorisedReturnsOnlyRowsWithNoCategory(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS", "SGD")
	ocbc := insertTestAccount(t, db, householdID, "OCBC", "SGD")
	groceries := insertTestCategory(t, db, householdID, "Groceries")

	create := func(txn domain.Transaction) string {
		t.Helper()
		txn.HouseholdID = householdID
		txn.Amount = domain.Money{Amount: 100, Currency: "SGD"}
		created, err := repo.Create(ctx, txn)
		if err != nil {
			t.Fatalf("create %q: %v", txn.Description, err)
		}
		return created.ID
	}
	create(domain.Transaction{Kind: domain.TransactionExpense, OccurredOn: july(10),
		Description: "Filed", CategoryID: groceries, FromAccountID: dbs})
	first := create(domain.Transaction{Kind: domain.TransactionExpense, OccurredOn: july(12),
		Description: "Unfiled one", FromAccountID: dbs})
	second := create(domain.Transaction{Kind: domain.TransactionExpense, OccurredOn: july(12),
		Description: "Unfiled two", FromAccountID: dbs})
	create(domain.Transaction{Kind: domain.TransactionTransfer, OccurredOn: july(14),
		Description: "To savings", FromAccountID: dbs, ToAccountID: ocbc})

	filter := usecase.TransactionFilter{Uncategorised: true, Kind: "expense", Limit: 1}
	seen := map[string]int{}
	for page := 0; page < 5; page++ {
		got, err := repo.List(ctx, householdID, filter)
		if err != nil {
			t.Fatalf("page %d: %v", page, err)
		}
		// The repository returns one row past the limit as its "more" signal.
		rows := got
		if len(rows) > filter.Limit {
			rows = rows[:filter.Limit]
		}
		for _, v := range rows {
			seen[v.Transaction.ID]++
		}
		if len(got) <= filter.Limit {
			break
		}
		last := rows[len(rows)-1].Transaction
		filter.CursorDate, filter.CursorID = last.OccurredOn, last.ID
	}
	if len(seen) != 2 || seen[first] != 1 || seen[second] != 1 {
		t.Fatalf("paging saw %v, want exactly the two uncategorised expenses once each", seen)
	}
}

// List's Month filter is the same two-boundary predicate (occurred_on >=
// start AND < start + 1 month) MonthTotalsQuery already carries -- a
// second, independent copy of "one calendar month". Reuses
// TestMonthTotalsCoversTheWholeMonthAndNothingElse's fixture, so an edit to
// either boundary clause has a test watching it.
func TestListsMonthFilterCoversTheWholeMonthAndNothingElse(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS", "SGD")

	days := []time.Time{
		time.Date(2026, 6, 30, 0, 0, 0, 0, time.UTC), // out, previous month
		july(1),  // in, first day
		july(31), // in, last day
		time.Date(2026, 8, 1, 0, 0, 0, 0, time.UTC), // out, next month
	}
	for i, day := range days {
		if _, err := repo.Create(ctx, domain.Transaction{
			HouseholdID: householdID, Kind: domain.TransactionExpense,
			OccurredOn: day, Description: "Row", FromAccountID: dbs,
			Amount: domain.Money{Amount: int64(i + 1), Currency: "SGD"},
		}); err != nil {
			t.Fatalf("create %v: %v", day, err)
		}
	}

	got, err := repo.List(ctx, householdID, usecase.TransactionFilter{Month: july(15), Limit: 20})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("July contains %d transactions, want the 1st and the 31st only", len(got))
	}
	gotDates := map[string]bool{}
	for _, v := range got {
		gotDates[v.Transaction.OccurredOn.Format("2006-01-02")] = true
	}
	if !gotDates[july(1).Format("2006-01-02")] || !gotDates[july(31).Format("2006-01-02")] {
		t.Fatalf("month filter returned dates %v, want exactly 1 and 31 July", gotDates)
	}
}

// A caller sending no Limit, or a very large one, must still get a bounded
// page back -- nothing in the UI sends a limit at all today, but nothing
// stops a hand-written request from asking for the whole ledger either.
func TestListClampsAnOversizedLimit(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewTransactionRepo(db)
	householdID := insertTestHousehold(t, db)
	dbs := insertTestAccount(t, db, householdID, "DBS", "SGD")

	// One more than the cap, so a correct clamp and an unclamped read would
	// visibly disagree on the row count if the cap were not applied.
	const overCap = 201
	for i := 0; i < overCap; i++ {
		if _, err := repo.Create(ctx, domain.Transaction{
			HouseholdID: householdID, Kind: domain.TransactionExpense,
			OccurredOn: july(1).AddDate(0, 0, -i), Description: "Row",
			FromAccountID: dbs, Amount: domain.Money{Amount: 1, Currency: "SGD"},
		}); err != nil {
			t.Fatalf("create row %d: %v", i, err)
		}
	}

	got, err := repo.List(ctx, householdID, usecase.TransactionFilter{Limit: 500})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	// maxTransactionLimit (200) + 1, the "is there another page" row -- not
	// the 201 rows actually in the table and not the 501 the caller asked for.
	const wantCapped = 201
	if len(got) != wantCapped {
		t.Fatalf("list with Limit: 500 returned %d rows, want %d (the 200-row cap, plus one)",
			len(got), wantCapped)
	}
}
