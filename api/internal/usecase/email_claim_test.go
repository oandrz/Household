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
	sessions *sessionDouble
	apiToks  *apiTokenDouble
	members  *membershipDouble
	accounts *telegramAccountRepoDouble
	telegram *telegramSenderDouble
	mailer   *mailerDouble
	access   *accessRevokerDouble
	tokens   *seqTokens
	hasher   *countingHasher
	clock    *fixedClock
}

// newEmailClaimService builds the service over in-memory doubles with one
// Telegram-only household member (emailClaimUser) bound to emailClaimChat.
func newEmailClaimService(t *testing.T) (*usecase.EmailClaimService, *emailClaimDoubles) {
	t.Helper()
	return newEmailClaimServiceWith(t, func(*usecase.EmailClaimDeps) {})
}

// newEmailClaimServiceWith is newEmailClaimService with a chance to swap a
// dependency for a wrapper before the service is built.
func newEmailClaimServiceWith(t *testing.T, adjust func(*usecase.EmailClaimDeps)) (*usecase.EmailClaimService, *emailClaimDoubles) {
	t.Helper()
	users := newUserDouble()
	clock := &fixedClock{now: time.Now()}
	sessions := newSessionDouble(clock)
	apiToks := newAPITokenDouble()
	d := &emailClaimDoubles{
		claims:   newEmailClaimDouble(users, sessions, apiToks),
		users:    users,
		sessions: sessions,
		apiToks:  apiToks,
		members:  newMembershipDouble(users),
		accounts: newTelegramAccountRepoDouble(),
		telegram: newTelegramSenderDouble(),
		mailer:   newMailerDouble(),
		access:   newAccessRevokerDouble(sessions, apiToks),
		tokens:   &seqTokens{},
		hasher:   &countingHasher{},
		clock:    clock,
	}
	d.addTelegramMember(emailClaimUser, emailClaimChat)
	deps := usecase.EmailClaimDeps{
		Claims:   d.claims,
		Users:    d.users,
		Members:  d.members,
		Accounts: d.accounts,
		Telegram: d.telegram,
		Mailer:   d.mailer,
		Hasher:   d.hasher,
		Tokens:   d.tokens,
		Access:   d.access,
		Clock:    d.clock,
		BaseURL:  "https://hearth.test",
	}
	adjust(&deps)
	return usecase.NewEmailClaimService(deps), d
}

// addTelegramMember writes a household member with no email, a display name
// ("Name of <id>") and a bound chat.
func (d *emailClaimDoubles) addTelegramMember(userID string, chatID int64) {
	d.users.put(usecase.StoredUser{User: domain.User{ID: userID, DisplayName: "Name of " + userID}})
	d.members.put(domain.Membership{ID: "membership-of-" + userID, UserID: userID, HouseholdID: "household-1"})
	d.accounts.bind(chatID, userID)
}

func TestStartSendsTheApproveLinkToTheBoundChat(t *testing.T) {
	svc, d := newEmailClaimService(t)

	got, err := svc.Start(context.Background(), emailClaimUser, "  me@example.com ")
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

	_, err := svc.Start(context.Background(), "user-1", "new@example.com")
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

	_, err := svc.Start(context.Background(), "lonely", "me@example.com")
	if !errors.Is(err, domain.ErrNoTelegramChat) {
		t.Fatalf("Start() = %v, want ErrNoTelegramChat", err)
	}
}

// A password refused at the finishing step must cost nothing: no hash, and
// the mailed link still works for a second try.
func TestVerifyRefusesAShortPasswordAndTheLinkStillWorks(t *testing.T) {
	svc, d := newEmailClaimService(t)
	id, verifyToken := approvedFreeClaim(t, svc, d)

	_, err := svc.Verify(context.Background(), verifyToken, "elevenchars") // 11
	if !errors.Is(err, usecase.ErrPasswordTooShort) {
		t.Fatalf("Verify() = %v, want ErrPasswordTooShort", err)
	}
	if d.hasher.hashCalls != 0 {
		t.Fatalf("hash calls = %d, want 0", d.hasher.hashCalls)
	}
	assertStatus(t, svc, emailClaimUser, id, usecase.EmailClaimAwaitingEmail)

	if _, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword); err != nil {
		t.Fatalf("Verify() with a good password = %v, want nil", err)
	}
}

