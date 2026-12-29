package postgres_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres"
	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// capLine is one cap of amount minor units on a category.
func capLine(categoryID string, amount int64) domain.BudgetLine {
	return domain.BudgetLine{CategoryID: categoryID, Cap: moneyOf(amount)}
}

func mustSaveMonth(t *testing.T, repo *postgres.BudgetRepo, householdID string, month time.Month, lines ...domain.BudgetLine) {
	t.Helper()
	if _, err := repo.Upsert(context.Background(), domain.Budget{
		HouseholdID: householdID, Month: month2026(month), Lines: lines,
	}); err != nil {
		t.Fatalf("save %s: %v", month, err)
	}
}

func archiveCategoryRow(t *testing.T, db *postgres.DB, categoryID string) {
	t.Helper()
	if _, err := db.Pool().Exec(context.Background(),
		`UPDATE categories SET archived_at = now() WHERE id = $1`, categoryID); err != nil {
		t.Fatalf("archive category: %v", err)
	}
}

// assertMonths compares months in order and each month's categories in any.
func assertMonths(t *testing.T, got, want []usecase.MonthCategories) {
	t.Helper()
	same := slices.EqualFunc(got, want, func(g, w usecase.MonthCategories) bool {
		return g.Month.Equal(w.Month) &&
			slices.Equal(slices.Sorted(slices.Values(g.CategoryIDs)), slices.Sorted(slices.Values(w.CategoryIDs)))
	})
	if !same {
		t.Fatalf("months = %+v, want %+v", got, want)
	}
}

func TestMonthsWithCapsFrom(t *testing.T) {
	db := openTestDB(t)
	repo := postgres.NewBudgetRepo(db)
	householdID, otherID := insertTestHousehold(t, db), insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, householdID, "Groceries")
	retired := insertTestCategory(t, db, householdID, "Retired")
	theirs := insertTestCategory(t, db, otherID, "Groceries")

	mustSaveMonth(t, repo, householdID, time.June, capLine(groceries, 1))
	mustSaveMonth(t, repo, householdID, time.September, capLine(groceries, 1))
	mustSaveMonth(t, repo, householdID, time.July, capLine(groceries, 1), capLine(retired, 1))
	mustSaveMonth(t, repo, householdID, time.August)
	mustSaveMonth(t, repo, householdID, time.October, capLine(retired, 1))
	mustSaveMonth(t, repo, otherID, time.July, capLine(theirs, 1))
	archiveCategoryRow(t, db, retired)

	got, err := repo.MonthsWithCapsFrom(context.Background(), householdID, month2026(time.July))
	if err != nil {
		t.Fatalf("MonthsWithCapsFrom: %v", err)
	}
	// July lists its archived cap too: a restored category must not look
	// like one the month lacks.
	assertMonths(t, got, []usecase.MonthCategories{
		{Month: month2026(time.July), CategoryIDs: []string{groceries, retired}},
		{Month: month2026(time.September), CategoryIDs: []string{groceries}},
	})

	none, err := repo.MonthsWithCapsFrom(context.Background(), householdID, month2026(time.November))
	if err != nil || none == nil || len(none) != 0 {
		t.Fatalf("from November = %#v, %v, want an empty slice", none, err)
	}
}

func TestAddMissingCapsFillsOnlyGaps(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetRepo(db)
	householdID := insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, householdID, "Groceries")
	pets := insertTestCategory(t, db, householdID, "Pet food")

	mustSaveMonth(t, repo, householdID, time.July, capLine(groceries, 80000))
	mustSaveMonth(t, repo, householdID, time.August, capLine(groceries, 80000), capLine(pets, 5000))
	income := moneyOf(650000)
	if _, err := repo.Upsert(ctx, domain.Budget{
		HouseholdID: householdID, Month: month2026(time.October), ExpectedIncome: &income,
	}); err != nil {
		t.Fatalf("save October's income: %v", err)
	}

	added, err := repo.AddMissingCaps(ctx, usecase.MissingCaps{
		HouseholdID: householdID,
		Months: []time.Time{
			month2026(time.July), month2026(time.August), month2026(time.September), month2026(time.October),
		},
		Caps: []domain.BudgetLine{capLine(pets, 8000)},
	})
	if err != nil {
		t.Fatalf("AddMissingCaps: %v", err)
	}
	assertMonths(t, added, []usecase.MonthCategories{{Month: month2026(time.July), CategoryIDs: []string{pets}}})

	assertCaps(t, "July", mustGetBudget(t, repo, householdID, month2026(time.July)).Lines,
		map[string]int64{groceries: 80000, pets: 8000})
	assertCaps(t, "August keeps its own number", mustGetBudget(t, repo, householdID, month2026(time.August)).Lines,
		map[string]int64{groceries: 80000, pets: 5000})
	if _, err := repo.Get(ctx, householdID, month2026(time.September)); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("September: err = %v, want domain.ErrNotFound: an empty month stays empty", err)
	}
	assertCaps(t, "October", mustGetBudget(t, repo, householdID, month2026(time.October)).Lines, map[string]int64{})
}

