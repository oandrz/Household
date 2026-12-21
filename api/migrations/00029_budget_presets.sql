-- +goose Up

-- budget_presets is a saved budget: a named set of caps and an expected
-- income a household can load into any month. It is a plan, not a record, so
-- it can be deleted outright rather than archived: loading one copies its
-- caps into budget_lines, and no month keeps a reference back to the preset.
-- Changing or deleting a preset therefore never changes a month.
--
-- Amounts are in the household's primary currency and carry no currency
-- column, for the same reason budgets have none (00006_budgets.sql). Do not
-- add one here alone: a preset and the month it is loaded into must mean the
-- same currency.
CREATE TABLE budget_presets (
    id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    household_id          uuid        NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    -- Counted in characters, as domain.CheckTextLength counts them. The
    -- domain trims and refuses first; this is the second line.
    name                  text        NOT NULL
                                      CONSTRAINT budget_presets_name_length CHECK (char_length(name) BETWEEN 1 AND 80),
    -- NULL means the household chose not to say. Never zero: zero is a claim.
    expected_income_minor bigint      CHECK (expected_income_minor >= 0),
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now()
);

-- Names collide ignoring case: "Normal month" and "normal month" would look
-- like the same budget in a list. It also leads with household_id, so it
-- serves the per-household count behind LimitBudgetPresets (ADR 13).
CREATE UNIQUE INDEX budget_presets_household_lower_name_key ON budget_presets (household_id, lower(name));

-- budget_preset_lines is one category's cap inside one saved budget. ON
-- DELETE CASCADE from budget_presets: deleting a preset takes its lines with
-- it. No cascade from categories: a category is archived, never deleted, the
-- same reasoning budget_lines follows.
CREATE TABLE budget_preset_lines (
    id          uuid   PRIMARY KEY DEFAULT gen_random_uuid(),
    preset_id   uuid   NOT NULL REFERENCES budget_presets(id) ON DELETE CASCADE,
    category_id uuid   NOT NULL REFERENCES categories(id),
    cap_minor   bigint NOT NULL CHECK (cap_minor >= 0),
    UNIQUE (preset_id, category_id)
);

-- +goose Down
DROP TABLE budget_preset_lines;
DROP TABLE budget_presets;
