package domain_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/andreasoentoro/hearth/api/internal/domain"
)

func TestNormaliseBudgetPresetNameTrims(t *testing.T) {
	got, err := domain.NormaliseBudgetPresetName("  Normal month ")
	if err != nil {
		t.Fatalf("err = %v, want nil", err)
	}
	if got != "Normal month" {
		t.Fatalf("got %q, want %q", got, "Normal month")
	}
}

func TestNormaliseBudgetPresetNameRefusesBlank(t *testing.T) {
	_, err := domain.NormaliseBudgetPresetName("   ")
	if !errors.Is(err, domain.ErrBudgetPresetNameRequired) {
		t.Fatalf("err = %v, want ErrBudgetPresetNameRequired", err)
	}
}

// Characters, not bytes: "预" is three bytes, so a byte count would refuse
// a name a third of the length the field promises.
func TestNormaliseBudgetPresetNameCountsCharactersNotBytes(t *testing.T) {
	if _, err := domain.NormaliseBudgetPresetName(strings.Repeat("预", 80)); err != nil {
		t.Fatalf("80 characters refused: %v", err)
	}
	_, err := domain.NormaliseBudgetPresetName(strings.Repeat("预", 81))
	if !errors.Is(err, domain.ErrTextTooLong) {
		t.Fatalf("81 characters: err = %v, want ErrTextTooLong", err)
	}
	var tooLong *domain.TextTooLongError
	if !errors.As(err, &tooLong) || tooLong.Field != domain.TextName || tooLong.Max != domain.MaxNameLen {
		t.Fatalf("err = %#v, want a TextTooLongError for a name at %d", err, domain.MaxNameLen)
	}
}