func TestVerifyRefusesAnOverlongPasswordAndTheLinkStillWorks(t *testing.T) {
	svc, d := newEmailClaimService(t)
	id, verifyToken := approvedFreeClaim(t, svc, d)

	_, err := svc.Verify(context.Background(), verifyToken, strings.Repeat("x", 257))
	if !errors.Is(err, usecase.ErrPasswordTooLong) {
		t.Fatalf("Verify() = %v, want ErrPasswordTooLong", err)
	}
	if d.hasher.hashCalls != 0 {
		t.Fatalf("hash calls = %d, want 0", d.hasher.hashCalls)
	}
	assertStatus(t, svc, emailClaimUser, id, usecase.EmailClaimAwaitingEmail)
}

// The verify route is public, so a guessed or dead token must be turned
// away before the expensive hash runs.
func TestVerifyOnADeadLinkCostsNoHash(t *testing.T) {
	svc, d := newEmailClaimService(t)

	if _, err := svc.Verify(context.Background(), "no-such-token", emailClaimPassword); !errors.Is(err, domain.ErrTokenExpired) {
		t.Fatalf("Verify() = %v, want ErrTokenExpired", err)
	}
	if d.hasher.hashCalls != 0 {
		t.Fatalf("hash calls = %d, want 0", d.hasher.hashCalls)
	}
}

func TestStartRefusesAnImplausibleAddress(t *testing.T) {
	svc, d := newEmailClaimService(t)

	_, err := svc.Start(context.Background(), emailClaimUser, "not-an-address")
	if !errors.Is(err, domain.ErrEmailNotPlausible) {
		t.Fatalf("Start() = %v, want ErrEmailNotPlausible", err)
	}
	if d.claims.rowCount() != 0 {
		t.Fatalf("claims written = %d, want 0", d.claims.rowCount())
	}
}

func TestVerifyRefusesWhileTheHasherIsFullAndTheLinkStillWorks(t *testing.T) {
	svc, d := newEmailClaimService(t)
	id, verifyToken := approvedFreeClaim(t, svc, d)
	d.hasher.full = true

	_, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword)
	if !errors.Is(err, usecase.ErrHasherBusy) {
		t.Fatalf("Verify() = %v, want ErrHasherBusy", err)
	}
	if d.hasher.hashCalls != 0 {
		t.Fatalf("hash calls = %d, want 0", d.hasher.hashCalls)
	}
	assertStatus(t, svc, emailClaimUser, id, usecase.EmailClaimAwaitingEmail)

	d.hasher.full = false
	if _, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword); err != nil {
		t.Fatalf("Verify() once the hasher has room = %v, want nil", err)
	}
}

// Start never hashes: it has no password to hash. A busy hasher therefore
// cannot refuse it.
func TestStartDoesNotHash(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.hasher.full = true

	if _, err := svc.Start(context.Background(), emailClaimUser, "me@example.com"); err != nil {
		t.Fatalf("Start() = %v, want nil", err)
	}
	if d.hasher.hashCalls != 0 {
		t.Fatalf("hash calls = %d, want 0", d.hasher.hashCalls)
	}
}

// A thief holding a stolen browser session can start a request for the
// owner's own address. The owner, seeing a familiar address, approves it in
// the chat and finishes from their own mailbox. The account must end up
// with the password the owner typed on the verify page: Start takes none,
// so there is nothing the thief could have chosen.
func TestAStolenSessionCannotChooseThePassword(t *testing.T) {
	svc, d := newEmailClaimService(t)
	const ownersPassword = "the owner's own password"
	_, verifyToken := approvedFreeClaim(t, svc, d) // the thief's Start

	if _, err := svc.Verify(context.Background(), verifyToken, ownersPassword); err != nil {
		t.Fatalf("Verify() = %v, want nil", err)
	}
	user, _ := d.users.ByID(context.Background(), emailClaimUser)
	if user.PasswordHash != "hashed:"+ownersPassword {
		t.Fatalf("password hash = %q, want the one typed on the verify page", user.PasswordHash)
	}
}

