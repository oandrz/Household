package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres/sqlcgen"
	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

var _ usecase.BudgetPresetRepository = (*BudgetPresetRepo)(nil)

// BudgetPresetRepo keeps the pool alongside *sqlcgen.Queries, as BudgetRepo
// does, because Create and Replace begin their own transactions.
type BudgetPresetRepo struct {
	q    *sqlcgen.Queries
	pool *pgxpool.Pool
}

func NewBudgetPresetRepo(db *DB) *BudgetPresetRepo {
	return &BudgetPresetRepo{q: sqlcgen.New(db.Pool()), pool: db.Pool()}
}

// List reads the presets, then every one of their lines in a single query,
// rather than one lines query per preset.
func (r *BudgetPresetRepo) List(ctx context.Context, householdID string) ([]domain.BudgetPreset, error) {
	rows, err := r.q.ListBudgetPresets(ctx, uuid(householdID))
	if err != nil {
		return nil, translate(err, "list budget presets")
	}
	if len(rows) == 0 {
		return []domain.BudgetPreset{}, nil
	}

	ids := make([]pgtype.UUID, len(rows))
	for i, row := range rows {
		ids[i] = row.ID
	}
	lineRows, err := r.q.ListBudgetPresetLinesForPresets(ctx, ids)
	if err != nil {
		return nil, translate(err, "list budget preset lines for presets")
	}
	// Every preset here is one household's, so they share one currency.
	currency := rows[0].PrimaryCurrency
	linesByPreset := make(map[pgtype.UUID][]domain.BudgetLine, len(rows))
	for _, l := range lineRows {
		linesByPreset[l.PresetID] = append(linesByPreset[l.PresetID], domain.BudgetLine{
			CategoryID: uuidToString(l.CategoryID),
			Cap:        domain.Money{Amount: l.CapMinor, Currency: currency},
		})
	}

	out := make([]domain.BudgetPreset, len(rows))
	for i, row := range rows {
		// ListBudgetPresets and GetBudgetPreset select the same columns, so
		// one converter serves both; this conversion stops compiling if the
		// two queries ever drift apart.
		out[i] = toBudgetPreset(sqlcgen.GetBudgetPresetRow(row), linesByPreset[row.ID])
	}
	return out, nil
}

func (r *BudgetPresetRepo) Get(ctx context.Context, householdID, presetID string) (domain.BudgetPreset, error) {
	return loadBudgetPreset(ctx, r.q, householdID, presetID)
}

// Create checks the lines' categories, inserts the preset and its lines, and
// reads the result back, all in one transaction: a failure at any step
// writes nothing.
func (r *BudgetPresetRepo) Create(ctx context.Context, p domain.BudgetPreset) (domain.BudgetPreset, error) {
	var result domain.BudgetPreset
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		q := r.q.WithTx(tx)
		if err := validateLineCategories(ctx, q, p.HouseholdID, p.Lines); err != nil {
			return err
		}
		id, err := q.InsertBudgetPreset(ctx, sqlcgen.InsertBudgetPresetParams{
			HouseholdID:         uuid(p.HouseholdID),
			Name:                p.Name,
			ExpectedIncomeMinor: expectedIncomeMinor(p.ExpectedIncome),
		})
		if err != nil {
			return translate(err, "insert budget preset")
		}
		if err := insertBudgetPresetLines(ctx, q, id, p.Lines); err != nil {
			return err
		}
		result, err = loadBudgetPreset(ctx, q, p.HouseholdID, uuidToString(id))
		return err
	})
	if err != nil {
		return domain.BudgetPreset{}, err
	}
	return result, nil
}

// Replace overwrites the preset wholesale in one transaction: categories
// checked, the parent row updated (which is where another household's id
// finds nothing), every old line deleted, the new ones inserted. pgx.BeginFunc
// rolls all of it back on any failure, so a preset is never left with a new
// name and half its old lines.
func (r *BudgetPresetRepo) Replace(ctx context.Context, p domain.BudgetPreset) (domain.BudgetPreset, error) {
	var result domain.BudgetPreset
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		q := r.q.WithTx(tx)
		if err := validateLineCategories(ctx, q, p.HouseholdID, p.Lines); err != nil {
			return err
		}
		id, err := q.UpdateBudgetPreset(ctx, sqlcgen.UpdateBudgetPresetParams{
			ID:                  uuid(p.ID),
			HouseholdID:         uuid(p.HouseholdID),
			Name:                p.Name,
			ExpectedIncomeMinor: expectedIncomeMinor(p.ExpectedIncome),
		})
		if err != nil {
			return translate(err, "update budget preset")
		}
		if err := q.DeleteBudgetPresetLines(ctx, id); err != nil {
			return translate(err, "delete budget preset lines")
		}
		if err := insertBudgetPresetLines(ctx, q, id, p.Lines); err != nil {
			return err
		}
		result, err = loadBudgetPreset(ctx, q, p.HouseholdID, p.ID)
		return err
	})
	if err != nil {
		return domain.BudgetPreset{}, err
	}
	return result, nil
}

