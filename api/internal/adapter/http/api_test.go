package httpadapter_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/adapter/clock"
	"github.com/andreasoentoro/hearth/api/internal/adapter/crypto"
	"github.com/andreasoentoro/hearth/api/internal/adapter/fx"
	httpadapter "github.com/andreasoentoro/hearth/api/internal/adapter/http"
	"github.com/andreasoentoro/hearth/api/internal/adapter/postgres"
	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/testsupport"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// invitePreAuthRoutes is the exact, complete set of routes reached before any
// session exists: GET .../invites/{token} (preview) and POST
// .../invites/{token}/accept (mutating but pre-auth by design -- there is no
// caller identity yet to check a session, CSRF or ownership against).
//
// TestEveryProtectedRouteRejectsAnUnauthenticatedCaller,
// TestEveryMutatingRouteRequiresCSRF (auth_api_test.go),
// TestOwnerOnlyRoutesRejectALimitedMember (household_api_test.go) and
// TestReadRoutesRejectALimitedMember (read_guard_walk_api_test.go) name these
// two routes explicitly instead of skipping any "/api/v1/invites/" prefix:
// a prefix skip would silently exempt a future route under it from whichever
// guard the matrix checks, with no test ever noticing.
var invitePreAuthRoutes = map[string]bool{
	"GET /api/v1/invites/{token}":         true,
	"POST /api/v1/invites/{token}/accept": true,
}

// movableClock is a controllable usecase.Clock. Its callers:
// TestSessionCookiesSlideWhenExtended fast-forwards time to prove cookies
// slide near expiry, TestOwnerSeesTheTwelveMonthTrend pins it to a stable
// instant for an exact twelve-month window, and the household-calendar
// tests (household_day_api_test.go) stop it at 23:00 UTC on a day, month,
// quarter or year boundary.
//
// All of them anchor on real now or later, and a new one must too: session expiry is enforced
// by Postgres's now() in GetLiveSession's WHERE clause, not by this clock.
// Pinning it to an absolute past date still signs in against real wall time
// and fails one SessionTTL later -- this has happened.
type movableClock struct{ now time.Time }

func (c *movableClock) Now() time.Time          { return c.now }
func (c *movableClock) Advance(d time.Duration) { c.now = c.now.Add(d) }

// noopMailer satisfies usecase.Mailer without talking to a real relay: these
// tests exercise the HTTP layer's wiring and authorization, not delivery,
// and there is no Mailpit available in this test binary's environment.
type noopMailer struct{}

func (noopMailer) SendMagicLink(context.Context, string, string, string) error      { return nil }
func (noopMailer) SendInvite(context.Context, string, string, string, string) error { return nil }
func (noopMailer) SendSignupLink(context.Context, string, string) error             { return nil }
func (noopMailer) SendSignupForExistingAccount(context.Context, string, string) error {
	return nil
}

func (noopMailer) SendEmailVerification(context.Context, string, string, string) error {
	return nil
}
func (noopMailer) SendEmailAlreadyInUse(context.Context, string) error { return nil }

// noopInviteChats mirrors noopMailer: these tests exercise HTTP wiring and
// authorization for POST /household/invites/{id}/link, not Telegram
// delivery, and no bot exists in this test environment.
//
// Unlike telegram_api_test.go's unused* doubles, it must not panic:
// InviteService.NewLink calls SendLinkCancelled for real when a test's
// invite was knocked before the route runs, and that courtesy send is
// best-effort by design (the comment inside InviteService.NewLink), so
// silent success is correct here.
type noopInviteChats struct{}

func (noopInviteChats) SendSignIn(context.Context, int64, string) error { return nil }
func (noopInviteChats) SendLinkCancelled(context.Context, int64) error  { return nil }

