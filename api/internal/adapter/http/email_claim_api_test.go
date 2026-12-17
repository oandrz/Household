package httpadapter_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/adapter/crypto"
	httpadapter "github.com/andreasoentoro/hearth/api/internal/adapter/http"
	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres"
	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

const (
	emailClaimChat     = int64(9100)
	emailClaimPassword = "a-long-enough-password"
	emailClaimBase     = "/api/v1/auth/email"
)

// claimChat records what the bot would have sent to the chat, so a test can
// read the approve link out of it.
type claimChat struct {
	mu   sync.Mutex
	last string
}

func (c *claimChat) SendMessage(_ context.Context, _ int64, text string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.last = text
	return nil
}

func (c *claimChat) text() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.last
}

// claimMailer records the verify link; every other mail is the noop one.
type claimMailer struct {
	noopMailer
	urls chan string
}

func (m *claimMailer) SendEmailVerification(_ context.Context, _, _, url string) error {
	m.urls <- url
	return nil
}

// emailClaimHarness is the router with a real EmailClaimService over the
// test database, plus the two doubles that stand in for Telegram and mail.
type emailClaimHarness struct {
	env    *testEnv
	router http.Handler
	chat   *claimChat
	mailer *claimMailer
}

// newEmailClaimHarness signs the owner in, then turns the owner into a
// Telegram-only account (no email, a bound chat), so the session cookie is
// valid for an account that may add an email.
func newEmailClaimHarness(t *testing.T) (*emailClaimHarness, *http.Cookie, *http.Cookie) {
	t.Helper()
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	env.bindChat(t, env.ownerEmail, emailClaimChat, "owner_tg")
	if _, err := env.db.Pool().Exec(context.Background(),
		`UPDATE users SET email = NULL WHERE id = $1`, env.userIDFor(t, env.ownerEmail)); err != nil {
		t.Fatalf("make the owner Telegram-only: %v", err)
	}

	chat := &claimChat{}
	mailer := &claimMailer{urls: make(chan string, 8)}
	svc := usecase.NewEmailClaimService(usecase.EmailClaimDeps{
		Claims:   postgres.NewEmailClaimRepo(env.db),
		Users:    env.users,
		Members:  env.deps.Memberships,
		Accounts: env.telegramAccounts,
		Telegram: chat,
		Mailer:   mailer,
		Hasher:   crypto.NewArgon2Hasher(1, 8*1024, 1),
		Tokens:   env.tokens,
		Access:   postgres.NewAccessRevokeRepo(env.db),
		Clock:    env.deps.Clock,
		BaseURL:  "http://localhost:5173",
	})
	d := env.deps
	d.EmailClaim = svc
	return &emailClaimHarness{env: env, router: httpadapter.NewRouter(d), chat: chat, mailer: mailer}, session, csrf
}

func (h *emailClaimHarness) start(t *testing.T, session, csrf *http.Cookie, email string) *httptest.ResponseRecorder {
	t.Helper()
	return doOnAuthed(h.router, http.MethodPost, emailClaimBase+"/requests",
		map[string]string{"email": email}, session, csrf)
}

// verify finishes a claim from the mailed link with the given password.
func (h *emailClaimHarness) verify(token, password string) *httptest.ResponseRecorder {
	return doOn(h.router, http.MethodPost, emailClaimBase+"/verify",
		map[string]string{"token": token, "password": password})
}

// signInStatus tries a password sign-in and returns only the status, so a
// test can show a password does NOT work.
func (h *emailClaimHarness) signInStatus(email, password string) int {
	h.env.signInSeq++
	addr := fmt.Sprintf("198.51.100.%d:1234", h.env.signInSeq%250+1)
	return h.env.doFrom(addr, http.MethodPost, "/api/v1/auth/sign-in",
		map[string]string{"email": email, "password": password}).Code
}

func tokenIn(t *testing.T, text, marker string) string {
	t.Helper()
	_, rest, ok := strings.Cut(text, marker)
	if !ok {
		t.Fatalf("%q has no %q", text, marker)
	}
	return strings.Fields(rest)[0]
}

func (h *emailClaimHarness) approveToken(t *testing.T) string {
	return tokenIn(t, h.chat.text(), "/account/email/approve?token=")
}

func (h *emailClaimHarness) verifyToken(t *testing.T) string {
	t.Helper()
	select {
	case url := <-h.mailer.urls:
		return tokenIn(t, url, "/account/email/verify?token=")
	case <-time.After(5 * time.Second):
		t.Fatal("no verification mail was sent")
		return ""
	}
}