// Rename is two statements, the update and the read back, in one
// transaction so the preset it returns is the one it renamed.
func (r *BudgetPresetRepo) Rename(ctx context.Context, householdID, presetID, name string) (domain.BudgetPreset, error) {
	var result domain.BudgetPreset
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		q := r.q.WithTx(tx)
		if _, err := q.RenameBudgetPreset(ctx, sqlcgen.RenameBudgetPresetParams{
			ID:          uuid(presetID),
			HouseholdID: uuid(householdID),
			Name:        name,
		}); err != nil {
			return translate(err, "rename budget preset")
		}
		var err error
		result, err = loadBudgetPreset(ctx, q, householdID, presetID)
		return err
	})
	if err != nil {
		return domain.BudgetPreset{}, err
	}
	return result, nil
}

// Delete removes the preset; ON DELETE CASCADE removes its lines in the same
// statement.
func (r *BudgetPresetRepo) Delete(ctx context.Context, householdID, presetID string) error {
	n, err := r.q.DeleteBudgetPreset(ctx, sqlcgen.DeleteBudgetPresetParams{
		ID:          uuid(presetID),
		HouseholdID: uuid(householdID),
	})
	if err != nil {
		return translate(err, "delete budget preset")
	}
	if n == 0 {
		return domain.ErrNotFound
	}
	return nil
}

// insertBudgetPresetLines writes one row per line. Every error goes through
// translate: a category repeated in lines passes validateLineCategories
// (which deduplicates) and only fails here, on UNIQUE (preset_id,
// category_id), so this is where a driver error could otherwise escape.
func insertBudgetPresetLines(ctx context.Context, q *sqlcgen.Queries, presetID pgtype.UUID, lines []domain.BudgetLine) error {
	for _, line := range lines {
		if err := q.InsertBudgetPresetLine(ctx, sqlcgen.InsertBudgetPresetLineParams{
			PresetID:   presetID,
			CategoryID: uuid(line.CategoryID),
			CapMinor:   line.Cap.Amount,
		}); err != nil {
			return translate(err, "insert budget preset line")
		}
	}
	return nil
}

// loadBudgetPreset is the one place a preset row and its lines become a
// domain.BudgetPreset. Create, Replace and Rename call it inside their
// transactions, so what they return is what was stored, in the household's
// currency as read at write time, not the caller's input echoed back.
func loadBudgetPreset(ctx context.Context, q *sqlcgen.Queries, householdID, presetID string) (domain.BudgetPreset, error) {
	row, err := q.GetBudgetPreset(ctx, sqlcgen.GetBudgetPresetParams{
		ID:          uuid(presetID),
		HouseholdID: uuid(householdID),
	})
	if err != nil {
		return domain.BudgetPreset{}, translate(err, "get budget preset")
	}
	lineRows, err := q.ListBudgetPresetLines(ctx, row.ID)
	if err != nil {
		return domain.BudgetPreset{}, translate(err, "list budget preset lines")
	}
	lines := make([]domain.BudgetLine, len(lineRows))
	for i, l := range lineRows {
		lines[i] = domain.BudgetLine{
			CategoryID: uuidToString(l.CategoryID),
			Cap:        domain.Money{Amount: l.CapMinor, Currency: row.PrimaryCurrency},
		}
	}
	return toBudgetPreset(row, lines), nil
}

// toBudgetPreset gives a preset with no lines an empty slice, never nil, so
// List and Get answer the same shape for the same preset.
func toBudgetPreset(row sqlcgen.GetBudgetPresetRow, lines []domain.BudgetLine) domain.BudgetPreset {
	if lines == nil {
		lines = []domain.BudgetLine{}
	}
	p := domain.BudgetPreset{
		ID:          uuidToString(row.ID),
		HouseholdID: uuidToString(row.HouseholdID),
		Name:        row.Name,
		Lines:       lines,
		CreatedAt:   timeOf(row.CreatedAt),
		UpdatedAt:   timeOf(row.UpdatedAt),
	}
	if row.ExpectedIncomeMinor != nil {
		p.ExpectedIncome = &domain.Money{Amount: *row.ExpectedIncomeMinor, Currency: row.PrimaryCurrency}
	}
	return p
}
