package postgres_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres"
	"github.com/andreasoentoro/hearth/api/internal/domain"
)

// presetOf builds a preset to hand to Create or Replace. income < 0 means
// "not given", so a test can say nil without a pointer at every call.
func presetOf(householdID, name string, income int64, lines ...domain.BudgetLine) domain.BudgetPreset {
	p := domain.BudgetPreset{HouseholdID: householdID, Name: name, Lines: lines}
	if income >= 0 {
		m := moneyOf(income)
		p.ExpectedIncome = &m
	}
	return p
}

func lineOf(categoryID string, capMinor int64) domain.BudgetLine {
	return domain.BudgetLine{CategoryID: categoryID, Cap: moneyOf(capMinor)}
}

// capsByCategory turns lines into category -> cap. The repository returns
// lines ordered by category id, which is random, so tests compare by
// category rather than by position.
func capsByCategory(lines []domain.BudgetLine) map[string]int64 {
	out := make(map[string]int64, len(lines))
	for _, l := range lines {
		out[l.CategoryID] = l.Cap.Amount
	}
	return out
}

func assertCaps(t *testing.T, what string, got []domain.BudgetLine, want map[string]int64) {
	t.Helper()
	caps := capsByCategory(got)
	if len(got) != len(want) || len(caps) != len(want) {
		t.Fatalf("%s: lines = %v, want %v", what, caps, want)
	}
	for category, capMinor := range want {
		if caps[category] != capMinor {
			t.Fatalf("%s: lines = %v, want %v", what, caps, want)
		}
	}
}

func assertIncome(t *testing.T, what string, got *domain.Money, want int64) {
	t.Helper()
	if want < 0 {
		if got != nil {
			t.Fatalf("%s: income = %+v, want nil (not given)", what, *got)
		}
		return
	}
	if got == nil || got.Amount != want || got.Currency != "SGD" {
		t.Fatalf("%s: income = %+v, want %d SGD", what, got, want)
	}
}

func countPresetLines(t *testing.T, db *postgres.DB, presetID string) int {
	t.Helper()
	var n int
	if err := db.Pool().QueryRow(context.Background(),
		`SELECT count(*) FROM budget_preset_lines WHERE preset_id = $1`, presetID).Scan(&n); err != nil {
		t.Fatalf("count preset lines: %v", err)
	}
	return n
}

func TestBudgetPresetCreateThenListNewestFirst(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetPresetRepo(db)
	household := insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, household, "Groceries")
	dining := insertTestCategory(t, db, household, "Dining out")

	normal, err := repo.Create(ctx, presetOf(household, "Normal month", 650000,
		lineOf(groceries, 80000), lineOf(dining, 45000)))
	if err != nil {
		t.Fatalf("Create Normal month: %v", err)
	}
	if normal.ID == "" || normal.CreatedAt.IsZero() || normal.UpdatedAt.IsZero() {
		t.Fatalf("Create returned %+v, want the database's id and timestamps", normal)
	}
	if _, err := repo.Create(ctx, presetOf(household, "Holiday month", -1, lineOf(dining, 90000))); err != nil {
		t.Fatalf("Create Holiday month: %v", err)
	}

	presets, err := repo.List(ctx, household)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(presets) != 2 {
		t.Fatalf("List returned %d presets, want 2", len(presets))
	}
	holiday, first := presets[0], presets[1]
	if holiday.Name != "Holiday month" || first.Name != "Normal month" {
		t.Fatalf("List order = [%q, %q], want the newest, Holiday month, first", holiday.Name, first.Name)
	}
	assertIncome(t, "Holiday month", holiday.ExpectedIncome, -1)
	assertCaps(t, "Holiday month", holiday.Lines, map[string]int64{dining: 90000})
	assertIncome(t, "Normal month", first.ExpectedIncome, 650000)
	assertCaps(t, "Normal month", first.Lines, map[string]int64{groceries: 80000, dining: 45000})
	for _, l := range first.Lines {
		if l.Cap.Currency != "SGD" {
			t.Fatalf("line cap currency = %q, want the household's SGD", l.Cap.Currency)
		}
	}
}

