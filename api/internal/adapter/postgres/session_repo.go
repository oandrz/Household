package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres/sqlcgen"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

type SessionRepo struct{ q *sqlcgen.Queries }

func NewSessionRepo(db *DB) *SessionRepo { return &SessionRepo{q: sqlcgen.New(db.Pool())} }

func (r *SessionRepo) Create(ctx context.Context, tokenHash []byte, userID, householdID string, expiresAt time.Time) error {
	_, err := r.q.CreateSession(ctx, sqlcgen.CreateSessionParams{
		TokenHash:   tokenHash,
		UserID:      uuid(userID),
		HouseholdID: uuid(householdID),
		ExpiresAt:   timestamptz(expiresAt),
	})
	return translate(err, "create session")
}

// ByTokenHash relies on GetLiveSession's own WHERE clause (revoked_at IS
// NULL AND expires_at > now()) to make a revoked or expired session
// unfindable; there is no separate check here.
func (r *SessionRepo) ByTokenHash(ctx context.Context, tokenHash []byte) (usecase.SessionRecord, error) {
	row, err := r.q.GetLiveSession(ctx, tokenHash)
	if err != nil {
		return usecase.SessionRecord{}, translate(err, "get live session")
	}
	return usecase.SessionRecord{
		UserID:              uuidToString(row.UserID),
		HouseholdID:         uuidToString(row.HouseholdID),
		ExpiresAt:           timeOf(row.ExpiresAt),
		AdminGrantExpiresAt: timePtrOf(row.AdminGrantExpiresAt),
		LastSeenAt:          timePtrOf(row.LastSeenAt),
		PasswordResetUntil:  timePtrOf(row.PasswordResetUntil),
	}, nil
}

func (r *SessionRepo) Extend(ctx context.Context, tokenHash []byte, expiresAt time.Time) error {
	return translate(r.q.ExtendSession(ctx, sqlcgen.ExtendSessionParams{
		TokenHash: tokenHash,
		ExpiresAt: timestamptz(expiresAt),
	}), "extend session")
}

func (r *SessionRepo) RevokeByToken(ctx context.Context, tokenHash []byte) error {
	return translate(r.q.RevokeSessionByToken(ctx, tokenHash), "revoke session by token")
}

func (r *SessionRepo) RevokeAllForUser(ctx context.Context, userID string) error {
	return translate(r.q.RevokeSessionsForUser(ctx, uuid(userID)), "revoke sessions for user")
}

// GrantAdmin writes only admin_grant_expires_at. Extend writes only
// expires_at. Keeping them to one column each is what makes extending a
// session near its expiry safe in the middle of an admin session.
func (r *SessionRepo) GrantAdmin(ctx context.Context, tokenHash []byte, expiresAt *time.Time) error {
	var stamp pgtype.Timestamptz
	if expiresAt != nil {
		stamp = timestamptz(*expiresAt)
	}
	return translate(r.q.GrantAdminSession(ctx, sqlcgen.GrantAdminSessionParams{
		TokenHash:           tokenHash,
		AdminGrantExpiresAt: stamp,
	}), "grant admin session")
}

// GrantPasswordReset writes only password_reset_until, for the same reason
// GrantAdmin writes only its own column.
func (r *SessionRepo) GrantPasswordReset(ctx context.Context, tokenHash []byte, until *time.Time) error {
	var stamp pgtype.Timestamptz
	if until != nil {
		stamp = timestamptz(*until)
	}
	return translate(r.q.GrantPasswordResetSession(ctx, sqlcgen.GrantPasswordResetSessionParams{
		TokenHash:          tokenHash,
		PasswordResetUntil: stamp,
	}), "grant password reset")
}

// Touch writes only last_seen_at -- see GrantAdmin's comment above for why
// each of the session's four timestamps (expires_at, admin_grant_expires_at,
// last_seen_at, password_reset_until) has its own one-column statement.
func (r *SessionRepo) Touch(ctx context.Context, tokenHash []byte, at time.Time) error {
	return translate(r.q.TouchSession(ctx, sqlcgen.TouchSessionParams{
		TokenHash:  tokenHash,
		LastSeenAt: timestamptz(at),
	}), "touch session")
}

func (r *SessionRepo) Prune(ctx context.Context, before time.Time) (int64, error) {
	n, err := r.q.PruneSpentSessions(ctx, timestamptz(before))
	if err != nil {
		return 0, translate(err, "prune sessions")
	}
	return n, nil
}
