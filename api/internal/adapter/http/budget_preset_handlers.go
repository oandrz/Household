package httpadapter

import (
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// budgetPresetDTO is one saved budget on the wire. CategoryCount and
// TotalMinor are worked out here from Lines, so the list can show "8
// categories · S$4,200" without the client adding anything up.
// ExpectedIncomeMinor is null when the household chose not to give one.
type budgetPresetDTO struct {
	ID                  string          `json:"id"`
	Name                string          `json:"name"`
	ExpectedIncomeMinor *int64          `json:"expectedIncomeMinor"`
	Lines               []budgetLineDTO `json:"lines"`
	CategoryCount       int             `json:"categoryCount"`
	TotalMinor          int64           `json:"totalMinor"`
	CreatedAt           time.Time       `json:"createdAt"`
	UpdatedAt           time.Time       `json:"updatedAt"`
}

type budgetPresetResponse struct {
	Preset budgetPresetDTO `json:"preset"`
}

type budgetPresetListResponse struct {
	Presets []budgetPresetDTO `json:"presets"`
}

// saveBudgetPresetRequest is the body of both POST and PUT: a saved budget
// is always written whole. ExpectedIncomeMinor is a pointer so an omitted
// field means "not given", never a stored zero.
type saveBudgetPresetRequest struct {
	Name                string          `json:"name"`
	ExpectedIncomeMinor *int64          `json:"expectedIncomeMinor"`
	Lines               []budgetLineDTO `json:"lines"`
}

// renameBudgetPresetRequest is PATCH's body. It carries only the name, so a
// rename can never touch the caps.
type renameBudgetPresetRequest struct {
	Name string `json:"name"`
}

// handleListBudgetPresets lists the household's saved budgets, newest first.
// Presets is always an array, never null.
func handleListBudgetPresets(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope, _ := RequestScope(r)
		presets, err := deps.BudgetPresets.List(r.Context(), scope.HouseholdID)
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		out := budgetPresetListResponse{Presets: make([]budgetPresetDTO, 0, len(presets))}
		for _, p := range presets {
			out.Presets = append(out.Presets, toBudgetPresetDTO(p))
		}
		WriteJSON(w, http.StatusOK, out)
	}
}

// handleCreateBudgetPreset saves a new budget and answers 201 with what was
// stored.
func handleCreateBudgetPreset(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope, _ := RequestScope(r)
		var req saveBudgetPresetRequest
		if !decodeJSONBodyLimit(w, r, &req, maxBudgetRequestBodyBytes) {
			return
		}
		preset, err := deps.BudgetPresets.Create(r.Context(), scope.HouseholdID, req.toInput())
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		WriteJSON(w, http.StatusCreated, budgetPresetResponse{Preset: toBudgetPresetDTO(preset)})
	}
}

// handleReplaceBudgetPreset overwrites a saved budget's name, income and
// lines. An id outside this household, or not a uuid at all, matches no row
// in the repository and answers the same 404 as one that never existed.
func handleReplaceBudgetPreset(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope, _ := RequestScope(r)
		var req saveBudgetPresetRequest
		if !decodeJSONBodyLimit(w, r, &req, maxBudgetRequestBodyBytes) {
			return
		}
		preset, err := deps.BudgetPresets.Replace(r.Context(), scope.HouseholdID, chi.URLParam(r, "id"), req.toInput())
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		WriteJSON(w, http.StatusOK, budgetPresetResponse{Preset: toBudgetPresetDTO(preset)})
	}
}

// handleRenameBudgetPreset changes only a saved budget's name.
func handleRenameBudgetPreset(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope, _ := RequestScope(r)
		var req renameBudgetPresetRequest
		if !decodeJSONBodyLimit(w, r, &req, maxBudgetRequestBodyBytes) {
			return
		}
		preset, err := deps.BudgetPresets.Rename(r.Context(), scope.HouseholdID, chi.URLParam(r, "id"), req.Name)
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		WriteJSON(w, http.StatusOK, budgetPresetResponse{Preset: toBudgetPresetDTO(preset)})
	}
}

// handleDeleteBudgetPreset removes a saved budget. 204 is the one status on
// this API allowed to carry no body; apiFetch does not parse it.
func handleDeleteBudgetPreset(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope, _ := RequestScope(r)
		if err := deps.BudgetPresets.Delete(r.Context(), scope.HouseholdID, chi.URLParam(r, "id")); err != nil {
			MapDomainError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func (req saveBudgetPresetRequest) toInput() usecase.BudgetPresetInput {
	lines := make([]usecase.BudgetLineInput, 0, len(req.Lines))
	for _, l := range req.Lines {
		lines = append(lines, usecase.BudgetLineInput{CategoryID: l.CategoryID, CapMinor: l.CapMinor})
	}
	return usecase.BudgetPresetInput{Name: req.Name, ExpectedIncomeMinor: req.ExpectedIncomeMinor, Lines: lines}
}

// toBudgetPresetDTO sums the caps without an overflow check: the service
// refuses any cap above domain.MaxAmountMinor, and even several hundred caps
// at that ceiling stay far inside int64.
func toBudgetPresetDTO(p domain.BudgetPreset) budgetPresetDTO {
	dto := budgetPresetDTO{
		ID:            p.ID,
		Name:          p.Name,
		Lines:         make([]budgetLineDTO, 0, len(p.Lines)),
		CategoryCount: len(p.Lines),
		CreatedAt:     p.CreatedAt,
		UpdatedAt:     p.UpdatedAt,
	}
	if p.ExpectedIncome != nil {
		amount := p.ExpectedIncome.Amount
		dto.ExpectedIncomeMinor = &amount
	}
	for _, line := range p.Lines {
		dto.Lines = append(dto.Lines, budgetLineDTO{CategoryID: line.CategoryID, CapMinor: line.Cap.Amount})
		dto.TotalMinor += line.Cap.Amount
	}
	return dto
}
