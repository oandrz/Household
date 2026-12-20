package domain

import (
	"strings"
	"time"
)

// BudgetPreset is a saved budget: a named set of caps and an expected income
// that a household can load into any month. It is a plan, not a record. A
// month loaded from it copies the caps, so no month refers back to a preset,
// and changing or deleting one never changes a month already saved.
//
// Amounts are in the household's primary currency, the same as Budget's:
// there is no currency of its own to store.
type BudgetPreset struct {
	ID             string
	HouseholdID    string
	Name           string
	ExpectedIncome *Money // nil = not given; never stored as zero
	Lines          []BudgetLine
	CreatedAt      time.Time
	UpdatedAt      time.Time
}

// NormaliseBudgetPresetName returns the name as it will be stored: trimmed of
// surrounding space. A blank name is ErrBudgetPresetNameRequired, and one
// longer than MaxNameLen characters is a *TextTooLongError for TextName. The
// length is counted on the trimmed name because that is the stored string,
// which the database CHECK measures too.
func NormaliseBudgetPresetName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if name == "" {
		return "", ErrBudgetPresetNameRequired
	}
	if err := CheckTextLength(TextName, name, MaxNameLen); err != nil {
		return "", err
	}
	return name, nil
}
