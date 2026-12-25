package usecase_test

import (
	"context"
	"errors"
	"testing"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// The modal needs a category list before the household's first transaction
// exists, which is why the read is what seeds. A first-run household must
// never be shown an empty dropdown.
func TestListSeedsTheStarterSetForAHouseholdWithNone(t *testing.T) {
	repo := &fakeCategoryRepo{}
	svc := usecase.NewCategoryService(repo, newUsageDouble())

	got, err := svc.List(context.Background(), "house-1")
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(got) != len(domain.StarterCategories()) {
		t.Fatalf("got %d categories on first read, want the starter set of %d",
			len(got), len(domain.StarterCategories()))
	}
	if repo.seeds != 1 {
		t.Fatalf("seeded %d times on one read, want 1", repo.seeds)
	}
}

func TestListDoesNotReseedAHouseholdThatAlreadyHasCategories(t *testing.T) {
	repo := &fakeCategoryRepo{}
	svc := usecase.NewCategoryService(repo, newUsageDouble())
	ctx := context.Background()

	if _, err := svc.List(ctx, "house-1"); err != nil {
		t.Fatalf("first list: %v", err)
	}
	if _, err := svc.List(ctx, "house-1"); err != nil {
		t.Fatalf("second list: %v", err)
	}
	if repo.seeds != 1 {
		t.Fatalf("seeded %d times across two reads, want 1", repo.seeds)
	}
}

// TestCreateSeedsTheStarterSetBeforeItChecksTheName: a household whose very
// first act is to create "groceries" must not end up with "Groceries" beside
// it once the starter set arrives.
func TestCreateSeedsTheStarterSetBeforeItChecksTheName(t *testing.T) {
	ctx := context.Background()
	repo := &fakeCategoryRepo{}
	svc := usecase.NewCategoryService(repo, newUsageDouble())

	if _, err := svc.Create(ctx, "house-1", "groceries", domain.CategoryExpense); !errors.Is(err, domain.ErrCategoryNameTaken) {
		t.Fatalf("create %q first of all: err = %v, want ErrCategoryNameTaken", "groceries", err)
	}
	if _, err := svc.Create(ctx, "house-1", "Pet food", domain.CategoryExpense); err != nil {
		t.Fatalf("create a name of its own: %v", err)
	}
	all, err := svc.List(ctx, "house-1")
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if want := len(domain.StarterCategories()) + 1; len(all) != want {
		t.Fatalf("got %d categories, want the starter set and one more: %d", len(all), want)
	}
}

// TestCreateTrimsWhitespaceAndRefusesEmptyName mirrors
// AccountService.validate: trim before the empty check, so "  " and "" are
// both refused rather than saving a blank-named category.
func TestCreateTrimsWhitespaceAndRefusesEmptyName(t *testing.T) {
	repo := &fakeCategoryRepo{}
	svc := usecase.NewCategoryService(repo, newUsageDouble())
	ctx := context.Background()

	got, err := svc.Create(ctx, "house-1", "  Streaming  ", domain.CategoryExpense)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if got.Name != "Streaming" {
		t.Fatalf("name = %q, want trimmed %q", got.Name, "Streaming")
	}

	for _, name := range []string{"", "   "} {
		if _, err := svc.Create(ctx, "house-1", name, domain.CategoryExpense); !errors.Is(err, domain.ErrCategoryNameRequired) {
			t.Fatalf("create(%q): err = %v, want ErrCategoryNameRequired", name, err)
		}
	}
}

// TestCreateCategoryTakesTheKindItIsGiven pins that the caller chooses
// between a spending and an income category; the service does not coerce.
func TestCreateCategoryTakesTheKindItIsGiven(t *testing.T) {
	for _, kind := range []domain.CategoryKind{domain.CategoryExpense, domain.CategoryIncome} {
		repo := &fakeCategoryRepo{}
		svc := usecase.NewCategoryService(repo, newUsageDouble())

		got, err := svc.Create(context.Background(), "house-1", "Streaming", kind)
		if err != nil {
			t.Fatalf("create %s: %v", kind, err)
		}
		if got.Kind != kind {
			t.Fatalf("kind = %q, want %q", got.Kind, kind)
		}
	}
}

// TestCategoryNamesCollideIgnoringCapitals pins that "pet FOOD" is the same
// name as "Pet food", whether the existing one is archived or of the other
// kind. The database's unique index is case-sensitive, so the service owns
// this rule.
func TestCategoryNamesCollideIgnoringCapitals(t *testing.T) {
	ctx := context.Background()
	cases := []struct {
		name     string
		archived bool
		existing domain.CategoryKind
		creating domain.CategoryKind
	}{
		{"live, same kind", false, domain.CategoryExpense, domain.CategoryExpense},
		{"archived", true, domain.CategoryExpense, domain.CategoryExpense},
		{"other kind", false, domain.CategoryIncome, domain.CategoryExpense},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			svc := usecase.NewCategoryService(&fakeCategoryRepo{}, newUsageDouble())
			first, err := svc.Create(ctx, "house-1", "Pet food", tc.existing)
			if err != nil {
				t.Fatalf("first create: %v", err)
			}
			if tc.archived {
				if _, err := svc.Archive(ctx, "house-1", first.ID); err != nil {
					t.Fatalf("archive: %v", err)
				}
			}
			if _, err := svc.Create(ctx, "house-1", "pet FOOD", tc.creating); !errors.Is(err, domain.ErrCategoryNameTaken) {
				t.Fatalf("err = %v, want ErrCategoryNameTaken", err)
			}
		})
	}
}

