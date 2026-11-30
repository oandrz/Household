-- +goose Up

-- How a one-time sign-in link reached its holder. Only a link delivered by
-- email opens the password-reset window (sessions.password_reset_until):
-- connecting a Telegram chat needs only a signed-in browser, so a stolen
-- session could link the thief's own chat, get a sign-in link there and
-- replace the password without knowing it. An emailed link proves the
-- mailbox, which a stolen session cannot change.
--
-- NULL means the link was created before this column existed. Those links
-- lapse within fifteen minutes of the deploy; until then they still sign
-- in, but NULL is not 'email', so they open no window. Every insert names
-- the channel (CreateMagicLink), so no new row is NULL.
ALTER TABLE magic_links ADD COLUMN delivered_by text
    CHECK (delivered_by IN ('email', 'telegram'));

-- +goose Down
ALTER TABLE magic_links DROP COLUMN delivered_by;
