package usecase

import (
	"context"

	"github.com/andreasoentoro/hearth/api/internal/domain"
)

// BudgetPresetInput is what a caller supplies to save or overwrite a saved
// budget. ExpectedIncomeMinor nil means "not given", never zero. Amounts are
// in the household's primary currency, which the service attaches.
type BudgetPresetInput struct {
	Name                string
	ExpectedIncomeMinor *int64
	Lines               []BudgetLineInput
}

// BudgetPresetDeps gathers the ports BudgetPresetService needs.
type BudgetPresetDeps struct {
	Usage      HouseholdUsage
	Presets    BudgetPresetRepository
	Households HouseholdRepository
}

// BudgetPresetService keeps a household's saved budgets: named sets of caps
// that can be loaded into a month. It takes no actor: who may change a
// household's budgets is decided at the HTTP edge (ADR 8). It checks only
// what is valid, and it checks it all before the repository is called.
//
// It shares validateBudgetAmounts and buildBudgetLines with BudgetService,
// so a saved budget and a month's budget can never disagree about what a
// valid cap is.
type BudgetPresetService struct {
	d BudgetPresetDeps
}

// NewBudgetPresetService wires the service to its ports.
func NewBudgetPresetService(d BudgetPresetDeps) *BudgetPresetService {
	return &BudgetPresetService{d: d}
}

// List returns the household's saved budgets, newest first.
func (s *BudgetPresetService) List(ctx context.Context, householdID string) ([]domain.BudgetPreset, error) {
	return s.d.Presets.List(ctx, householdID)
}

// Create saves a new budget. Refusals, in order: the name, the amounts, then
// the household's cap on saved budgets (domain.LimitBudgetPresets). A name
// already in use is the repository's domain.ErrBudgetPresetNameTaken.
func (s *BudgetPresetService) Create(ctx context.Context, householdID string, in BudgetPresetInput) (domain.BudgetPreset, error) {
	preset, err := s.validated(ctx, householdID, in)
	if err != nil {
		return domain.BudgetPreset{}, err
	}
	if err := refuseAtCap(ctx, s.d.Usage, householdID, domain.LimitBudgetPresets); err != nil {
		return domain.BudgetPreset{}, err
	}
	return s.d.Presets.Create(ctx, preset)
}

// Replace overwrites a saved budget's name, income and lines wholesale. It
// does not check the household's cap: replacing adds no row.
func (s *BudgetPresetService) Replace(ctx context.Context, householdID, presetID string, in BudgetPresetInput) (domain.BudgetPreset, error) {
	preset, err := s.validated(ctx, householdID, in)
	if err != nil {
		return domain.BudgetPreset{}, err
	}
	preset.ID = presetID
	return s.d.Presets.Replace(ctx, preset)
}

// Rename changes only a saved budget's name. Like Replace it ignores the cap.
func (s *BudgetPresetService) Rename(ctx context.Context, householdID, presetID, name string) (domain.BudgetPreset, error) {
	normalised, err := domain.NormaliseBudgetPresetName(name)
	if err != nil {
		return domain.BudgetPreset{}, err
	}
	return s.d.Presets.Rename(ctx, householdID, presetID, normalised)
}

// Delete removes a saved budget. Months loaded from it keep their caps.
func (s *BudgetPresetService) Delete(ctx context.Context, householdID, presetID string) error {
	return s.d.Presets.Delete(ctx, householdID, presetID)
}

// validated checks the name and amounts, then builds the preset in the
// household's primary currency. Create and Replace share it so they refuse
// the same inputs. It reads the household only after the cheap checks pass.
func (s *BudgetPresetService) validated(ctx context.Context, householdID string, in BudgetPresetInput) (domain.BudgetPreset, error) {
	name, err := domain.NormaliseBudgetPresetName(in.Name)
	if err != nil {
		return domain.BudgetPreset{}, err
	}
	if err := validateBudgetAmounts(in.ExpectedIncomeMinor, in.Lines); err != nil {
		return domain.BudgetPreset{}, err
	}
	return s.build(ctx, householdID, name, in)
}

func (s *BudgetPresetService) build(ctx context.Context, householdID, name string, in BudgetPresetInput) (domain.BudgetPreset, error) {
	household, err := s.d.Households.Get(ctx, householdID)
	if err != nil {
		return domain.BudgetPreset{}, err
	}
	primary := household.PrimaryCurrency

	preset := domain.BudgetPreset{HouseholdID: householdID, Name: name}
	if in.ExpectedIncomeMinor != nil {
		income, err := domain.NewMoney(*in.ExpectedIncomeMinor, primary)
		if err != nil {
			return domain.BudgetPreset{}, err
		}
		preset.ExpectedIncome = &income
	}
	lines, err := buildBudgetLines(in.Lines, primary)
	if err != nil {
		return domain.BudgetPreset{}, err
	}
	preset.Lines = lines
	return preset, nil
}
