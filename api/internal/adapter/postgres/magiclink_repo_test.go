package postgres_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres"
	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

func TestMagicLinkLifecycle(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	users := postgres.NewUserRepo(db)
	links := postgres.NewMagicLinkRepo(db)

	u, err := users.Create(ctx, "andreas@hearth.family", "", "Andreas")
	if err != nil {
		t.Fatalf("create user: %v", err)
	}

	hash := []byte("magiclinkhashmagiclinkhash012345")
	expiry := time.Now().Add(15 * time.Minute)
	if err := links.Create(ctx, u.ID, hash, expiry, usecase.LinkByEmail); err != nil {
		t.Fatalf("Create: %v", err)
	}

	// CountRecentMagicLinks joins on u.email = $1; if the user's email had
	// been stored as NULL rather than the real address, this would silently
	// come back 0 instead of erroring.
	count, err := links.CountSince(ctx, "andreas@hearth.family", time.Now().Add(-time.Hour))
	if err != nil {
		t.Fatalf("CountSince: %v", err)
	}
	if count != 1 {
		t.Fatalf("CountSince = %d, want 1", count)
	}

	userID, deliveredBy, err := links.Consume(ctx, hash)
	if err != nil {
		t.Fatalf("Consume: %v", err)
	}
	if userID != u.ID {
		t.Fatalf("Consume returned %q, want %q", userID, u.ID)
	}
	if deliveredBy != usecase.LinkByEmail {
		t.Fatalf("Consume delivered_by = %q, want %q", deliveredBy, usecase.LinkByEmail)
	}

	if _, _, err := links.Consume(ctx, hash); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("re-consuming a used token: got %v, want domain.ErrNotFound", err)
	}
}

func TestAMagicLinkReturnsTheChannelItWasDeliveredBy(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	u, err := postgres.NewUserRepo(db).Create(ctx, "andreas@hearth.family", "", "Andreas")
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	links := postgres.NewMagicLinkRepo(db)
	hash := []byte("telegramlinkhashtelegramlinkhash")
	if err := links.Create(ctx, u.ID, hash, time.Now().Add(15*time.Minute), usecase.LinkByTelegram); err != nil {
		t.Fatalf("Create: %v", err)
	}

	_, deliveredBy, err := links.Consume(ctx, hash)
	if err != nil {
		t.Fatalf("Consume: %v", err)
	}
	if deliveredBy != usecase.LinkByTelegram {
		t.Fatalf("Consume delivered_by = %q, want %q", deliveredBy, usecase.LinkByTelegram)
	}
}

// A link minted before the channel was recorded has delivered_by NULL. It
// must still sign in, and must come back as no channel at all, never as
// email: only an emailed link opens the password-reset window.
func TestALinkWithNoRecordedChannelConsumesAsNoChannel(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	u, err := postgres.NewUserRepo(db).Create(ctx, "andreas@hearth.family", "", "Andreas")
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	hash := []byte("oldlinkhasholdlinkhasholdlinkhas")
	if _, err := db.Pool().Exec(ctx,
		"INSERT INTO magic_links (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '15 minutes')",
		u.ID, hash); err != nil {
		t.Fatalf("insert a link without a channel: %v", err)
	}

	userID, deliveredBy, err := postgres.NewMagicLinkRepo(db).Consume(ctx, hash)
	if err != nil {
		t.Fatalf("Consume: %v", err)
	}
	if userID != u.ID || deliveredBy != "" {
		t.Fatalf("Consume = (%q, %q), want (%q, \"\")", userID, deliveredBy, u.ID)
	}
}

func TestTheDatabaseRefusesAnUnknownDeliveryChannel(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	u, err := postgres.NewUserRepo(db).Create(ctx, "andreas@hearth.family", "", "Andreas")
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	err = postgres.NewMagicLinkRepo(db).Create(ctx, u.ID, []byte("smslinkhashsmslinkhashsmslinkhas"),
		time.Now().Add(15*time.Minute), usecase.LinkDelivery("sms"))
	if err == nil {
		t.Fatal("Create accepted delivered_by = 'sms'; the CHECK constraint should refuse it")
	}
}