var emailClaimRoutes = []struct{ method, path string }{
	{http.MethodPost, emailClaimBase + "/requests"},
	{http.MethodGet, emailClaimBase + "/requests/some-id"},
	{http.MethodGet, emailClaimBase + "/approve/some-token"},
	{http.MethodPost, emailClaimBase + "/approve"},
	{http.MethodGet, emailClaimBase + "/verify/some-token"},
	{http.MethodPost, emailClaimBase + "/verify"},
}

func TestStartingAnEmailClaimNeedsABrowserSession(t *testing.T) {
	h, session, csrf := newEmailClaimHarness(t)
	tok := h.env.mustCreateToken(t, session, csrf, "email-claim-guard")

	rec := doOn(h.router, http.MethodPost, emailClaimBase+"/requests",
		map[string]string{"email": "me@example.com"})
	assertErrorResponse(t, rec, http.StatusUnauthorized, "UNAUTHENTICATED")

	for _, r := range emailClaimRoutes[:2] {
		req := httptest.NewRequest(r.method, r.path, nil)
		req.Header.Set("Authorization", "Bearer "+tok.Token)
		out := httptest.NewRecorder()
		h.router.ServeHTTP(out, req)
		assertErrorResponse(t, out, http.StatusForbidden, "SESSION_REQUIRED")
	}
}

func TestStartingAnEmailClaimNeedsCSRF(t *testing.T) {
	h, session, _ := newEmailClaimHarness(t)
	rec := doOn(h.router, http.MethodPost, emailClaimBase+"/requests",
		map[string]string{"email": "me@example.com"}, session)
	assertErrorResponse(t, rec, http.StatusForbidden, "CSRF_INVALID")
}

func TestStartAnswers202WithTheRequestId(t *testing.T) {
	h, session, csrf := newEmailClaimHarness(t)
	rec := h.start(t, session, csrf, "me@example.com")
	if rec.Code != http.StatusAccepted {
		t.Fatalf("start = %d %s, want 202", rec.Code, rec.Body.String())
	}
	var body struct {
		ID, Email, ApproveExpiresAt string
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode %s: %v", rec.Body.String(), err)
	}
	if body.ID == "" || body.Email != "me@example.com" || body.ApproveExpiresAt == "" {
		t.Fatalf("body = %s, want id, email and approveExpiresAt", rec.Body.String())
	}

	status := doOn(h.router, http.MethodGet, emailClaimBase+"/requests/"+body.ID, nil, session)
	if status.Code != http.StatusOK || !strings.Contains(status.Body.String(), `"status":"awaiting_chat"`) {
		t.Fatalf("status = %d %s, want 200 awaiting_chat", status.Code, status.Body.String())
	}
}

func TestStartMapsItsRefusals(t *testing.T) {
	h, session, csrf := newEmailClaimHarness(t)
	rec := h.start(t, session, csrf, "not-an-address")
	assertErrorResponse(t, rec, http.StatusUnprocessableEntity, "EMAIL_NOT_VALID")
}

// A stolen session can start a request for the owner's own address, and the
// owner may well approve a familiar address. A password sent to Start is
// ignored, so the account's password is the one typed on the verify page
// and the thief's does not sign in.
func TestStartIgnoresAPasswordSoOnlyTheVerifyPagesPasswordSignsIn(t *testing.T) {
	h, session, csrf := newEmailClaimHarness(t)
	const email = "owner-mailbox@example.com"
	const thiefsPassword = "the-thiefs-chosen-password"
	const ownersPassword = "the-owners-own-password"

	rec := doOnAuthed(h.router, http.MethodPost, emailClaimBase+"/requests",
		map[string]string{"email": email, "password": thiefsPassword}, session, csrf)
	if rec.Code != http.StatusAccepted {
		t.Fatalf("start = %d %s, want 202 (the password field ignored)", rec.Code, rec.Body.String())
	}
	doOn(h.router, http.MethodPost, emailClaimBase+"/approve", map[string]string{"token": h.approveToken(t)})
	if rec := h.verify(h.verifyToken(t), ownersPassword); rec.Code != http.StatusOK {
		t.Fatalf("verify = %d %s", rec.Code, rec.Body.String())
	}

	if got := h.signInStatus(email, thiefsPassword); got != http.StatusUnauthorized {
		t.Fatalf("sign-in with the password sent to Start = %d, want 401", got)
	}
	if got := h.signInStatus(email, ownersPassword); got != http.StatusOK {
		t.Fatalf("sign-in with the verify page's password = %d, want 200", got)
	}
}