// signupMailer is a usecase.Mailer stub used only for SignupService, so
// tests can recover the raw token a sign-up link carried -- what
// noopMailer's silence can't give them.
//
// SignupService.Request sends off the request path (sendAsync in
// usecase/signup.go) so a slow relay can't make one branch measurably
// slower than another. The URL is therefore not captured the instant
// env.do returns: lastSignupToken (below) synchronizes on sent rather than
// reading lastURL immediately, and mu guards the field since it's written
// from that goroutine and read from the test's.
//
// Only SendSignupLink signals sent. TestSignUpAnswersIdenticallyForEveryAddress
// exercises both branches (fresh address and already-registered) in one
// test; if SendSignupForExistingAccount also signalled, lastSignupToken
// could wake on the wrong send and read a stale or empty URL.
type signupMailer struct {
	mu      sync.Mutex
	lastURL string
	sent    chan struct{}
}

func newSignupMailer() *signupMailer {
	return &signupMailer{sent: make(chan struct{}, 64)}
}

func (m *signupMailer) SendMagicLink(context.Context, string, string, string) error      { return nil }
func (m *signupMailer) SendInvite(context.Context, string, string, string, string) error { return nil }

func (m *signupMailer) SendSignupLink(_ context.Context, _, url string) error {
	m.mu.Lock()
	m.lastURL = url
	m.mu.Unlock()
	m.sent <- struct{}{}
	return nil
}

func (m *signupMailer) SendSignupForExistingAccount(context.Context, string, string) error {
	return nil
}

func (m *signupMailer) SendEmailVerification(context.Context, string, string, string) error {
	return nil
}

func (m *signupMailer) SendEmailAlreadyInUse(context.Context, string) error { return nil }

// testEnv wires the full router against a disposable Postgres database, with
// one seeded household carrying an owner and a limited (non-owner) member,
// both with real credentials so tests can sign in as either through the
// public API exactly as a browser would.
type testEnv struct {
	router http.Handler

	// signInSeq gives each signIn call its own client address; see signIn.
	signInSeq int

	householdID string

	ownerEmail        string
	ownerPassword     string
	limitedEmail      string
	limitedPassword   string
	limitedMembership string

	// moneyLimitedEmail is a limited member holding the money capability --
	// the state Settings' "off for kids by default" switch produces once an
	// owner turns Money on for a child.
	//
	// It exists because env.limitedEmail holds only calendar and chores:
	// every accounts write route would refuse them at requireCapability
	// before ever reaching requireOwner, making
	// TestOwnerOnlyRoutesRejectALimitedMember a green that proves nothing
	// about the guard it's named for.
	moneyLimitedEmail    string
	moneyLimitedPassword string

	signupMailer *signupMailer

	// These four are repositories the env already wires into the router, so
	// a test can reach the database behind the API. Admin tests need all
	// four: no HTTP route creates a platform admin; a test asserting on the
	// audit log must not read it through a route that is itself audited;
	// and featureFlags lets TestAdminLookupFailureIs500NotHidden rebuild a
	// full AdminService with only its Admins port swapped for a broken one.
	users     usecase.UserRepository
	apiTokens usecase.APITokenRepository
	// telegramAccounts lets a test bind a chat directly: binding one through
	// the API needs a real bot round trip the test env does not have.
	telegramAccounts usecase.TelegramAccountRepository
	tokens           usecase.TokenGenerator
	platformAdmins   usecase.PlatformAdminRepository
	featureFlags     usecase.FeatureFlagRepository
	adminAudit       usecase.AdminAuditRepository

	// db is the database behind every repository above. The audit port is
	// write-only, so auditEntries and auditRowCount read admin_audit_log
	// through it directly.
	db *postgres.DB

	// deps is the exact Deps every route in env.router was built from, kept
	// so a test can build a second router sharing everything except one
	// swapped-out dependency. Two callers need it: routerWithMemberships
	// below, and TestAdminLookupFailureIs500NotHidden, which swaps Admin for
	// a service whose platform_admins lookup always fails.
	deps httpadapter.Deps
}

