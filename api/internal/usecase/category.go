package usecase

import (
	"context"
	"strings"

	"github.com/andreasoentoro/hearth/api/internal/domain"
)

// CategoryService is the household's spending taxonomy: reading it, and the
// writes made on the Budget page and in every category picker -- add, rename,
// archive, restore. Transactions reads the same list this service seeds and
// writes.
type CategoryService struct {
	repo  CategoryRepository
	usage HouseholdUsage
}

func NewCategoryService(repo CategoryRepository, usage HouseholdUsage) *CategoryService {
	return &CategoryService{repo: repo, usage: usage}
}

// List returns the household's live categories, seeding the starter set first
// if it has none.
//
// A read that writes is deliberate: seeding at creation would burden
// SignupRepository.Provision's own transaction needlessly, and seeding on
// first write is too late -- the transaction modal needs a category list
// before the household's first transaction exists. So whatever needs the
// categories first creates them.
//
// That is not always this method. Everything that can be a household's first
// look at its categories must seed: BudgetService.Month does, because Overview
// asks for it before any page asks for this list, and Create does, before it
// checks a name.
//
// EnsureSeeded is idempotent and concurrency-safe (see its port doc), so
// calling it on every read costs one cheap count and nothing else.
func (s *CategoryService) List(ctx context.Context, householdID string) ([]domain.Category, error) {
	return s.ListFiltered(ctx, householdID, false)
}

// ListFiltered is List with control over whether archived rows come back
// too -- the Budget page and the category pickers need both, the
// Transactions filter only the live ones -- so this takes the includeArchived
// flag List hard-codes to false, rather than duplicating List's seeding.
func (s *CategoryService) ListFiltered(ctx context.Context, householdID string, includeArchived bool) ([]domain.Category, error) {
	if err := s.repo.EnsureSeeded(ctx, householdID, domain.StarterCategories()); err != nil {
		return nil, err
	}
	return s.repo.List(ctx, householdID, includeArchived)
}

// Create adds one category of either kind to a household's list.
//
// Names are unique ignoring capitals, archived rows included: "Pet food" and
// "pet food" would read as one category on screen. The starter set is seeded
// before the check, or a new household could create "groceries" and find the
// starter "Groceries" beside it later.
//
// This check is all that enforces the rule: the database's unique index
// compares names exactly. Two creates in the same instant whose names differ
// only in capitals can therefore both succeed. That is accepted: it is rare,
// and the household can rename or archive one of them.
//
// kind must already be a parsed domain.CategoryKind. The service does not
// default it, so a caller that forgets to choose fails to compile.
func (s *CategoryService) Create(ctx context.Context, householdID, name string, kind domain.CategoryKind) (domain.Category, error) {
	name, err := validateCategoryName(name)
	if err != nil {
		return domain.Category{}, err
	}
	if err := s.repo.EnsureSeeded(ctx, householdID, domain.StarterCategories()); err != nil {
		return domain.Category{}, err
	}
	if err := s.refuseTakenName(ctx, householdID, name, ""); err != nil {
		return domain.Category{}, err
	}
	if err := refuseAtCap(ctx, s.usage, householdID, domain.LimitCategories); err != nil {
		return domain.Category{}, err
	}
	return s.repo.Create(ctx, domain.Category{
		HouseholdID: householdID,
		Name:        name,
		Kind:        kind,
	})
}

// Rename changes a category's name only, with the same trim-then-refuse-
// empty and capitals-blind collision rules as Create, so the two cannot drift
// apart. A category may change its own capitals ("pet food" to "Pet food").
// A foreign id passes through untranslated as domain.ErrNotFound.
func (s *CategoryService) Rename(ctx context.Context, householdID, categoryID, name string) (domain.Category, error) {
	name, err := validateCategoryName(name)
	if err != nil {
		return domain.Category{}, err
	}
	if err := s.refuseTakenName(ctx, householdID, name, categoryID); err != nil {
		return domain.Category{}, err
	}
	return s.repo.Rename(ctx, householdID, categoryID, name)
}

// refuseTakenName returns domain.ErrCategoryNameTaken when another category
// of the household, live or archived, already has this name.
func (s *CategoryService) refuseTakenName(ctx context.Context, householdID, name, exceptID string) error {
	all, err := s.repo.List(ctx, householdID, true)
	if err != nil {
		return err
	}
	if nameHeldByAnother(all, name, exceptID) {
		return domain.ErrCategoryNameTaken
	}
	return nil
}

// nameHeldByAnother reports whether any category other than exceptID has this
// name, ignoring capitals. Pass an empty exceptID when creating.
func nameHeldByAnother(categories []domain.Category, name, exceptID string) bool {
	for _, c := range categories {
		if c.ID != exceptID && strings.EqualFold(c.Name, name) {
			return true
		}
	}
	return false
}

// Archive retires a category without deleting it, so every transaction and
// budget line that references it keeps its name. domain.ErrNotFound passes
// through untranslated for an id outside this household.
func (s *CategoryService) Archive(ctx context.Context, householdID, categoryID string) (domain.Category, error) {
	return s.repo.SetArchived(ctx, householdID, categoryID, true)
}

// Restore reverses Archive. Same not-found contract.
func (s *CategoryService) Restore(ctx context.Context, householdID, categoryID string) (domain.Category, error) {
	return s.repo.SetArchived(ctx, householdID, categoryID, false)
}

// validateCategoryName trims surrounding whitespace and refuses an empty
// result, the shared rule Create and Rename both apply.
func validateCategoryName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", domain.ErrCategoryNameRequired
	}
	if err := domain.CheckTextLength(domain.TextName, name, domain.MaxNameLen); err != nil {
		return "", err
	}
	return name, nil
}