func TestStartIsLimitedToThreeAnHour(t *testing.T) {
	svc, d := newEmailClaimService(t)
	for i := 0; i < 3; i++ {
		if _, err := svc.Start(context.Background(), emailClaimUser, "me@example.com"); err != nil {
			t.Fatalf("Start #%d = %v, want nil", i+1, err)
		}
	}

	_, err := svc.Start(context.Background(), emailClaimUser, "me@example.com")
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

	if _, err := svc.Start(context.Background(), emailClaimUser, "taken@example.com"); err != nil {
		t.Fatalf("Start() = %v, want nil: a taken address must look like any other", err)
	}
	if d.users.byEmailCalls != 0 {
		t.Fatalf("ByEmail calls = %d, want 0", d.users.byEmailCalls)
	}
}

func TestStartClosesTheRowWhenTheChatCannotBeReached(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.telegram.err = errors.New("bot blocked")

	_, err := svc.Start(context.Background(), emailClaimUser, "me@example.com")
	if !errors.Is(err, domain.ErrTelegramUnreachable) {
		t.Fatalf("Start() = %v, want ErrTelegramUnreachable", err)
	}
	row, _ := d.claims.ByID(context.Background(), "claim-1")
	if row.ClosedAt == nil {
		t.Fatalf("row = %+v, want closed", row)
	}
}

