package usecase_test

import (
	"bytes"
	"context"
	"fmt"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// emailClaimDouble is the in-memory EmailClaimRepository. It honours the
// port's contract: Create closes the user's earlier open claim, and the Live*
// lookups answer domain.ErrNotFound for any row that is not live.
type emailClaimDouble struct {
	rows []*emailClaimRow
	n    int
}

type emailClaimRow struct {
	usecase.EmailClaim
	approveHash []byte
	verifyHash  []byte
	createdAt   time.Time
}

func newEmailClaimDouble() *emailClaimDouble { return &emailClaimDouble{} }

func (d *emailClaimDouble) byID(id string) *emailClaimRow {
	for _, r := range d.rows {
		if r.ID == id {
			return r
		}
	}
	return nil
}

func (d *emailClaimDouble) Create(_ context.Context, userID, email, passwordHash string, approveTokenHash []byte, approveExpiresAt, now time.Time) (string, error) {
	for _, r := range d.rows {
		if r.UserID == userID && r.CompletedAt == nil && r.ClosedAt == nil {
			closedAt := now
			r.ClosedAt = &closedAt
			r.PasswordHash = ""
		}
	}
	d.n++
	id := fmt.Sprintf("claim-%d", d.n)
	d.rows = append(d.rows, &emailClaimRow{
		EmailClaim: usecase.EmailClaim{
			ID: id, UserID: userID, Email: email, PasswordHash: passwordHash, ApproveExpiresAt: approveExpiresAt,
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

func (d *emailClaimDouble) Complete(ctx context.Context, hash []byte, now time.Time) (usecase.EmailClaim, error) {
	live, err := d.LiveByVerifyToken(ctx, hash, now)
	if err != nil {
		return usecase.EmailClaim{}, err
	}
	r := d.byID(live.ID)
	completedAt := now
	r.CompletedAt = &completedAt
	r.PasswordHash = ""
	return r.EmailClaim, nil
}

func (d *emailClaimDouble) Close(_ context.Context, id string, at time.Time) error {
	r := d.byID(id)
	if r == nil || r.CompletedAt != nil || r.ClosedAt != nil {
		return nil
	}
	r.ClosedAt = &at
	r.PasswordHash = ""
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
