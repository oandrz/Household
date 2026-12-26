package usecase

import (
	"context"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
)

// suggestionMonths is how many full months back a suggestion looks.
const suggestionMonths = 3

// BudgetSuggestion is a cap worth offering for one category: what the
// household usually spends there, rounded up to a whole unit of the primary
// currency. It is only an offer; nothing here is stored.
type BudgetSuggestion struct {
	CategoryID string
	Cap        domain.Money
}

// Suggestions offers a cap for each live expense category, from the average of
// the last three full months before today's month.
//
// It is separate from Month on purpose: the digest, Overview and Retros all
// call Month and have no use for it, and it reads three more months.
//
// A month with no transactions at all is skipped, since a month nobody logged
// says nothing about what is usual; a month with transactions but none in a
// category counts as 0 for that category. Spend is tallied by tallySpend, so a
// suggestion and the Budget page's Spent can never disagree about what counts.
//
// The answer is empty (never nil) for a month before today's, when no month
// qualifies, and for a category whose average is 0.
func (s *BudgetService) Suggestions(ctx context.Context, householdID string, month, today time.Time) ([]BudgetSuggestion, error) {
	none := []BudgetSuggestion{}
	current := startOfMonth(today)
	if startOfMonth(month).Before(current) {
		return none, nil
	}

	household, err := s.d.Households.Get(ctx, householdID)
	if err != nil {
		return nil, err
	}
	primary := household.PrimaryCurrency
	zero, err := domain.NewMoney(0, primary)
	if err != nil {
		return nil, err
	}

	totals := map[string]int64{}
	counted := 0
	for back := 1; back <= suggestionMonths; back++ {
		views, err := s.d.Transactions.MonthTotals(ctx, householdID, current.AddDate(0, -back, 0))
		if err != nil {
			return nil, err
		}
		if len(views) == 0 {
			continue
		}
		counted++
		tally, err := s.tallySpend(ctx, views, primary, zero)
		if err != nil {
			return nil, err
		}
		for categoryID, spent := range tally.byCategory {
			totals[categoryID] += spent.Amount
		}
	}
	if counted == 0 {
		return none, nil
	}

	categories, err := s.d.Categories.List(ctx, householdID, false)
	if err != nil {
		return nil, err
	}

	// Whole-unit rounding in integers, never floats: round total/counted up to
	// a multiple of one unit by rounding total up to a multiple of
	// counted*unit.
	unit := int64(1)
	for i := 0; i < domain.MinorUnitsFor(primary); i++ {
		unit *= 10
	}
	divisor := int64(counted) * unit

	out := none
	for _, c := range categories {
		if c.Kind != domain.CategoryExpense || c.IsArchived() || totals[c.ID] <= 0 {
			continue
		}
		capMinor := (totals[c.ID] + divisor - 1) / divisor * unit
		out = append(out, BudgetSuggestion{CategoryID: c.ID, Cap: domain.Money{Amount: capMinor, Currency: primary}})
	}
	return out, nil
}
