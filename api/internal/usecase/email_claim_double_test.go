package usecase_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// emailClaimDouble is the in-memory EmailClaimRepository. It honours the
// port's contract: Create closes the user's earlier open claim, the Live*
// lookups answer domain.ErrNotFound for any row that is not live, and
// Complete writes onto users and ends the user's sessions and API tokens --
// or fails and closes the claim -- the way the real transaction does.
type emailClaimDouble struct {
	users    *userDouble
	sessions *sessionDouble
	tokens   *apiTokenDouble
	rows     []*emailClaimRow
	n        int
}

type emailClaimRow struct {
	usecase.EmailClaim
	approveHash []byte
	verifyHash  []byte
	createdAt   time.Time
}

func newEmailClaimDouble(users *userDouble, sessions *sessionDouble, tokens *apiTokenDouble) *emailClaimDouble {
	return &emailClaimDouble{users: users, sessions: sessions, tokens: tokens}
}

func (d *emailClaimDouble) byID(id string) *emailClaimRow {
	for _, r := range d.rows {
		if r.ID == id {
			return r
		}
	}
	return nil
}

func (d *emailClaimDouble) Create(_ context.Context, userID, email string, approveTokenHash []byte, approveExpiresAt, now time.Time) (string, error) {
	for _, r := range d.rows {
		if r.UserID == userID && r.CompletedAt == nil && r.ClosedAt == nil {
			closedAt := now
			r.ClosedAt = &closedAt
		}
	}
	d.n++
	id := fmt.Sprintf("claim-%d", d.n)
	d.rows = append(d.rows, &emailClaimRow{
		EmailClaim: usecase.EmailClaim{
			ID: id, UserID: userID, Email: email, ApproveExpiresAt: approveExpiresAt,
		},
		approveHash: approveTokenHash,
		createdAt:   now,
	})
	return id, nil
}

func (d *emailClaimDouble) ByID(_ context.Context, id string) (usecase.EmailClaim, error) {
	r := d.byID(id)
	if r == nil {
		return usecase.EmailClaim{}, domain.ErrNotFound
	}
	return r.EmailClaim, nil
}

func (d *emailClaimDouble) LiveByApproveToken(_ context.Context, hash []byte, now time.Time) (usecase.EmailClaim, error) {
	for _, r := range d.rows {
		if bytes.Equal(r.approveHash, hash) && r.ApprovedAt == nil && r.CompletedAt == nil && r.ClosedAt == nil && r.ApproveExpiresAt.After(now) {
			return r.EmailClaim, nil
		}
	}
	return usecase.EmailClaim{}, domain.ErrNotFound
}

func (d *emailClaimDouble) Approve(ctx context.Context, hash []byte, now time.Time, verifyTokenHash []byte, verifyExpiresAt time.Time) (usecase.EmailClaim, error) {
	live, err := d.LiveByApproveToken(ctx, hash, now)
	if err != nil {
		return usecase.EmailClaim{}, err
	}
	r := d.byID(live.ID)
	approvedAt := now
	r.ApprovedAt = &approvedAt
	r.VerifyExpiresAt = &verifyExpiresAt
	r.verifyHash = verifyTokenHash
	r.HasVerifyToken = verifyTokenHash != nil
	return r.EmailClaim, nil
}

func (d *emailClaimDouble) LiveByVerifyToken(_ context.Context, hash []byte, now time.Time) (usecase.EmailClaim, error) {
	for _, r := range d.rows {
		if r.verifyHash != nil && bytes.Equal(r.verifyHash, hash) && r.CompletedAt == nil && r.ClosedAt == nil &&
			r.VerifyExpiresAt != nil && r.VerifyExpiresAt.After(now) {
			return r.EmailClaim, nil
		}
	}
	return usecase.EmailClaim{}, domain.ErrNotFound
}

func (d *emailClaimDouble) Complete(ctx context.Context, hash []byte, passwordHash string, now time.Time) (usecase.EmailClaim, error) {
	live, err := d.LiveByVerifyToken(ctx, hash, now)
	if err != nil {
		return usecase.EmailClaim{}, err
	}
	r := d.byID(live.ID)
	user, ok := d.users.byID[r.UserID]
	if !ok {
		return usecase.EmailClaim{}, fmt.Errorf("user %s vanished", r.UserID)
	}
	// Read the map directly, not through ByEmail, so a test counting the
	// service's own ByEmail calls is not thrown off by this one.
	holder, taken := d.users.byEmail[emailKey(r.Email)]
	switch {
	case user.Email != "":
		_ = d.Close(ctx, r.ID, now)
		return r.EmailClaim, domain.ErrEmailAlreadySet
	case taken && holder != r.UserID:
		_ = d.Close(ctx, r.ID, now)
		return r.EmailClaim, errors.Join(domain.ErrEmailTaken, domain.ErrAlreadyExists)
	}
	// The sign-out goes first so a failure leaves the user unwritten, as the
	// real transaction's rollback would.
	if err := d.sessions.RevokeAllForUser(ctx, r.UserID); err != nil {
		return usecase.EmailClaim{}, err
	}
	if err := d.tokens.RevokeAllForUser(ctx, r.UserID); err != nil {
		return usecase.EmailClaim{}, err
	}
	user.Email = r.Email
	user.PasswordHash = passwordHash
	d.users.put(user)

	completedAt := now
	r.CompletedAt = &completedAt
	return r.EmailClaim, nil
}

func (d *emailClaimDouble) Close(_ context.Context, id string, at time.Time) error {
	r := d.byID(id)
	if r == nil || r.CompletedAt != nil || r.ClosedAt != nil {
		return nil
	}
	r.ClosedAt = &at
	return nil
}

func (d *emailClaimDouble) CountSince(_ context.Context, userID string, since time.Time) (int, error) {
	n := 0
	for _, r := range d.rows {
		if r.UserID == userID && !r.createdAt.Before(since) {
			n++
		}
	}
	return n, nil
}

func (d *emailClaimDouble) Prune(context.Context, time.Time) (int64, error) { return 0, nil }

// rowCount is test-only introspection: how many claims were ever written.
func (d *emailClaimDouble) rowCount() int { return len(d.rows) }

var _ usecase.EmailClaimRepository = (*emailClaimDouble)(nil)