// routerWithMemberships builds a second router sharing every dependency
// env.router has except Memberships, swapped for m. It exists for
// TestMarriageRouteRejectsALimitedMemberHoldingMarriage: requireSession
// resolves scope.Membership through deps.Memberships.ByUser
// (middleware_session.go), the one seam the "every service is testable
// against in-memory doubles" convention (CLAUDE.md) lets a test use to
// construct a caller identity no real write path can produce -- see that
// test's own comment for why three independent layers all refuse to build
// this state for real. Swapping the whole port unconditionally is safe
// because this router is built fresh per call and serves only one request.
func (env *testEnv) routerWithMemberships(m usecase.MembershipRepository) http.Handler {
	d := env.deps
	d.Memberships = m
	return httpadapter.NewRouter(d)
}

func newTestEnv(t *testing.T) *testEnv {
	t.Helper()
	return newTestEnvWith(t, clock.System{}, nil)
}

// newTestEnvWithClock is newTestEnv's more general form, for the two tests
// that need control over the clock instead of the real wall clock
// newTestEnv gives everything else -- see movableClock's doc comment for
// which tests and why.
func newTestEnvWithClock(t *testing.T, clk usecase.Clock) *testEnv {
	t.Helper()
	return newTestEnvWith(t, clk, nil)
}

// newTestEnvWithOutbox builds an env whose admin surface has a configured
// message inspector. Passing nil (what the two constructors above do) is the
// unconfigured install, which is the state most of this package's tests want
// and the state a real install has until MAILPIT_API_URL is set.
func newTestEnvWithOutbox(t *testing.T, outbox usecase.MailOutbox) *testEnv {
	t.Helper()
	return newTestEnvWith(t, clock.System{}, outbox)
}