func TestStatusMovesFromAwaitingChatToExpiredAfterFifteenMinutes(t *testing.T) {
	svc, d := newEmailClaimService(t)
	started, err := svc.Start(context.Background(), emailClaimUser, "me@example.com")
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
	started, err := svc.Start(context.Background(), emailClaimUser, "me@example.com")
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

// startClaim starts a claim for userID and returns its id and the raw approve
// token, read out of the link the chat was sent.
func startClaim(t *testing.T, svc *usecase.EmailClaimService, d *emailClaimDoubles, userID string, chatID int64, email string) (string, string) {
	t.Helper()
	started, err := svc.Start(context.Background(), userID, email)
	if err != nil {
		t.Fatalf("Start() = %v, want nil", err)
	}
	return started.ID, tokenAfter(t, d.telegram.lastTo(chatID), "/account/email/approve?token=")
}

// tokenAfter returns the token that follows marker in text, up to the next
// whitespace.
func tokenAfter(t *testing.T, text, marker string) string {
	t.Helper()
	_, rest, ok := strings.Cut(text, marker)
	if !ok {
		t.Fatalf("%q has no %q", text, marker)
	}
	return strings.Fields(rest)[0]
}

// approvedFreeClaim starts and approves a claim for me@example.com and
// returns its id and the raw verify token from the mailed link.
func approvedFreeClaim(t *testing.T, svc *usecase.EmailClaimService, d *emailClaimDoubles) (string, string) {
	t.Helper()
	id, approveToken := startClaim(t, svc, d, emailClaimUser, emailClaimChat, "me@example.com")
	if _, err := svc.Approve(context.Background(), approveToken); err != nil {
		t.Fatalf("Approve() = %v, want nil", err)
	}
	d.mailer.waitForSends(t, 1)
	verifications, _ := d.mailer.emailClaimMail()
	if len(verifications) != 1 {
		t.Fatalf("verification mails = %d, want 1", len(verifications))
	}
	return id, tokenAfter(t, verifications[0].URL, "/account/email/verify?token=")
}

func assertStatus(t *testing.T, svc *usecase.EmailClaimService, userID, claimID string, want usecase.EmailClaimStatus) {
	t.Helper()
	got, err := svc.Status(context.Background(), userID, claimID)
	if err != nil || got != want {
		t.Fatalf("Status(%s) = %q, %v, want %q", claimID, got, err, want)
	}
}

func TestApproveOnAFreeAddressMailsAVerifyLink(t *testing.T) {
	svc, d := newEmailClaimService(t)
	id, approveToken := startClaim(t, svc, d, emailClaimUser, emailClaimChat, "me@example.com")

	got, err := svc.Approve(context.Background(), approveToken)
	if err != nil || got != "me@example.com" {
		t.Fatalf("Approve() = %q, %v, want me@example.com, nil", got, err)
	}
	if row, _ := d.claims.ByID(context.Background(), id); !row.HasVerifyToken {
		t.Fatal("approved row has no verify token, want one")
	}
	d.mailer.waitForSends(t, 1)
	verifications, notices := d.mailer.emailClaimMail()
	if len(verifications) != 1 || len(notices) != 0 {
		t.Fatalf("verifications = %d, in-use notices = %d, want 1 and 0", len(verifications), len(notices))
	}
	mail := verifications[0]
	if mail.To != "me@example.com" || mail.Name != "Name of "+emailClaimUser {
		t.Fatalf("mail = %+v, want to me@example.com, addressed by display name", mail)
	}
	if !strings.Contains(mail.URL, "https://hearth.test/account/email/verify?token=") {
		t.Fatalf("mail URL %q has no verify link", mail.URL)
	}
}

func TestApproveOnATakenAddressMailsTheInUseNoticeAndNoLink(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.users.mustCreate(t, "taken@example.com", "", "Taken")
	id, approveToken := startClaim(t, svc, d, emailClaimUser, emailClaimChat, "taken@example.com")

	got, err := svc.Approve(context.Background(), approveToken)
	if err != nil || got != "taken@example.com" {
		t.Fatalf("Approve() = %q, %v, want taken@example.com, nil", got, err)
	}
	// No stored verify token means no link, mailed or guessed, can complete it.
	if row, _ := d.claims.ByID(context.Background(), id); row.HasVerifyToken {
		t.Fatal("taken-address row stores a verify token, want none")
	}
	d.mailer.waitForSends(t, 1)
	verifications, notices := d.mailer.emailClaimMail()
	if len(verifications) != 0 {
		t.Fatalf("verification mails = %d, want 0", len(verifications))
	}
	if len(notices) != 1 || notices[0] != "taken@example.com" {
		t.Fatalf("in-use notices = %v, want one to taken@example.com", notices)
	}
}

// The person who started the request has not proved they own the mailbox,
// so nothing they can see -- the answer, or the row their Settings panel
// polls -- may differ between a free and a taken address.
func TestApproveAnswersTheSameAndReadsTheSameOnBothBranches(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.users.mustCreate(t, "taken@example.com", "", "Taken")
	d.addTelegramMember("tg-user-2", 778)
	freeID, freeToken := startClaim(t, svc, d, emailClaimUser, emailClaimChat, "free@example.com")
	takenID, takenToken := startClaim(t, svc, d, "tg-user-2", 778, "taken@example.com")

	free, freeErr := svc.Approve(context.Background(), freeToken)
	taken, takenErr := svc.Approve(context.Background(), takenToken)
	if free != "free@example.com" || freeErr != nil || taken != "taken@example.com" || takenErr != nil {
		t.Fatalf("Approve() = (%q, %v) and (%q, %v), want each email with nil", free, freeErr, taken, takenErr)
	}
	if d.users.byEmailCalls != 2 {
		t.Fatalf("ByEmail calls = %d, want one per approve", d.users.byEmailCalls)
	}
	d.mailer.waitForSends(t, 2)
	verifications, notices := d.mailer.emailClaimMail()
	if len(verifications) != 1 || len(notices) != 1 {
		t.Fatalf("verifications = %d, in-use notices = %d, want one each", len(verifications), len(notices))
	}

	d.clock.Advance(time.Minute)
	assertStatus(t, svc, emailClaimUser, freeID, usecase.EmailClaimAwaitingEmail)
	assertStatus(t, svc, "tg-user-2", takenID, usecase.EmailClaimAwaitingEmail)
	d.clock.Advance(58 * time.Minute)
	assertStatus(t, svc, emailClaimUser, freeID, usecase.EmailClaimAwaitingEmail)
	assertStatus(t, svc, "tg-user-2", takenID, usecase.EmailClaimAwaitingEmail)
	d.clock.Advance(2 * time.Minute)
	assertStatus(t, svc, emailClaimUser, freeID, usecase.EmailClaimExpired)
	assertStatus(t, svc, "tg-user-2", takenID, usecase.EmailClaimExpired)
}

func TestApproveTreatsADifferentlyCasedRegisteredAddressAsTaken(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.users.mustCreate(t, "me@example.com", "", "Me")
	_, approveToken := startClaim(t, svc, d, emailClaimUser, emailClaimChat, "Me@Example.COM")

	if _, err := svc.Approve(context.Background(), approveToken); err != nil {
		t.Fatalf("Approve() = %v, want nil", err)
	}
	d.mailer.waitForSends(t, 1)
	verifications, notices := d.mailer.emailClaimMail()
	if len(verifications) != 0 || len(notices) != 1 {
		t.Fatalf("verifications = %d, in-use notices = %d, want 0 and 1", len(verifications), len(notices))
	}
}

func TestApproveTwiceSendsOneMailAndTheSecondIsGone(t *testing.T) {
	svc, d := newEmailClaimService(t)
	_, approveToken := startClaim(t, svc, d, emailClaimUser, emailClaimChat, "me@example.com")
	if _, err := svc.Approve(context.Background(), approveToken); err != nil {
		t.Fatalf("first Approve() = %v, want nil", err)
	}
	d.mailer.waitForSends(t, 1)

	if _, err := svc.Approve(context.Background(), approveToken); !errors.Is(err, domain.ErrTokenExpired) {
		t.Fatalf("second Approve() = %v, want ErrTokenExpired", err)
	}
	d.mailer.assertNoSendsWithin(t, 50*time.Millisecond)
	verifications, _ := d.mailer.emailClaimMail()
	if len(verifications) != 1 {
		t.Fatalf("verification mails = %d, want 1", len(verifications))
	}
}

func TestApproveAnswersSuccessWhenTheMailCannotBeSent(t *testing.T) {
	svc, d := newEmailClaimService(t)
	d.mailer.failEverySend(errors.New("relay down"))
	_, approveToken := startClaim(t, svc, d, emailClaimUser, emailClaimChat, "me@example.com")

	got, err := svc.Approve(context.Background(), approveToken)
	if err != nil || got != "me@example.com" {
		t.Fatalf("Approve() = %q, %v, want me@example.com, nil", got, err)
	}
	d.mailer.waitForSends(t, 1)
}

func TestPreviewApproveChangesNothing(t *testing.T) {
	svc, d := newEmailClaimService(t)
	id, approveToken := startClaim(t, svc, d, emailClaimUser, emailClaimChat, "me@example.com")

	got, err := svc.PreviewApprove(context.Background(), approveToken)
	if err != nil {
		t.Fatalf("PreviewApprove() = %v, want nil", err)
	}
	if got.Email != "me@example.com" || got.DisplayName != "Name of "+emailClaimUser {
		t.Fatalf("PreviewApprove() = %+v, want the address and the account's name", got)
	}
	assertStatus(t, svc, emailClaimUser, id, usecase.EmailClaimAwaitingChat)
	if _, err := svc.Approve(context.Background(), approveToken); err != nil {
		t.Fatalf("Approve() after preview = %v, want nil", err)
	}
	d.mailer.waitForSends(t, 1)
}

func TestPreviewVerifyShowsTheAddressAndChangesNothing(t *testing.T) {
	svc, d := newEmailClaimService(t)
	_, verifyToken := approvedFreeClaim(t, svc, d)

	got, err := svc.PreviewVerify(context.Background(), verifyToken)
	if err != nil || got.Email != "me@example.com" || got.DisplayName != "Name of "+emailClaimUser {
		t.Fatalf("PreviewVerify() = %+v, %v, want the address and the account's name", got, err)
	}
	if _, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword); err != nil {
		t.Fatalf("Verify() after preview = %v, want nil", err)
	}
}

