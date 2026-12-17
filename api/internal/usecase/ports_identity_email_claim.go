// This file holds the identity slice's port for a Telegram-only account
// adding an email (and, at the finishing step, a password). ports.go lists
// every ports file.

package usecase

import (
	"context"
	"time"
)

// EmailClaim is one attempt to add an email to an account that has none.
// The state is read from which timestamps are set.
//
// It carries no password. The chat approves an address, not a password, so
// the password is chosen on the verify page by whoever holds the mailbox and
// handed straight to Complete.
type EmailClaim struct {
	ID, UserID, Email string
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
	Create(ctx context.Context, userID, email string, approveTokenHash []byte, approveExpiresAt, now time.Time) (string, error)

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

	// Complete writes the email and passwordHash onto the account, marks the
	// claim completed, and ends every session and API token the account
	// has, all in one transaction. The sign-out has to be inside it: the
	// moment the email is committed the chat can be unlinked from a
	// browser, so a session stolen earlier must already be dead by then.
	//
	// domain.ErrNotFound means the token is unknown, expired, already spent
	// or closed. domain.ErrEmailAlreadySet (the account gained an email) and
	// domain.ErrEmailTaken (another account holds it) roll the transaction
	// back and then close the claim, so the same link cannot be tried again;
	// if that close fails too, its error is joined onto the returned one
	// (errors.Is still finds the sentinel). It does not check membership:
	// removing a member closes their claim through AccessRevoker.
	Complete(ctx context.Context, verifyTokenHash []byte, passwordHash string, now time.Time) (EmailClaim, error)

	// Close ends a claim. It is idempotent: a claim already completed or
	// closed is left alone.
	Close(ctx context.Context, id string, at time.Time) error

	// CountSince counts claims created since the cutoff, of any state.
	CountSince(ctx context.Context, userID string, since time.Time) (int, error)

	// Prune deletes claims completed, closed, or past their last expiry
	// before the cutoff, and returns how many.
	Prune(ctx context.Context, before time.Time) (int64, error)
}