// The verify body carries a password at its 256-byte ceiling, which JSON
// escaping can push past the 1 KiB default; it must reach the service, not
// stop at 413.
func TestVerifyTakesALongestPasswordEvenWhenEscaped(t *testing.T) {
	h, _, _ := newEmailClaimHarness(t)
	rec := h.verify("nope", strings.Repeat("<", 256)) // each '<' is sent as \u003c
	assertErrorResponse(t, rec, http.StatusGone, "TOKEN_EXPIRED")
}

// A refused password must not spend the link: the person fixes it and
// presses Finish again.
func TestVerifyWithoutAPasswordIs422AndTheLinkStillWorks(t *testing.T) {
	h, session, csrf := newEmailClaimHarness(t)
	h.start(t, session, csrf, "me@example.com")
	doOn(h.router, http.MethodPost, emailClaimBase+"/approve", map[string]string{"token": h.approveToken(t)})
	token := h.verifyToken(t)

	rec := doOn(h.router, http.MethodPost, emailClaimBase+"/verify", map[string]string{"token": token})
	assertErrorResponse(t, rec, http.StatusUnprocessableEntity, "PASSWORD_TOO_SHORT")

	if rec := h.verify(token, emailClaimPassword); rec.Code != http.StatusOK {
		t.Fatalf("second verify = %d %s, want 200", rec.Code, rec.Body.String())
	}
}

func TestApprovePreviewOfADeadTokenIs410(t *testing.T) {
	h, _, _ := newEmailClaimHarness(t)
	for _, r := range []struct{ method, path string }{
		{http.MethodGet, emailClaimBase + "/approve/not-a-real-token"},
		{http.MethodGet, emailClaimBase + "/verify/not-a-real-token"},
	} {
		rec := doOn(h.router, r.method, r.path, nil)
		assertErrorResponse(t, rec, http.StatusGone, "TOKEN_EXPIRED")
	}
	rec := doOn(h.router, http.MethodPost, emailClaimBase+"/approve", map[string]string{"token": "nope"})
	assertErrorResponse(t, rec, http.StatusGone, "TOKEN_EXPIRED")
	rec = h.verify("nope", emailClaimPassword)
	assertErrorResponse(t, rec, http.StatusGone, "TOKEN_EXPIRED")
}

func TestApprovePreviewNamesTheAddressAndTheAccount(t *testing.T) {
	h, session, csrf := newEmailClaimHarness(t)
	h.start(t, session, csrf, "me@example.com")
	rec := doOn(h.router, http.MethodGet, emailClaimBase+"/approve/"+h.approveToken(t), nil)
	if rec.Code != http.StatusOK ||
		!strings.Contains(rec.Body.String(), `"email":"me@example.com"`) ||
		!strings.Contains(rec.Body.String(), `"displayName":"Andreas"`) {
		t.Fatalf("preview = %d %s", rec.Code, rec.Body.String())
	}
}

// Whoever presses approve has not proved they own the mailbox, so a free and
// a taken address must be indistinguishable in the answer.
func TestApproveAnswersTheSameBodyForAFreeAndATakenAddress(t *testing.T) {
	h, session, csrf := newEmailClaimHarness(t)
	approve := func(email string) string {
		t.Helper()
		if rec := h.start(t, session, csrf, email); rec.Code != http.StatusAccepted {
			t.Fatalf("start %s = %d %s", email, rec.Code, rec.Body.String())
		}
		rec := doOn(h.router, http.MethodPost, emailClaimBase+"/approve", map[string]string{"token": h.approveToken(t)})
		if rec.Code != http.StatusOK {
			t.Fatalf("approve %s = %d %s", email, rec.Code, rec.Body.String())
		}
		return rec.Body.String()
	}
	free := approve("free-address@example.com")
	taken := approve(h.env.limitedEmail)
	if strings.ReplaceAll(free, "free-address@example.com", "X") != strings.ReplaceAll(taken, h.env.limitedEmail, "X") {
		t.Fatalf("free answered %s, taken answered %s: they must differ only by the address", free, taken)
	}
}

