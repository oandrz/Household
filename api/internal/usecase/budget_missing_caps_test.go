package usecase_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

var missingCapsToday = time.Date(2026, 7, 15, 0, 0, 0, 0, time.UTC)

func firstOf(year int, month time.Month) time.Time {
	return time.Date(year, month, 1, 0, 0, 0, 0, time.UTC)
}

// giveGroceriesCap puts a month in the store directly, so that a month Save
// itself would refuse can be there too.
func (f *budgetFixture) giveGroceriesCap(months ...time.Time) {
	for _, month := range months {
		f.budgets.budgets[budgetKey("house-1", month)] = domain.Budget{
			HouseholdID: "house-1", Month: month,
			Lines: []domain.BudgetLine{{CategoryID: "cat-groceries", Cap: domain.Money{Amount: 80000, Currency: "SGD"}}},
		}
	}
}

func (f *budgetFixture) capCount() int {
	count := 0
	for _, b := range f.budgets.budgets {
		count += len(b.Lines)
	}
	return count
}

func monthsOf(got []usecase.MonthCategories) []time.Time {
	var months []time.Time
	for _, m := range got {
		months = append(months, m.Month)
	}
	return months
}

func TestAddMissingCapsValidates(t *testing.T) {
	june, july := firstOf(2026, time.June), firstOf(2026, time.July)
	tooFar := firstOf(2028, time.August)
	dining := func(capMinor int64) []usecase.BudgetLineInput {
		return []usecase.BudgetLineInput{{CategoryID: "cat-dining", CapMinor: capMinor}}
	}

	cases := []struct {
		name   string
		months []time.Time
		caps   []usecase.BudgetLineInput
		want   error
	}{
		{"no months", nil, dining(8000), domain.ErrBudgetChangeInvalid},
		{"no caps", []time.Time{july}, nil, domain.ErrBudgetChangeInvalid},
		{"last month", []time.Time{june}, dining(8000), domain.ErrBudgetMonthOutOfRange},
		{"last month beside this one", []time.Time{july, june}, dining(8000), domain.ErrBudgetMonthOutOfRange},
		{"more than two years ahead", []time.Time{tooFar}, dining(8000), domain.ErrBudgetMonthOutOfRange},
		{"a category twice", []time.Time{july}, append(dining(1), dining(2)...), domain.ErrBudgetLineDuplicate},
		{"a negative cap", []time.Time{july}, dining(-1), domain.ErrBudgetCapNegative},
		{"a cap over the ceiling", []time.Time{july}, dining(domain.MaxAmountMinor + 1), domain.ErrAmountTooLarge},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f := newBudgetFixture(t)
			f.giveGroceriesCap(june, july, tooFar)
			_, err := f.svc.AddMissingCaps(context.Background(), "house-1", c.months, c.caps, missingCapsToday)
			if !errors.Is(err, c.want) {
				t.Fatalf("err = %v, want %v", err, c.want)
			}
			if got := f.capCount(); got != 3 {
				t.Fatalf("caps stored = %d, want the 3 there were before the refusal", got)
			}
		})
	}
}

func TestAddMissingCapsAcceptsThisMonthAndTheLastAllowedOne(t *testing.T) {
	f := newBudgetFixture(t)
	first, last := firstOf(2026, time.July), firstOf(2028, time.July)
	f.giveGroceriesCap(first, last)

	added, err := f.svc.AddMissingCaps(context.Background(), "house-1", []time.Time{first, last},
		[]usecase.BudgetLineInput{{CategoryID: "cat-dining", CapMinor: 8000}}, missingCapsToday)
	if err != nil {
		t.Fatalf("AddMissingCaps: %v", err)
	}
	if got := monthsOf(added); !slices.Equal(got, []time.Time{first, last}) {
		t.Fatalf("months = %v, want both", got)
	}
	want := domain.BudgetLine{CategoryID: "cat-dining", Cap: domain.Money{Amount: 8000, Currency: "SGD"}}
	for _, month := range []time.Time{first, last} {
		if lines := f.budgets.budgets[budgetKey("house-1", month)].Lines; !slices.Contains(lines, want) {
			t.Fatalf("%v: lines = %+v, want %+v among them", month, lines, want)
		}
	}
}

// The repository locks months in the order it is given, so the order and the
// repeats are settled here.
func TestAddMissingCapsCountsARepeatedMonthOnce(t *testing.T) {
	f := newBudgetFixture(t)
	july, september := firstOf(2026, time.July), firstOf(2026, time.September)
	f.giveGroceriesCap(july, september)

	added, err := f.svc.AddMissingCaps(context.Background(), "house-1",
		[]time.Time{september, july, july.AddDate(0, 0, 9)},
		[]usecase.BudgetLineInput{{CategoryID: "cat-dining", CapMinor: 8000}}, missingCapsToday)
	if err != nil {
		t.Fatalf("AddMissingCaps: %v", err)
	}
	if got := monthsOf(added); !slices.Equal(got, []time.Time{july, september}) {
		t.Fatalf("months = %v, want July then September, once each", got)
	}
}

func TestUpcomingStartsAtTodaysMonth(t *testing.T) {
	f := newBudgetFixture(t)
	june, july, august := firstOf(2026, time.June), firstOf(2026, time.July), firstOf(2026, time.August)
	f.giveGroceriesCap(june, july, august)

	upcoming, err := f.svc.Upcoming(context.Background(), "house-1", missingCapsToday)
	if err != nil {
		t.Fatalf("Upcoming: %v", err)
	}
	if got := monthsOf(upcoming); !slices.Equal(got, []time.Time{july, august}) {
		t.Fatalf("months = %v, want July and August", got)
	}
}
