package usecase_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

const (
	emailClaimUser     = "tg-user"
	emailClaimChat     = int64(777)
	emailClaimPassword = "a long enough password"
)

// countingHasher records Hash calls so a test can prove a refusal came before
// any hashing.
type countingHasher struct {
	fakeHasher
	hashCalls int
	full      bool
}

func (h *countingHasher) Hash(ctx context.Context, plain string) (string, error) {
	h.hashCalls++
	return h.fakeHasher.Hash(ctx, plain)
}
func (h *countingHasher) Full() bool { return h.full }

type emailClaimDoubles struct {
	claims   *emailClaimDouble
	users    *userDouble
	accounts *telegramAccountRepoDouble
	telegram *telegramSenderDouble
	hasher   *countingHasher
	clock    *fixedClock
}

// newEmailClaimService builds the service over in-memory doubles with one
// Telegram-only account (emailClaimUser) bound to emailClaimChat.
func newEmailClaimService(t *testing.T) (*usecase.EmailClaimService, *emailClaimDoubles) {
	t.Helper()
	d := &emailClaimDoubles{
		claims:   newEmailClaimDouble(),
		users:    newUserDouble(),
		accounts: newTelegramAccountRepoDouble(),
		telegram: newTelegramSenderDouble(),
		hasher:   &countingHasher{},
		clock:    &fixedClock{now: time.Now()},
	}
	d.users.addTelegramOnly(emailClaimUser)
	d.accounts.bind(emailClaimChat, emailClaimUser)
	svc := usecase.NewEmailClaimService(usecase.EmailClaimDeps{
		Claims:   d.claims,
		Users:    d.users,
		Accounts: d.accounts,
		Telegram: d.telegram,
		Mailer:   newMailerDouble(),
		Hasher:   d.hasher,
		Tokens:   &seqTokens{},
		Clock:    d.clock,
		BaseURL:  "https://hearth.test",
	})
	return svc, d
}

func TestStartSendsTheApproveLinkToTheBoundChat(t *testing.T) {
	svc, d := newEmailClaimService(t)

	got, err := svc.Start(context.Background(), emailClaimUser, "  me@example.com ", emailClaimPassword)
	if err != nil {
		t.Fatalf("Start() = %v, want nil", err)
	}
	msg := d.telegram.lastTo(emailClaimChat)
	if !strings.Contains(msg, "me@example.com") {
		t.Fatalf("message %q does not name the address", msg)
	}
	if !strings.Contains(msg, "https://hearth.test/account/email/approve?token=") {
		t.Fatalf("message %q has no approve link", msg)
	}
	if want := d.clock.Now().Add(15 * time.Minute); !got.ApproveExpiresAt.Equal(want) {
		t.Fatalf("ApproveExpiresAt = %v, want %v", got.ApproveExpiresAt, want)
	}
	if got.Email != "me@example.com" || got.ID == "" {
		t.Fatalf("Start() = %+v, want trimmed email and an id", got)
	}
}

func TestStartRefusesAnAccountThatAlreadyHasAnEmail(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.users.mustCreate(t, "has@example.com", "", "Has") // user-1
	d.accounts.bind(888, "user-1")

	_, err := svc.Start(context.Background(), "user-1", "new@example.com", emailClaimPassword)
	if !errors.Is(err, domain.ErrEmailAlreadySet) {
		t.Fatalf("Start() = %v, want ErrEmailAlreadySet", err)
	}
	if d.telegram.calls != 0 {
		t.Fatalf("telegram messages = %d, want 0", d.telegram.calls)
	}
}

func TestStartRefusesAnAccountWithNoTelegramChat(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.users.addTelegramOnly("lonely")

	_, err := svc.Start(context.Background(), "lonely", "me@example.com", emailClaimPassword)
	if !errors.Is(err, domain.ErrNoTelegramChat) {
		t.Fatalf("Start() = %v, want ErrNoTelegramChat", err)
	}
}

func TestStartRefusesAShortPasswordBeforeHashing(t *testing.T) {
	svc, d := newEmailClaimService(t)

	_, err := svc.Start(context.Background(), emailClaimUser, "me@example.com", "elevenchars") // 11
	if !errors.Is(err, usecase.ErrPasswordTooShort) {
		t.Fatalf("Start() = %v, want ErrPasswordTooShort", err)
	}
	if d.hasher.hashCalls != 0 {
		t.Fatalf("hash calls = %d, want 0", d.hasher.hashCalls)
	}
	if d.claims.rowCount() != 0 {
		t.Fatalf("claims written = %d, want 0", d.claims.rowCount())
	}
}