func TestVerifyAnswers200AndLeavesTheCallingBrowsersCookiesAlone(t *testing.T) {
	h, session, csrf := newEmailClaimHarness(t)
	h.start(t, session, csrf, "me@example.com")
	doOn(h.router, http.MethodPost, emailClaimBase+"/approve", map[string]string{"token": h.approveToken(t)})
	token := h.verifyToken(t)

	preview := doOn(h.router, http.MethodGet, emailClaimBase+"/verify/"+token, nil)
	if preview.Code != http.StatusOK ||
		!strings.Contains(preview.Body.String(), `"email":"me@example.com"`) ||
		!strings.Contains(preview.Body.String(), `"displayName":"Andreas"`) {
		t.Fatalf("verify preview = %d %s, want the address and the account's name", preview.Code, preview.Body.String())
	}

	rec := h.verify(token, emailClaimPassword)
	if rec.Code != http.StatusOK ||
		!strings.Contains(rec.Body.String(), `"email":"me@example.com"`) ||
		!strings.Contains(rec.Body.String(), `"signedOutEverywhere":true`) {
		t.Fatalf("verify = %d %s", rec.Code, rec.Body.String())
	}
	// The verify page is public and may be open in a browser signed in as
	// someone else, so the response must not touch that browser's cookies.
	if got := rec.Result().Header.Values("Set-Cookie"); len(got) != 0 {
		t.Fatalf("Set-Cookie = %v, want none", got)
	}
	// The revoked session is refused on its own next request.
	if got := h.env.authedGet(t, "/api/v1/auth/me", session); got.Code != http.StatusUnauthorized {
		t.Fatalf("old session = %d, want 401", got.Code)
	}
}

// A taken address at the finishing step is the one place the address may be
// named, as EMAIL_TAKEN. It must beat the generic ALREADY_EXISTS the same
// database error also satisfies.
func TestVerifyOnATakenAddressAnswers409EmailTaken(t *testing.T) {
	h, session, csrf := newEmailClaimHarness(t)
	const email = "late@example.com"
	h.start(t, session, csrf, email)
	doOn(h.router, http.MethodPost, emailClaimBase+"/approve", map[string]string{"token": h.approveToken(t)})
	token := h.verifyToken(t)

	// Someone else registers the address between approve and verify.
	if _, err := h.env.users.Create(context.Background(), email, "x", "Late"); err != nil {
		t.Fatalf("register the address: %v", err)
	}
	rec := h.verify(token, emailClaimPassword)
	assertErrorResponse(t, rec, http.StatusConflict, "EMAIL_TAKEN")
}

// postgres joins ErrEmailTaken into every users_email_key violation, so
// sign-up and invite-accept collisions carry it too. They must keep
// answering ALREADY_EXISTS: only the verify handler maps ErrEmailTaken.
func TestADuplicateAddressOutsideVerifyStillAnswersAlreadyExists(t *testing.T) {
	err := errors.Join(domain.ErrEmailTaken, domain.ErrAlreadyExists)
	rec := httptest.NewRecorder()
	httpadapter.MapDomainError(rec, httptest.NewRequest(http.MethodPost, "/api/v1/auth/sign-up", nil), err)
	assertErrorResponse(t, rec, http.StatusConflict, "ALREADY_EXISTS")
}

func TestEmailClaimRefusalsAreMapped(t *testing.T) {
	cases := []struct {
		err    error
		status int
		code   string
	}{
		{domain.ErrEmailAlreadySet, http.StatusConflict, "EMAIL_ALREADY_SET"},
		{domain.ErrEmailNotPlausible, http.StatusUnprocessableEntity, "EMAIL_NOT_VALID"},
		{domain.ErrNoTelegramChat, http.StatusConflict, "NO_TELEGRAM_CHAT"},
		{domain.ErrEmailClaimsRateLimited, http.StatusTooManyRequests, "EMAIL_CLAIM_RATE_LIMITED"},
		{domain.ErrTelegramUnreachable, http.StatusServiceUnavailable, "TELEGRAM_UNREACHABLE"},
		{usecase.ErrPasswordTooShort, http.StatusUnprocessableEntity, "PASSWORD_TOO_SHORT"},
		{usecase.ErrPasswordTooLong, http.StatusUnprocessableEntity, "PASSWORD_TOO_LONG"},
	}
	for _, c := range cases {
		rec := httptest.NewRecorder()
		httpadapter.MapDomainError(rec, httptest.NewRequest(http.MethodPost, "/x", nil), c.err)
		assertErrorResponse(t, rec, c.status, c.code)
	}
}

func TestThePublicEmailClaimRoutesAreRateLimitedPerIP(t *testing.T) {
	h, _, _ := newEmailClaimHarness(t)
	var last int
	for i := 0; i < 21; i++ {
		last = doOn(h.router, http.MethodGet, emailClaimBase+"/approve/nope", nil).Code
	}
	if last != http.StatusTooManyRequests {
		t.Fatalf("21st request = %d, want 429", last)
	}
}

func TestAddEmailRoutesAre404WithNoBotConfigured(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	for _, r := range emailClaimRoutes {
		var body any
		if r.method == http.MethodPost {
			body = map[string]string{"email": "me@example.com", "password": emailClaimPassword, "token": "t"}
		}
		rec := doOnAuthed(env.router, r.method, r.path, body, session, csrf)
		assertErrorResponse(t, rec, http.StatusNotFound, "NOT_FOUND")
	}
}