func TestVerifyWritesTheEmailSignsOutEverywhereAndTellsTheChat(t *testing.T) {
	svc, d := newEmailClaimService(t)
	id, verifyToken := approvedFreeClaim(t, svc, d)

	got, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword)
	if err != nil {
		t.Fatalf("Verify() = %v, want nil", err)
	}
	if got.Email != "me@example.com" || !got.SignedOutEverywhere {
		t.Fatalf("Verify() = %+v, want me@example.com, signed out everywhere", got)
	}
	user, _ := d.users.ByID(context.Background(), emailClaimUser)
	if user.Email != "me@example.com" || user.PasswordHash != "hashed:"+emailClaimPassword {
		t.Fatalf("user = %+v, want the email and the verify page's password written", user)
	}
	if len(d.access.calls) != 1 || d.access.calls[0] != (revokeCall{UserID: emailClaimUser, Chat: usecase.KeepChat}) {
		t.Fatalf("RevokeAccess calls = %+v, want one for the user, keeping the chat", d.access.calls)
	}
	want := "me@example.com was added to your Hearth account. You can now sign in with it and your new password."
	if msg := d.telegram.lastTo(emailClaimChat); msg != want {
		t.Fatalf("chat message = %q, want %q", msg, want)
	}
	assertStatus(t, svc, emailClaimUser, id, usecase.EmailClaimDone)
	if _, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword); !errors.Is(err, domain.ErrTokenExpired) {
		t.Fatalf("second Verify() = %v, want ErrTokenExpired", err)
	}
}

