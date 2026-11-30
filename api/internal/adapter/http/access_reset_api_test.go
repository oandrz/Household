package httpadapter_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/adapter/clock"
	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

const (
	passwordURL          = "/api/v1/auth/password"
	signOutEverywhereURL = "/api/v1/auth/sign-out-everywhere"
)

func cookieNamed(rec interface{ Result() *http.Response }, name string) *http.Cookie {
	for _, c := range rec.Result().Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

func TestChangingThePasswordSwapsThisBrowsersSessionAndEndsEveryOther(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	otherBrowser, _ := env.signIn(t, env.ownerEmail, env.ownerPassword)
	tok := env.mustCreateToken(t, session, csrf, "script")

	rec := env.authed(t, http.MethodPost, passwordURL,
		map[string]string{"currentPassword": env.ownerPassword, "newPassword": "a-brand-new-password"}, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("change password = %d %s", rec.Code, rec.Body.String())
	}
	fresh := cookieNamed(rec, "hearth_session")
	if fresh == nil || fresh.Value == session.Value {
		t.Fatalf("no fresh session cookie in %v", rec.Result().Cookies())
	}

	if got := env.authedGet(t, "/api/v1/auth/me", fresh); got.Code != http.StatusOK {
		t.Fatalf("the fresh session = %d, want 200", got.Code)
	}
	for name, c := range map[string]*http.Cookie{"this browser's old session": session, "the other browser": otherBrowser} {
		if got := env.authedGet(t, "/api/v1/auth/me", c); got.Code != http.StatusUnauthorized {
			t.Errorf("%s = %d, want 401", name, got.Code)
		}
	}
	if got := env.bearer(t, http.MethodGet, "/api/v1/auth/me", nil, tok.Token); got.Code != http.StatusUnauthorized {
		t.Errorf("the API token = %d, want 401", got.Code)
	}
	env.signIn(t, env.ownerEmail, "a-brand-new-password")
}

// The frontend signs the browser out on any 401 outside the sign-in pages,
// so a typo in Settings answered with 401 would sign the person out.
func TestAWrongCurrentPasswordIs403NotA401ThatWouldSignTheBrowserOut(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	rec := env.authed(t, http.MethodPost, passwordURL,
		map[string]string{"currentPassword": "not-it-at-all", "newPassword": "a-brand-new-password"}, session, csrf)
	assertErrorResponse(t, rec, http.StatusForbidden, "CURRENT_PASSWORD_WRONG")
	if got := env.authedGet(t, "/api/v1/auth/me", session); got.Code != http.StatusOK {
		t.Fatalf("still signed in after a typo? /auth/me = %d", got.Code)
	}
}

func TestThreeWrongCurrentPasswordsLockThePasswordCheck(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	body := map[string]string{"currentPassword": "not-it-at-all", "newPassword": "a-brand-new-password"}
	for i := 0; i < 3; i++ {
		env.authed(t, http.MethodPost, passwordURL, body, session, csrf)
	}
	body["currentPassword"] = env.ownerPassword
	assertErrorResponse(t, env.authed(t, http.MethodPost, passwordURL, body, session, csrf),
		http.StatusLocked, "PASSWORD_CHECKS_LOCKED")
}

func TestSignOutEverywhereEndsEverySessionTokenAndTheChat(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	otherBrowser, _ := env.signIn(t, env.ownerEmail, env.ownerPassword)
	tok := env.mustCreateToken(t, session, csrf, "script")
	env.bindChat(t, env.ownerEmail, 5551, "andreas_o")

	rec := env.authed(t, http.MethodPost, signOutEverywhereURL, nil, session, csrf)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("sign out everywhere = %d %s", rec.Code, rec.Body.String())
	}
	if c := cookieNamed(rec, "hearth_session"); c == nil || c.MaxAge >= 0 {
		t.Errorf("session cookie not cleared: %+v", c)
	}
	for name, c := range map[string]*http.Cookie{"this browser": session, "the other browser": otherBrowser} {
		if got := env.authedGet(t, "/api/v1/auth/me", c); got.Code != http.StatusUnauthorized {
			t.Errorf("%s = %d, want 401", name, got.Code)
		}
	}
	if got := env.bearer(t, http.MethodGet, "/api/v1/auth/me", nil, tok.Token); got.Code != http.StatusUnauthorized {
		t.Errorf("the API token = %d, want 401", got.Code)
	}
	if _, err := env.telegramAccounts.ByUserID(context.Background(), env.userIDFor(t, env.ownerEmail)); err == nil {
		t.Error("the Telegram chat is still linked")
	}
}

