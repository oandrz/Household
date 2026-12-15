package postgres_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres"
	"github.com/andreasoentoro/hearth/api/internal/domain"
)

// claimFixture is a database, a repo and one Telegram-only user.
func claimFixture(t *testing.T) (*postgres.DB, *postgres.EmailClaimRepo, string) {
	t.Helper()
	db := openTestDB(t)
	user, err := postgres.NewUserRepo(db).Create(context.Background(), "", "", "Tele")
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	return db, postgres.NewEmailClaimRepo(db), user.ID
}

func TestCreateClosesTheUsersEarlierOpenClaim(t *testing.T) {
	ctx := context.Background()
	_, repo, userID := claimFixture(t)
	now := time.Now()

	firstID, err := repo.Create(ctx, userID, "a@hearth.family", "hash-1", []byte("approve-1"), now.Add(15*time.Minute), now)
	if err != nil {
		t.Fatalf("first Create() = %v", err)
	}
	if _, err := repo.Create(ctx, userID, "b@hearth.family", "hash-2", []byte("approve-2"), now.Add(15*time.Minute), now); err != nil {
		t.Fatalf("second Create() = %v", err)
	}

	first, err := repo.ByID(ctx, firstID)
	if err != nil {
		t.Fatalf("ByID() = %v", err)
	}
	if first.ClosedAt == nil || first.PasswordHash != "" {
		t.Fatalf("first claim = %+v, want closed with no password hash", first)
	}
	if _, err := repo.LiveByApproveToken(ctx, []byte("approve-1"), now); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("LiveByApproveToken(first) = %v, want ErrNotFound", err)
	}
	if _, err := repo.LiveByApproveToken(ctx, []byte("approve-2"), now); err != nil {
		t.Fatalf("LiveByApproveToken(second) = %v, want nil", err)
	}
}

func TestTheDatabaseAllowsOnlyOneOpenClaimPerUser(t *testing.T) {
	ctx := context.Background()
	db, repo, userID := claimFixture(t)
	now := time.Now()
	if _, err := repo.Create(ctx, userID, "a@hearth.family", "h", []byte("approve-1"), now.Add(time.Minute), now); err != nil {
		t.Fatalf("Create() = %v", err)
	}

	_, err := db.Pool().Exec(ctx,
		`INSERT INTO email_claims (user_id, email, approve_token_hash, approve_expires_at)
		 VALUES ($1, 'b@hearth.family', 'approve-raw', now())`, userID)
	if err == nil || !strings.Contains(err.Error(), "email_claims_one_open_per_user") {
		t.Fatalf("second open INSERT = %v, want a violation of email_claims_one_open_per_user", err)
	}
}

func TestTheChecksRefuseAVerifyTokenOnAnUnapprovedRow(t *testing.T) {
	db, _, userID := claimFixture(t)
	_, err := db.Pool().Exec(context.Background(),
		`INSERT INTO email_claims (user_id, email, approve_token_hash, approve_expires_at, verify_token_hash)
		 VALUES ($1, 'a@hearth.family', 'approve-raw', now(), 'verify-raw')`, userID)
	if err == nil {
		t.Fatal("INSERT with a verify token and no approval succeeded, want a CHECK violation")
	}
}

func TestTheChecksRefuseARowBothCompletedAndClosed(t *testing.T) {
	db, _, userID := claimFixture(t)
	_, err := db.Pool().Exec(context.Background(),
		`INSERT INTO email_claims (user_id, email, approve_token_hash, approve_expires_at,
		        approved_at, verify_token_hash, completed_at, closed_at)
		 VALUES ($1, 'a@hearth.family', 'approve-raw', now(), now(), 'verify-raw', now(), now())`, userID)
	if err == nil {
		t.Fatal("INSERT of a completed and closed row succeeded, want a CHECK violation")
	}
}

func TestApproveIsGuardedSoASecondApproveIsNotFound(t *testing.T) {
	ctx := context.Background()
	_, repo, userID := claimFixture(t)
	now := time.Now()
	if _, err := repo.Create(ctx, userID, "a@hearth.family", "h", []byte("approve-1"), now.Add(15*time.Minute), now); err != nil {
		t.Fatalf("Create() = %v", err)
	}

	got, err := repo.Approve(ctx, []byte("approve-1"), now, []byte("verify-1"), now.Add(time.Hour))
	if err != nil {
		t.Fatalf("first Approve() = %v", err)
	}
	if got.ApprovedAt == nil || !got.HasVerifyToken {
		t.Fatalf("approved claim = %+v, want ApprovedAt set and a verify token", got)
	}
	if _, err := repo.Approve(ctx, []byte("approve-1"), now, []byte("verify-2"), now.Add(time.Hour)); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("second Approve() = %v, want ErrNotFound", err)
	}
	live, err := repo.LiveByVerifyToken(ctx, []byte("verify-1"), now)
	if err != nil || live.Email != "a@hearth.family" {
		t.Fatalf("LiveByVerifyToken() = %+v, %v, want the claim", live, err)
	}
}