func newTestEnvWith(t *testing.T, clk usecase.Clock, outbox usecase.MailOutbox) *testEnv {
	t.Helper()

	dbURL := testsupport.StartPostgres(t)
	db, err := postgres.Open(context.Background(), dbURL)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(db.Close)

	users := postgres.NewUserRepo(db)
	households := postgres.NewHouseholdRepo(db)
	usage := postgres.NewHouseholdUsageRepo(db)
	memberships := postgres.NewMembershipRepo(db)
	sessions := postgres.NewSessionRepo(db)
	magicLinks := postgres.NewMagicLinkRepo(db)
	loginAttempts := postgres.NewLoginAttemptRepo(db)
	invites := postgres.NewInviteRepo(db)
	spaces := postgres.NewSpaceRepo(db)
	notifications := postgres.NewNotificationRepo(db)
	signups := postgres.NewSignupRepo(db)
	telegramAccounts := postgres.NewTelegramAccountRepo(db)

	// Cheap argon2 cost parameters: these tests perform many real sign-ins
	// under -race, and production cost parameters (65536 KiB, 3 passes)
	// would make the suite crawl. This is still the real hasher, still
	// exercising Verify -- only the cost is turned down.
	hasher := crypto.NewArgon2Hasher(1, 8*1024, 1)
	tokens := crypto.NewTokenGenerator()
	mailer := noopMailer{}
	sigMailer := newSignupMailer()

	authSvc := usecase.NewAuthService(usecase.AuthDeps{
		Users:      users,
		Members:    memberships,
		Sessions:   sessions,
		Attempts:   loginAttempts,
		MagicLinks: magicLinks,
		Mailer:     mailer,
		Hasher:     hasher,
		Tokens:     tokens,
		Clock:      clk,
		SessionTTL: httpadapter.SessionTTL,
		BaseURL:    "http://localhost:5173",
	})
	inviteSvc := usecase.NewInviteService(usecase.InviteDeps{
		Usage:             usage,
		Invites:           invites,
		Users:             users,
		Sessions:          sessions,
		Mailer:            mailer,
		Hasher:            hasher,
		Tokens:            tokens,
		Clock:             clk,
		SessionTTL:        httpadapter.SessionTTL,
		BaseURL:           "http://localhost:5173",
		BotUsername:       "HearthBot",
		TelegramInviteTTL: usecase.TelegramInviteTTL,
		Codes:             crypto.PairCodes{},
		Accounts:          telegramAccounts,
		Chats:             noopInviteChats{},
	})
	apiTokens := postgres.NewAPITokenRepo(db)
	accessRevoker := postgres.NewAccessRevokeRepo(db)
	memberSvc := usecase.NewMemberService(usecase.MemberDeps{
		Members: memberships, Sessions: sessions, APITokens: apiTokens, Access: accessRevoker,
	})
	apiTokenSvc := usecase.NewAPITokenService(usecase.APITokenDeps{Tokens: apiTokens, Gen: tokens, Clock: clk, Usage: usage})
	accessSvc := usecase.NewAccessListService(usecase.AccessListDeps{
		Tokens: apiTokens, Chats: telegramAccounts, Members: memberships,
	})
	householdSvc := usecase.NewHouseholdService(usecase.HouseholdDeps{
		Usage:         usage,
		Households:    households,
		Spaces:        spaces,
		Notifications: notifications,
		// Wired here as well as in main.go on purpose: this file builds its own
		// Deps, and a dependency added to one and not the other has shipped
		// routes that 500ed only under test.
		Holdings: postgres.NewHoldingRepo(db),
	})
	signupSvc := usecase.NewSignupService(usecase.SignupDeps{
		Signups:    signups,
		Users:      users,
		Sessions:   sessions,
		Mailer:     sigMailer,
		Hasher:     hasher,
		Tokens:     tokens,
		Clock:      clk,
		SessionTTL: httpadapter.SessionTTL,
		BaseURL:    "http://localhost:5173",
	})
	accountRepo := postgres.NewAccountRepo(db)
	categoryRepo := postgres.NewCategoryRepo(db)
	fxProvider := fx.NewStaticProvider()
	accountSvc := usecase.NewAccountService(usecase.AccountDeps{
		Usage:      usage,
		Accounts:   accountRepo,
		Households: households,
		FX:         fxProvider,
		Clock:      clk,
		Holdings:   postgres.NewHoldingRepo(db),
	})
	categorySvc := usecase.NewCategoryService(categoryRepo, usage)
	transactionRepo := postgres.NewTransactionRepo(db)
	transactionSvc := usecase.NewTransactionService(usecase.TransactionDeps{
		Transactions: transactionRepo,
		Categories:   categoryRepo,
		Accounts:     accountRepo,
		Households:   households,
		FX:           fxProvider,
		Usage:        usage,
	})
	goalRepo := postgres.NewGoalRepo(db)
	holdingSvc := usecase.NewHoldingService(usecase.HoldingDeps{
		Usage:      usage,
		Holdings:   postgres.NewHoldingRepo(db),
		Events:     postgres.NewHoldingEventRepo(db),
		Valuations: postgres.NewHoldingValuationRepo(db),
		Income:     postgres.NewHoldingIncomeRepo(db),
		Accounts:   accountRepo,
		Households: households,
	})
	goalSvc := usecase.NewGoalService(usecase.GoalDeps{
		Usage:      usage,
		Goals:      goalRepo,
		Households: households,
		FX:         fxProvider,
	})
	budgetSvc := usecase.NewBudgetService(usecase.BudgetDeps{
		Usage:        usage,
		Budgets:      postgres.NewBudgetRepo(db),
		Transactions: transactionRepo,
		Categories:   categoryRepo,
		Households:   households,
		Members:      memberships,
		FX:           fxProvider,
		// Goals is read only by BudgetService.RollOver (POST .../rollover), to
		// fetch the target goal before writing a contribution -- wired here,
		// alongside Deps.Goals below, because leaving it out makes that route
		// panic on a nil port.
		Goals: goalRepo,
	})
	budgetPresetSvc := usecase.NewBudgetPresetService(usecase.BudgetPresetDeps{
		Usage:      usage,
		Presets:    postgres.NewBudgetPresetRepo(db),
		Households: households,
	})
	billSvc := usecase.NewBillService(usecase.BillDeps{
		Usage:      usage,
		Bills:      postgres.NewBillRepo(db),
		Households: households,
		FX:         fxProvider,
		Accounts:   accountRepo,
		Categories: categoryRepo,
	})
	cashflowSvc := usecase.NewCashflowService(usecase.CashflowDeps{
		Households:    households,
		Rows:          postgres.NewCashflowRowRepo(db),
		Confirmations: postgres.NewCashflowConfirmationRepo(db),
		Accounts:      accountRepo,
		Bills:         postgres.NewBillRepo(db),
		FX:            fxProvider,
	})
	retroSvc := usecase.NewRetroService(postgres.NewRetroRepo(db), postgres.NewRetroActionRepo(db), households, usage)
	// goalRepo doubles as the GoalProgressReader, the same reasoning
	// cmd/api/main.go's own wiring comment gives: Vision needs one
	// percentage from Goals and the narrow port is what keeps it from
	// depending on GoalRepository's whole surface.
	visionSvc := usecase.NewVisionService(postgres.NewVisionRepo(db), goalRepo)
	agreementSvc := usecase.NewAgreementService(postgres.NewAgreementRepo(db), memberships, usage)

	platformAdminRepo := postgres.NewPlatformAdminRepo(db)
	featureFlagRepo := postgres.NewFeatureFlagRepo(db)
	adminAuditRepo := postgres.NewAdminAuditRepo(db)
	adminSvc := usecase.NewAdminService(usecase.AdminDeps{
		Admins: platformAdminRepo,
		Flags:  featureFlagRepo,
		Audit:  adminAuditRepo,
		Clock:  clk,
	})
	// Policy is left zero: NewAdminReauthService fills in
	// domain.DefaultLockoutPolicy(), which is what
	// TestAdminReauthLockoutLeavesHouseholdSignInWorking's three attempts
	// are counted against.
	adminReauthSvc := usecase.NewAdminReauthService(usecase.AdminReauthDeps{
		Users:    users,
		Attempts: postgres.NewAdminReauthAttemptRepo(db),
		Hasher:   hasher,
		Clock:    clk,
	})
	// Wired here as well as in main.go: a dependency added to one and not
	// the other has shipped routes that 500ed only under test.
	accessResetSvc := usecase.NewAccessResetService(usecase.AccessResetDeps{
		Users: users, Reauth: adminReauthSvc, Hasher: hasher, Access: accessRevoker,
		Sessions: sessions, Tokens: tokens, Clock: clk, SessionTTL: httpadapter.SessionTTL,
	})
	// Policy is left zero here too: the drill-in's lockout line must be
	// computed by the identical policy sign-in applies, and both
	// constructors fill in domain.DefaultLockoutPolicy() when handed none.
	adminDirectorySvc := usecase.NewAdminDirectoryService(usecase.AdminDirectoryDeps{
		Directory:     postgres.NewAdminDirectoryRepo(db),
		LoginAttempts: loginAttempts,
		Clock:         clk,
	})

	var adminOutboxSvc *usecase.AdminOutboxService
	if outbox != nil {
		adminOutboxSvc = usecase.NewAdminOutboxService(outbox)
	}

	deps := httpadapter.Deps{
		Pinger:         db,
		Auth:           authSvc,
		Invites:        inviteSvc,
		Members:        memberSvc,
		Households:     householdSvc,
		Signups:        signupSvc,
		Accounts:       accountSvc,
		Transactions:   transactionSvc,
		Categories:     categorySvc,
		Budgets:        budgetSvc,
		BudgetPresets:  budgetPresetSvc,
		Cashflow:       cashflowSvc,
		Goals:          goalSvc,
		Holdings:       holdingSvc,
		Bills:          billSvc,
		Retros:         retroSvc,
		Visions:        visionSvc,
		Agreements:     agreementSvc,
		APITokens:      apiTokenSvc,
		APITokenRepo:   apiTokens,
		Access:         accessSvc,
		Admin:          adminSvc,
		AdminReauth:    adminReauthSvc,
		AccessReset:    accessResetSvc,
		AdminDirectory: adminDirectorySvc,
		AdminOutbox:    adminOutboxSvc,
		Users:          users,
		Memberships:    memberships,
		Sessions:       sessions,
		Tokens:         tokens,
		Clock:          clk,
		Secure:         false,
		// Limits that never bind: these tests are not about them, and send
		// many requests from one household. household_limit_api_test.go
		// tests the production limits.
		HouseholdLimiter: httpadapter.NewHouseholdLimiter(httpadapter.LimitsThatNeverBind, time.Now),
	}
	router := httpadapter.NewRouter(deps)

	env := &testEnv{
		router:           router,
		deps:             deps,
		signupMailer:     sigMailer,
		users:            users,
		apiTokens:        apiTokens,
		telegramAccounts: telegramAccounts,
		tokens:           tokens,
		platformAdmins:   platformAdminRepo,
		featureFlags:     featureFlagRepo,
		adminAudit:       adminAuditRepo,
		db:               db,
	}

	ctx := context.Background()
	h, err := households.Create(ctx, domain.Household{
		Timezone: "UTC",
		Name:     "Andreas & Christine", FamilyName: "Oentoro",
		PrimaryCurrency: "SGD", ShowSecondaryCurrency: true, SecondaryCurrency: "IDR",
	})
	if err != nil {
		t.Fatalf("create household: %v", err)
	}
	env.householdID = h.ID

	for _, s := range domain.BuiltinSpaces(h.ID) {
		if _, err := spaces.Create(ctx, s); err != nil {
			t.Fatalf("seed builtin space %q: %v", s.Key, err)
		}
	}

	env.ownerEmail = "andreas@hearth.family"
	env.ownerPassword = "hunter2hunter2"
	ownerHash, err := hasher.Hash(ctx, env.ownerPassword)
	if err != nil {
		t.Fatalf("hash owner password: %v", err)
	}
	owner, err := users.Create(ctx, env.ownerEmail, ownerHash, "Andreas")
	if err != nil {
		t.Fatalf("create owner: %v", err)
	}
	if _, err := memberships.Create(ctx, domain.Membership{
		HouseholdID: h.ID, UserID: owner.ID, Role: domain.RoleOwner, Capabilities: domain.AllCapabilities(),
	}); err != nil {
		t.Fatalf("create owner membership: %v", err)
	}

	// The limited member is given real credentials (unlike the design's
	// credential-less child case) so the limited-member refusal tests can sign
	// in as them through the public API, the same way a browser would.
	env.limitedEmail = "ethan@hearth.family"
	env.limitedPassword = "ilovechores123"
	limitedHash, err := hasher.Hash(ctx, env.limitedPassword)
	if err != nil {
		t.Fatalf("hash limited password: %v", err)
	}
	limited, err := users.Create(ctx, env.limitedEmail, limitedHash, "Ethan")
	if err != nil {
		t.Fatalf("create limited user: %v", err)
	}
	limitedMembership, err := memberships.Create(ctx, domain.Membership{
		HouseholdID: h.ID, UserID: limited.ID, Role: domain.RoleLimited,
		Capabilities: domain.Capabilities{domain.CapCalendar, domain.CapChores},
	})
	if err != nil {
		t.Fatalf("create limited membership: %v", err)
	}
	env.limitedMembership = limitedMembership.ID

	// moneyLimitedEmail: see its doc comment on testEnv for why a second
	// limited member, holding money on top of calendar and chores, has to
	// exist alongside env.limitedEmail.
	env.moneyLimitedEmail = "maya@hearth.family"
	env.moneyLimitedPassword = "ilovepocketmoney"
	moneyLimitedHash, err := hasher.Hash(ctx, env.moneyLimitedPassword)
	if err != nil {
		t.Fatalf("hash money-limited password: %v", err)
	}
	moneyLimited, err := users.Create(ctx, env.moneyLimitedEmail, moneyLimitedHash, "Maya")
	if err != nil {
		t.Fatalf("create money-limited user: %v", err)
	}
	if _, err := memberships.Create(ctx, domain.Membership{
		HouseholdID: h.ID, UserID: moneyLimited.ID, Role: domain.RoleLimited,
		Capabilities: domain.Capabilities{domain.CapCalendar, domain.CapChores, domain.CapMoney},
	}); err != nil {
		t.Fatalf("create money-limited membership: %v", err)
	}

	return env
}

