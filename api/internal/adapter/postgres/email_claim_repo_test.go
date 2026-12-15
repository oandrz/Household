package postgres_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres"
	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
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

// assertCheckViolation requires SQLSTATE 23514, so a test of a CHECK cannot
// pass on an unrelated failure such as a typo in its own INSERT.
func assertCheckViolation(t *testing.T, err error) {
	t.Helper()
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "23514" {
		t.Fatalf("err = %v, want a CHECK violation (SQLSTATE 23514)", err)
	}
}

// approvedClaim creates and approves a claim for the user, so Complete has a
// verify token to spend.
func approvedClaim(t *testing.T, repo *postgres.EmailClaimRepo, userID, email, suffix string) {
	t.Helper()
	ctx := context.Background()
	now := time.Now()
	if _, err := repo.Create(ctx, userID, email, []byte("approve-"+suffix), now.Add(15*time.Minute), now); err != nil {
		t.Fatalf("Create() = %v", err)
	}
	if _, err := repo.Approve(ctx, []byte("approve-"+suffix), now, []byte("verify-"+suffix), now.Add(time.Hour)); err != nil {
		t.Fatalf("Approve() = %v", err)
	}
}

func TestCreateClosesTheUsersEarlierOpenClaim(t *testing.T) {
	ctx := context.Background()
	_, repo, userID := claimFixture(t)
	now := time.Now()

	firstID, err := repo.Create(ctx, userID, "a@hearth.family", []byte("approve-1"), now.Add(15*time.Minute), now)
	if err != nil {
		t.Fatalf("first Create() = %v", err)
	}
	if _, err := repo.Create(ctx, userID, "b@hearth.family", []byte("approve-2"), now.Add(15*time.Minute), now); err != nil {
		t.Fatalf("second Create() = %v", err)
	}

	first, err := repo.ByID(ctx, firstID)
	if err != nil {
		t.Fatalf("ByID() = %v", err)
	}
	if first.ClosedAt == nil {
		t.Fatalf("first claim = %+v, want closed", first)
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
	if _, err := repo.Create(ctx, userID, "a@hearth.family", []byte("approve-1"), now.Add(time.Minute), now); err != nil {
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
	assertCheckViolation(t, err)
}

func TestTheChecksRefuseARowBothCompletedAndClosed(t *testing.T) {
	db, _, userID := claimFixture(t)
	_, err := db.Pool().Exec(context.Background(),
		`INSERT INTO email_claims (user_id, email, approve_token_hash, approve_expires_at,
		        approved_at, verify_token_hash, completed_at, closed_at)
		 VALUES ($1, 'a@hearth.family', 'approve-raw', now(), now(), 'verify-raw', now(), now())`, userID)
	assertCheckViolation(t, err)
}

func TestApproveIsGuardedSoASecondApproveIsNotFound(t *testing.T) {
	ctx := context.Background()
	_, repo, userID := claimFixture(t)
	now := time.Now()
	if _, err := repo.Create(ctx, userID, "a@hearth.family", []byte("approve-1"), now.Add(15*time.Minute), now); err != nil {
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
	if _, err := repo.Create(ctx, userID, "a@hearth.family", []byte("approve-1"), now.Add(15*time.Minute), now); err != nil {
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
	if _, err := repo.Create(ctx, userID, "a@hearth.family", []byte("approve-1"), expires, now); err != nil {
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
	id, err := repo.Create(ctx, userID, "a@hearth.family", []byte("approve-1"), now.Add(time.Minute), now)
	if err != nil {
		t.Fatalf("Create() = %v", err)
	}
	for i := 0; i < 2; i++ {
		if err := repo.Close(ctx, id, now); err != nil {
			t.Fatalf("Close() #%d = %v", i+1, err)
		}
	}
	got, _ := repo.ByID(ctx, id)
	if got.ClosedAt == nil {
		t.Fatalf("claim = %+v, want closed", got)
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
	if _, err := repo.Create(ctx, live, "l@hearth.family", []byte("a-live"), now.Add(time.Minute), now); err != nil {
		t.Fatal(err)
	}
	closedUser := mk("closed")
	closedID, err := repo.Create(ctx, closedUser, "c@hearth.family", []byte("a-closed"), old.Add(time.Minute), old)
	if err != nil {
		t.Fatal(err)
	}
	if err := repo.Close(ctx, closedID, old); err != nil {
		t.Fatal(err)
	}
	expiredUser := mk("expired")
	if _, err := repo.Create(ctx, expiredUser, "e@hearth.family", []byte("a-expired"), old.Add(time.Minute), old); err != nil {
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

func TestCompleteWritesTheEmailAndTheGivenPassword(t *testing.T) {
	ctx := context.Background()
	db, repo, userID := claimFixture(t)
	approvedClaim(t, repo, userID, "New@Hearth.family", "1")

	got, err := repo.Complete(ctx, []byte("verify-1"), "hash-1", time.Now())
	if err != nil {
		t.Fatalf("Complete() = %v", err)
	}
	if got.CompletedAt == nil || got.UserID != userID {
		t.Fatalf("Complete() = %+v, want completed, this user", got)
	}

	var email, hash *string
	if err := db.Pool().QueryRow(ctx, `SELECT email, password_hash FROM users WHERE id = $1`, userID).Scan(&email, &hash); err != nil {
		t.Fatalf("read user: %v", err)
	}
	if email == nil || *email != "New@Hearth.family" || hash == nil || *hash != "hash-1" {
		t.Fatalf("user email/hash = %v / %v, want the claim's address and the given hash", email, hash)
	}
	stored, err := repo.ByID(ctx, got.ID)
	if err != nil || stored.CompletedAt == nil {
		t.Fatalf("stored claim = %+v, %v, want completed", stored, err)
	}
}

// Once users.email is committed the chat can be unlinked from a browser, so
// no session or API token may still be alive at that moment. Complete ends
// them inside its own transaction; nothing here calls RevokeAccess.
func TestCompleteEndsEverySessionAndAPITokenOfTheUserInTheSameWrite(t *testing.T) {
	ctx := context.Background()
	db, repo, userID := claimFixture(t)
	householdID := revokeTestHousehold(t, db)
	sessions := postgres.NewSessionRepo(db)
	tokens := postgres.NewAPITokenRepo(db)
	later := time.Now().Add(time.Hour)
	if err := sessions.Create(ctx, []byte("stolen-session"), userID, householdID, later); err != nil {
		t.Fatalf("create session: %v", err)
	}
	if _, err := tokens.Create(ctx, []byte("old-token"), "old-tk", domain.APIToken{
		UserID: userID, HouseholdID: householdID, Name: "script", ExpiresAt: later,
	}); err != nil {
		t.Fatalf("create token: %v", err)
	}
	// Someone else's session must survive: the sign-out is for this user only.
	other, err := postgres.NewUserRepo(db).Create(ctx, "other@hearth.family", "$argon2id$fake", "Other")
	if err != nil {
		t.Fatalf("create other user: %v", err)
	}
	if err := sessions.Create(ctx, []byte("other-session"), other.ID, householdID, later); err != nil {
		t.Fatalf("create other session: %v", err)
	}
	approvedClaim(t, repo, userID, "new@hearth.family", "1")

	if _, err := repo.Complete(ctx, []byte("verify-1"), "hash-1", time.Now()); err != nil {
		t.Fatalf("Complete() = %v", err)
	}

	if _, err := sessions.ByTokenHash(ctx, []byte("stolen-session")); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("session still live after Complete: %v", err)
	}
	if _, err := tokens.ByTokenHash(ctx, []byte("old-token")); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("API token still live after Complete: %v", err)
	}
	if _, err := sessions.ByTokenHash(ctx, []byte("other-session")); err != nil {
		t.Errorf("another user's session was ended: %v", err)
	}
}

// A refused finish rolls the sign-out back with everything else: nothing
// was added, so nobody should lose their session over it.
func TestCompleteOnATakenAddressLeavesTheSessionsAlone(t *testing.T) {
	ctx := context.Background()
	db, repo, userID := claimFixture(t)
	householdID := revokeTestHousehold(t, db)
	sessions := postgres.NewSessionRepo(db)
	if err := sessions.Create(ctx, []byte("my-session"), userID, householdID, time.Now().Add(time.Hour)); err != nil {
		t.Fatalf("create session: %v", err)
	}
	if _, err := postgres.NewUserRepo(db).Create(ctx, "taken@hearth.family", "$argon2id$fake", "Owner"); err != nil {
		t.Fatalf("create other user: %v", err)
	}
	approvedClaim(t, repo, userID, "taken@hearth.family", "1")

	if _, err := repo.Complete(ctx, []byte("verify-1"), "hash-1", time.Now()); !errors.Is(err, domain.ErrEmailTaken) {
		t.Fatalf("Complete() = %v, want ErrEmailTaken", err)
	}
	if _, err := sessions.ByTokenHash(ctx, []byte("my-session")); err != nil {
		t.Errorf("session ended by a refused finish: %v", err)
	}
}

func TestCompleteOnATakenAddressIsEmailTakenAndClosesTheClaim(t *testing.T) {
	ctx := context.Background()
	db, repo, userID := claimFixture(t)
	if _, err := postgres.NewUserRepo(db).Create(ctx, "A@B.com", "$argon2id$fake", "Owner"); err != nil {
		t.Fatalf("create other user: %v", err)
	}
	approvedClaim(t, repo, userID, "a@b.com", "1")

	_, err := repo.Complete(ctx, []byte("verify-1"), "hash-1", time.Now())
	if !errors.Is(err, domain.ErrEmailTaken) {
		t.Fatalf("Complete() = %v, want ErrEmailTaken", err)
	}

	var email *string
	if err := db.Pool().QueryRow(ctx, `SELECT email FROM users WHERE id = $1`, userID).Scan(&email); err != nil {
		t.Fatalf("read user: %v", err)
	}
	if email != nil {
		t.Fatalf("user email = %q, want it still NULL", *email)
	}
	assertClaimClosed(t, db, userID)
}

func TestCompleteForAUserWhoAlreadyHasAnEmailIsEmailAlreadySet(t *testing.T) {
	ctx := context.Background()
	db, repo, userID := claimFixture(t)
	approvedClaim(t, repo, userID, "new@hearth.family", "1")
	if _, err := db.Pool().Exec(ctx, `UPDATE users SET email = 'other@hearth.family' WHERE id = $1`, userID); err != nil {
		t.Fatalf("give the user an email: %v", err)
	}

	_, err := repo.Complete(ctx, []byte("verify-1"), "hash-1", time.Now())
	if !errors.Is(err, domain.ErrEmailAlreadySet) {
		t.Fatalf("Complete() = %v, want ErrEmailAlreadySet", err)
	}
	assertClaimClosed(t, db, userID)
}

// assertClaimClosed checks the user's claim ended as closed, never
// completed.
func assertClaimClosed(t *testing.T, db *postgres.DB, userID string) {
	t.Helper()
	var closedAt, completedAt *time.Time
	err := db.Pool().QueryRow(context.Background(),
		`SELECT closed_at, completed_at FROM email_claims WHERE user_id = $1`, userID).
		Scan(&closedAt, &completedAt)
	if err != nil {
		t.Fatalf("read claim: %v", err)
	}
	if closedAt == nil || completedAt != nil {
		t.Fatalf("claim closed/completed = %v / %v, want closed only", closedAt, completedAt)
	}
}

func TestCompleteTwiceIsNotFoundTheSecondTime(t *testing.T) {
	ctx := context.Background()
	_, repo, userID := claimFixture(t)
	approvedClaim(t, repo, userID, "new@hearth.family", "1")

	if _, err := repo.Complete(ctx, []byte("verify-1"), "hash-1", time.Now()); err != nil {
		t.Fatalf("first Complete() = %v", err)
	}
	if _, err := repo.Complete(ctx, []byte("verify-1"), "hash-1", time.Now()); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("second Complete() = %v, want ErrNotFound", err)
	}
}

func TestCompleteAfterTheVerifyLinkExpiredIsNotFound(t *testing.T) {
	_, repo, userID := claimFixture(t)
	approvedClaim(t, repo, userID, "new@hearth.family", "1")

	_, err := repo.Complete(context.Background(), []byte("verify-1"), "hash-1", time.Now().Add(2*time.Hour))
	if !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("Complete(after expiry) = %v, want ErrNotFound", err)
	}
}

func TestRevokeAccessClosesAnOpenEmailClaimSoItsVerifyLinkIsDead(t *testing.T) {
	ctx := context.Background()
	db, repo, userID := claimFixture(t)
	approvedClaim(t, repo, userID, "new@hearth.family", "1")

	if err := postgres.NewAccessRevokeRepo(db).RevokeAccess(ctx, userID, usecase.KeepChat); err != nil {
		t.Fatalf("RevokeAccess() = %v", err)
	}

	if _, err := repo.Complete(ctx, []byte("verify-1"), "hash-1", time.Now()); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("Complete() after RevokeAccess = %v, want ErrNotFound", err)
	}
	assertClaimClosed(t, db, userID)
}