func TestAddMissingCapsKeepsIncomeAndRolloverStamp(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetRepo(db)
	householdID := insertTestHousehold(t, db)
	july := month2026(time.July)
	_, goalID := rolloverFixture(t, db, repo, postgres.NewGoalRepo(db), householdID, july, "Holiday")
	pets := insertTestCategory(t, db, householdID, "Pet food")
	income := moneyOf(650000)
	if err := repo.Merge(ctx, usecase.BudgetMerge{HouseholdID: householdID, Month: july, SetIncome: &income}); err != nil {
		t.Fatalf("set income: %v", err)
	}
	if _, err := repo.RollOverToGoal(ctx, usecase.RollOverToGoalInput{
		HouseholdID: householdID, Month: july, GoalID: goalID, Amount: moneyOf(1000), OccurredOn: august(1),
	}); err != nil {
		t.Fatalf("RollOverToGoal: %v", err)
	}
	stampBefore, _ := budgetRolloverStamp(t, db, householdID, july)

	if _, err := repo.AddMissingCaps(ctx, usecase.MissingCaps{
		HouseholdID: householdID, Months: []time.Time{july}, Caps: []domain.BudgetLine{capLine(pets, 8000)},
	}); err != nil {
		t.Fatalf("AddMissingCaps: %v", err)
	}

	assertIncome(t, "July", mustGetBudget(t, repo, householdID, july).ExpectedIncome, 650000)
	stampAfter, goalAfter := budgetRolloverStamp(t, db, householdID, july)
	if stampBefore == nil || stampAfter == nil || !stampAfter.Equal(*stampBefore) || goalAfter == nil || *goalAfter != goalID {
		t.Fatalf("rollover stamp = %v %v, want %v %s", stampAfter, goalAfter, stampBefore, goalID)
	}
}

func TestAddMissingCapsIsOneTransaction(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetRepo(db)
	householdID := insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, householdID, "Groceries")
	pets := insertTestCategory(t, db, householdID, "Pet food")
	mustSaveMonth(t, repo, householdID, time.July, capLine(groceries, 80000))
	mustSaveMonth(t, repo, householdID, time.August, capLine(groceries, 80000))

	// A refusal that only August meets, so July has been written by then. A
	// bad cap could not do this: July, the first month, would refuse it.
	if _, err := db.Pool().Exec(ctx, `
		CREATE FUNCTION refuse_august() RETURNS trigger LANGUAGE plpgsql AS $$
		BEGIN
			IF (SELECT month FROM budgets WHERE id = NEW.budget_id) = DATE '2026-08-01' THEN
				RAISE EXCEPTION 'August is refused';
			END IF;
			RETURN NEW;
		END $$;
		CREATE TRIGGER refuse_august BEFORE INSERT ON budget_lines FOR EACH ROW EXECUTE FUNCTION refuse_august();
	`); err != nil {
		t.Fatalf("make August fail: %v", err)
	}

	_, err := repo.AddMissingCaps(ctx, usecase.MissingCaps{
		HouseholdID: householdID,
		Months:      []time.Time{month2026(time.July), month2026(time.August)},
		Caps:        []domain.BudgetLine{capLine(pets, 8000)},
	})
	if err == nil {
		t.Fatal("AddMissingCaps succeeded, want August's refusal")
	}
	for _, month := range []time.Month{time.July, time.August} {
		assertCaps(t, month.String(), mustGetBudget(t, repo, householdID, month2026(month)).Lines,
			map[string]int64{groceries: 80000})
	}
}

