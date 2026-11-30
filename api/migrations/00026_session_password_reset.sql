-- +goose Up

-- Until this time, a session that began with an emailed one-time sign-in
-- link may set a new password without typing the current one: the person
-- who clicked the link has just proved they own the mailbox, and is probably
-- here because they forgot the password. A Telegram link opens no window
-- (see magic_links.delivered_by).
--
-- NULL means no window is open, which is every session except a freshly
-- link-signed-in one. Like expires_at, admin_grant_expires_at and
-- last_seen_at, this column has exactly one writer
-- (GrantPasswordResetSession), so no other statement can silently reset it.
ALTER TABLE sessions ADD COLUMN password_reset_until timestamptz;

-- +goose Down
ALTER TABLE sessions DROP COLUMN password_reset_until;