// TestRenameMayChangeOnlyItsOwnCapitals pins that a category does not
// collide with itself, while another category's name stays off limits in any
// capitals.
func TestRenameMayChangeOnlyItsOwnCapitals(t *testing.T) {
	ctx := context.Background()
	svc := usecase.NewCategoryService(&fakeCategoryRepo{}, newUsageDouble())
	petFood, err := svc.Create(ctx, "house-1", "pet food", domain.CategoryExpense)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	other, err := svc.Create(ctx, "house-1", "Vet", domain.CategoryExpense)
	if err != nil {
		t.Fatalf("create other: %v", err)
	}

	renamed, err := svc.Rename(ctx, "house-1", petFood.ID, "Pet food")
	if err != nil || renamed.Name != "Pet food" {
		t.Fatalf("recapitalise own name: %q, %v", renamed.Name, err)
	}
	if _, err := svc.Rename(ctx, "house-1", other.ID, "PET FOOD"); !errors.Is(err, domain.ErrCategoryNameTaken) {
		t.Fatalf("rename onto another's name: err = %v, want ErrCategoryNameTaken", err)
	}
}

// TestCreateCategoryCollisionPassesThroughUntranslated: the service must
// not wrap or swallow the collision sentinel -- the handler maps
// domain.ErrCategoryNameTaken to a 409 by identity, so errors.Is must hold.
func TestCreateCategoryCollisionPassesThroughUntranslated(t *testing.T) {
	repo := &fakeCategoryRepo{}
	svc := usecase.NewCategoryService(repo, newUsageDouble())
	ctx := context.Background()

	if _, err := svc.Create(ctx, "house-1", "Pet food", domain.CategoryExpense); err != nil {
		t.Fatalf("first create: %v", err)
	}
	if _, err := svc.Create(ctx, "house-1", "Pet food", domain.CategoryExpense); !errors.Is(err, domain.ErrCategoryNameTaken) {
		t.Fatalf("second create: err = %v, want ErrCategoryNameTaken", err)
	}
}

// TestRenameTrimsWhitespaceAndRefusesEmptyName mirrors Create's validation --
// the two must not drift, the same reasoning AccountService.validate's own
// comment gives for sharing one check between Create and Update.
func TestRenameTrimsWhitespaceAndRefusesEmptyName(t *testing.T) {
	repo := &fakeCategoryRepo{}
	svc := usecase.NewCategoryService(repo, newUsageDouble())
	ctx := context.Background()

	created, err := svc.Create(ctx, "house-1", "Streaming", domain.CategoryExpense)
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	got, err := svc.Rename(ctx, "house-1", created.ID, "  Podcasts  ")
	if err != nil {
		t.Fatalf("rename: %v", err)
	}
	if got.Name != "Podcasts" {
		t.Fatalf("name = %q, want trimmed %q", got.Name, "Podcasts")
	}

	if _, err := svc.Rename(ctx, "house-1", created.ID, "   "); !errors.Is(err, domain.ErrCategoryNameRequired) {
		t.Fatalf("rename to blank: err = %v, want ErrCategoryNameRequired", err)
	}
}

// TestRenameNotFoundPassesThroughUntranslated asserts a category id from
// another household -- or one that never existed -- surfaces as
// domain.ErrNotFound with errors.Is still true, not a generic failure.
func TestRenameNotFoundPassesThroughUntranslated(t *testing.T) {
	repo := &fakeCategoryRepo{}
	svc := usecase.NewCategoryService(repo, newUsageDouble())

	_, err := svc.Rename(context.Background(), "house-1", "does-not-exist", "New name")
	if !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("rename unknown id: err = %v, want ErrNotFound", err)
	}
}

// TestArchiveThenRestoreRoundTrips pins that Archive and Restore are thin
// orchestration over SetArchived -- nothing here re-validates the name or
// touches sort order, only the archived_at flip the repository already owns.
func TestArchiveThenRestoreRoundTrips(t *testing.T) {
	repo := &fakeCategoryRepo{}
	svc := usecase.NewCategoryService(repo, newUsageDouble())
	ctx := context.Background()

	created, err := svc.Create(ctx, "house-1", "Streaming", domain.CategoryExpense)
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	archived, err := svc.Archive(ctx, "house-1", created.ID)
	if err != nil {
		t.Fatalf("archive: %v", err)
	}
	if !archived.IsArchived() {
		t.Fatalf("archived.IsArchived() = false, want true")
	}

	restored, err := svc.Restore(ctx, "house-1", created.ID)
	if err != nil {
		t.Fatalf("restore: %v", err)
	}
	if restored.IsArchived() {
		t.Fatalf("restored.IsArchived() = true, want false")
	}
}

// TestArchiveNotFoundPassesThroughUntranslated covers Archive and Restore's
// shared not-found path the same way Rename's does.
func TestArchiveNotFoundPassesThroughUntranslated(t *testing.T) {
	repo := &fakeCategoryRepo{}
	ctx := context.Background()

	if _, err := repo.Create(ctx, domain.Category{HouseholdID: "house-2", Name: "Other household", Kind: domain.CategoryExpense}); err != nil {
		t.Fatalf("seed other household: %v", err)
	}
	other, err := repo.List(ctx, "house-2", false)
	if err != nil || len(other) != 1 {
		t.Fatalf("list other household: %v, %d rows", err, len(other))
	}

	svc := usecase.NewCategoryService(repo, newUsageDouble())
	if _, err := svc.Archive(ctx, "house-1", other[0].ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("archive across households: err = %v, want ErrNotFound", err)
	}
	if _, err := svc.Restore(ctx, "house-1", other[0].ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("restore across households: err = %v, want ErrNotFound", err)
	}
}