func TestBudgetPresetListIsEmptyNotNil(t *testing.T) {
	db := openTestDB(t)
	presets, err := postgres.NewBudgetPresetRepo(db).List(context.Background(), insertTestHousehold(t, db))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if presets == nil || len(presets) != 0 {
		t.Fatalf("List = %#v, want an empty, non-nil slice", presets)
	}
}

// Two names that differ only in case collide, on Create and on Rename. The
// same name in another household is that household's own business.
func TestBudgetPresetNameIsUniqueIgnoringCase(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetPresetRepo(db)
	household := insertTestHousehold(t, db)

	if _, err := repo.Create(ctx, presetOf(household, "Normal month", -1)); err != nil {
		t.Fatalf("Create Normal month: %v", err)
	}
	_, err := repo.Create(ctx, presetOf(household, "normal MONTH", -1))
	if !errors.Is(err, domain.ErrBudgetPresetNameTaken) {
		t.Fatalf("Create normal MONTH: err = %v, want ErrBudgetPresetNameTaken", err)
	}

	holiday, err := repo.Create(ctx, presetOf(household, "Holiday month", -1))
	if err != nil {
		t.Fatalf("Create Holiday month: %v", err)
	}
	if _, err := repo.Rename(ctx, household, holiday.ID, "NORMAL month"); !errors.Is(err, domain.ErrBudgetPresetNameTaken) {
		t.Fatalf("Rename to NORMAL month: err = %v, want ErrBudgetPresetNameTaken", err)
	}

	if _, err := repo.Create(ctx, presetOf(insertTestHousehold(t, db), "Normal month", -1)); err != nil {
		t.Fatalf("Create Normal month in another household: %v, want it allowed", err)
	}
}

// Replace is wholesale: a line left out is gone, not kept. And a Replace that
// fails part-way leaves the preset exactly as it was. The foreign category
// is refused before anything is written.
func TestBudgetPresetReplaceIsWholesaleAndOneTransaction(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetPresetRepo(db)
	household := insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, household, "Groceries")
	dining := insertTestCategory(t, db, household, "Dining out")
	foreign := insertTestCategory(t, db, insertTestHousehold(t, db), "Someone else's")

	created, err := repo.Create(ctx, presetOf(household, "Normal month", 650000,
		lineOf(groceries, 80000), lineOf(dining, 45000)))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	replaced := presetOf(household, "Lean month", -1, lineOf(groceries, 60000))
	replaced.ID = created.ID
	got, err := repo.Replace(ctx, replaced)
	if err != nil {
		t.Fatalf("Replace: %v", err)
	}
	if got.Name != "Lean month" {
		t.Fatalf("Replace returned name %q, want Lean month", got.Name)
	}
	assertIncome(t, "Replace's result", got.ExpectedIncome, -1)
	assertCaps(t, "Replace's result", got.Lines, map[string]int64{groceries: 60000})

	bad := presetOf(household, "Holiday month", 900000, lineOf(groceries, 1), lineOf(foreign, 2))
	bad.ID = created.ID
	if _, err := repo.Replace(ctx, bad); !errors.Is(err, domain.ErrBudgetCategoryUnknown) {
		t.Fatalf("Replace with a foreign category: err = %v, want ErrBudgetCategoryUnknown", err)
	}

	after, err := repo.Get(ctx, household, created.ID)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if after.Name != "Lean month" {
		t.Fatalf("after the refused Replace: name = %q, want Lean month unchanged", after.Name)
	}
	assertIncome(t, "after the refused Replace", after.ExpectedIncome, -1)
	assertCaps(t, "after the refused Replace", after.Lines, map[string]int64{groceries: 60000})
}