func TestATokenCannotChangeThePasswordOrSignOutEverywhere(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	tok := env.mustCreateToken(t, session, csrf, "script")
	for _, path := range []string{passwordURL, signOutEverywhereURL} {
		rec := env.bearer(t, http.MethodPost, path,
			map[string]string{"currentPassword": env.ownerPassword, "newPassword": "a-brand-new-password"}, tok.Token)
		assertErrorResponse(t, rec, http.StatusForbidden, "SESSION_REQUIRED")
	}
}

// signInWithMagicLink mints a magic link straight into the repository and
// consumes it through the API. RequestMagicLink is not used: this env's
// mailer discards the URL, the table stores only the hash, and the send is
// asynchronous. The expiry is real wall time because the consume query
// filters on Postgres now(), not the env's clock.
func (env *testEnv) signInWithMagicLink(t *testing.T, email string) (session, csrf *http.Cookie, rec *httptest.ResponseRecorder) {
	t.Helper()
	raw, hash, err := env.tokens.NewToken()
	if err != nil {
		t.Fatalf("mint magic link token: %v", err)
	}
	if err := postgres.NewMagicLinkRepo(env.db).Create(context.Background(),
		env.userIDFor(t, email), hash, time.Now().Add(10*time.Minute), usecase.LinkByEmail); err != nil {
		t.Fatalf("store magic link: %v", err)
	}
	env.signInSeq++
	addr := fmt.Sprintf("198.51.100.%d:1234", env.signInSeq%250+1)
	rec = env.doFrom(addr, http.MethodPost, "/api/v1/auth/magic-link/consume", map[string]string{"token": raw})
	if rec.Code != http.StatusOK {
		t.Fatalf("consume magic link: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	session, csrf = cookieNamed(rec, "hearth_session"), cookieNamed(rec, "csrf_token")
	if session == nil || csrf == nil {
		t.Fatalf("consume did not set both cookies: %+v", rec.Result().Cookies())
	}
	return session, csrf, rec
}

// passwordResetUntil reads a me bundle's passwordResetUntil. A missing key
// fails the test: it would decode to nil exactly like null, and the frontend
// schema expects the key on every bundle.
func passwordResetUntil(t *testing.T, rec *httptest.ResponseRecorder) *time.Time {
	t.Helper()
	var body map[string]json.RawMessage
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode me bundle: %v (body = %s)", err, rec.Body.String())
	}
	raw, ok := body["passwordResetUntil"]
	if !ok {
		t.Fatalf("passwordResetUntil missing from %s", rec.Body.String())
	}
	if string(raw) == "null" {
		return nil
	}
	var text string
	if err := json.Unmarshal(raw, &text); err != nil {
		t.Fatalf("passwordResetUntil is not a string: %s", raw)
	}
	until, err := time.Parse(time.RFC3339, text)
	if err != nil {
		t.Fatalf("passwordResetUntil %q is not RFC 3339: %v", text, err)
	}
	return &until
}

func TestAMagicLinkSignInMayChangeThePasswordWithoutTheCurrentOne(t *testing.T) {
	clk := &movableClock{now: time.Now()}
	env := newTestEnvWithClock(t, clk)
	session, csrf, consumed := env.signInWithMagicLink(t, env.ownerEmail)

	if until := passwordResetUntil(t, consumed); until == nil || !until.After(clk.Now()) {
		t.Fatalf("consume response passwordResetUntil = %v, want a time after %v", until, clk.Now())
	}
	if until := passwordResetUntil(t, env.authedGet(t, "/api/v1/auth/me", session)); until == nil {
		t.Fatal("/auth/me passwordResetUntil = null during the window")
	}

	// An open window waives only an empty current password; a wrong one is
	// still checked.
	assertErrorResponse(t, env.authed(t, http.MethodPost, passwordURL,
		map[string]string{"currentPassword": "not-it-at-all", "newPassword": "a-brand-new-password"}, session, csrf),
		http.StatusForbidden, "CURRENT_PASSWORD_WRONG")

	rec := env.authed(t, http.MethodPost, passwordURL,
		map[string]string{"currentPassword": "", "newPassword": "a-brand-new-password"}, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("change password in the window = %d %s", rec.Code, rec.Body.String())
	}
	if until := passwordResetUntil(t, rec); until != nil {
		t.Errorf("change password response passwordResetUntil = %v, want null", until)
	}
	fresh := cookieNamed(rec, "hearth_session")
	if fresh == nil {
		t.Fatalf("no fresh session cookie in %v", rec.Result().Cookies())
	}
	if until := passwordResetUntil(t, env.authedGet(t, "/api/v1/auth/me", fresh)); until != nil {
		t.Errorf("fresh session's passwordResetUntil = %v, want null", until)
	}
	env.signIn(t, env.ownerEmail, "a-brand-new-password")
}

// Not 401: the frontend signs the browser out on a 401 outside sign-in.
func TestAnExpiredResetWindowNeedsTheCurrentPasswordAndIsNot401(t *testing.T) {
	clk := &movableClock{now: time.Now()}
	env := newTestEnvWithClock(t, clk)
	session, csrf, consumed := env.signInWithMagicLink(t, env.ownerEmail)
	if passwordResetUntil(t, consumed) == nil {
		t.Fatal("consume response passwordResetUntil = null, want an open window to let lapse")
	}

	clk.Advance(16 * time.Minute)

	// The stored time is still in the row; /auth/me must not report a
	// window that has already closed as if it were open.
	if until := passwordResetUntil(t, env.authedGet(t, "/api/v1/auth/me", session)); until != nil {
		t.Fatalf("/auth/me passwordResetUntil after the window = %v, want null", until)
	}

	rec := env.authed(t, http.MethodPost, passwordURL,
		map[string]string{"currentPassword": "", "newPassword": "a-brand-new-password"}, session, csrf)
	assertErrorResponse(t, rec, http.StatusForbidden, "CURRENT_PASSWORD_WRONG")
}

func TestAPasswordSignInHasNoResetWindow(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	if until := passwordResetUntil(t, env.authedGet(t, "/api/v1/auth/me", session)); until != nil {
		t.Fatalf("/auth/me passwordResetUntil = %v, want null", until)
	}
	rec := env.authed(t, http.MethodPost, passwordURL,
		map[string]string{"currentPassword": "", "newPassword": "a-brand-new-password"}, session, csrf)
	assertErrorResponse(t, rec, http.StatusForbidden, "CURRENT_PASSWORD_WRONG")
}

// lastTelegramMessage is a TelegramSender that keeps what the bot last said,
// so a test can tap the link it would have sent.
type lastTelegramMessage struct{ text string }

func (m *lastTelegramMessage) SendMessage(_ context.Context, _ int64, text string) error {
	m.text = text
	return nil
}

// The link is minted by the real TelegramAuthService into the real table,
// then consumed through the same route an emailed link uses. Connecting a
// chat needs only a signed-in browser, so a Telegram link must not let a
// session skip the current password.
func TestATelegramLinkSignInHasNoResetWindow(t *testing.T) {
	env := newTestEnv(t)
	sent := &lastTelegramMessage{}
	bot := usecase.NewTelegramAuthService(usecase.TelegramAuthDeps{
		MagicLinks: postgres.NewMagicLinkRepo(env.db), Sender: sent,
		Tokens: env.tokens, Clock: clock.System{}, BaseURL: "http://localhost:5173",
	})
	if err := bot.SendSignIn(context.Background(), 4242, env.userIDFor(t, env.ownerEmail)); err != nil {
		t.Fatalf("SendSignIn: %v", err)
	}
	_, token, found := strings.Cut(sent.text, "token=")
	if !found {
		t.Fatalf("the bot's message carries no link: %q", sent.text)
	}
	token, _, _ = strings.Cut(token, "\n")

	consumed := env.doFrom("198.51.100.251:1234", http.MethodPost, "/api/v1/auth/magic-link/consume",
		map[string]string{"token": token})
	if consumed.Code != http.StatusOK {
		t.Fatalf("consume a Telegram link = %d %s", consumed.Code, consumed.Body.String())
	}
	if until := passwordResetUntil(t, consumed); until != nil {
		t.Fatalf("consume response passwordResetUntil = %v, want null", until)
	}
	session, csrf := cookieNamed(consumed, "hearth_session"), cookieNamed(consumed, "csrf_token")
	if session == nil || csrf == nil {
		t.Fatalf("consume did not set both cookies: %+v", consumed.Result().Cookies())
	}
	if until := passwordResetUntil(t, env.authedGet(t, "/api/v1/auth/me", session)); until != nil {
		t.Fatalf("/auth/me passwordResetUntil = %v, want null", until)
	}
	assertErrorResponse(t, env.authed(t, http.MethodPost, passwordURL,
		map[string]string{"currentPassword": "", "newPassword": "a-brand-new-password"}, session, csrf),
		http.StatusForbidden, "CURRENT_PASSWORD_WRONG")
}

// The token is minted from a session whose window is open, so a null here
// shows the window does not leak from the session onto the token.
func TestATokenRequestHasNoResetWindow(t *testing.T) {
	env := newTestEnv(t)
	session, csrf, _ := env.signInWithMagicLink(t, env.ownerEmail)
	tok := env.mustCreateToken(t, session, csrf, "script")

	rec := env.bearer(t, http.MethodGet, "/api/v1/auth/me", nil, tok.Token)
	if rec.Code != http.StatusOK {
		t.Fatalf("/auth/me with a token = %d %s", rec.Code, rec.Body.String())
	}
	if until := passwordResetUntil(t, rec); until != nil {
		t.Fatalf("token /auth/me passwordResetUntil = %v, want null", until)
	}
}