// Sessions and API tokens end inside the write itself, so even when the rest
// of the cut-off fails no old session outlives the email.
func TestVerifyReportsAFailedCutOffWithoutUndoingTheEmailAndSessionsAreStillGone(t *testing.T) {
	svc, d := newEmailClaimService(t)
	_, verifyToken := approvedFreeClaim(t, svc, d)
	if err := d.sessions.Create(context.Background(), []byte("stolen"), emailClaimUser, "household-1", d.clock.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if _, err := d.apiToks.Create(context.Background(), []byte("tok"), "hth_", domain.APIToken{UserID: emailClaimUser}); err != nil {
		t.Fatal(err)
	}
	d.access.failNext(errors.New("connection reset"))

	got, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword)
	if err != nil {
		t.Fatalf("Verify() = %v, want nil", err)
	}
	if got.SignedOutEverywhere {
		t.Fatal("SignedOutEverywhere = true, want false after a failed revoke")
	}
	if user, _ := d.users.ByID(context.Background(), emailClaimUser); user.Email != "me@example.com" {
		t.Fatalf("user email = %q, want it kept", user.Email)
	}
	if n := d.sessions.liveForUser(emailClaimUser); n != 0 {
		t.Fatalf("live sessions = %d, want 0", n)
	}
	if _, err := d.apiToks.ByTokenHash(context.Background(), []byte("tok")); !errors.Is(err, domain.ErrNotFound) {
		t.Fatalf("API token lookup = %v, want ErrNotFound (revoked)", err)
	}
}

func TestVerifySucceedsWhenTheChatCannotBeTold(t *testing.T) {
	svc, d := newEmailClaimService(t)
	_, verifyToken := approvedFreeClaim(t, svc, d)
	d.telegram.err = errors.New("bot blocked")

	got, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword)
	if err != nil || got.Email != "me@example.com" {
		t.Fatalf("Verify() = %+v, %v, want success", got, err)
	}
}

func TestVerifyOnADeadLinkIsTokenExpired(t *testing.T) {
	svc, d := newEmailClaimService(t)
	_, verifyToken := approvedFreeClaim(t, svc, d)
	d.clock.Advance(time.Hour + time.Second)

	for name, call := range map[string]func(string) error{
		"Verify": func(tok string) error {
			_, err := svc.Verify(context.Background(), tok, emailClaimPassword)
			return err
		},
		"PreviewVerify":  func(tok string) error { _, err := svc.PreviewVerify(context.Background(), tok); return err },
		"Approve":        func(tok string) error { _, err := svc.Approve(context.Background(), tok); return err },
		"PreviewApprove": func(tok string) error { _, err := svc.PreviewApprove(context.Background(), tok); return err },
	} {
		if err := call("no-such-token"); !errors.Is(err, domain.ErrTokenExpired) {
			t.Errorf("%s(unknown) = %v, want ErrTokenExpired", name, err)
		}
	}
	if _, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword); !errors.Is(err, domain.ErrTokenExpired) {
		t.Fatalf("Verify(expired) = %v, want ErrTokenExpired", err)
	}
	if user, _ := d.users.ByID(context.Background(), emailClaimUser); user.Email != "" {
		t.Fatalf("user email = %q, want none", user.Email)
	}
}

