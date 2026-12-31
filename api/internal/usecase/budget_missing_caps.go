package usecase

import (
	"context"
	"slices"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
)

// Upcoming lists the months from today's on that have caps, oldest first, with
// the categories each one caps. An owner who gives a template a new category
// is offered the same cap in those months.
func (s *BudgetService) Upcoming(ctx context.Context, householdID string, today time.Time) ([]MonthCategories, error) {
	return s.d.Budgets.MonthsWithCapsFrom(ctx, householdID, today)
}

// AddMissingCaps gives each named month the caps it lacks, all or none, and
// answers the months that gained one. A cap already in a month, a month with
// no caps and the income of every month stay as they are.
//
// Naming no month or no cap is domain.ErrBudgetChangeInvalid. A month before
// today's is domain.ErrBudgetMonthOutOfRange, as is one too far ahead: a past
// budget is a record, and this must never rewrite it. One such month refuses
// the whole request. Amounts follow Save's rules.
func (s *BudgetService) AddMissingCaps(ctx context.Context, householdID string, months []time.Time, caps []BudgetLineInput, today time.Time) ([]MonthCategories, error) {
	if len(months) == 0 || len(caps) == 0 {
		return nil, domain.ErrBudgetChangeInvalid
	}
	firsts := make([]time.Time, 0, len(months))
	for _, month := range months {
		first := startOfMonth(month)
		if first.Before(startOfMonth(today)) || !domain.BudgetMonthAllowed(first, today) {
			return nil, domain.ErrBudgetMonthOutOfRange
		}
		firsts = append(firsts, first)
	}
	slices.SortFunc(firsts, time.Time.Compare)
	firsts = slices.Compact(firsts)
	if err := validateBudgetAmounts(nil, caps); err != nil {
		return nil, err
	}

	household, err := s.d.Households.Get(ctx, householdID)
	if err != nil {
		return nil, err
	}
	lines, err := buildBudgetLines(caps, household.PrimaryCurrency)
	if err != nil {
		return nil, err
	}
	return s.d.Budgets.AddMissingCaps(ctx, MissingCaps{HouseholdID: householdID, Months: firsts, Caps: lines})
}
