package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres/sqlcgen"
	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

var _ usecase.EmailClaimRepository = (*EmailClaimRepo)(nil)

// EmailClaimRepo stores the attempts of a Telegram-only account to add an
// email. Its rules live on usecase.EmailClaimRepository.
type EmailClaimRepo struct {
	pool *pgxpool.Pool
	q    *sqlcgen.Queries
}

func NewEmailClaimRepo(db *DB) *EmailClaimRepo {
	return &EmailClaimRepo{pool: db.Pool(), q: sqlcgen.New(db.Pool())}
}

// Create closes the earlier open claim and inserts the new one in a single
// transaction. The partial unique index allows one open row per user, so
// the close has to land before the insert, and neither may happen alone.
func (r *EmailClaimRepo) Create(ctx context.Context, userID, email string, approveTokenHash []byte, approveExpiresAt, now time.Time) (string, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return "", fmt.Errorf("begin create email claim: %w", err)
	}
	// A no-op once Commit has succeeded.
	defer func() { _ = tx.Rollback(ctx) }()
	q := r.q.WithTx(tx)

	if err := q.CloseOpenEmailClaimsForUser(ctx, sqlcgen.CloseOpenEmailClaimsForUserParams{
		UserID:   uuid(userID),
		ClosedAt: timestamptz(now),
	}); err != nil {
		return "", translate(err, "close earlier email claim")
	}
	id, err := q.CreateEmailClaim(ctx, sqlcgen.CreateEmailClaimParams{
		UserID:           uuid(userID),
		Email:            email,
		ApproveTokenHash: approveTokenHash,
		ApproveExpiresAt: timestamptz(approveExpiresAt),
		CreatedAt:        timestamptz(now),
	})
	if err != nil {
		return "", translate(err, "create email claim")
	}
	if err := tx.Commit(ctx); err != nil {
		return "", translate(err, "commit create email claim")
	}
	return uuidToString(id), nil
}

func (r *EmailClaimRepo) ByID(ctx context.Context, id string) (usecase.EmailClaim, error) {
	row, err := r.q.GetEmailClaim(ctx, uuid(id))
	if err != nil {
		return usecase.EmailClaim{}, translate(err, "get email claim")
	}
	return toEmailClaim(row.ID, row.UserID, row.Email, row.ApproveExpiresAt,
		row.ApprovedAt, row.HasVerifyToken, row.VerifyExpiresAt, row.CompletedAt, row.ClosedAt), nil
}

func (r *EmailClaimRepo) LiveByApproveToken(ctx context.Context, approveTokenHash []byte, now time.Time) (usecase.EmailClaim, error) {
	row, err := r.q.GetLiveEmailClaimByApproveToken(ctx, sqlcgen.GetLiveEmailClaimByApproveTokenParams{
		ApproveTokenHash: approveTokenHash,
		ApproveExpiresAt: timestamptz(now),
	})
	if err != nil {
		return usecase.EmailClaim{}, translate(err, "get live email claim by approve token")
	}
	return toEmailClaim(row.ID, row.UserID, row.Email, row.ApproveExpiresAt,
		row.ApprovedAt, row.HasVerifyToken, row.VerifyExpiresAt, row.CompletedAt, row.ClosedAt), nil
}

func (r *EmailClaimRepo) Approve(ctx context.Context, approveTokenHash []byte, now time.Time, verifyTokenHash []byte, verifyExpiresAt time.Time) (usecase.EmailClaim, error) {
	row, err := r.q.ApproveEmailClaim(ctx, sqlcgen.ApproveEmailClaimParams{
		ApproveTokenHash: approveTokenHash,
		ApprovedAt:       timestamptz(now),
		VerifyTokenHash:  verifyTokenHash,
		VerifyExpiresAt:  timestamptz(verifyExpiresAt),
	})
	if err != nil {
		return usecase.EmailClaim{}, translate(err, "approve email claim")
	}
	return toEmailClaim(row.ID, row.UserID, row.Email, row.ApproveExpiresAt,
		row.ApprovedAt, row.HasVerifyToken, row.VerifyExpiresAt, row.CompletedAt, row.ClosedAt), nil
}

func (r *EmailClaimRepo) LiveByVerifyToken(ctx context.Context, verifyTokenHash []byte, now time.Time) (usecase.EmailClaim, error) {
	row, err := r.q.GetLiveEmailClaimByVerifyToken(ctx, sqlcgen.GetLiveEmailClaimByVerifyTokenParams{
		VerifyTokenHash: verifyTokenHash,
		VerifyExpiresAt: timestamptz(now),
	})
	if err != nil {
		return usecase.EmailClaim{}, translate(err, "get live email claim by verify token")
	}
	return toEmailClaim(row.ID, row.UserID, row.Email, row.ApproveExpiresAt,
		row.ApprovedAt, row.HasVerifyToken, row.VerifyExpiresAt, row.CompletedAt, row.ClosedAt), nil
}