// --- small request/response helpers ---------------------------------------

func (env *testEnv) do(method, path string, body any, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	return env.doFrom("", method, path, body, cookies...)
}

// doFrom is do with an explicit client address. An empty remoteAddr keeps
// httptest's fixed default, which is what makes repeated env.do calls share one
// per-IP rate-limit bucket exactly as a real repeat caller would.
func (env *testEnv) doFrom(remoteAddr, method, path string, body any, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	var reader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			panic(err)
		}
		reader = bytes.NewReader(b)
	}
	req := httptest.NewRequest(method, path, reader)
	if remoteAddr != "" {
		req.RemoteAddr = remoteAddr
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	env.router.ServeHTTP(rec, req)
	return rec
}

// authed issues an authenticated, CSRF-validated request: the session
// cookie, the csrf cookie, and a matching X-CSRF-Token header.
func (env *testEnv) authed(t *testing.T, method, path string, body any, session, csrf *http.Cookie) *httptest.ResponseRecorder {
	t.Helper()
	var reader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal body: %v", err)
		}
		reader = bytes.NewReader(b)
	}
	req := httptest.NewRequest(method, path, reader)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.AddCookie(session)
	req.AddCookie(csrf)
	req.Header.Set("X-CSRF-Token", csrf.Value)
	rec := httptest.NewRecorder()
	env.router.ServeHTTP(rec, req)
	return rec
}