// A Replace that fails after it has already written must undo those writes.
// One category twice passes the ownership check, so the name and income are
// updated and the old lines deleted before the second insert breaks the
// UNIQUE (preset_id, category_id). The rollback has to undo all three, and
// the 23505 must not leave the adapter as a driver error.
func TestBudgetPresetReplaceRollsBackWritesAlreadyMade(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetPresetRepo(db)
	household := insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, household, "Groceries")
	dining := insertTestCategory(t, db, household, "Dining out")

	created, err := repo.Create(ctx, presetOf(household, "Normal month", 650000,
		lineOf(groceries, 80000), lineOf(dining, 45000)))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	bad := presetOf(household, "Holiday month", 900000, lineOf(groceries, 1), lineOf(groceries, 2))
	bad.ID = created.ID
	_, err = repo.Replace(ctx, bad)
	if !errors.Is(err, domain.ErrAlreadyExists) {
		t.Fatalf("Replace with a repeated category: err = %v, want ErrAlreadyExists", err)
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		t.Fatalf("err = %v exposes a raw *pgconn.PgError; no database type may leave the adapter", err)
	}

	after, err := repo.Get(ctx, household, created.ID)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if after.Name != "Normal month" {
		t.Fatalf("after the failed Replace: name = %q, want Normal month unchanged", after.Name)
	}
	assertIncome(t, "after the failed Replace", after.ExpectedIncome, 650000)
	assertCaps(t, "after the failed Replace", after.Lines, map[string]int64{groceries: 80000, dining: 45000})
}

func TestBudgetPresetRenameKeepsIncomeAndLines(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetPresetRepo(db)
	household := insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, household, "Groceries")

	created, err := repo.Create(ctx, presetOf(household, "Normal month", 650000, lineOf(groceries, 80000)))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	renamed, err := repo.Rename(ctx, household, created.ID, "Usual month")
	if err != nil {
		t.Fatalf("Rename: %v", err)
	}
	if renamed.Name != "Usual month" {
		t.Fatalf("Rename returned name %q, want Usual month", renamed.Name)
	}
	if !renamed.UpdatedAt.After(created.UpdatedAt) {
		t.Fatalf("Rename's updated_at %v is not after Create's %v", renamed.UpdatedAt, created.UpdatedAt)
	}
	assertIncome(t, "after Rename", renamed.ExpectedIncome, 650000)
	assertCaps(t, "after Rename", renamed.Lines, map[string]int64{groceries: 80000})
}

// Household B naming household A's preset id gets ErrNotFound from every
// method, and A's preset is untouched. Replace uses B's own category, so the
// ownership check passes and the refusal has to come from the household
// scope on the preset itself.
func TestBudgetPresetOtherHouseholdIsNotFound(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetPresetRepo(db)
	householdA := insertTestHousehold(t, db)
	householdB := insertTestHousehold(t, db)
	groceriesA := insertTestCategory(t, db, householdA, "Groceries")
	groceriesB := insertTestCategory(t, db, householdB, "Groceries")

	preset, err := repo.Create(ctx, presetOf(householdA, "Normal month", 650000, lineOf(groceriesA, 80000)))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}

	if _, err := repo.Get(ctx, householdB, preset.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Get: err = %v, want ErrNotFound", err)
	}
	intruder := presetOf(householdB, "Taken over", 1, lineOf(groceriesB, 1))
	intruder.ID = preset.ID
	if _, err := repo.Replace(ctx, intruder); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Replace: err = %v, want ErrNotFound", err)
	}
	if _, err := repo.Rename(ctx, householdB, preset.ID, "Taken over"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Rename: err = %v, want ErrNotFound", err)
	}
	if err := repo.Delete(ctx, householdB, preset.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Delete: err = %v, want ErrNotFound", err)
	}

	after, err := repo.Get(ctx, householdA, preset.ID)
	if err != nil {
		t.Fatalf("Get as household A: %v", err)
	}
	if after.Name != "Normal month" {
		t.Fatalf("A's preset name = %q, want Normal month unchanged", after.Name)
	}
	assertIncome(t, "A's preset", after.ExpectedIncome, 650000)
	assertCaps(t, "A's preset", after.Lines, map[string]int64{groceriesA: 80000})
}

