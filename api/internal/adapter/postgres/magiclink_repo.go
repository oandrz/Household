package postgres

import (
	"context"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres/sqlcgen"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

type MagicLinkRepo struct{ q *sqlcgen.Queries }

func NewMagicLinkRepo(db *DB) *MagicLinkRepo { return &MagicLinkRepo{q: sqlcgen.New(db.Pool())} }

func (r *MagicLinkRepo) Create(ctx context.Context, userID string, tokenHash []byte, expiresAt time.Time, deliveredBy usecase.LinkDelivery) error {
	channel := string(deliveredBy)
	return translate(r.q.CreateMagicLink(ctx, sqlcgen.CreateMagicLinkParams{
		UserID:      uuid(userID),
		TokenHash:   tokenHash,
		ExpiresAt:   timestamptz(expiresAt),
		DeliveredBy: &channel,
	}), "create magic link")
}

// Consume goes through translate like every other lookup here, so a used or
// unknown token surfaces as domain.ErrNotFound. ConsumeMagicLink's guard
// (consumed_at IS NULL AND expires_at > now()) is the same "zero rows is
// ambiguous" shape as MarkInviteAccepted's, but this repository does not
// carve out its own domain.ErrTokenExpired here: AuthService.ConsumeMagicLink
// maps ErrNotFound to ErrTokenExpired itself, one layer up.
//
// The channel is passed up as stored, NULL as "". Deciding what a value
// means is ConsumeMagicLink's job, so there is one place that can grant the
// password-reset window.
func (r *MagicLinkRepo) Consume(ctx context.Context, tokenHash []byte) (string, usecase.LinkDelivery, error) {
	row, err := r.q.ConsumeMagicLink(ctx, tokenHash)
	if err != nil {
		return "", "", translate(err, "consume magic link")
	}
	var deliveredBy usecase.LinkDelivery
	if row.DeliveredBy != nil {
		deliveredBy = usecase.LinkDelivery(*row.DeliveredBy)
	}
	return uuidToString(row.UserID), deliveredBy, nil
}

// Prune wraps PruneMagicLinks; see usecase.MagicLinkRepository.Prune.
func (r *MagicLinkRepo) Prune(ctx context.Context, before time.Time) (int64, error) {
	n, err := r.q.PruneMagicLinks(ctx, timestamptz(before))
	if err != nil {
		return 0, translate(err, "prune magic links")
	}
	return n, nil
}

func (r *MagicLinkRepo) CountSince(ctx context.Context, email string, since time.Time) (int, error) {
	count, err := r.q.CountRecentMagicLinks(ctx, sqlcgen.CountRecentMagicLinksParams{
		Email:     text(email),
		CreatedAt: timestamptz(since),
	})
	if err != nil {
		return 0, translate(err, "count recent magic links")
	}
	return int(count), nil
}