// Complete spends the verify token, writes the email and password onto the
// user, ends the user's sessions and API tokens, and stamps the claim
// completed, all in one transaction. The user UPDATE can fail two ways, and
// both leave the claim closed rather than retryable: the person cannot fix
// either by clicking the link again.
//
// Closing has to happen after the rollback, in its own statement: a unique
// violation aborts the transaction, and a close inside it would roll back
// with everything else, leaving the claim open for the next click.
func (r *EmailClaimRepo) Complete(ctx context.Context, verifyTokenHash []byte, passwordHash string, now time.Time) (usecase.EmailClaim, error) {
	claim, err := r.completeInTx(ctx, verifyTokenHash, passwordHash, now)
	if errors.Is(err, domain.ErrEmailAlreadySet) || errors.Is(err, domain.ErrEmailTaken) {
		// The caller is told the real reason either way, and a claim left
		// open merely expires; a failed close rides along on the error so
		// the caller can log it (this package does not log).
		if closeErr := r.Close(ctx, claim.ID, now); closeErr != nil {
			err = errors.Join(err, closeErr)
		}
	}
	return claim, err
}

// completeInTx returns the claim's ID even on failure, so Complete knows
// which claim to close.
//
// The sign-out is inside the transaction on purpose. Once users.email is
// committed, TelegramLinkService.Unlink stops refusing, so a session still
// alive at that moment could swap in its own chat before any later sign-out
// ran. Revoking in the same transaction leaves no such moment.
func (r *EmailClaimRepo) completeInTx(ctx context.Context, verifyTokenHash []byte, passwordHash string, now time.Time) (usecase.EmailClaim, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return usecase.EmailClaim{}, fmt.Errorf("begin complete email claim: %w", err)
	}
	// A no-op once Commit has succeeded.
	defer func() { _ = tx.Rollback(ctx) }()
	q := r.q.WithTx(tx)

	row, err := q.CompleteEmailClaim(ctx, sqlcgen.CompleteEmailClaimParams{
		VerifyTokenHash: verifyTokenHash,
		CompletedAt:     timestamptz(now),
	})
	if err != nil {
		return usecase.EmailClaim{}, translate(err, "complete email claim")
	}
	claim := toEmailClaim(row.ID, row.UserID, row.Email, row.ApproveExpiresAt,
		row.ApprovedAt, row.HasVerifyToken, row.VerifyExpiresAt, row.CompletedAt, row.ClosedAt)

	changed, err := q.SetEmailAndPasswordIfNoEmail(ctx, sqlcgen.SetEmailAndPasswordIfNoEmailParams{
		ID:           row.UserID,
		Email:        &claim.Email,
		PasswordHash: &passwordHash,
	})
	if err != nil {
		return claimIDOnly(claim), translate(err, "set email on user")
	}
	if changed == 0 {
		return claimIDOnly(claim), domain.ErrEmailAlreadySet
	}

	if err := q.RevokeSessionsForUser(ctx, row.UserID); err != nil {
		return claimIDOnly(claim), translate(err, "revoke sessions on email claim complete")
	}
	if err := q.RevokeAPITokensForUser(ctx, row.UserID); err != nil {
		return claimIDOnly(claim), translate(err, "revoke api tokens on email claim complete")
	}
	if err := tx.Commit(ctx); err != nil {
		return claimIDOnly(claim), translate(err, "commit complete email claim")
	}
	return claim, nil
}

// claimIDOnly is what a failed Complete returns: the ID so the caller can
// close the claim, and nothing else, so no half-finished state leaks out of
// a transaction that was rolled back.
func claimIDOnly(c usecase.EmailClaim) usecase.EmailClaim {
	return usecase.EmailClaim{ID: c.ID}
}

func (r *EmailClaimRepo) Close(ctx context.Context, id string, at time.Time) error {
	err := r.q.CloseEmailClaim(ctx, sqlcgen.CloseEmailClaimParams{ID: uuid(id), ClosedAt: timestamptz(at)})
	return translate(err, "close email claim")
}

func (r *EmailClaimRepo) CountSince(ctx context.Context, userID string, since time.Time) (int, error) {
	n, err := r.q.CountEmailClaimsSince(ctx, sqlcgen.CountEmailClaimsSinceParams{
		UserID:    uuid(userID),
		CreatedAt: timestamptz(since),
	})
	if err != nil {
		return 0, translate(err, "count email claims")
	}
	return int(n), nil
}

func (r *EmailClaimRepo) Prune(ctx context.Context, before time.Time) (int64, error) {
	n, err := r.q.PruneEmailClaims(ctx, timestamptz(before))
	if err != nil {
		return 0, translate(err, "prune email claims")
	}
	return n, nil
}

// toEmailClaim is shared by every query that returns a claim: sqlc gives
// each its own row type, but the columns are the same.
func toEmailClaim(id, userID pgtype.UUID, email string, approveExpiresAt, approvedAt pgtype.Timestamptz,
	hasVerifyToken bool, verifyExpiresAt, completedAt, closedAt pgtype.Timestamptz) usecase.EmailClaim {
	return usecase.EmailClaim{
		ID:               uuidToString(id),
		UserID:           uuidToString(userID),
		Email:            email,
		ApproveExpiresAt: timeOf(approveExpiresAt),
		ApprovedAt:       timePtrOf(approvedAt),
		HasVerifyToken:   hasVerifyToken,
		VerifyExpiresAt:  timePtrOf(verifyExpiresAt),
		CompletedAt:      timePtrOf(completedAt),
		ClosedAt:         timePtrOf(closedAt),
	}
}