func TestBudgetPresetDeleteRemovesLines(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetPresetRepo(db)
	household := insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, household, "Groceries")

	preset, err := repo.Create(ctx, presetOf(household, "Normal month", -1, lineOf(groceries, 80000)))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if err := repo.Delete(ctx, household, preset.ID); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := repo.Get(ctx, household, preset.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("Get after Delete: err = %v, want ErrNotFound", err)
	}
	if n := countPresetLines(t, db, preset.ID); n != 0 {
		t.Fatalf("%d lines left after Delete, want 0", n)
	}
	if err := repo.Delete(ctx, household, preset.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("second Delete: err = %v, want ErrNotFound", err)
	}
}

func TestHouseholdUsageCountsBudgetPresets(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := postgres.NewBudgetPresetRepo(db)
	household := insertTestHousehold(t, db)
	for _, name := range []string{"Normal month", "Holiday month"} {
		if _, err := repo.Create(ctx, presetOf(household, name, -1)); err != nil {
			t.Fatalf("Create %s: %v", name, err)
		}
	}
	// Another household's preset must not count.
	if _, err := repo.Create(ctx, presetOf(insertTestHousehold(t, db), "Normal month", -1)); err != nil {
		t.Fatalf("Create in another household: %v", err)
	}

	n, err := postgres.NewHouseholdUsageRepo(db).Count(ctx, household, domain.LimitBudgetPresets)
	if err != nil {
		t.Fatalf("Count: %v", err)
	}
	if n != 2 {
		t.Fatalf("Count = %d, want 2", n)
	}
}

// A month saved with a preset's caps copies them. Replacing the preset and
// then deleting it must leave the month's caps and income as they were.
func TestChangingOrDeletingAPresetLeavesAMonthAlone(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	presets := postgres.NewBudgetPresetRepo(db)
	budgets := postgres.NewBudgetRepo(db)
	household := insertTestHousehold(t, db)
	groceries := insertTestCategory(t, db, household, "Groceries")
	dining := insertTestCategory(t, db, household, "Dining out")

	preset, err := presets.Create(ctx, presetOf(household, "Normal month", 650000,
		lineOf(groceries, 80000), lineOf(dining, 45000)))
	if err != nil {
		t.Fatalf("Create preset: %v", err)
	}
	if _, err := budgets.Upsert(ctx, domain.Budget{
		HouseholdID:    household,
		Month:          month2026(time.November),
		ExpectedIncome: preset.ExpectedIncome,
		Lines:          preset.Lines,
	}); err != nil {
		t.Fatalf("Upsert month: %v", err)
	}

	changed := presetOf(household, "Normal month", 1, lineOf(groceries, 1))
	changed.ID = preset.ID
	if _, err := presets.Replace(ctx, changed); err != nil {
		t.Fatalf("Replace preset: %v", err)
	}
	month, err := budgets.Get(ctx, household, month2026(time.November))
	if err != nil {
		t.Fatalf("Get month after Replace: %v", err)
	}
	assertIncome(t, "month after the preset was replaced", month.ExpectedIncome, 650000)
	assertCaps(t, "month after the preset was replaced", month.Lines, map[string]int64{groceries: 80000, dining: 45000})

	if err := presets.Delete(ctx, household, preset.ID); err != nil {
		t.Fatalf("Delete preset: %v", err)
	}
	month, err = budgets.Get(ctx, household, month2026(time.November))
	if err != nil {
		t.Fatalf("Get month after Delete: %v", err)
	}
	assertIncome(t, "month after the preset was deleted", month.ExpectedIncome, 650000)
	assertCaps(t, "month after the preset was deleted", month.Lines, map[string]int64{groceries: 80000, dining: 45000})
}