// authedGet issues an authenticated GET request: the session cookie only.
// requireCSRF exempts GET entirely, so there is no csrf_token cookie or
// X-CSRF-Token header to attach.
func (env *testEnv) authedGet(t *testing.T, path string, session *http.Cookie) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.AddCookie(session)
	rec := httptest.NewRecorder()
	env.router.ServeHTTP(rec, req)
	return rec
}

// mustCreateAccount is test setup, not an assertion: it POSTs /accounts as
// whichever caller is passed in and fails the test immediately if that
// didn't succeed, so a broken create surfaces at the setup line, not as a
// confusing failure later. Expects 201, not 200: POST /accounts creates a
// row, like POST /spaces and POST /household/members/invite.
func (env *testEnv) mustCreateAccount(t *testing.T, session, csrf *http.Cookie, body map[string]any) {
	t.Helper()
	rec := env.authed(t, http.MethodPost, "/api/v1/accounts", body, session, csrf)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create account: status = %d, body = %s", rec.Code, rec.Body.String())
	}
}

// makePlatformAdmin grants the platform-admin row directly through the
// repository rather than over HTTP, because there is deliberately no HTTP
// route that can create one: an admin surface that can mint its own admins
// turns one stolen session into permanent access.
func (env *testEnv) makePlatformAdmin(t *testing.T, email string) {
	t.Helper()
	user, err := env.users.ByEmail(context.Background(), email)
	if err != nil {
		t.Fatalf("look up %s: %v", email, err)
	}
	if err := env.platformAdmins.Grant(context.Background(), user.User.ID, "test"); err != nil {
		t.Fatalf("grant platform admin: %v", err)
	}
}

