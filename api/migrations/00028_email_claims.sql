-- +goose Up

-- One row per attempt by a Telegram-only account to add an email. The state
-- is read from which timestamps are set, not from a status column, so two
-- columns can never disagree about it.
--
-- There is no password column. The chat approves an address, not a
-- password, so the password is typed on the verify page and goes straight
-- onto the user in the finishing transaction. Don't add one back: a stored
-- password would be one chosen by whoever started the request.
--
-- A taken-address request is approved like any other, but gets a
-- verify_expires_at and NO verify_token_hash: nothing can ever complete it,
-- yet it keeps looking live for the same hour a real one would. That is why
-- verify_expires_at may be set while verify_token_hash is NULL, and why a
-- completed row (which needs a token) is the only proof of a real finish.
CREATE TABLE email_claims (
    id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    email              citext      NOT NULL,
    approve_token_hash bytea       NOT NULL UNIQUE,
    approve_expires_at timestamptz NOT NULL,
    approved_at        timestamptz,
    verify_token_hash  bytea       UNIQUE,
    verify_expires_at  timestamptz,
    completed_at       timestamptz,
    closed_at          timestamptz,
    created_at         timestamptz NOT NULL DEFAULT now(),
    CHECK (verify_token_hash IS NULL OR approved_at IS NOT NULL),
    CHECK (verify_expires_at IS NULL OR approved_at IS NOT NULL),
    CHECK (NOT (completed_at IS NOT NULL AND closed_at IS NOT NULL)),
    CHECK (completed_at IS NULL OR verify_token_hash IS NOT NULL)
);

-- One live request per person, as a database rule rather than only a
-- service rule: a race between two Starts cannot leave two open rows.
CREATE UNIQUE INDEX email_claims_one_open_per_user
    ON email_claims (user_id)
    WHERE completed_at IS NULL AND closed_at IS NULL;

-- +goose Down
DROP TABLE email_claims;
