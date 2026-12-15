// This file holds the identity slice's port for a Telegram-only account
// adding an email and password. ports.go lists every ports file.

package usecase

import (
	"context"
	"time"
)

// EmailClaim is one attempt to add an email and password to an account that
// has none. The state is read from which timestamps are set.
type EmailClaim struct {
	ID, UserID, Email string
	PasswordHash      string // "" once completed or closed
	ApproveExpiresAt  time.Time
	ApprovedAt        *time.Time
	HasVerifyToken    bool       // false on the taken-address branch
	VerifyExpiresAt   *time.Time // set on BOTH approve branches
	CompletedAt       *time.Time
	ClosedAt          *time.Time
}

// EmailClaimRepository stores email claims. It is a person's claim, so who
// may read or change one is decided by the service (ADR 8), never here.
type EmailClaimRepository interface {
	// Create closes the user's open claim and inserts the new one in one
	// transaction, and returns the new claim's id. Two concurrent Creates
	// for one user can both pass the close and lose to the partial unique
	// index email_claims_one_open_per_user; the loser sees
	// domain.ErrAlreadyExists.
	Create(ctx context.Context, userID, email, passwordHash string, approveTokenHash []byte, approveExpiresAt, now time.Time) (string, error)

	// ByID returns domain.ErrNotFound for an unknown id.
	ByID(ctx context.Context, id string) (EmailClaim, error)

	// LiveByApproveToken returns domain.ErrNotFound for an unknown, expired,
	// already approved, completed or closed claim, and does not tell them
	// apart.
	LiveByApproveToken(ctx context.Context, approveTokenHash []byte, now time.Time) (EmailClaim, error)

	// Approve is one guarded UPDATE. It returns domain.ErrNotFound when the
	// claim is not live, and accepts a nil verifyTokenHash (the taken-address
	// branch) while still setting verifyExpiresAt.
	Approve(ctx context.Context, approveTokenHash []byte, now time.Time, verifyTokenHash []byte, verifyExpiresAt time.Time) (EmailClaim, error)

	// LiveByVerifyToken returns domain.ErrNotFound for an unknown, expired,
	// completed or closed claim, and does not tell them apart.
	LiveByVerifyToken(ctx context.Context, verifyTokenHash []byte, now time.Time) (EmailClaim, error)

	// Complete writes the email and password onto the account, marks the
	// claim completed and clears its password hash, in one transaction.
	// domain.ErrNotFound means the token is unknown, expired, already spent
	// or closed. domain.ErrEmailAlreadySet (the account gained an email) and
	// domain.ErrEmailTaken (another account holds it) roll the transaction
	// back and then close the claim, so the same link cannot be tried again.
	// It does not check membership: removing a member closes their claim
	// through AccessRevoker.
	Complete(ctx context.Context, verifyTokenHash []byte, now time.Time) (EmailClaim, error)

	// Close ends a claim and clears its password hash. It is idempotent: a
	// claim already completed or closed is left alone.
	Close(ctx context.Context, id string, at time.Time) error

	// CountSince counts claims created since the cutoff, of any state.
	CountSince(ctx context.Context, userID string, since time.Time) (int, error)

	// Prune deletes claims completed, closed, or past their last expiry
	// before the cutoff, and returns how many.
	Prune(ctx context.Context, before time.Time) (int64, error)
}