// auditRowCount and auditEntries read admin_audit_log straight from the
// database. The admin API has no audit route and the audit port is
// write-only; a test that asserts on auditing must not depend on a route that
// is itself audited anyway.
func (env *testEnv) auditRowCount(t *testing.T) int {
	t.Helper()
	var n int
	if err := env.db.Pool().QueryRow(context.Background(), `SELECT count(*) FROM admin_audit_log`).Scan(&n); err != nil {
		t.Fatalf("count audit rows: %v", err)
	}
	return n
}

// reauthAttemptCount reads admin_reauth_attempts straight from the database,
// for the same reason auditRowCount does: no route exposes that ledger.
func (env *testEnv) reauthAttemptCount(t *testing.T) int {
	t.Helper()
	var n int
	if err := env.db.Pool().QueryRow(context.Background(), `SELECT count(*) FROM admin_reauth_attempts`).Scan(&n); err != nil {
		t.Fatalf("count re-auth attempts: %v", err)
	}
	return n
}

// auditEntries returns up to limit audit rows, newest first -- the order the
// deleted AdminAuditRepository.Recent used, so a caller's "the latest row"
// still means the request it just made.
func (env *testEnv) auditEntries(t *testing.T, limit int) []usecase.AdminAuditEntry {
	t.Helper()
	rows, err := env.db.Pool().Query(context.Background(),
		`SELECT action, target, detail FROM admin_audit_log ORDER BY created_at DESC LIMIT $1`, limit)
	if err != nil {
		t.Fatalf("read audit rows: %v", err)
	}
	defer rows.Close()
	var out []usecase.AdminAuditEntry
	for rows.Next() {
		var entry usecase.AdminAuditEntry
		var detail []byte
		if err := rows.Scan(&entry.Action, &entry.Target, &detail); err != nil {
			t.Fatalf("scan audit row: %v", err)
		}
		if err := json.Unmarshal(detail, &entry.Detail); err != nil {
			t.Fatalf("decode audit detail %q: %v", detail, err)
		}
		out = append(out, entry)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("read audit rows: %v", err)
	}
	return out
}

