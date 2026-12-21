package usecase_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

type budgetPresetFixture struct {
	svc     *usecase.BudgetPresetService
	presets *fakeBudgetPresetRepo
	usage   *usageDouble
}

func newBudgetPresetFixture(t *testing.T) *budgetPresetFixture {
	t.Helper()
	households := newHouseholdDouble()
	households.put(domain.Household{ID: "house-1", PrimaryCurrency: "SGD"})
	presets := newFakeBudgetPresetRepo()
	usage := newUsageDouble()
	svc := usecase.NewBudgetPresetService(usecase.BudgetPresetDeps{
		Usage: usage, Presets: presets, Households: households,
	})
	return &budgetPresetFixture{svc: svc, presets: presets, usage: usage}
}

func presetInput(name string, incomeMinor int64, lines ...usecase.BudgetLineInput) usecase.BudgetPresetInput {
	return usecase.BudgetPresetInput{Name: name, ExpectedIncomeMinor: &incomeMinor, Lines: lines}
}

func TestBudgetPresetCreateTrimsTheNameAndStoresPrimaryCurrency(t *testing.T) {
	f := newBudgetPresetFixture(t)

	got, err := f.svc.Create(context.Background(), "house-1", presetInput("  Normal month ", 900000,
		usecase.BudgetLineInput{CategoryID: "cat-groceries", CapMinor: 50000},
		usecase.BudgetLineInput{CategoryID: "cat-dining", CapMinor: 20000},
	))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if got.Name != "Normal month" {
		t.Errorf("Name = %q, want %q", got.Name, "Normal month")
	}
	if got.ExpectedIncome == nil || got.ExpectedIncome.Amount != 900000 || got.ExpectedIncome.Currency != "SGD" {
		t.Errorf("ExpectedIncome = %+v, want 900000 SGD", got.ExpectedIncome)
	}
	if len(got.Lines) != 2 {
		t.Fatalf("got %d lines, want 2", len(got.Lines))
	}
	for _, l := range got.Lines {
		if l.Cap.Currency != "SGD" {
			t.Errorf("line %s currency = %q, want SGD", l.CategoryID, l.Cap.Currency)
		}
	}
}

func TestBudgetPresetCreateRefusesBeforeWriting(t *testing.T) {
	cases := []struct {
		name string
		in   usecase.BudgetPresetInput
		want error
	}{
		{"blank name", presetInput("   ", 0), domain.ErrBudgetPresetNameRequired},
		{"81-character name", presetInput(strings.Repeat("a", 81), 0), domain.ErrTextTooLong},
		{"negative income", presetInput("Plan", -1), domain.ErrBudgetIncomeNegative},
		{"negative cap", presetInput("Plan", 0, usecase.BudgetLineInput{CategoryID: "c1", CapMinor: -1}), domain.ErrBudgetCapNegative},
		{"cap too large", presetInput("Plan", 0, usecase.BudgetLineInput{CategoryID: "c1", CapMinor: domain.MaxAmountMinor + 1}), domain.ErrAmountTooLarge},
		{"duplicate category", presetInput("Plan", 0,
			usecase.BudgetLineInput{CategoryID: "c1", CapMinor: 1},
			usecase.BudgetLineInput{CategoryID: "c1", CapMinor: 2}), domain.ErrBudgetLineDuplicate},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := newBudgetPresetFixture(t)
			_, err := f.svc.Create(context.Background(), "house-1", tc.in)
			if !errors.Is(err, tc.want) {
				t.Errorf("err = %v, want %v", err, tc.want)
			}
			if f.presets.writes != 0 {
				t.Errorf("repository saw %d writes, want 0", f.presets.writes)
			}
		})
	}
}

func TestBudgetPresetCreateRefusesAtTheLimit(t *testing.T) {
	f := newBudgetPresetFixture(t)
	f.usage.set(domain.LimitBudgetPresets, 200)

	_, err := f.svc.Create(context.Background(), "house-1", presetInput("One more", 0))
	if !errors.Is(err, domain.ErrLimitReached) {
		t.Fatalf("err = %v, want ErrLimitReached", err)
	}
	if f.presets.writes != 0 {
		t.Errorf("repository saw %d writes, want 0", f.presets.writes)
	}
}

func TestBudgetPresetReplaceAndRenameValidateTheSameWay(t *testing.T) {
	f := newBudgetPresetFixture(t)
	ctx := context.Background()
	made, err := f.svc.Create(ctx, "house-1", presetInput("Plan", 100))
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	writesBefore := f.presets.writes

	_, err = f.svc.Replace(ctx, "house-1", made.ID, presetInput("Plan", 100, usecase.BudgetLineInput{CategoryID: "c1", CapMinor: -5}))
	if !errors.Is(err, domain.ErrBudgetCapNegative) {
		t.Errorf("Replace with a negative cap: err = %v, want ErrBudgetCapNegative", err)
	}
	_, err = f.svc.Rename(ctx, "house-1", made.ID, "  ")
	if !errors.Is(err, domain.ErrBudgetPresetNameRequired) {
		t.Errorf("Rename to blank: err = %v, want ErrBudgetPresetNameRequired", err)
	}
	if f.presets.writes != writesBefore {
		t.Errorf("a refused Replace or Rename reached the repository")
	}
}

func TestBudgetPresetReplaceAndRenameWorkAtTheLimit(t *testing.T) {
	f := newBudgetPresetFixture(t)
	ctx := context.Background()
	made, err := f.svc.Create(ctx, "house-1", presetInput("Plan", 100))
	if err != nil {
		t.Fatalf("seed: %v", err)
	}
	f.usage.set(domain.LimitBudgetPresets, 200)

	if _, err := f.svc.Replace(ctx, "house-1", made.ID, presetInput("Plan 2", 200)); err != nil {
		t.Errorf("Replace at the limit: %v", err)
	}
	renamed, err := f.svc.Rename(ctx, "house-1", made.ID, " Plan 3 ")
	if err != nil || renamed.Name != "Plan 3" {
		t.Errorf("Rename at the limit = %+v, %v; want name %q", renamed, err, "Plan 3")
	}
}

func TestBudgetPresetListAndDeleteAreScopedToTheHousehold(t *testing.T) {
	f := newBudgetPresetFixture(t)
	ctx := context.Background()
	made, err := f.svc.Create(ctx, "house-1", presetInput("Plan", 100))
	if err != nil {
		t.Fatalf("seed: %v", err)
	}

	if got, err := f.svc.List(ctx, "house-2"); err != nil || len(got) != 0 {
		t.Errorf("List for another household = %v, %v; want empty", got, err)
	}
	if err := f.svc.Delete(ctx, "house-2", made.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Delete from another household: err = %v, want ErrNotFound", err)
	}
	if err := f.svc.Delete(ctx, "house-1", made.ID); err != nil {
		t.Errorf("Delete: %v", err)
	}
}
