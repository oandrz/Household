-- Saved budgets (budget_presets). Their amounts carry no currency column,
-- like budgets, so every read that turns a row into Money joins the
-- household's primary currency.

-- name: ListBudgetPresets :many
SELECT p.id, p.household_id, p.name, p.expected_income_minor, h.primary_currency, p.created_at, p.updated_at
FROM budget_presets p
JOIN households h ON h.id = p.household_id
WHERE p.household_id = $1
ORDER BY p.created_at DESC, p.id DESC;

-- name: ListBudgetPresetLinesForPresets :many
SELECT preset_id, category_id, cap_minor FROM budget_preset_lines
WHERE preset_id = ANY(sqlc.arg(preset_ids)::uuid[])
ORDER BY preset_id, category_id;

-- GetBudgetPreset matches on household_id as well as id, so another
-- household's preset id finds no row and reads as domain.ErrNotFound.
-- name: GetBudgetPreset :one
SELECT p.id, p.household_id, p.name, p.expected_income_minor, h.primary_currency, p.created_at, p.updated_at
FROM budget_presets p
JOIN households h ON h.id = p.household_id
WHERE p.id = $1 AND p.household_id = $2;

-- name: ListBudgetPresetLines :many
SELECT category_id, cap_minor FROM budget_preset_lines WHERE preset_id = $1 ORDER BY category_id;

-- name: InsertBudgetPreset :one
INSERT INTO budget_presets (household_id, name, expected_income_minor)
VALUES ($1, $2, $3)
RETURNING id;

-- UpdateBudgetPreset matches on household_id as well as id, so another
-- household's preset updates nothing: zero rows reads as domain.ErrNotFound
-- and the caller's transaction rolls back.
-- name: UpdateBudgetPreset :one
UPDATE budget_presets
   SET name = $3, expected_income_minor = $4, updated_at = now()
 WHERE id = $1 AND household_id = $2
RETURNING id;

-- RenameBudgetPreset is UpdateBudgetPreset for the name alone, scoped the
-- same way.
-- name: RenameBudgetPreset :one
UPDATE budget_presets
   SET name = $3, updated_at = now()
 WHERE id = $1 AND household_id = $2
RETURNING id;

-- name: DeleteBudgetPresetLines :exec
DELETE FROM budget_preset_lines WHERE preset_id = $1;

-- name: InsertBudgetPresetLine :exec
INSERT INTO budget_preset_lines (preset_id, category_id, cap_minor) VALUES ($1, $2, $3);

-- DeleteBudgetPreset reports how many rows it removed, so a miss (no such
-- preset, or another household's) is domain.ErrNotFound rather than a
-- silent success. Its lines go with it by ON DELETE CASCADE.
-- name: DeleteBudgetPreset :execrows
DELETE FROM budget_presets WHERE id = $1 AND household_id = $2;