func TestVerifyForAnAccountThatLeftTheHouseholdClosesTheClaimAndWritesNothing(t *testing.T) {
	svc, d := newEmailClaimService(t)
	id, verifyToken := approvedFreeClaim(t, svc, d)
	d.members.remove("membership-of-" + emailClaimUser)

	if _, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword); !errors.Is(err, domain.ErrTokenExpired) {
		t.Fatalf("Verify() = %v, want ErrTokenExpired", err)
	}
	if user, _ := d.users.ByID(context.Background(), emailClaimUser); user.Email != "" {
		t.Fatalf("user email = %q, want none", user.Email)
	}
	if len(d.access.calls) != 0 {
		t.Fatalf("RevokeAccess calls = %d, want 0", len(d.access.calls))
	}
	row, _ := d.claims.ByID(context.Background(), id)
	if row.ClosedAt == nil {
		t.Fatal("claim left open, want closed")
	}
	assertStatus(t, svc, emailClaimUser, id, usecase.EmailClaimExpired)
}

// The address can be registered between approve and finish. The caller has
// just proved they own it, so saying so is no leak.
func TestVerifyOnAnAddressTakenSinceApproveIsEmailTaken(t *testing.T) {
	svc, d := newEmailClaimService(t)
	id, verifyToken := approvedFreeClaim(t, svc, d)
	d.users.mustCreate(t, "ME@example.com", "", "Quicker")

	if _, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword); !errors.Is(err, domain.ErrEmailTaken) {
		t.Fatalf("Verify() = %v, want ErrEmailTaken", err)
	}
	if len(d.access.calls) != 0 {
		t.Fatalf("RevokeAccess calls = %d, want 0", len(d.access.calls))
	}
	assertStatus(t, svc, emailClaimUser, id, usecase.EmailClaimExpired)
}

func TestVerifyOnAnAccountThatGainedAnEmailIsEmailAlreadySet(t *testing.T) {
	svc, d := newEmailClaimService(t)
	id, verifyToken := approvedFreeClaim(t, svc, d)
	user, _ := d.users.ByID(context.Background(), emailClaimUser)
	user.Email = "other@example.com"
	d.users.put(user)

	if _, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword); !errors.Is(err, domain.ErrEmailAlreadySet) {
		t.Fatalf("Verify() = %v, want ErrEmailAlreadySet", err)
	}
	if len(d.access.calls) != 0 {
		t.Fatalf("RevokeAccess calls = %d, want 0", len(d.access.calls))
	}
	assertStatus(t, svc, emailClaimUser, id, usecase.EmailClaimExpired)
}

func TestStatusReadsExpiredForAClaimALaterStartReplaced(t *testing.T) {
	svc, _ := newEmailClaimService(t)
	first, err := svc.Start(context.Background(), emailClaimUser, "me@example.com")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Start(context.Background(), emailClaimUser, "me@example.com"); err != nil {
		t.Fatal(err)
	}

	assertStatus(t, svc, emailClaimUser, first.ID, usecase.EmailClaimExpired)
}

// A failed token mint must look the same whether or not the address is
// taken. That holds only because the mint runs before the branch is known.
func TestApproveAnswersTheSameWhenTheVerifyTokenCannotBeMinted(t *testing.T) {
	for _, tc := range []struct{ name, email string }{
		{"free address", "free@example.com"},
		{"taken address", "taken@example.com"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			svc, d := newEmailClaimService(t)
			d.users.mustCreate(t, "taken@example.com", "", "Taken")
			id, approveToken := startClaim(t, svc, d, emailClaimUser, emailClaimChat, tc.email)
			d.tokens.failNext(errors.New("entropy exhausted"))

			got, err := svc.Approve(context.Background(), approveToken)
			if err != nil || got != tc.email {
				t.Fatalf("Approve() = %q, %v, want %s, nil", got, err, tc.email)
			}
			d.mailer.assertNoSendsWithin(t, 50*time.Millisecond)
			assertStatus(t, svc, emailClaimUser, id, usecase.EmailClaimAwaitingChat)
		})
	}
}