func TestAddMissingCapsRefusesAnotherHouseholdsCategory(t *testing.T) {
	db := openTestDB(t)
	repo := postgres.NewBudgetRepo(db)
	householdID, otherID := insertTestHousehold(t, db), insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, householdID, "Groceries")
	pets := insertTestCategory(t, db, householdID, "Pet food")
	theirs := insertTestCategory(t, db, otherID, "Gym")
	mustSaveMonth(t, repo, householdID, time.July, capLine(groceries, 80000))

	_, err := repo.AddMissingCaps(context.Background(), usecase.MissingCaps{
		HouseholdID: householdID,
		Months:      []time.Time{month2026(time.July)},
		Caps:        []domain.BudgetLine{capLine(pets, 8000), capLine(theirs, 1)},
	})
	if !errors.Is(err, domain.ErrBudgetCategoryUnknown) {
		t.Fatalf("err = %v, want domain.ErrBudgetCategoryUnknown", err)
	}
	assertCaps(t, "July", mustGetBudget(t, repo, householdID, month2026(time.July)).Lines, map[string]int64{groceries: 80000})
}

func TestAddMissingCapsLeavesAnotherHouseholdsMonthAlone(t *testing.T) {
	db := openTestDB(t)
	repo := postgres.NewBudgetRepo(db)
	householdID, otherID := insertTestHousehold(t, db), insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, householdID, "Groceries")
	pets := insertTestCategory(t, db, householdID, "Pet food")
	theirs := insertTestCategory(t, db, otherID, "Groceries")
	mustSaveMonth(t, repo, householdID, time.July, capLine(groceries, 80000))
	mustSaveMonth(t, repo, otherID, time.July, capLine(theirs, 70000))

	if _, err := repo.AddMissingCaps(context.Background(), usecase.MissingCaps{
		HouseholdID: householdID, Months: []time.Time{month2026(time.July)}, Caps: []domain.BudgetLine{capLine(pets, 8000)},
	}); err != nil {
		t.Fatalf("AddMissingCaps: %v", err)
	}
	assertCaps(t, "ours", mustGetBudget(t, repo, householdID, month2026(time.July)).Lines,
		map[string]int64{groceries: 80000, pets: 8000})
	assertCaps(t, "theirs", mustGetBudget(t, repo, otherID, month2026(time.July)).Lines, map[string]int64{theirs: 70000})
}

// The other owner empties the month while this call waits for it. Whether the
// month still has caps must be read after the wait, not before.
func TestAddMissingCapsSkipsAMonthClearedWhileItWaited(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetRepo(db)
	householdID := insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, householdID, "Groceries")
	pets := insertTestCategory(t, db, householdID, "Pet food")
	july := month2026(time.July)
	mustSaveMonth(t, repo, householdID, time.July, capLine(groceries, 80000))

	holder, err := db.Pool().Begin(ctx)
	if err != nil {
		t.Fatalf("begin the holding transaction: %v", err)
	}
	defer func() { _ = holder.Rollback(ctx) }()
	for _, statement := range []string{
		`SELECT id FROM budgets WHERE household_id = $1 AND month = $2 FOR UPDATE`,
		`DELETE FROM budget_lines WHERE budget_id = (SELECT id FROM budgets WHERE household_id = $1 AND month = $2)`,
	} {
		if _, err := holder.Exec(ctx, statement, householdID, july); err != nil {
			t.Fatalf("hold and empty July: %v", err)
		}
	}

	type answer struct {
		added []usecase.MonthCategories
		err   error
	}
	done := make(chan answer, 1)
	go func() {
		added, err := repo.AddMissingCaps(ctx, usecase.MissingCaps{
			HouseholdID: householdID, Months: []time.Time{july}, Caps: []domain.BudgetLine{capLine(pets, 8000)},
		})
		done <- answer{added, err}
	}()
	waitForBlockedQueries(t, db, 1)
	if err := holder.Commit(ctx); err != nil {
		t.Fatalf("commit the emptied month: %v", err)
	}

	got := <-done
	if got.err != nil {
		t.Fatalf("AddMissingCaps: %v", got.err)
	}
	assertMonths(t, got.added, nil)
	assertCaps(t, "July", mustGetBudget(t, repo, householdID, july).Lines, map[string]int64{})
}
