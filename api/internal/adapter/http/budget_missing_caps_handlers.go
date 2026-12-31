package httpadapter

import (
	"net/http"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

type upcomingMonthDTO struct {
	Month             string   `json:"month"`
	CappedCategoryIDs []string `json:"cappedCategoryIds"`
}

type upcomingMonthsResponse struct {
	Months []upcomingMonthDTO `json:"months"`
}

type addMissingCapsRequest struct {
	Months []string        `json:"months"`
	Caps   []budgetLineDTO `json:"caps"`
}

type addedCapsDTO struct {
	Month       string   `json:"month"`
	CategoryIDs []string `json:"categoryIds"`
}

type addMissingCapsResponse struct {
	Added []addedCapsDTO `json:"added"`
}

// handleUpcomingBudgetMonths lists the months from the household's current one
// on that have caps. It stores nothing. Months is always an array, never null.
func handleUpcomingBudgetMonths(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope, _ := RequestScope(r)
		upcoming, err := deps.Budgets.Upcoming(r.Context(), scope.HouseholdID, scope.Today)
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		out := upcomingMonthsResponse{Months: make([]upcomingMonthDTO, 0, len(upcoming))}
		for _, m := range upcoming {
			out.Months = append(out.Months, upcomingMonthDTO{Month: m.Month.Format(monthLayout), CappedCategoryIDs: m.CategoryIDs})
		}
		WriteJSON(w, http.StatusOK, out)
	}
}

// handleAddMissingCaps gives the named months the caps they lack and answers
// only what changed, so the page can say what happened and not what was asked.
func handleAddMissingCaps(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope, _ := RequestScope(r)
		var req addMissingCapsRequest
		if !decodeJSONBodyLimit(w, r, &req, maxBudgetRequestBodyBytes) {
			return
		}

		months := make([]time.Time, 0, len(req.Months))
		for _, raw := range req.Months {
			month, ok := parseMonthOrRefuse(w, raw)
			if !ok {
				return
			}
			months = append(months, month)
		}
		caps := make([]usecase.BudgetLineInput, 0, len(req.Caps))
		for _, c := range req.Caps {
			caps = append(caps, usecase.BudgetLineInput{CategoryID: c.CategoryID, CapMinor: c.CapMinor})
		}

		added, err := deps.Budgets.AddMissingCaps(r.Context(), scope.HouseholdID, months, caps, scope.Today)
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		out := addMissingCapsResponse{Added: make([]addedCapsDTO, 0, len(added))}
		for _, m := range added {
			out.Added = append(out.Added, addedCapsDTO{Month: m.Month.Format(monthLayout), CategoryIDs: m.CategoryIDs})
		}
		WriteJSON(w, http.StatusOK, out)
	}
}