// signIn signs in through the public API, exactly as a browser would, and
// returns the two cookies the response sets.
//
// Each call gets its own client address: role-matrix tests sign in dozens
// of times per environment, and one address would trip the per-IP sign-in
// limiter (router.go) -- a real limit a setup helper shouldn't be able to
// exhaust. The limiter's own wiring is pinned separately by
// TestSignInPassesThroughThePerIPLimiter, which uses env.do's single fixed
// address on purpose.
func (env *testEnv) signIn(t *testing.T, email, password string) (session, csrf *http.Cookie) {
	t.Helper()
	env.signInSeq++
	addr := fmt.Sprintf("198.51.100.%d:1234", env.signInSeq%250+1)
	rec := env.doFrom(addr, http.MethodPost, "/api/v1/auth/sign-in", map[string]string{"email": email, "password": password})
	if rec.Code != http.StatusOK {
		t.Fatalf("sign-in: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	for _, c := range rec.Result().Cookies() {
		switch c.Name {
		case "hearth_session":
			session = c
		case "csrf_token":
			csrf = c
		}
	}
	if session == nil || csrf == nil {
		t.Fatalf("sign-in did not set both cookies: %+v", rec.Result().Cookies())
	}
	return session, csrf
}

// lastSignupToken waits for SignupService.Request's asynchronous mail send to
// land (see signupMailer's doc comment for why that wait is necessary at
// all), then recovers the raw token from the sign-up URL it captured.
func (env *testEnv) lastSignupToken(t *testing.T) string {
	t.Helper()
	select {
	case <-env.signupMailer.sent:
	case <-time.After(5 * time.Second):
		t.Fatal("timed out waiting for the sign-up mail to send")
	}

	env.signupMailer.mu.Lock()
	url := env.signupMailer.lastURL
	env.signupMailer.mu.Unlock()

	const prefix = "http://localhost:5173/sign-up/"
	token, ok := strings.CutPrefix(url, prefix)
	if !ok {
		t.Fatalf("sign-up URL %q does not have the expected prefix %q", url, prefix)
	}
	return token
}

type errorEnvelope struct {
	Error struct {
		Code    string         `json:"code"`
		Message string         `json:"message"`
		Details map[string]any `json:"details"`
	} `json:"error"`
}

func decodeError(t *testing.T, rec *httptest.ResponseRecorder) errorEnvelope {
	t.Helper()
	var body errorEnvelope
	if err := json.NewDecoder(rec.Body).Decode(&body); err != nil {
		t.Fatalf("decode error envelope: %v (body = %s)", err, rec.Body.String())
	}
	return body
}

func assertErrorResponse(t *testing.T, rec *httptest.ResponseRecorder, status int, code string) errorEnvelope {
	t.Helper()
	if rec.Code != status {
		t.Fatalf("status = %d, want %d (body = %s)", rec.Code, status, rec.Body.String())
	}
	body := decodeError(t, rec)
	if body.Error.Code != code {
		t.Fatalf("error code = %q, want %q (body = %s)", body.Error.Code, code, rec.Body.String())
	}
	return body
}