func TestStartRefusesAnImplausibleAddress(t *testing.T) {
	svc, d := newEmailClaimService(t)

	_, err := svc.Start(context.Background(), emailClaimUser, "not-an-address", emailClaimPassword)
	if !errors.Is(err, domain.ErrEmailNotPlausible) {
		t.Fatalf("Start() = %v, want ErrEmailNotPlausible", err)
	}
	if d.claims.rowCount() != 0 {
		t.Fatalf("claims written = %d, want 0", d.claims.rowCount())
	}
}

func TestStartRefusesWhileTheHasherIsFull(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.hasher.full = true

	_, err := svc.Start(context.Background(), emailClaimUser, "me@example.com", emailClaimPassword)
	if !errors.Is(err, usecase.ErrHasherBusy) {
		t.Fatalf("Start() = %v, want ErrHasherBusy", err)
	}
	if d.claims.rowCount() != 0 {
		t.Fatalf("claims written = %d, want 0", d.claims.rowCount())
	}
}

func TestStartIsLimitedToThreeAnHour(t *testing.T) {
	svc, d := newEmailClaimService(t)
	for i := 0; i < 3; i++ {
		if _, err := svc.Start(context.Background(), emailClaimUser, "me@example.com", emailClaimPassword); err != nil {
			t.Fatalf("Start #%d = %v, want nil", i+1, err)
		}
	}

	_, err := svc.Start(context.Background(), emailClaimUser, "me@example.com", emailClaimPassword)
	if !errors.Is(err, domain.ErrEmailClaimsRateLimited) {
		t.Fatalf("fourth Start() = %v, want ErrEmailClaimsRateLimited", err)
	}
	if d.claims.rowCount() != 3 {
		t.Fatalf("claims = %d, want 3", d.claims.rowCount())
	}
}

func TestStartNeverLooksTheAddressUp(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.users.mustCreate(t, "taken@example.com", "", "Taken")

	if _, err := svc.Start(context.Background(), emailClaimUser, "taken@example.com", emailClaimPassword); err != nil {
		t.Fatalf("Start() = %v, want nil: a taken address must look like any other", err)
	}
	if d.users.byEmailCalls != 0 {
		t.Fatalf("ByEmail calls = %d, want 0", d.users.byEmailCalls)
	}
}

func TestStartClosesTheRowWhenTheChatCannotBeReached(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.telegram.err = errors.New("bot blocked")

	_, err := svc.Start(context.Background(), emailClaimUser, "me@example.com", emailClaimPassword)
	if !errors.Is(err, domain.ErrTelegramUnreachable) {
		t.Fatalf("Start() = %v, want ErrTelegramUnreachable", err)
	}
	row, _ := d.claims.ByID(context.Background(), "claim-1")
	if row.ClosedAt == nil || row.PasswordHash != "" {
		t.Fatalf("row = %+v, want closed with its password hash cleared", row)
	}
}

func TestStatusMovesFromAwaitingChatToExpiredAfterFifteenMinutes(t *testing.T) {
	svc, d := newEmailClaimService(t)
	started, err := svc.Start(context.Background(), emailClaimUser, "me@example.com", emailClaimPassword)
	if err != nil {
		t.Fatal(err)
	}

	got, err := svc.Status(context.Background(), emailClaimUser, started.ID)
	if err != nil || got != usecase.EmailClaimAwaitingChat {
		t.Fatalf("Status() = %v, %v, want awaiting_chat", got, err)
	}
	d.clock.Advance(15*time.Minute + time.Second)
	got, err = svc.Status(context.Background(), emailClaimUser, started.ID)
	if err != nil || got != usecase.EmailClaimExpired {
		t.Fatalf("Status() after 15m = %v, %v, want expired", got, err)
	}
}

func TestStatusHidesAnotherMembersClaim(t *testing.T) {
	svc, _ := newEmailClaimService(t)
	started, err := svc.Start(context.Background(), emailClaimUser, "me@example.com", emailClaimPassword)
	if err != nil {
		t.Fatal(err)
	}

	if _, err := svc.Status(context.Background(), "someone-else", started.ID); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("other member: Status() = %v, want ErrNotFound", err)
	}
	if _, err := svc.Status(context.Background(), emailClaimUser, "no-such-claim"); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("unknown id: Status() = %v, want ErrNotFound", err)
	}
}
