package usecase_test

import (
	"context"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// suggestionToday is mid-July, so the three full months before it are April,
// May and June.
var suggestionToday = time.Date(2026, 7, 15, 0, 0, 0, 0, time.UTC)

func suggestionMonth(m time.Month) time.Time { return time.Date(2026, m, 1, 0, 0, 0, 0, time.UTC) }

func suggestionFor(got []usecase.BudgetSuggestion, categoryID string) (int64, bool) {
	for _, s := range got {
		if s.CategoryID == categoryID {
			return s.Cap.Amount, true
		}
	}
	return 0, false
}

func TestSuggestionsAverageTheLastThreeFullMonths(t *testing.T) {
	f := newBudgetFixture(t)
	f.addExpense("a", "cat-groceries", "", suggestionMonth(time.April).AddDate(0, 0, 3), 10000, "SGD")
	f.addExpense("b", "cat-groceries", "", suggestionMonth(time.May).AddDate(0, 0, 3), 20000, "SGD")
	f.addExpense("c", "cat-groceries", "", suggestionMonth(time.June).AddDate(0, 0, 3), 30010, "SGD")
	// The month in progress is not a full month and must not move the answer.
	f.addExpense("d", "cat-groceries", "", suggestionMonth(time.July).AddDate(0, 0, 3), 999999, "SGD")

	got, err := f.svc.Suggestions(context.Background(), "house-1", suggestionMonth(time.July), suggestionToday)
	if err != nil {
		t.Fatalf("suggestions: %v", err)
	}
	// 60010 / 3 = 20003.33, rounded up to the next whole dollar.
	if cap, ok := suggestionFor(got, "cat-groceries"); !ok || cap != 20100 {
		t.Fatalf("groceries suggestion = %d (present %v), want 20100", cap, ok)
	}
}

func TestSuggestionsSkipAMonthNobodyLogged(t *testing.T) {
	f := newBudgetFixture(t)
	// April has nothing at all: it says nothing about what is usual.
	f.addExpense("b", "cat-groceries", "", suggestionMonth(time.May).AddDate(0, 0, 3), 10000, "SGD")
	f.addExpense("c", "cat-groceries", "", suggestionMonth(time.June).AddDate(0, 0, 3), 20000, "SGD")

	got, err := f.svc.Suggestions(context.Background(), "house-1", suggestionMonth(time.July), suggestionToday)
	if err != nil {
		t.Fatalf("suggestions: %v", err)
	}
	if cap, ok := suggestionFor(got, "cat-groceries"); !ok || cap != 15000 {
		t.Fatalf("groceries suggestion = %d (present %v), want 15000 (two months, not three)", cap, ok)
	}
}

func TestSuggestionsCountAMonthWithTransactionsButNoneInTheCategory(t *testing.T) {
	f := newBudgetFixture(t)
	// April was logged, just not in Groceries, so it is a real month of 0.
	f.addExpense("a", "cat-dining", "", suggestionMonth(time.April).AddDate(0, 0, 3), 500, "SGD")
	f.addExpense("b", "cat-groceries", "", suggestionMonth(time.May).AddDate(0, 0, 3), 10000, "SGD")
	f.addExpense("c", "cat-groceries", "", suggestionMonth(time.June).AddDate(0, 0, 3), 20000, "SGD")

	got, err := f.svc.Suggestions(context.Background(), "house-1", suggestionMonth(time.July), suggestionToday)
	if err != nil {
		t.Fatalf("suggestions: %v", err)
	}
	if cap, ok := suggestionFor(got, "cat-groceries"); !ok || cap != 10000 {
		t.Fatalf("groceries suggestion = %d (present %v), want 10000 (30000 over three months)", cap, ok)
	}
}

func TestSuggestionsLeaveOut(t *testing.T) {
	f := newBudgetFixture(t)
	ctx := context.Background()
	archivedAt := suggestionMonth(time.January)
	f.categories.categories = append(f.categories.categories, domain.Category{
		ID: "cat-old", HouseholdID: "house-1", Name: "Old", Kind: domain.CategoryExpense, SortOrder: 4, ArchivedAt: &archivedAt,
	}, domain.Category{
		ID: "cat-foreign", HouseholdID: "house-1", Name: "Foreign", Kind: domain.CategoryExpense, SortOrder: 5,
	})
	june := suggestionMonth(time.June).AddDate(0, 0, 3)
	f.addExpense("keep", "cat-groceries", "", june, 10000, "SGD")
	f.addExpense("archived", "cat-old", "", june, 10000, "SGD")
	f.addExpense("income-cat", "cat-income", "", june, 10000, "SGD")
	f.addExpense("loose", "", "", june, 10000, "SGD")
	f.addExpense("no-rate", "cat-foreign", "", june, 10000, "USD")

	got, err := f.svc.Suggestions(ctx, "house-1", suggestionMonth(time.July), suggestionToday)
	if err != nil {
		t.Fatalf("suggestions: %v", err)
	}
	if len(got) != 1 || got[0].CategoryID != "cat-groceries" {
		t.Fatalf("suggestions = %+v, want only cat-groceries", got)
	}
}

func TestSuggestionsAreEmptyForAPastMonth(t *testing.T) {
	f := newBudgetFixture(t)
	f.addExpense("c", "cat-groceries", "", suggestionMonth(time.June).AddDate(0, 0, 3), 20000, "SGD")

	got, err := f.svc.Suggestions(context.Background(), "house-1", suggestionMonth(time.June), suggestionToday)
	if err != nil {
		t.Fatalf("suggestions: %v", err)
	}
	if got == nil || len(got) != 0 {
		t.Fatalf("suggestions = %#v, want an empty, non-nil list", got)
	}
}

func TestSuggestionsAreEmptyWithNoFullMonth(t *testing.T) {
	f := newBudgetFixture(t)
	// Only the month in progress has anything logged.
	f.addExpense("d", "cat-groceries", "", suggestionMonth(time.July).AddDate(0, 0, 3), 20000, "SGD")

	got, err := f.svc.Suggestions(context.Background(), "house-1", suggestionMonth(time.July), suggestionToday)
	if err != nil {
		t.Fatalf("suggestions: %v", err)
	}
	if got == nil || len(got) != 0 {
		t.Fatalf("suggestions = %#v, want an empty, non-nil list", got)
	}
}