// cancelOnComplete is the claim double with a caller who leaves the moment
// the email has been written.
type cancelOnComplete struct {
	*emailClaimDouble
	cancel context.CancelFunc
}

func (c cancelOnComplete) Complete(ctx context.Context, hash []byte, passwordHash string, now time.Time) (usecase.EmailClaim, error) {
	claim, err := c.emailClaimDouble.Complete(ctx, hash, passwordHash, now)
	c.cancel()
	return claim, err
}

func TestVerifyStillSignsOutEverywhereWhenTheCallerLeavesAfterTheWrite(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	svc, d := newEmailClaimServiceWith(t, func(deps *usecase.EmailClaimDeps) {
		deps.Claims = cancelOnComplete{emailClaimDouble: deps.Claims.(*emailClaimDouble), cancel: cancel}
		deps.Access = ctxCheckingRevoker{deps.Access.(*accessRevokerDouble)}
	})
	_, verifyToken := approvedFreeClaim(t, svc, d)

	got, err := svc.Verify(ctx, verifyToken, emailClaimPassword)
	if err != nil || !got.SignedOutEverywhere {
		t.Fatalf("Verify() = %+v, %v, want signed out everywhere although the caller left", got, err)
	}
	if len(d.access.calls) != 1 {
		t.Fatalf("RevokeAccess calls = %d, want 1", len(d.access.calls))
	}
}

// userByIDFailer fails Users.ByID once failByID is armed, so a test can let
// Start through and break only the approve that follows.
type userByIDFailer struct {
	*userDouble
	failByID error
}

func (u *userByIDFailer) ByID(ctx context.Context, id string) (usecase.StoredUser, error) {
	if u.failByID != nil {
		return usecase.StoredUser{}, u.failByID
	}
	return u.userDouble.ByID(ctx, id)
}

// A failed account lookup must look the same whether or not the address is
// taken. That holds only because the lookup runs before the branch is known.
func TestApproveAnswersTheSameWhenTheAccountCannotBeRead(t *testing.T) {
	for _, tc := range []struct{ name, email string }{
		{"free address", "free@example.com"},
		{"taken address", "taken@example.com"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var users *userByIDFailer
			svc, d := newEmailClaimServiceWith(t, func(deps *usecase.EmailClaimDeps) {
				users = &userByIDFailer{userDouble: deps.Users.(*userDouble)}
				deps.Users = users
			})
			d.users.mustCreate(t, "taken@example.com", "", "Taken")
			id, approveToken := startClaim(t, svc, d, emailClaimUser, emailClaimChat, tc.email)
			users.failByID = errors.New("connection reset")

			got, err := svc.Approve(context.Background(), approveToken)
			if err != nil || got != tc.email {
				t.Fatalf("Approve() = %q, %v, want %s, nil", got, err, tc.email)
			}
			d.mailer.assertNoSendsWithin(t, 50*time.Millisecond)
			assertStatus(t, svc, emailClaimUser, id, usecase.EmailClaimAwaitingChat)
		})
	}
}

// closeFailer is the claim double with a Close that always fails.
type closeFailer struct{ *emailClaimDouble }

func (closeFailer) Close(context.Context, string, time.Time) error {
	return errors.New("connection reset")
}

func TestVerifyForAnAccountThatLeftTheHouseholdIsExpiredEvenWhenTheCloseFails(t *testing.T) {
	svc, d := newEmailClaimServiceWith(t, func(deps *usecase.EmailClaimDeps) {
		deps.Claims = closeFailer{deps.Claims.(*emailClaimDouble)}
	})
	_, verifyToken := approvedFreeClaim(t, svc, d)
	d.members.remove("membership-of-" + emailClaimUser)

	if _, err := svc.Verify(context.Background(), verifyToken, emailClaimPassword); !errors.Is(err, domain.ErrTokenExpired) {
		t.Fatalf("Verify() = %v, want ErrTokenExpired", err)
	}
}
