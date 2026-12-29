package httpadapter

import (
	"net/http"
	"net/netip"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// signUpRequestsPerIPPerHour bounds one client's sign-up requests. The
// per-address limit in SignupService is bypassed by varying the address;
// this is what actually bounds outbound mail. 2 is still enough for a
// household setting itself up, and far below what a loop needs to be
// useful. 2 * 24 = 48 < 49 keeps the composition rule below (it is strict).
//
// This must bind before usecase.SignupGlobalDailyLimit, the global daily
// ceiling: signUpRequestsPerIPPerHour * 24 is the most mail one IP can
// cause per day while staying inside its own budget. If that ever reaches
// the global ceiling, one un-rate-limited address could silently exhaust
// the platform's whole daily mail budget -- the global ceiling fails
// silently (202, no mail, no signal) where this limit's 429 is loud and
// local. Recheck the arithmetic whenever either number changes;
// TestSignUpRateLimitsCompose (middleware_ratelimit_test.go) asserts the
// inequality so raising either number in isolation fails a test instead of
// silently reopening this.
const signUpRequestsPerIPPerHour = 2

// Deps carries everything the HTTP layer needs. Handlers receive their
// collaborators through this struct rather than reaching for globals.
//
// Users and Memberships are raw repository ports, not routed through a
// service, because no service exposes what this layer needs from them
// directly: GET /auth/me assembles its bundle from the user's own profile
// (Users.ByID), and the session middleware resolves a caller's Membership
// (Memberships.ByUser) to populate Scope.
type Deps struct {
	Pinger       Pinger
	Auth         *usecase.AuthService
	Invites      *usecase.InviteService
	Members      *usecase.MemberService
	Households   *usecase.HouseholdService
	Signups      *usecase.SignupService
	Accounts     *usecase.AccountService
	Transactions *usecase.TransactionService
	Categories   *usecase.CategoryService
	Budgets      *usecase.BudgetService
	// BudgetPresets keeps the household's saved budgets: named sets of caps
	// a month can be loaded from.
	BudgetPresets *usecase.BudgetPresetService
	Cashflow      *usecase.CashflowService
	Goals         *usecase.GoalService
	Holdings      *usecase.HoldingService
	Bills         *usecase.BillService
	Retros        *usecase.RetroService
	Visions       *usecase.VisionService
	Agreements    *usecase.AgreementService
	// APITokens mints and revokes personal API tokens; APITokenRepo is what
	// requireToken resolves a Bearer header with, the way Sessions is for a
	// cookie. Both are always set in a real deployment.
	APITokens    *usecase.APITokenService
	APITokenRepo usecase.APITokenRepository
	// Telegram is nil when no bot is configured. The route checks for nil
	// rather than being conditionally registered, so the router's shape does
	// not change with configuration and every test builds the same tree.
	Telegram *usecase.TelegramAuthService
	// TelegramLink is Telegram's sibling for connecting an *existing*
	// account to a chat rather than signing in with one. Nil for the same
	// reason and with the same effect: every route in its group is
	// registered unconditionally and answers 404 from inside the handler,
	// so an install with no bot gives away nothing about whether the
	// feature exists.
	TelegramLink *usecase.TelegramLinkService
	// EmailClaim lets a Telegram-only account add an email and password. It
	// is nil when no bot is configured, because the approval travels over the
	// bot; every route it backs then answers 404, as Telegram's do.
	EmailClaim *usecase.EmailClaimService
	// Access serves the household access list (GET /household/access). Like
	// Admin below, it is never nil in a real deployment -- main.go
	// constructs it unconditionally, unlike Telegram/TelegramLink above,
	// which are nil until a bot is configured. Unlike Admin, though,
	// nothing outside its own handler reads it, so a nil Access would only
	// ever panic that one route, not the rest of the authenticated surface.
	Access *usecase.AccessListService
	// Admin and AdminReauth are the platform-operator surface's two
	// services. Unlike Telegram above they are never nil in a real
	// deployment: the /admin subtree is always routed, and
	// requirePlatformAdmin's 404 -- not conditional registration -- is what
	// hides it. Admin's blast radius reaches well beyond /admin, though:
	// requireSession resolves flags through it on every authenticated
	// request, before Scope is even built, so a nil Admin panics into
	// recoverer's 500 across the entire authenticated surface. The
	// pre-session auth routes need it too, through buildMeResponse -- see
	// its own doc comment in auth_handlers.go.
	Admin          *usecase.AdminService
	AdminReauth    *usecase.AdminReauthService
	AdminDirectory *usecase.AdminDirectoryService
	// AccessReset serves change password and sign out everywhere. Never nil
	// in a real deployment.
	AccessReset *usecase.AccessResetService
	// AdminOutbox is nil when MAILPIT_API_URL is unset, the same shape
	// Telegram above has: the routes are registered either way so the tree
	// does not change with configuration, and the handlers' nil check is the
	// one place that decision lives. Unlike Telegram's 404, an unconfigured
	// outbox answers 503 and names the variable -- see the handlers.
	AdminOutbox *usecase.AdminOutboxService
	// AdminBrowse is the operator's read-only database browse. Nil when
	// DATABASE_READONLY_URL is unset, which is what makes the two /admin/db
	// routes answer 503 and name the variable; the routes are registered
	// either way, so the route tree never changes with configuration and
	// every test builds the same one.
	AdminBrowse *usecase.AdminBrowseService
	Users       usecase.UserRepository
	Memberships usecase.MembershipRepository
	Sessions    usecase.SessionRepository
	Tokens      usecase.TokenGenerator
	Clock       usecase.Clock
	// Secure controls the Secure flag on the session and CSRF cookies. It is
	// !cfg.IsDevelopment(): false only in development, so cookies still work
	// over plain http on localhost.
	Secure bool
	// TrustedProxies are the peers whose X-Real-IP header names the client
	// (config.Config.TrustedProxies, from TRUSTED_PROXY_CIDRS). Empty trusts
	// nobody, which is what every test router gets by leaving it unset.
	TrustedProxies []netip.Prefix
	// HouseholdLimiter applies the per-household request limits after
	// requireSession (limitHousehold). main.go builds it with
	// ProductionHouseholdLimits. Nil fails every signed-in request closed.
	HouseholdLimiter *HouseholdLimiter
}

func NewRouter(deps Deps) http.Handler {
	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	// trustedProxyRealIP, not chi's middleware.RealIP -- see its own doc
	// comment in middleware_realip.go. It runs before anything that reads the
	// client's address (the per-IP limiters, the admin audit log).
	r.Use(trustedProxyRealIP(deps.TrustedProxies))
	// recoverer, not middleware.Recoverer -- see its own doc comment in
	// middleware_recoverer.go for why chi's version (a bare, bodyless 500)
	// is wrong for this API.
	r.Use(recoverer)
	// After recoverer, so a panic in a slow handler is still answered with
	// the standard envelope; before every route, public ones included.
	r.Use(withRequestDeadline(RequestDeadline))

	// writeNotFound, not an inline WriteError: requirePlatformAdmin answers
	// with the identical helper, so a hidden admin route and a genuinely
	// absent one cannot drift apart into two distinguishable bodies.
	r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		writeNotFound(w)
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		WriteError(w, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "That method is not allowed here.", nil)
	})

	// One limiter for every signed-in group, so a household's requests
	// share one allowance whichever group they land in.
	householdLimit := limitHousehold(deps.HouseholdLimiter)

	r.Get("/healthz", handleHealthz)
	r.Get("/readyz", handleReadyz(deps.Pinger))

	r.Route("/api/v1", func(api chi.Router) {
		api.Route("/auth", func(auth chi.Router) {
			// Public: no session exists yet.
			//
			// Sign-in and the magic-link request each get their own per-IP
			// limiter, for different reasons. Every sign-in attempt runs a full
			// argon2id derivation -- a decoy one for unknown addresses, so the
			// answer never reveals who has an account -- which makes an
			// unmetered sign-in route a CPU-spend vector. The magic-link
			// request's per-address limit is bypassed by varying the address,
			// exactly like sign-up's, so without a per-IP limit it is an
			// unmetered way to send mail. Consume needs none: no argon2, no
			// mail sent, and its token is 256 bits.
			//
			// Separate instances, not one shared: a person who mistypes their
			// password a few times must still be able to ask for a magic link.
			// A closure, not deps.Clock.Now: see the sign-up group below.
			// Each .Post stays on the same line as its path because
			// cmd/hearthctl/routes_test.go finds routes by that shape.
			authNow := func() time.Time { return deps.Clock.Now() }
			signInLimit := rateLimitByIP(newIPRateLimiter(signInAttemptsPerIPPerWindow, signInLimitWindow, authNow))
			magicLinkLimit := rateLimitByIP(newIPRateLimiter(magicLinkRequestsPerIPPerHour, time.Hour, authNow))
			passwordChangeLimit := rateLimitByIP(newIPRateLimiter(passwordChangesPerIPPerWindow, passwordSetupLimitWindow, authNow))
			auth.With(signInLimit).Post("/sign-in", handleSignIn(deps))
			auth.With(magicLinkLimit).Post("/magic-link", handleRequestMagicLink(deps))
			auth.Post("/magic-link/consume", handleConsumeMagicLink(deps))

			// Public: no session exists yet, and no CSRF cookie either.
			//
			// The request endpoint and the complete endpoint each have a
			// per-IP limiter, for different costs: the first sends mail, the
			// second runs a password hash. The preview endpoint has none: it
			// needs a token that was mailed to a real address, sends nothing
			// and hashes nothing.
			auth.Group(func(su chi.Router) {
				// deps.Clock.Now, not a bound method value: forming the method
				// value would read deps.Clock immediately, while NewRouter is
				// still building the route tree, and some callers
				// (health_test.go's Deps{Pinger: ...}) deliberately build a
				// router with every other field left zero to exercise only
				// /healthz. A closure defers that read to request time, when
				// every route's Deps is actually complete.
				now := func() time.Time { return deps.Clock.Now() }
				// The limiter stays outermost: a closed sign-up route must
				// not become an unmetered way to make flag lookups.
				su.Use(rateLimitByIP(newIPRateLimiter(signUpRequestsPerIPPerHour, time.Hour, now)))
				su.Use(requireFeature(deps, domain.FlagSignupsOpen))
				su.Post("/sign-up", handleSignUp(deps))
			})
			// The two token routes stay behind the same flag as the request
			// route above: a half-finished sign-up must not be completable
			// after registration closes, or a token minted before the switch
			// stays redeemable indefinitely.
			auth.Group(func(tok chi.Router) {
				tok.Use(requireFeature(deps, domain.FlagSignupsOpen))
				tok.Get("/sign-up/{token}", handleSignUpPreview(deps))
			})
			// Its own group so the limiter can sit outermost, as it does on
			// the request route: over the limit is answered 429 before the
			// flag is even read. Its own limiter instance, so a person who
			// mistyped the form a few times has not spent their sign-ins.
			auth.Group(func(done chi.Router) {
				done.Use(rateLimitByIP(newIPRateLimiter(signUpCompletionsPerIPPerWindow, passwordSetupLimitWindow, authNow)))
				done.Use(requireFeature(deps, domain.FlagSignupsOpen))
				done.Post("/sign-up/{token}/complete", handleCompleteSignUp(deps))
			})

			// Its own limiter instance, not the sign-up group's: a person who
			// has just signed up should not find Telegram sign-in already
			// spent, and vice versa.
			auth.Group(func(tg chi.Router) {
				now := func() time.Time { return deps.Clock.Now() }
				tg.Use(rateLimitByIP(newIPRateLimiter(telegramStartsPerIPPerHour, time.Hour, now)))
				tg.Use(requireFeature(deps, domain.FlagTelegramSignIn))
				tg.Post("/telegram/start", handleTelegramStart(deps))
			})

			// Connecting a chat needs a browser session, not a token: a
			// leaked token must not be able to bind a channel that outlives
			// its own revocation (the same rule as minting a token, ADR 7).
			// One group covers the reads too -- requireCSRF returns early for
			// GET, HEAD and OPTIONS -- so the polling route needs no header.
			auth.Group(func(tl chi.Router) {
				tl.Use(requireSession(deps))
				tl.Use(householdLimit)
				tl.Use(requireFeature(deps, domain.FlagTelegramSignIn))
				tl.Use(requireCSRF)
				tl.Use(requireCookieSession)
				tl.Get("/telegram", handleTelegramBinding(deps))
				tl.Delete("/telegram", handleTelegramUnlink(deps))
				tl.Post("/telegram/link", handleTelegramLinkStart(deps))
				tl.Get("/telegram/link/{id}", handleTelegramLinkStatus(deps))
				tl.Post("/telegram/link/{id}/confirm", handleTelegramLinkConfirm(deps))
			})

			// Adding an email to a Telegram-only account. The signed-in half
			// needs a browser session for the same reason connecting a chat
			// does: a leaked token must not be able to start attaching an
			// email to the account. Each half has its own limiter instance
			// so spending one never spends the other.
			auth.Group(func(ec chi.Router) {
				now := func() time.Time { return deps.Clock.Now() }
				startLimit := rateLimitByIP(newIPRateLimiter(emailClaimStartsPerIPPerHour, time.Hour, now))
				ec.Use(requireSession(deps))
				ec.Use(householdLimit)
				ec.Use(requireFeature(deps, domain.FlagTelegramSignIn))
				ec.Use(requireCSRF)
				ec.Use(requireCookieSession)
				ec.With(startLimit).Post("/email/requests", handleEmailClaimStart(deps))
				ec.Get("/email/requests/{id}", handleEmailClaimStatus(deps))
			})
			// Reached from a link in the chat or the mailbox, so there is no
			// session to check: the single-use token is the credential. The
			// GETs only read; the POSTs spend the token. The password is
			// chosen on the verify POST, by whoever holds the mailbox.
			auth.Group(func(ep chi.Router) {
				now := func() time.Time { return deps.Clock.Now() }
				ep.Use(rateLimitByIP(newIPRateLimiter(emailClaimLinksPerIPPerHour, time.Hour, now)))
				ep.Get("/email/approve/{token}", handleEmailClaimApprovePreview(deps))
				ep.Post("/email/approve", handleEmailClaimApprove(deps))
				ep.Get("/email/verify/{token}", handleEmailClaimVerifyPreview(deps))
				ep.Post("/email/verify", handleEmailClaimVerify(deps))
			})

			auth.Group(func(g chi.Router) {
				g.Use(requireSession(deps))
				g.Use(householdLimit)
				g.Get("/me", handleMe(deps))
				g.Get("/tokens", handleListAPITokens(deps))

				g.Group(func(m chi.Router) {
					m.Use(requireCSRF)
					m.Post("/sign-out", handleSignOut(deps))
				})

				// Minting and revoking a token, changing the password and
				// signing out everywhere need a browser session, not a token:
				// a leaked token must not be able to make itself permanent or
				// turn itself into a password. requireCookieSession sits
				// inside requireCSRF so the order reads guard-then-guard.
				g.Group(func(m chi.Router) {
					m.Use(requireCSRF)
					m.Use(requireCookieSession)
					m.Post("/tokens", handleCreateAPIToken(deps))
					m.Delete("/tokens/{id}", handleRevokeAPIToken(deps))
					// Both end with every token revoked, so a token must not
					// be able to call them (ADR 7).
					m.Post("/sign-out-everywhere", handleSignOutEverywhere(deps))
					m.With(passwordChangeLimit).Post("/password", handleChangePassword(deps))
				})
			})
		})

		// Public: reached before the caller has any session at all.
		//
		// Accepting runs a password hash, so it has a per-IP limiter of its
		// own; see signUpCompletionsPerIPPerWindow. A closure, not
		// deps.Clock.Now: see the sign-up group above.
		inviteNow := func() time.Time { return deps.Clock.Now() }
		inviteAcceptLimit := rateLimitByIP(newIPRateLimiter(inviteAcceptsPerIPPerWindow, passwordSetupLimitWindow, inviteNow))
		api.Get("/invites/{token}", handleInvitePreview(deps))
		api.With(inviteAcceptLimit).Post("/invites/{token}/accept", handleAcceptInvite(deps))

		// Public: the sign-up form reads this before any session exists, and
		// Settings reads it after one. One list, served rather than duplicated
		// in the frontend.
		api.Get("/currencies", handleListCurrencies())

		api.Group(func(g chi.Router) {
			g.Use(requireSession(deps))
			g.Use(householdLimit)

			g.Get("/household", handleGetHousehold(deps))
			g.Get("/household/members", handleListMembers(deps))
			g.Get("/spaces", handleListSpaces(deps))
			g.Get("/notification-preferences", handleGetNotificationPreferences(deps))

			// Owner-only: an invitee's address is personal data. Readable with
			// an API token -- it shows no secret -- unlike withdrawing, below.
			g.Group(func(o chi.Router) {
				o.Use(requireOwner)
				o.Get("/household/invites", handleListPendingInvites(deps))
			})

			// The household access list. Any member may read it -- the
			// handler narrows a limited member to their own rows -- but only
			// from a browser session: a leaked token that could list every
			// member's token prefixes and chats would hand an attacker a map
			// of the household's other credentials. A GET, so no CSRF guard.
			g.Group(func(a chi.Router) {
				a.Use(requireCookieSession)
				a.Get("/household/access", handleHouseholdAccess(deps))
			})

			// The Family calendar's API stub, dark behind its flag. It answers
			// an empty list rather than 501: a flag-gated route must behave
			// like a real route once its flag is on, or the flag proves
			// nothing about the feature it guards.
			g.Group(func(f chi.Router) {
				f.Use(requireFeature(deps, domain.FlagFamilyCalendar))
				f.Get("/family/calendar", handleListCalendarEvents(deps))
			})

			g.Group(func(m chi.Router) {
				m.Use(requireCSRF)

				m.Group(func(o chi.Router) {
					o.Use(requireOwner)
					o.Patch("/household", handleUpdateHousehold(deps))
					o.Patch("/notification-preferences", handleUpdateNotificationPreferences(deps))
					o.Post("/spaces", handleCreateSpace(deps))

					// Creating, changing or removing a way into the
					// household needs a browser session as well as an
					// owner: a leaked API token must not be able to mint a
					// co-owner, demote the other owner, or remove them (ADR
					// 7 rule 2). hearthctl is unaffected -- it signs in with
					// a cookie.
					o.Group(func(c chi.Router) {
						c.Use(requireCookieSession)
						c.Post("/household/members/invite", handleInviteMember(deps))
						c.Patch("/household/members/{id}", handleUpdateMember(deps))
						c.Delete("/household/members/{id}", handleRemoveMember(deps))
						c.Delete("/household/invites/{id}", handleWithdrawInvite(deps))
						c.Post("/household/invites/{id}/link", handleNewInviteLink(deps))
						c.Post("/household/invites/{id}/admit", handleAdmitInvite(deps))
					})
				})
			})

			// Accounts: the first capability-gated routes in the product. Reads
			// need money; writes need money and owner, stacked -- see
			// middleware_capability.go for why the redundancy is deliberate.
			g.Group(func(a chi.Router) {
				a.Use(requireCapability(domain.CapMoney))
				a.Get("/accounts", handleListAccounts(deps))

				a.Group(func(w chi.Router) {
					w.Use(requireCSRF)
					w.Use(requireOwner)
					w.Post("/accounts", handleCreateAccount(deps))
					w.Patch("/accounts/{id}", handleUpdateAccount(deps))
					// Archive and restore are their own routes rather than a
					// field on PATCH: if archiving were patchable, an ordinary
					// edit that happened to include it would archive the account
					// as a side effect of saving a nickname.
					w.Post("/accounts/{id}/archive", handleArchiveAccount(deps))
					w.Post("/accounts/{id}/restore", handleRestoreAccount(deps))
				})
			})

			// Transactions requires money AND owner for reads as well as
			// writes, which is deliberately unlike accounts above.
			//
			// A limited member's accounts view shows names with no amounts.
			// Applied to a ledger, every figure would be blank next to a
			// "Spent this month" that has to be absent rather than zero -- a
			// page that reads as broken. So for a limited member the money
			// capability means "see which accounts this household has" and
			// nothing further. Do not "simplify" this to match the accounts
			// group.
			g.Group(func(txn chi.Router) {
				txn.Use(requireCapability(domain.CapMoney))
				// The capability guard above is stacked on requireOwner below
				// even though an owner without money isn't representable
				// today (domain.ValidateMembershipChange refuses it). This
				// route must not lean on an invariant enforced elsewhere: if
				// that invariant were ever relaxed, this route would
				// silently open with no failing test to catch it.
				txn.Use(requireOwner)

				txn.Get("/transactions", handleListTransactions(deps))
				txn.Get("/categories", handleListCategories(deps))
				txn.Get("/budgets/{month}", handleGetBudgetMonth(deps))
				txn.Get("/budgets/{month}/suggestions", handleBudgetSuggestions(deps))
				txn.Get("/budgets/history", handleBudgetHistory(deps))
				txn.Get("/budgets/upcoming", handleUpcomingBudgetMonths(deps))
				txn.Get("/budget-presets", handleListBudgetPresets(deps))
				txn.Get("/cashflow", handleGetCashflow(deps))

				txn.Group(func(w chi.Router) {
					w.Use(requireCSRF)
					w.Post("/transactions", handleCreateTransaction(deps))
					w.Patch("/transactions/{id}", handleUpdateTransaction(deps))
					w.Delete("/transactions/{id}", handleDeleteTransaction(deps))

					// Archive and restore are their own routes rather than a
					// field on PATCH, the same reasoning as accounts above:
					// if archiving were patchable, an ordinary rename that
					// happened to include it would archive the category as a
					// side effect of saving a new name.
					w.Post("/categories", handleCreateCategory(deps))
					w.Patch("/categories/{id}", handleRenameCategory(deps))
					w.Post("/categories/{id}/archive", handleArchiveCategory(deps))
					w.Post("/categories/{id}/restore", handleRestoreCategory(deps))
				})

				// The budget writes get their own CSRF group rather than
				// joining the one above, so budgets and transactions guards
				// can each change without touching the other's route list.
				// POST .../rollover and the saved-budget writes join PUT and
				// PATCH /budgets/{month}: all are budget writes behind the same
				// money+owner+CSRF stack, with no reason for them to
				// diverge the way budgets and transactions are kept apart.
				txn.Group(func(w chi.Router) {
					w.Use(requireCSRF)
					w.Put("/budgets/{month}", handlePutBudgetMonth(deps))
					w.Patch("/budgets/{month}", handlePatchBudgetMonth(deps))
					w.Post("/budgets/{month}/rollover", handleRolloverBudgetMonth(deps))
					w.Post("/budgets/missing-caps", handleAddMissingCaps(deps))
					w.Post("/budget-presets", handleCreateBudgetPreset(deps))
					w.Put("/budget-presets/{id}", handleReplaceBudgetPreset(deps))
					w.Patch("/budget-presets/{id}", handleRenameBudgetPreset(deps))
					w.Delete("/budget-presets/{id}", handleDeleteBudgetPreset(deps))
				})

				// Confirming a month is a write behind the same money+owner
				// stack as a budget write, so it sits in its own requireCSRF
				// subgroup and the read above stays outside it.
				txn.Group(func(w chi.Router) {
					w.Use(requireCSRF)
					w.Put("/cashflow/confirmations/{month}", handleConfirmCashflowMonth(deps))
					w.Delete("/cashflow/confirmations/{month}", handleUnconfirmCashflowMonth(deps))
				})

				// Goals sit in the same money+owner group as transactions,
				// categories and budgets, for the same reason router.go's
				// comment above gives for those: a goal card with contributed
				// amounts and progress figures is as much "the household's
				// money" as a ledger row, so there is no reading of it for a
				// limited member that would not read as broken.
				txn.Get("/goals", handleListGoals(deps))
				txn.Get("/goals/{id}/contributions", handleListGoalContributions(deps))

				txn.Group(func(w chi.Router) {
					w.Use(requireCSRF)
					w.Post("/goals", handleCreateGoal(deps))
					w.Patch("/goals/{id}", handleUpdateGoal(deps))
					// Archive and restore are their own routes rather than a
					// field on PATCH, the same reasoning as accounts and
					// categories above: if archiving were patchable, an
					// ordinary rename that happened to include it would
					// archive the goal as a side effect of saving a name.
					w.Post("/goals/{id}/archive", handleArchiveGoal(deps))
					w.Post("/goals/{id}/restore", handleRestoreGoal(deps))
					w.Post("/goals/{id}/contributions", handleAddGoalContribution(deps))
					w.Delete("/goals/{id}/contributions/{contributionId}", handleDeleteGoalContribution(deps))
				})

				// Holdings sit in the same money+owner group as
				// transactions, goals and budgets, for the reason the txn
				// group's comment above gives: a portfolio is a table whose
				// every figure is money, so a limited member reading it with
				// every number blanked would see a page that looks broken
				// rather than private. 403 is the honest answer, with no
				// redaction code here to forget to apply.
				txn.Get("/holdings", handleListHoldings(deps))
				// Registered beside the /holdings/{id}/... routes and not
				// shadowed by them: chi prefers a static segment over a
				// parameter, so "report" is never read as an id. There is a
				// test that says so rather than a comment hoping so.
				txn.Get("/holdings/report", handleHoldingReport(deps))
				txn.Get("/holdings/{id}/events", handleListHoldingEvents(deps))
				txn.Get("/holdings/{id}/valuations", handleListHoldingValuations(deps))
				txn.Get("/holdings/{id}/income", handleListHoldingIncome(deps))

				txn.Group(func(w chi.Router) {
					w.Use(requireCSRF)
					w.Post("/holdings", handleCreateHolding(deps))
					w.Patch("/holdings/{id}", handleUpdateHolding(deps))
					// Archive and restore are their own routes rather than a
					// field on PATCH, for the reason accounts, categories and
					// goals give above.
					w.Post("/holdings/{id}/archive", handleArchiveHolding(deps))
					w.Post("/holdings/{id}/restore", handleRestoreHolding(deps))
					w.Post("/holdings/{id}/events", handleCreateHoldingEvent(deps))
					w.Delete("/holdings/{id}/events/{eventId}", handleDeleteHoldingEvent(deps))
					// POST, but it upserts: one price per holding per day, so
					// a second write for the same date is a correction. The
					// handler answers 200 rather than 201 for that reason.
					w.Post("/holdings/{id}/valuations", handleCreateHoldingValuation(deps))
					// Income does not upsert the way a valuation does: two
					// dividends in one quarter are two payments, not a
					// correction of each other.
					w.Post("/holdings/{id}/income", handleCreateHoldingIncome(deps))
					w.Delete("/holdings/{id}/income/{incomeId}", handleDeleteHoldingIncome(deps))
				})

				// Bills sit in the same money+owner group as transactions,
				// categories, budgets and goals, for the same reason this
				// file's own comment above gives for those: a bill's amount
				// and due date are as much "the household's money" as a
				// ledger row, so there is no reading of it for a limited
				// member that would not read as broken.
				txn.Get("/bills", handleListBills(deps))
				txn.Group(func(w chi.Router) {
					w.Use(requireCSRF)
					w.Post("/bills", handleCreateBill(deps))
					w.Patch("/bills/{id}", handleUpdateBill(deps))
					// Archive and restore are their own routes rather than a
					// field on PATCH, the same reasoning as accounts,
					// categories and goals above: if archiving were
					// patchable, an ordinary rename that happened to
					// include it would archive the bill as a side effect
					// of saving a name.
					w.Post("/bills/{id}/archive", handleArchiveBill(deps))
					w.Post("/bills/{id}/restore", handleRestoreBill(deps))
					// The two routes that move money: pay writes a payment,
					// an expense and the advanced due date in one
					// transaction (BillRepository.RecordPayment's own
					// comment); undo reverses all three
					// (BillRepository.UndoPayment's own comment).
					w.Post("/bills/{id}/pay", handleMarkBillPaid(deps))
					w.Delete("/bills/{id}/payments/{paymentId}", handleUndoBillPayment(deps))
				})
			})

			// Marriage is parents-only, and its capability is refused to
			// limited members in the domain
			// (domain.ErrLimitedCannotHoldMarriage) -- so requireOwner is
			// redundant here today. It is stacked anyway, for the reason
			// the txn group's requireCapability/requireOwner pairing gives
			// above: a route leaning on an invariant enforced elsewhere
			// opens silently the day that invariant is relaxed, with no
			// failing test to catch it.
			g.Group(func(m chi.Router) {
				m.Use(requireCapability(domain.CapMarriage))
				m.Use(requireOwner)

				m.Get("/retros", handleListRetros(deps))
				m.Get("/retros/{month}", handleGetRetro(deps))
				m.Get("/marriage/vision", handleGetVision(deps))
				m.Get("/marriage/agreements", handleGetAgreements(deps))

				// Every write joins its own CSRF sub-group, the same shape
				// this file already uses for goals and bills above: the two
				// reads stay outside it because requireCSRF only ever
				// applies to a mutating request.
				m.Group(func(w chi.Router) {
					w.Use(requireCSRF)
					w.Post("/retros", handleStartRetro(deps))
					w.Patch("/retros/{month}", handleSaveRetro(deps))
					// Complete is its own route, not a field on PATCH: if
					// finishing were patchable, saving a typo could finish
					// the retro as a side effect of an ordinary save.
					w.Post("/retros/{month}/complete", handleCompleteRetro(deps))
					w.Delete("/retros/{month}", handleDiscardRetro(deps))
					w.Post("/retros/{month}/actions", handleAddRetroAction(deps))
					w.Patch("/retros/{month}/actions/{id}", handleSetRetroActionDone(deps))
					w.Delete("/retros/{month}/actions/{id}", handleRemoveRetroAction(deps))
					w.Put("/marriage/vision/{year}", handleSaveVision(deps))

					// Each action is its own POST, not a patchable status, or
					// saving a note could withdraw a proposal. Nothing is
					// ever deleted, so there is no DELETE and no restore
					// route -- restore is a propose with kind "add" -- and
					// no 204 anywhere in this feature.
					w.Post("/marriage/agreements/sections", handleCreateAgreementSection(deps))
					w.Post("/marriage/agreements/starter-set", handleSeedStarterAgreementSections(deps))
					w.Post("/marriage/agreements/proposals", handleProposeAgreementChange(deps))
					w.Post("/marriage/agreements/proposals/{id}/agree", handleAgreeAgreementProposal(deps))
					w.Post("/marriage/agreements/proposals/{id}/park", handleParkAgreementProposal(deps))
					w.Post("/marriage/agreements/proposals/{id}/withdraw", handleWithdrawAgreementProposal(deps))
				})
			})

			// The admin surface. requirePlatformAdmin answers 404 to everyone
			// else, so this whole subtree is invisible to a household member.
			// auditAdmin wraps it rather than each handler: a handler that
			// forgets to log is the failure mode.
			//
			// requireCSRF is stacked at the subtree root, but INNERMOST of
			// the three -- behind both admin guards. Each half of that
			// placement is deliberate and neither survives alone.
			//
			// At the root, rather than around POST /session alone, so every
			// mutating admin route is CSRF-checked by construction: nesting
			// it around only today's one route would leave a mutating route
			// added to the granted group tomorrow with no CSRF guard and no
			// test to notice. GET is exempt inside requireCSRF itself, so
			// the reads are unaffected.
			//
			// Innermost, rather than ahead of the guards, so a
			// CSRF-rejected admin request still writes its audit row -- a
			// cross-site forgery aimed at a real platform admin is exactly
			// what admin_audit_log exists to make visible, and a CSRF check
			// in front of auditAdmin would refuse it without a trace. It
			// also keeps requirePlatformAdmin's 404 as the first thing a
			// signed-in non-admin meets, whatever they send or omit.
			//
			// The cost is paid by a test, not the product:
			// TestEveryMutatingRouteRequiresCSRF walks this subtree and
			// needs its caller to get past requirePlatformAdmin first, so it
			// makes its owner a platform admin -- see the comment on that
			// line.
			g.Route("/admin", func(adm chi.Router) {
				adm.Use(requirePlatformAdmin(deps))
				adm.Use(auditAdmin(deps))
				adm.Use(requireCSRF)

				// The one route that must be reachable without a grant --
				// it is how a grant is obtained.
				adm.Post("/session", handleAdminSession(deps))

				adm.Group(func(granted chi.Router) {
					granted.Use(requireAdminGrant(deps))
					granted.Get("/flags", handleListFlags(deps))

					// No requireCSRF here: it already sits at the /admin
					// subtree root, above requireAdminGrant, so every
					// mutating route in this group is covered by
					// construction -- see this file's own comment on the
					// /admin subtree for why it sits at the subtree root,
					// innermost of the three guards, rather than nested
					// around just these three routes.
					granted.Put("/flags/{key}", handleSetGlobalFlag(deps))
					granted.Put("/flags/{key}/households/{householdID}", handleSetHouseholdFlag(deps))
					granted.Delete("/flags/{key}/households/{householdID}", handleClearHouseholdFlag(deps))

					// The operator's directory: two reads. See
					// admin_directory_handlers.go.
					granted.Get("/households", handleAdminHouseholds(deps))
					granted.Get("/households/{householdID}", handleAdminHousehold(deps))

					// The operator's outbound mail: two reads. See
					// admin_outbox_handlers.go.
					granted.Get("/mail", handleAdminMail(deps))
					granted.Get("/mail/{messageID}", handleAdminMailMessage(deps))

					// The operator's database browse: two reads. See
					// admin_browse_handlers.go.
					granted.Get("/db/tables", handleAdminDatabaseTables(deps))
					granted.Get("/db/tables/{table}", handleAdminDatabaseRows(deps))
				})
			})
		})
	})

	return r
}