func TestApproveWithNoVerifyTokenStillSetsTheVerifyExpiry(t *testing.T) {
	ctx := context.Background()
	_, repo, userID := claimFixture(t)
	now := time.Now()
	if _, err := repo.Create(ctx, userID, "a@hearth.family", "h", []byte("approve-1"), now.Add(15*time.Minute), now); err != nil {
		t.Fatalf("Create() = %v", err)
	}

	got, err := repo.Approve(ctx, []byte("approve-1"), now, nil, now.Add(time.Hour))
	if err != nil {
		t.Fatalf("Approve(nil token) = %v", err)
	}
	if got.HasVerifyToken || got.VerifyExpiresAt == nil {
		t.Fatalf("claim = %+v, want no verify token but a verify expiry", got)
	}
}

func TestLiveByApproveTokenIsNotFoundOnceExpired(t *testing.T) {
	ctx := context.Background()
	_, repo, userID := claimFixture(t)
	now := time.Now()
	expires := now.Add(15 * time.Minute)
	if _, err := repo.Create(ctx, userID, "a@hearth.family", "h", []byte("approve-1"), expires, now); err != nil {
		t.Fatalf("Create() = %v", err)
	}

	if _, err := repo.LiveByApproveToken(ctx, []byte("approve-1"), expires.Add(time.Second)); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("LiveByApproveToken(after expiry) = %v, want ErrNotFound", err)
	}
}

func TestCloseIsIdempotentAndCountSinceCountsEveryState(t *testing.T) {
	ctx := context.Background()
	_, repo, userID := claimFixture(t)
	now := time.Now()
	id, err := repo.Create(ctx, userID, "a@hearth.family", "h", []byte("approve-1"), now.Add(time.Minute), now)
	if err != nil {
		t.Fatalf("Create() = %v", err)
	}
	for i := 0; i < 2; i++ {
		if err := repo.Close(ctx, id, now); err != nil {
			t.Fatalf("Close() #%d = %v", i+1, err)
		}
	}
	got, _ := repo.ByID(ctx, id)
	if got.ClosedAt == nil || got.PasswordHash != "" {
		t.Fatalf("claim = %+v, want closed with no password hash", got)
	}
	n, err := repo.CountSince(ctx, userID, now.Add(-time.Hour))
	if err != nil || n != 1 {
		t.Fatalf("CountSince() = %d, %v, want 1 (a closed claim still counts)", n, err)
	}
}

func TestPruneDeletesOnlyFinishedOrLapsedClaimsOlderThanTheCutoff(t *testing.T) {
	ctx := context.Background()
	db, repo, _ := claimFixture(t)
	users := postgres.NewUserRepo(db)
	mk := func(name string) string {
		u, err := users.Create(ctx, "", "", name)
		if err != nil {
			t.Fatalf("create user: %v", err)
		}
		return u.ID
	}
	now := time.Now()
	old := now.Add(-48 * time.Hour)
	cutoff := now.Add(-24 * time.Hour)

	live := mk("live")
	if _, err := repo.Create(ctx, live, "l@hearth.family", "h", []byte("a-live"), now.Add(time.Minute), now); err != nil {
		t.Fatal(err)
	}
	closedUser := mk("closed")
	closedID, err := repo.Create(ctx, closedUser, "c@hearth.family", "h", []byte("a-closed"), old.Add(time.Minute), old)
	if err != nil {
		t.Fatal(err)
	}
	if err := repo.Close(ctx, closedID, old); err != nil {
		t.Fatal(err)
	}
	expiredUser := mk("expired")
	if _, err := repo.Create(ctx, expiredUser, "e@hearth.family", "h", []byte("a-expired"), old.Add(time.Minute), old); err != nil {
		t.Fatal(err)
	}
	completedUser := mk("completed")
	if _, err := db.Pool().Exec(ctx,
		`INSERT INTO email_claims (user_id, email, approve_token_hash, approve_expires_at,
		        approved_at, verify_token_hash, verify_expires_at, completed_at)
		 VALUES ($1, 'd@hearth.family', 'a-done', $2, $2, 'v-done', $2, $2)`, completedUser, old); err != nil {
		t.Fatal(err)
	}

	deleted, err := repo.Prune(ctx, cutoff)
	if err != nil || deleted != 3 {
		t.Fatalf("Prune() = %d, %v, want 3", deleted, err)
	}
	if _, err := repo.LiveByApproveToken(ctx, []byte("a-live"), now); err != nil {
		t.Fatalf("the live claim was pruned: %v", err)
	}
}
