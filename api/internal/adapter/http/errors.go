package httpadapter

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"mime"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5/middleware"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// maxRequestBodyBytes bounds every JSON body this API accepts, except the
// routes named on decodeJSONBodyLimit's own doc comment below, which
// call it directly with their own larger constant instead. It is one
// constant everywhere else so the limit cannot silently drift between
// routes. 1 KiB is generous here: the largest legitimate body (a member
// invite, or a full household update) is a few hundred bytes.
const maxRequestBodyBytes = 1024

// decodeJSONBody reads r.Body bounded to maxRequestBodyBytes and decodes it
// into dest, writing the response itself on any failure: 413
// PAYLOAD_TOO_LARGE through the standard error envelope (never net/http's
// own bare "http: request body too large" text) when the caller is over the
// limit, 400 INVALID_BODY for any other decode failure.
//
// Without this, an unauthenticated POST (sign-in, magic-link, magic-link
// consume -- all reachable pre-auth and pre-CSRF) carrying a multi-gigabyte
// body would be decoded into memory in full before the handler could reject
// it: the worst place for an unbounded read, since no session or CSRF gate
// has run yet.
//
// Usage: `var req someRequest; if !decodeJSONBody(w, r, &req) { return }`.
func decodeJSONBody(w http.ResponseWriter, r *http.Request, dest any) bool {
	return decodeJSONBodyLimit(w, r, dest, maxRequestBodyBytes)
}

// decodeJSONBodyLimit is decodeJSONBody's general form, for the routes whose
// legitimate body does not fit maxRequestBodyBytes' "a few hundred bytes"
// assumption:
//
//   - PUT /budgets/{month} always carries the household's entire category
//     list as budget lines (full-replace, never a patch -- see
//     BudgetRepository.Upsert's own doc comment), and that list has no
//     length cap. PATCH /budgets/{month} may name every category too, when a
//     whole month's caps are copied. Caller: budget_handlers.go's
//     maxBudgetRequestBodyBytes.
//   - POST /budget-presets, PUT and PATCH /budget-presets/{id} carry a saved
//     budget, whose lines are the same unbounded list. Caller:
//     budget_preset_handlers.go, reusing maxBudgetRequestBodyBytes.
//   - PATCH /retros/{month} carries three free-text fields (went well / was
//     hard / notes) this feature deliberately never caps
//     (usecase.RetroUpdate's own doc comment). Caller:
//     retro_handlers.go's maxRetroRequestBodyBytes.
//   - POST /marriage/agreements/proposals and
//     POST /marriage/agreements/proposals/{id}/park carry rune-capped free
//     text (body, previousBody, note, park note) at 500 runes each, and a
//     500-rune CJK field alone exceeds the 1 KiB default. Caller:
//     agreement_handlers.go's maxAgreementRequestBodyBytes.
//   - PUT /marriage/vision/{year} carries a whole vision document.
//     Caller: vision_handlers.go's maxVisionRequestBodyBytes.
//   - POST /auth/password carries two passwords, each up to 256 bytes,
//     which JSON escaping can push past 1 KiB. Caller:
//     access_reset_handlers.go's maxChangePasswordBodyBytes.
//   - POST /auth/email/verify carries a token and a password up to 256
//     bytes, which JSON escaping can push past 1 KiB. Caller:
//     email_claim_handlers.go, reusing maxChangePasswordBodyBytes.
//
// Every other route keeps using the tighter default via decodeJSONBody
// above.
func decodeJSONBodyLimit(w http.ResponseWriter, r *http.Request, dest any, maxBytes int64) bool {
	// An empty body with no Content-Type is let through to the decoder, which
	// answers 400 INVALID_BODY as it always has: there is nothing in it to
	// forge, so it is not the login-CSRF shape isJSONMediaType exists for.
	emptyAndUndeclared := r.ContentLength == 0 && r.Header.Get("Content-Type") == ""
	if !emptyAndUndeclared && !isJSONMediaType(r.Header.Get("Content-Type")) {
		WriteError(w, http.StatusUnsupportedMediaType, "UNSUPPORTED_MEDIA_TYPE",
			"The request body must be sent as application/json.", nil)
		return false
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	if err := json.NewDecoder(r.Body).Decode(dest); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			WriteError(w, http.StatusRequestEntityTooLarge, "PAYLOAD_TOO_LARGE",
				"The request body is too large.", nil)
			return false
		}
		WriteError(w, http.StatusBadRequest, "INVALID_BODY", "The request body could not be parsed.", nil)
		return false
	}
	return true
}

// isJSONMediaType is the login-CSRF guard, a security check, not tidiness.
// An HTML form on any other site can post text/plain whose body happens to
// be valid JSON, which the decoder alone would accept. That matters most on
// the public routes that hand out a session cookie -- sign-in, magic-link
// consume, sign-up complete, invite accept -- since they cannot sit behind
// requireCSRF (no session exists yet) and SameSite=Lax does not stop a
// cross-site form post from storing a cookie: a hostile page could sign its
// visitor in to the attacker's household.
//
// A form cannot send application/json, and a script can only do so
// cross-origin after a CORS preflight this API never answers, so requiring
// the media type closes the hole for every route, including ones added
// later. Charset and other parameters are allowed; apiFetch and hearthctl
// already send this header on every body.
func isJSONMediaType(header string) bool {
	mediaType, _, err := mime.ParseMediaType(header)
	return err == nil && mediaType == "application/json"
}

// telegramChatTakenMessage and telegramAlreadyLinkedMessage are the two
// sentences a member can be given for the same underlying refusal, reached
// two ways: POST .../confirm surfaces one of these 409s below, and GET
// .../link/{id} surfaces it earlier as a usecase.TelegramLinkReasonChatTaken
// / usecase.TelegramLinkReasonAlreadyLinked code on the status response
// (telegramLinkReasonMessage, telegram_handlers.go). internal/usecase may
// not import this package or hold user-facing copy, so it hands back a
// stable code and this package -- the only one that may -- turns it into
// words, once, for both call sites.
const (
	telegramChatTakenMessage     = "That Telegram chat is already connected to another Hearth account."
	telegramAlreadyLinkedMessage = "This account already has a Telegram chat. Disconnect it first."
)

// MapDomainError is the single table translating a domain or usecase
// sentinel into the one error envelope every failure response uses.
// Handlers never build an error response by hand; every failure path ends
// here.
//
// It takes *http.Request, not just http.ResponseWriter, so the default,
// unmapped-error branch can recover the chi request ID via
// middleware.GetReqID: chi's middleware.RequestID only injects the ID into
// the context, with no other way to read it back out.
//
// The table itself is domainErrorResponses, below; this function is the
// SignInFailedError special case and the loop that walks it.
func MapDomainError(w http.ResponseWriter, r *http.Request, err error) {
	if err == nil {
		return
	}

	// SignInFailedError must be matched with errors.As, not errors.Is walking
	// its Unwrap chain: Unwrap alone picks the right sentinel
	// (ErrHouseholdLocked vs ErrInvalidCredentials), but only errors.As
	// recovers the concrete struct carrying AttemptsRemaining and
	// LockedUntil for the response body. The 401 and 423 cases below are
	// intentionally distinct (usecase/auth.go's own doc comment) and must
	// never be collapsed into one status.
	var signInErr *usecase.SignInFailedError
	if errors.As(err, &signInErr) {
		if signInErr.Locked {
			WriteError(w, http.StatusLocked, "HOUSEHOLD_LOCKED",
				"This household is temporarily locked after too many failed sign-in attempts.",
				map[string]any{"lockedUntil": signInErr.LockedUntil})
			return
		}
		WriteError(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "That email or password is incorrect.",
			map[string]any{"attemptsRemaining": signInErr.AttemptsRemaining})
		return
	}

	// The two errors below carry the number that was reached, so their
	// message is built from the error rather than read from the table.
	var limitErr *domain.LimitReachedError
	if errors.As(err, &limitErr) {
		WriteError(w, http.StatusConflict, "LIMIT_REACHED", limitReachedMessage(limitErr),
			map[string]any{"kind": string(limitErr.Kind), "limit": limitErr.Limit})
		return
	}
	var tooLong *domain.TextTooLongError
	if errors.As(err, &tooLong) {
		WriteError(w, http.StatusUnprocessableEntity, "TEXT_TOO_LONG", textTooLongMessage(tooLong),
			map[string]any{"field": string(tooLong.Field), "max": tooLong.Max})
		return
	}

	for _, row := range domainErrorResponses {
		if !matchesAny(err, row.sentinels) {
			continue
		}
		if row.internal {
			logAndWriteInternal(w, r, err)
			return
		}
		if row.logAs != "" {
			slog.Error(row.logAs, "error", err, "request_id", middleware.GetReqID(r.Context()))
		}
		WriteError(w, row.status, row.code, row.message, nil)
		return
	}
	logAndWriteInternal(w, r, err)
}

// domainErrorResponse is one row of MapDomainError's table: the sentinels
// that select it and the error envelope it answers with.
type domainErrorResponse struct {
	sentinels []error
	status    int
	code      string
	message   string
	// logAs, when set, logs the error under this message before answering.
	// For a row whose response body is deliberately generic, that log line is
	// the only place the wrapped cause survives.
	logAs string
	// internal answers the generic, logged 500 instead of status, code and
	// message: the sentinel means a calculation went wrong, not that the
	// request was bad, and it has a row only so the log names the cause.
	internal bool
}

func matchesAny(err error, sentinels []error) bool {
	for _, sentinel := range sentinels {
		if errors.Is(err, sentinel) {
			return true
		}
	}
	return false
}

// domainErrorResponses is every sentinel the API answers with something more
// specific than a 500, IN ORDER: rows are tried top to bottom and the first
// match wins. The order is load-bearing because errors.Is walks wrapped
// errors, so one error can match more than one row --
// *domain.BillNotPayableError and *domain.BillPaymentNotLatestError both
// unwrap to domain.ErrForbidden, and a sentinel translated out of
// domain.ErrAlreadyExists must be answered by its own row, which is why
// ALREADY_EXISTS sits last. Add a new row where its meaning belongs, above
// any more general row it could also match.
//
// A sentinel with no row falls through to the logged 500. Several are absent
// on purpose, and the comments where their rows would sit say why.
var domainErrorResponses = []domainErrorResponse{
	{
		sentinels: []error{domain.ErrInvalidCredentials},
		status:    http.StatusUnauthorized,
		code:      "INVALID_CREDENTIALS",
		message:   "That email or password is incorrect.",
	},
	{
		// Deliberately its own code and message, not folded into
		// HOUSEHOLD_LOCKED below: the two locks are counted in separate
		// ledgers on purpose (00012_admin.sql's admin_reauth_attempts
		// comment), and telling an operator their household is locked
		// when only the admin surface is would send them to reset a
		// password that works fine.
		sentinels: []error{domain.ErrAdminLocked},
		status:    http.StatusLocked,
		code:      "ADMIN_LOCKED",
		message:   "Too many failed attempts. Try again in a few minutes.",
	},
	{
		// 503, not 429: the caller did nothing wrong and no allowance of
		// theirs is spent -- the whole service is short of room, and the
		// same request will work in a moment.
		//
		// Not logged. One line per refused request would let the flood
		// that causes this fill the disk as well.
		sentinels: []error{usecase.ErrHasherBusy},
		status:    http.StatusServiceUnavailable,
		code:      "BUSY",
		message:   "Hearth is busy. Try again in a moment.",
	},
	{
		// 403, never 401: the frontend reads any 401 as "your session is
		// gone" and signs the browser out, so a typo would sign them out.
		sentinels: []error{usecase.ErrCurrentPasswordWrong},
		status:    http.StatusForbidden,
		code:      "CURRENT_PASSWORD_WRONG",
		message:   "That isn't your current password.",
	},
	{
		sentinels: []error{usecase.ErrPasswordChecksLocked},
		status:    http.StatusLocked,
		code:      "PASSWORD_CHECKS_LOCKED",
		message:   "Too many wrong passwords. Wait a few minutes and try again.",
	},
	{
		sentinels: []error{usecase.ErrPasswordChangedAccessKept},
		status:    http.StatusInternalServerError,
		code:      "ACCESS_NOT_REVOKED",
		message:   "Your password was changed, but nothing was signed out. Use Sign out everywhere.",
		logAs:     "password changed but revoking access failed",
	},
	{
		sentinels: []error{usecase.ErrNothingRevoked},
		status:    http.StatusInternalServerError,
		code:      "NOT_SIGNED_OUT",
		message:   "Nothing was signed out. Try again.",
		logAs:     "sign out everywhere failed",
	},
	{
		sentinels: []error{domain.ErrHouseholdLocked},
		status:    http.StatusLocked,
		code:      "HOUSEHOLD_LOCKED",
		message:   "This household is temporarily locked after too many failed sign-in attempts.",
	},
	{
		sentinels: []error{domain.ErrNotFound},
		status:    http.StatusNotFound,
		code:      "NOT_FOUND",
		message:   "That could not be found.",
	},
	{
		sentinels: []error{domain.ErrForbidden},
		status:    http.StatusForbidden,
		code:      "FORBIDDEN",
		message:   "You do not have permission to do that.",
	},
	{
		sentinels: []error{domain.ErrLastOwner},
		status:    http.StatusConflict,
		code:      "LAST_OWNER",
		message:   "A household must keep at least one owner.",
	},
	{
		sentinels: []error{domain.ErrLimitedCannotHoldMarriage, domain.ErrOwnerMustHoldAllCapabilities, domain.ErrUnknownCapability},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_CAPABILITIES",
		message:   "That capability set is not valid for this role.",
	},
	{
		sentinels: []error{domain.ErrUnknownRole},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_ROLE",
		message:   "That role is not recognised.",
	},
	{
		sentinels: []error{domain.ErrUnknownFlag},
		status:    http.StatusUnprocessableEntity,
		code:      "UNKNOWN_FLAG",
		message:   "That feature flag does not exist in this build.",
	},
	{
		// Arithmetic on stored figures did not fit in an int64. It is not a
		// bad request: every amount a caller sends is refused past
		// domain.MaxAmountMinor first (the AMOUNT_TOO_LARGE row below), so
		// one request cannot cause this. What still can: tens of thousands
		// of rows at that ceiling in one sum, or a row stored before the
		// ceiling existed. Handled like the default branch (logged, generic
		// 500); it has its own case only so the log names the cause.
		sentinels: []error{domain.ErrAmountOverflow},
		internal:  true,
	},
	{
		// One row for every amount field on every money route, the way
		// NEGATIVE_AMOUNT is: the message has to read correctly under any of
		// them, so it names no field and no currency.
		sentinels: []error{domain.ErrAmountTooLarge},
		status:    http.StatusUnprocessableEntity,
		code:      "AMOUNT_TOO_LARGE",
		message:   "That amount is larger than Hearth can record. Check it for extra digits.",
	},
	{
		// A Money zero value reached arithmetic: a bug here, never input.
		// Its own case only so the log line names the cause.
		sentinels: []error{domain.ErrMoneyWithoutCurrency},
		internal:  true,
	},
	{
		// A currency-code problem, never arithmetic: HouseholdService.Update
		// returns normalizeCurrency's error, which domain.ParseCurrency wraps
		// in this sentinel, so a typo in PATCH /household's primaryCurrency
		// or secondaryCurrency field reaches here. That is an ordinary bad
		// request, not a calculation gone wrong, and must not 500.
		sentinels: []error{domain.ErrInvalidMoney},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_CURRENCY",
		message:   "That currency code is not valid.",
	},
	{
		// Every money field a caller sends that cannot go below zero -- a
		// holding event's amount, a unit price, a primary-currency figure.
		// Don't wrap ErrInvalidMoney for a negative amount: that row tells
		// the caller their currency code was wrong. Quantity.Value and
		// Money.Prorate raise it too, but only on stored figures the
		// database's own CHECKs already keep non-negative.
		sentinels: []error{domain.ErrNegativeAmount},
		status:    http.StatusUnprocessableEntity,
		code:      "NEGATIVE_AMOUNT",
		message:   "An amount cannot be negative.",
	},
	{
		sentinels: []error{domain.ErrInviteExpired},
		status:    http.StatusGone,
		code:      "INVITE_EXPIRED",
		message:   "This invite has expired.",
	},
	{
		sentinels: []error{domain.ErrInviteRequiresEmail},
		status:    http.StatusUnprocessableEntity,
		code:      "INVITE_REQUIRES_EMAIL",
		message:   "An invite requires an email address.",
	},
	{
		sentinels: []error{domain.ErrEmailInvitesDisabled},
		status:    http.StatusConflict,
		code:      "EMAIL_INVITES_DISABLED",
		message:   "Email can't leave this install yet. Use a Telegram link.",
	},
	{
		sentinels: []error{domain.ErrTelegramInvitesUnavailable},
		status:    http.StatusConflict,
		code:      "TELEGRAM_INVITES_UNAVAILABLE",
		message:   "Inviting by Telegram is unavailable on this install.",
	},
	{
		sentinels: []error{domain.ErrInviteNotTelegram},
		status:    http.StatusConflict,
		code:      "INVITE_NOT_TELEGRAM",
		message:   "Only Telegram invites have a link.",
	},
	{
		sentinels: []error{domain.ErrUnknownInviteChannel},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_INVITE_CHANNEL",
		message:   "That invite channel is not valid.",
	},
	{
		sentinels: []error{usecase.ErrPasswordTooShort},
		status:    http.StatusUnprocessableEntity,
		code:      "PASSWORD_TOO_SHORT",
		message:   "Password must be at least 12 characters.",
	},
	{
		sentinels: []error{usecase.ErrPasswordTooLong},
		status:    http.StatusUnprocessableEntity,
		code:      "PASSWORD_TOO_LONG",
		message:   "Password must be at most 256 characters.",
	},
	{
		sentinels: []error{domain.ErrInviteAlreadyAccepted},
		status:    http.StatusConflict,
		code:      "INVITE_ALREADY_ACCEPTED",
		message:   "This invite has already been accepted.",
	},
	{
		sentinels: []error{domain.ErrInviteNotKnocked},
		status:    http.StatusConflict,
		code:      "INVITE_NOT_KNOCKED",
		message:   "No one is waiting on this link.",
	},
	{
		sentinels: []error{domain.ErrTokenExpired},
		status:    http.StatusGone,
		code:      "TOKEN_EXPIRED",
		message:   "This link has expired or has already been used.",
	},
	{
		sentinels: []error{domain.ErrRateLimited},
		status:    http.StatusTooManyRequests,
		code:      "RATE_LIMITED",
		message:   "Too many requests. Try again later.",
	},
	{
		sentinels: []error{usecase.ErrSpaceNameTaken},
		status:    http.StatusConflict,
		code:      "SPACE_NAME_TAKEN",
		message:   "A space with that name already exists.",
	},
	{
		sentinels: []error{usecase.ErrSpaceVisibilityNotSupported},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_VISIBILITY",
		message:   "That visibility is not supported yet.",
	},
	{
		sentinels: []error{usecase.ErrSpaceNameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "SPACE_NAME_REQUIRED",
		message:   "A space name is required.",
	},
	{
		sentinels: []error{usecase.ErrInvalidFXRateMode},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_FX_RATE_MODE",
		message:   "That FX rate mode is not valid.",
	},
	{
		sentinels: []error{domain.ErrInvalidTimezone},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_TIMEZONE",
		message:   "That time zone is not recognised.",
	},
	{
		// 502 rather than 500: the failure is upstream of this service, not
		// a bug in it -- though not always "go look at Mailpit, not here":
		// a stray path segment in MAILPIT_API_URL surfaces as this same
		// sentinel (mailpit_outbox.go's Recent, the 404-on-list case), and
		// the wrapped cause logged below is the only thing naming the .env
		// line to fix there. Deliberately distinct from the 503 an
		// unconfigured inspector answers: "set the variable" vs "the
		// container is down" want different fixes.
		sentinels: []error{usecase.ErrOutboxUnavailable},
		logAs:     "mail outbox unavailable",
		status:    http.StatusBadGateway,
		code:      "MAIL_UPSTREAM_UNAVAILABLE",
		message:   "Mailpit is not answering. The messages are not lost — the reader is.",
	},
	{
		// 503 rather than 502: unlike the mail inspector, the failure is
		// this install's own second connection, not another process
		// upstream, so the advice is "look at DATABASE_READONLY_URL and the
		// hearth_readonly role." Deliberately a different code from
		// DB_BROWSE_NOT_CONFIGURED: "no value set" and "the value is set but
		// the connection is broken" send the operator to different places.
		//
		// The response body is deliberately generic, so the log below is the
		// ONLY place the cause survives -- browseErr in browse_repo.go wraps
		// both the failing operation and the pg error into this sentinel
		// (`%w: %s: %v`) precisely so this line can distinguish a dead
		// connection from a statement timeout from a revoked privilege.
		sentinels: []error{usecase.ErrBrowseUnavailable},
		logAs:     "database browse unavailable",
		status:    http.StatusServiceUnavailable,
		code:      "DB_BROWSE_UNAVAILABLE",
		message:   "The database browse cannot reach its read-only connection.",
	},
	{
		// Defence in depth: the handler already refuses a negative offset
		// with the same code, and this covers any other caller of the
		// service.
		sentinels: []error{usecase.ErrInvalidOffset},
		status:    http.StatusBadRequest,
		code:      "INVALID_RANGE",
		message:   "offset must not be negative.",
	},
	{
		sentinels: []error{usecase.ErrInviteeAlreadyRegistered},
		status:    http.StatusConflict,
		code:      "EMAIL_ALREADY_REGISTERED",
		message:   "An account with that email address already exists.",
	},
	{
		// Deliberately not folded into ALREADY_EXISTS, whose copy ("That
		// already exists.") tells the holder of a spent sign-up link nothing
		// useful, and whose own comment scopes it to a write race.
		sentinels: []error{usecase.ErrSignupAlreadyUsed},
		status:    http.StatusConflict,
		code:      "SIGNUP_ALREADY_USED",
		message:   "This link has already been used. Try signing in instead.",
	},
	{
		sentinels: []error{usecase.ErrHouseholdNameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "HOUSEHOLD_NAME_REQUIRED",
		message:   "A household name is required.",
	},
	{
		sentinels: []error{usecase.ErrDisplayNameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "DISPLAY_NAME_REQUIRED",
		message:   "Your name is required.",
	},
	{
		sentinels: []error{domain.ErrAccountNicknameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "NICKNAME_REQUIRED",
		message:   "An account name is required.",
	},
	{
		sentinels: []error{domain.ErrUnknownAccountType},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_TYPE",
		message:   "That account type is not recognised.",
	},
	{
		sentinels: []error{domain.ErrLiabilityBalanceNegative},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_BALANCE",
		message:   "Enter what you owe as a positive amount — Hearth subtracts it for you.",
	},
	{
		sentinels: []error{domain.ErrOpeningBalanceInFuture},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_AS_OF",
		message:   "That date is in the future.",
	},
	{
		// One row for every recorded fact dated after the household's
		// today: a holding's purchase, sale, price or income row, a
		// transaction, a bill payment and a goal contribution. The same code
		// and sentence on every screen, so a form needs no case of its own.
		sentinels: []error{domain.ErrDateInFuture},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_DATE",
		message:   "That date is in the future.",
	},
	{
		sentinels: []error{domain.ErrCashflowYearOutOfRange},
		status:    http.StatusUnprocessableEntity,
		code:      "CASHFLOW_YEAR_OUT_OF_RANGE",
		message:   "Cashflow can be shown from the year of your first transaction up to this year.",
	},
	{
		sentinels: []error{domain.ErrCashflowMonthOutOfRange},
		status:    http.StatusUnprocessableEntity,
		code:      "CASHFLOW_MONTH_OUT_OF_RANGE",
		message:   "Only a finished month, from January 2000, can be confirmed.",
	},
	{
		sentinels: []error{domain.ErrBudgetMonthOutOfRange},
		status:    http.StatusUnprocessableEntity,
		code:      "BUDGET_MONTH_OUT_OF_RANGE",
		message:   "Budgets can be set from January 2000 up to two years ahead.",
	},
	{
		sentinels: []error{domain.ErrAccountOwnerNotInHousehold},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_OWNER",
		message:   "That person is not in this household.",
	},
	{
		sentinels: []error{domain.ErrAPITokenNameInvalid},
		status:    http.StatusUnprocessableEntity,
		code:      "TOKEN_NAME_INVALID",
		message:   "Give the token a name of up to 80 characters.",
	},
	{
		sentinels: []error{domain.ErrAPITokenLifetimeInvalid},
		status:    http.StatusUnprocessableEntity,
		code:      "TOKEN_LIFETIME_INVALID",
		message:   "expiresInDays must be between 1 and 365.",
	},
	{
		sentinels: []error{domain.ErrIdempotencyKeyInvalid},
		status:    http.StatusUnprocessableEntity,
		code:      "IDEMPOTENCY_KEY_INVALID",
		message:   "Idempotency-Key must be 1 to 128 printable ASCII characters with no spaces.",
	},
	{
		// Only reachable on the race the service comments on: the index
		// said the key exists, the lookup found nothing, so the row was
		// deleted in between. A 409 that says "retry" is honest; a 500 is
		// not.
		sentinels: []error{domain.ErrIdempotencyKeyInUse},
		status:    http.StatusConflict,
		code:      "IDEMPOTENCY_KEY_IN_USE",
		message:   "This Idempotency-Key was in use a moment ago and is now free. Retry the request.",
	},
	{
		sentinels: []error{domain.ErrIdempotencyKeyReused},
		status:    http.StatusConflict,
		code:      "IDEMPOTENCY_KEY_REUSED",
		message:   "This Idempotency-Key was already used for a different transaction. Use a new key.",
	},
	{
		sentinels: []error{domain.ErrTransactionDescriptionRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "DESCRIPTION_REQUIRED",
		message:   "Give this transaction a description.",
	},
	{
		sentinels: []error{domain.ErrUnknownTransactionKind},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_KIND",
		message:   "That is not a kind of transaction Hearth records.",
	},
	{
		sentinels: []error{domain.ErrTransactionAmountNotPositive},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_AMOUNT",
		message:   "Enter an amount greater than zero. Whether it adds or subtracts comes from the kind.",
	},
	// One message for every wrong-account shape, including an account in
	// another household: separate ones would tell a caller which ids are real
	// elsewhere.
	{
		sentinels: []error{domain.ErrTransactionAccountsInvalid},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_ACCOUNTS",
		message:   "Choose accounts that match this kind of transaction.",
	},
	{
		sentinels: []error{domain.ErrReceivedAmountRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "RECEIVED_AMOUNT_REQUIRED",
		message:   "These accounts are in different currencies. Enter what actually arrived.",
	},
	{
		sentinels: []error{domain.ErrReceivedAmountNotAllowed},
		status:    http.StatusUnprocessableEntity,
		code:      "RECEIVED_AMOUNT_NOT_ALLOWED",
		message:   "Only a transfer records an amount received.",
	},
	{
		sentinels: []error{domain.ErrCategoryKindMismatch},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_CATEGORY",
		message:   "That category does not belong to this kind of transaction.",
	},
	{
		sentinels: []error{domain.ErrUnknownCategoryKind},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_CATEGORY",
		message:   "That category does not belong to this kind of transaction.",
	},
	{
		sentinels: []error{domain.ErrCategoryNameTaken},
		status:    http.StatusConflict,
		code:      "CATEGORY_NAME_TAKEN",
		message:   "A category with that name already exists.",
	},
	{
		sentinels: []error{domain.ErrCategoryNameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "CATEGORY_NAME_REQUIRED",
		message:   "A category name is required.",
	},
	{
		sentinels: []error{domain.ErrBudgetLineDuplicate},
		status:    http.StatusUnprocessableEntity,
		code:      "DUPLICATE_BUDGET_LINE",
		message:   "Each category can only appear once in a budget.",
	},
	{
		sentinels: []error{domain.ErrBudgetCapNegative},
		status:    http.StatusUnprocessableEntity,
		code:      "NEGATIVE_BUDGET_CAP",
		message:   "A budget cap cannot be negative.",
	},
	{
		sentinels: []error{domain.ErrBudgetIncomeNegative},
		status:    http.StatusUnprocessableEntity,
		code:      "NEGATIVE_BUDGET_INCOME",
		message:   "Expected income cannot be negative.",
	},
	{
		sentinels: []error{domain.ErrBudgetChangeInvalid},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_BUDGET_CHANGE",
		message:   "That change could not be read. Reload the page and try again.",
	},
	{
		sentinels: []error{domain.ErrBudgetCategoryUnknown},
		status:    http.StatusUnprocessableEntity,
		code:      "UNKNOWN_BUDGET_CATEGORY",
		message:   "That category could not be found.",
	},
	{
		sentinels: []error{domain.ErrBudgetPresetNameTaken},
		status:    http.StatusConflict,
		code:      "BUDGET_PRESET_NAME_TAKEN",
		message:   "A saved budget with that name already exists.",
	},
	{
		sentinels: []error{domain.ErrBudgetPresetNameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "BUDGET_PRESET_NAME_REQUIRED",
		message:   "A saved budget needs a name.",
	},
	// --- holdings ---------------------------------------------------------
	{
		// The plain case: a collision against a LIVE holding in the same
		// account. holding_handlers.go intercepts this same sentinel before it
		// reaches here when the colliding row is archived, and builds a richer
		// 409 carrying that holding's id so the modal can offer Restore rather
		// than a dead end -- the writeGoalNameConflict precedent.
		sentinels: []error{domain.ErrHoldingNameTaken},
		status:    http.StatusConflict,
		code:      "HOLDING_NAME_TAKEN",
		message:   "This account already has a holding with that name.",
	},
	{
		sentinels: []error{domain.ErrHoldingNameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "HOLDING_NAME_REQUIRED",
		message:   "Give this holding a name.",
	},
	{
		sentinels: []error{domain.ErrHoldingAccountNotInvestment},
		status:    http.StatusUnprocessableEntity,
		code:      "ACCOUNT_NOT_INVESTMENT",
		message:   "Holdings live in an investment account. Choose one, or change this account's type first.",
	},
	{
		sentinels: []error{domain.ErrAccountHasHoldings},
		status:    http.StatusUnprocessableEntity,
		code:      "ACCOUNT_HAS_HOLDINGS",
		message:   "This account holds investments, so its type cannot change. Archive or move them first.",
	},
	{
		sentinels: []error{domain.ErrUnknownPeriodKind},
		status:    http.StatusBadRequest,
		code:      "INVALID_PERIOD_KIND",
		message:   "Ask for a quarter, a half or a year.",
	},
	{
		// 400 rather than 422: this is a query parameter the caller chose, not
		// a value the household typed into a form.
		sentinels: []error{domain.ErrPeriodCountOutOfRange},
		status:    http.StatusBadRequest,
		code:      "INVALID_PERIOD_COUNT",
		message:   "That is more history than this report draws. Ask for between 1 and 12 periods.",
	},
	{
		sentinels: []error{domain.ErrUnknownIncomeKind},
		status:    http.StatusUnprocessableEntity,
		code:      "UNKNOWN_INCOME_KIND",
		message:   "Record this as income or as a fee.",
	},
	{
		sentinels: []error{domain.ErrHoldingIncomeAmountNotPositive},
		status:    http.StatusUnprocessableEntity,
		code:      "INCOME_AMOUNT_NOT_POSITIVE",
		message:   "Enter how much was paid. A fee is entered as a positive amount and comes off the total.",
	},
	{
		sentinels: []error{domain.ErrPrimaryCurrencyHeldByHoldings},
		status:    http.StatusUnprocessableEntity,
		code:      "PRIMARY_CURRENCY_HELD_BY_HOLDINGS",
		message:   "Your currency cannot change while you hold investments: every holding records what it cost in the currency you kept books in at the time, and nothing here can restate that.",
	},
	{
		sentinels: []error{domain.ErrHoldingArchived},
		status:    http.StatusUnprocessableEntity,
		code:      "HOLDING_ARCHIVED",
		message:   "This holding is archived. Restore it before recording anything against it.",
	},
	{
		// Covers both directions: recording a sale bigger than the position,
		// and deleting a purchase a later sale was costed against.
		sentinels: []error{domain.ErrHoldingOversold},
		status:    http.StatusUnprocessableEntity,
		code:      "HOLDING_OVERSOLD",
		message:   "That would sell more than this holding has ever held.",
	},
	{
		// Three writes reach this, so the sentence names neither a field nor
		// an action: a price on a large holding, a purchase on a holding with
		// a high price, and deleting a sale (which makes the holding larger
		// at every later date). It names both figures because either may be
		// the mistyped one. Not AMOUNT_TOO_LARGE: every figure in the request
		// is inside that ceiling, and "check it for extra digits" would point
		// at a field that may be right.
		sentinels: []error{domain.ErrHoldingValueTooLarge},
		status:    http.StatusUnprocessableEntity,
		code:      "HOLDING_VALUE_TOO_LARGE",
		message:   "That would make this holding worth more than Hearth can record. Check the quantity and the price for extra digits.",
	},
	{
		sentinels: []error{domain.ErrHoldingEventQuantityNotPositive},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_QUANTITY",
		message:   "Enter a quantity greater than zero.",
	},
	{
		sentinels: []error{domain.ErrInvalidQuantity, domain.ErrQuantityNegative},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_QUANTITY",
		message:   "Enter a quantity as a number, up to nine decimal places.",
	},
	{
		sentinels: []error{domain.ErrUnknownInstrumentKind},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_INSTRUMENT",
		message:   "That is not a kind of investment Hearth records.",
	},
	{
		sentinels: []error{domain.ErrUnknownHoldingEventKind},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_EVENT_KIND",
		message:   "An entry is either a purchase or a sale.",
	},
	{
		sentinels: []error{domain.ErrHoldingPrimaryAmountRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "PRIMARY_AMOUNT_REQUIRED",
		message:   "This holding is in another currency, so Hearth needs the amount in your own as well.",
	},
	{
		sentinels: []error{domain.ErrHoldingPrimaryAmountNotAllowed},
		status:    http.StatusUnprocessableEntity,
		code:      "PRIMARY_AMOUNT_NOT_ALLOWED",
		message:   "This holding is already in your own currency, so it needs only one amount.",
	},
	{
		// The plain case: a name collision against a LIVE goal, no restore
		// hint to offer. goal_handlers.go's writeGoalNameConflict intercepts
		// this sentinel first when the colliding row is archived, and builds
		// a richer 409 (the archived goal's id in details, so the New/Edit
		// modal can offer Restore) -- using this row's own message and status
		// as its fallback if that lookup fails.
		sentinels: []error{domain.ErrGoalNameTaken},
		status:    http.StatusConflict,
		code:      "GOAL_NAME_TAKEN",
		message:   "A goal with that name already exists.",
	},
	{
		sentinels: []error{domain.ErrGoalNameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "GOAL_NAME_REQUIRED",
		message:   "A goal name is required.",
	},
	{
		sentinels: []error{domain.ErrGoalTargetNotPositive},
		status:    http.StatusUnprocessableEntity,
		code:      "GOAL_TARGET_NOT_POSITIVE",
		message:   "Enter a target greater than zero.",
	},
	{
		sentinels: []error{domain.ErrGoalPlannedMonthlyNegative},
		status:    http.StatusUnprocessableEntity,
		code:      "GOAL_PLANNED_MONTHLY_NEGATIVE",
		message:   "Planned monthly cannot be negative.",
	},
	{
		sentinels: []error{domain.ErrGoalCurrencyImmutable},
		status:    http.StatusUnprocessableEntity,
		code:      "GOAL_CURRENCY_IMMUTABLE",
		message:   "A goal's currency cannot be changed after it is created.",
	},
	{
		sentinels: []error{domain.ErrGoalArchived},
		status:    http.StatusUnprocessableEntity,
		code:      "GOAL_ARCHIVED",
		message:   "That goal is archived.",
	},
	{
		sentinels: []error{domain.ErrContributionAmountZero},
		status:    http.StatusUnprocessableEntity,
		code:      "CONTRIBUTION_AMOUNT_ZERO",
		message:   "Enter an amount other than zero.",
	},
	{
		sentinels: []error{domain.ErrRolloverMonthOpen},
		status:    http.StatusUnprocessableEntity,
		code:      "ROLLOVER_MONTH_OPEN",
		message:   "Only a closed month can be rolled over.",
	},
	{
		sentinels: []error{domain.ErrRolloverNothingUnspent},
		status:    http.StatusUnprocessableEntity,
		code:      "ROLLOVER_NOTHING_UNSPENT",
		message:   "That month has nothing unspent to roll over.",
	},
	{
		sentinels: []error{domain.ErrRolloverCurrencyMismatch},
		status:    http.StatusUnprocessableEntity,
		code:      "ROLLOVER_CURRENCY_MISMATCH",
		message:   "Only a goal in the household's primary currency can receive a rollover.",
	},
	{
		sentinels: []error{domain.ErrRolloverAlreadyDone},
		status:    http.StatusConflict,
		code:      "ROLLOVER_ALREADY_DONE",
		message:   "That month has already been rolled over.",
	},
	{
		sentinels: []error{domain.ErrUnknownCadence},
		status:    http.StatusUnprocessableEntity,
		code:      "INVALID_CADENCE",
		message:   "That cadence is not recognised.",
	},
	{
		sentinels: []error{domain.ErrBillNameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "BILL_NAME_REQUIRED",
		message:   "A bill name is required.",
	},
	{
		sentinels: []error{domain.ErrBillAmountNotPositive},
		status:    http.StatusUnprocessableEntity,
		code:      "BILL_AMOUNT_NOT_POSITIVE",
		message:   "Enter an amount greater than zero.",
	},
	{
		// The plain case: a name collision against a LIVE bill, no restore
		// hint to offer. bill_handlers.go's writeBillWriteError intercepts
		// this sentinel first when the colliding row is archived, and builds
		// a richer 409 (the archived bill's id in details, so the New/Edit
		// modal can offer Restore) using this row's own message and status
		// as its fallback if that lookup fails -- the ErrGoalNameTaken
		// precedent above, applied to bills.
		sentinels: []error{domain.ErrBillNameTaken},
		status:    http.StatusConflict,
		code:      "BILL_NAME_TAKEN",
		message:   "A bill with that name already exists.",
	},
	{
		// bill_handlers.go's handleUpdateBill intercepts this sentinel when
		// the request carries a payFromAccountId, building a 422 that names
		// both currencies (BillService.Update's own doc comment: that
		// message is deliberately the HTTP layer's job, not the service's).
		// This row is the fallback for whenever that lookup cannot complete.
		sentinels: []error{domain.ErrBillCurrencyImmutable},
		status:    http.StatusUnprocessableEntity,
		code:      "BILL_CURRENCY_IMMUTABLE",
		message:   "A bill's currency cannot be changed after it is created.",
	},
	// --- Retros -------------------------------------------------------------
	{
		sentinels: []error{domain.ErrRetroChanged},
		status:    http.StatusConflict,
		code:      "RETRO_CHANGED",
		message:   "Someone else saved this retro while you were editing it. Reload to see their changes.",
	},
	{
		// Deliberately its own code, not RETRO_EXISTS: the two conflicts
		// have different causes and want different copy. RETRO_EXISTS
		// (handleStartRetro's own case, ahead of MapDomainError) is two
		// concurrent Create calls racing for the SAME free month. This is
		// the calm case of no month being left to start -- the
		// Start-retro button shouldn't even reach it, since
		// RetrosView.StartMonth would already be nil -- so "someone already
		// started it" would be actively wrong here. The message does not
		// say "last month already has a retro": for a household created
		// this month, last month has none and is not offered either.
		sentinels: []error{domain.ErrRetroNothingToStart},
		status:    http.StatusConflict,
		code:      "RETRO_NOTHING_TO_START",
		message:   "There is no retro left to start right now.",
	},
	{
		sentinels: []error{domain.ErrInvalidMood},
		status:    http.StatusBadRequest,
		code:      "INVALID_MOOD",
		message:   "That is not a mood we can record.",
	},
	{
		sentinels: []error{domain.ErrRetroActionBodyRequired},
		status:    http.StatusBadRequest,
		code:      "RETRO_ACTION_BODY_REQUIRED",
		message:   "Give this action some text before saving it.",
	},
	// --- Vision ---------------------------------------------------------------
	{
		sentinels: []error{domain.ErrVisionChanged},
		status:    http.StatusConflict,
		code:      "VISION_CHANGED",
		message:   "This vision changed while you were editing it. Reload and try again.",
	},
	{
		sentinels: []error{domain.ErrVisionGoalUnknown},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_GOAL_UNKNOWN",
		message:   "That savings goal is not one of this household's.",
	},
	{
		sentinels: []error{domain.ErrVisionThemeRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_THEME_REQUIRED",
		message:   "Give this year a theme.",
	},
	{
		sentinels: []error{domain.ErrVisionMeasureAmbiguous},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_MEASURE_INVALID",
		message:   "A measure is either a number you keep, or a savings goal — not both.",
	},
	{
		// Deliberately its own code, not VISION_MEASURE_INVALID: that
		// message says the household picked BOTH a number and a goal, which
		// is wrong here -- switching a measure to "A savings goal" and
		// saving without choosing one means they picked NEITHER. Same
		// reasoning as RETRO_NOTHING_TO_START above: different causes want
		// different copy.
		sentinels: []error{domain.ErrVisionMeasureGoalRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_MEASURE_GOAL_REQUIRED",
		message:   "Pick a savings goal for that measure, or switch it back to a number you keep.",
	},
	{
		sentinels: []error{domain.ErrVisionThemeTooLong},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "A vision theme can be at most 120 characters.",
	},
	{
		sentinels: []error{domain.ErrVisionDescriptionTooLong},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "A vision description can be at most 2,000 characters.",
	},
	{
		// Shared by both a vision's own year and a milestone's (Vision.Validate
		// returns this sentinel for either), so the message names neither
		// specifically.
		sentinels: []error{domain.ErrVisionYearOutOfRange},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "Choose a year between 1900 and 2200.",
	},
	{
		sentinels: []error{domain.ErrVisionPillarNameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "Give this pillar a name.",
	},
	{
		sentinels: []error{domain.ErrVisionMeasureLabelRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "Give this measure a label.",
	},
	{
		sentinels: []error{domain.ErrVisionMeasureTargetNotPositive},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "A measure's target must be greater than zero.",
	},
	{
		sentinels: []error{domain.ErrVisionMeasureCurrentNegative},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "A measure's current value cannot be negative.",
	},
	{
		sentinels: []error{domain.ErrVisionMilestoneTitleRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "Give this milestone a title.",
	},
	{
		sentinels: []error{domain.ErrVisionTooManyPillars},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "A vision can have at most 12 pillars.",
	},
	{
		sentinels: []error{domain.ErrVisionTooManyMeasures},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "A pillar can have at most 8 measures.",
	},
	{
		sentinels: []error{domain.ErrVisionTooManyMilestones},
		status:    http.StatusUnprocessableEntity,
		code:      "VISION_INVALID",
		message:   "A vision can have at most 24 milestones.",
	},
	// --- Agreements ---------------------------------------------------------
	// domain.ErrUnknownAgreementProposalKind and
	// domain.ErrUnknownAgreementProposalStatus are deliberately absent here:
	// handleProposeAgreementChange's own ParseAgreementProposalKind call
	// already answers a bad kind in the request body with 422
	// AGREEMENT_KIND_INVALID, the same pattern parseVisionYear uses for a
	// bad year. Either sentinel reaching this function means an impossible
	// database row -- one no migration allows and no writer here wrote --
	// so the logged 500 below is correct, not a 4xx.
	{
		sentinels: []error{domain.ErrAgreementsNeedTwoOwners},
		status:    http.StatusConflict,
		code:      "AGREEMENTS_NEED_TWO_OWNERS",
		message:   "Agreements need at least two owners.",
	},
	{
		sentinels: []error{domain.ErrAgreementChanged},
		status:    http.StatusConflict,
		code:      "AGREEMENT_CHANGED",
		message:   "The agreement this was written against has changed, so nothing was signed.",
	},
	{
		sentinels: []error{domain.ErrAgreementNotOpen},
		status:    http.StatusConflict,
		code:      "AGREEMENT_PROPOSAL_RESOLVED",
		message:   "This change was already settled. Reload to see it.",
	},
	{
		sentinels: []error{domain.ErrAgreementSectionNameTaken},
		status:    http.StatusConflict,
		code:      "AGREEMENT_SECTION_NAME_TAKEN",
		message:   "You already have a section with that name.",
	},
	{
		sentinels: []error{domain.ErrAgreementSectionNameRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "AGREEMENT_SECTION_NAME_REQUIRED",
		message:   "Give this section a name.",
	},
	{
		sentinels: []error{domain.ErrAgreementSectionNameTooLong},
		status:    http.StatusUnprocessableEntity,
		code:      "AGREEMENT_SECTION_NAME_TOO_LONG",
		message:   "That section name is too long.",
	},
	{
		sentinels: []error{domain.ErrAgreementProposalShapeInvalid},
		status:    http.StatusUnprocessableEntity,
		code:      "AGREEMENT_PROPOSAL_SHAPE_INVALID",
		message:   "That is not a change we can propose.",
	},
	{
		sentinels: []error{domain.ErrAgreementEditUnchanged},
		status:    http.StatusUnprocessableEntity,
		code:      "AGREEMENT_EDIT_UNCHANGED",
		message:   "This wording is the same as the agreement it changes.",
	},
	{
		sentinels: []error{domain.ErrAgreementBodyRequired},
		status:    http.StatusUnprocessableEntity,
		code:      "AGREEMENT_BODY_REQUIRED",
		message:   "Write the agreement before proposing it.",
	},
	{
		sentinels: []error{domain.ErrAgreementBodyTooLong},
		status:    http.StatusUnprocessableEntity,
		code:      "AGREEMENT_BODY_TOO_LONG",
		message:   "That agreement is too long.",
	},
	// The two note caps get two codes, not one shared "note too long": they
	// are different fields on different screens -- the proposal's note is in
	// the Propose modal, the park note in the card's Discuss expander -- and
	// a 422 that can't say which field is one the screen can't place.
	{
		sentinels: []error{domain.ErrAgreementNoteTooLong},
		status:    http.StatusUnprocessableEntity,
		code:      "AGREEMENT_NOTE_TOO_LONG",
		message:   "That note is too long.",
	},
	{
		sentinels: []error{domain.ErrAgreementParkNoteTooLong},
		status:    http.StatusUnprocessableEntity,
		code:      "AGREEMENT_PARK_NOTE_TOO_LONG",
		message:   "That note is too long.",
	},
	// domain.ErrUnknownContributionSource has no case here, deliberately: it
	// means a goal_contributions row holds a source value this code never
	// wrote (ContributionSource's doc comment) -- a real internal failure, a
	// database column disagreeing with every writer this codebase has, not
	// a client mistake. It falls through to the generic, logged 500 below
	// like ErrAmountOverflow does, rather than a 4xx that would tell a
	// caller their request was wrong when it was not.
	{
		sentinels: []error{domain.ErrTelegramChatTaken},
		status:    http.StatusConflict,
		code:      "TELEGRAM_CHAT_TAKEN",
		message:   telegramChatTakenMessage,
	},
	{
		sentinels: []error{domain.ErrTelegramAlreadyLinked},
		status:    http.StatusConflict,
		code:      "TELEGRAM_ALREADY_LINKED",
		message:   telegramAlreadyLinkedMessage,
	},
	{
		sentinels: []error{domain.ErrTelegramLinkNotPending},
		status:    http.StatusConflict,
		code:      "TELEGRAM_LINK_NOT_PENDING",
		message:   "No Telegram chat has opened this link, or it expired. Start again.",
	},
	{
		sentinels: []error{domain.ErrTelegramUnlinkWouldLockOut},
		status:    http.StatusConflict,
		code:      "TELEGRAM_UNLINK_LOCKOUT",
		message:   "Add an email address to this account before disconnecting Telegram.",
	},
	{
		sentinels: []error{domain.ErrTelegramMintsRateLimited},
		status:    http.StatusTooManyRequests,
		code:      "TELEGRAM_LINK_RATE_LIMITED",
		message:   "Too many attempts. Try again in an hour.",
	},
	{
		// Admit's (Let in) re-check, run inside InviteRepo.Admit's own
		// transaction: the chat the owner is looking at joined a different
		// household between the knock and this click.
		sentinels: []error{domain.ErrChatAlreadyBound},
		status:    http.StatusConflict,
		code:      "CHAT_ALREADY_BOUND",
		message:   "That Telegram account joined another household. Get a new link.",
	},
	// domain.ErrEmailTaken has no row here, deliberately: the users_email_key
	// translation joins it into every duplicate address, so a row ahead of
	// ErrAlreadyExists would change what sign-up and invite-accept answer.
	// handleEmailClaimVerify, the one place the address may be named, maps
	// it itself.
	{
		sentinels: []error{domain.ErrEmailAlreadySet},
		status:    http.StatusConflict,
		code:      "EMAIL_ALREADY_SET",
		message:   "This account already has an email address.",
	},
	{
		sentinels: []error{domain.ErrEmailNotPlausible},
		status:    http.StatusUnprocessableEntity,
		code:      "EMAIL_NOT_VALID",
		message:   "Enter a valid email address.",
	},
	{
		sentinels: []error{domain.ErrNoTelegramChat},
		status:    http.StatusConflict,
		code:      "NO_TELEGRAM_CHAT",
		message:   "Connect Telegram first: it approves this change.",
	},
	{
		sentinels: []error{domain.ErrEmailClaimsRateLimited},
		status:    http.StatusTooManyRequests,
		code:      "EMAIL_CLAIM_RATE_LIMITED",
		message:   "Too many attempts. Try again in an hour.",
	},
	{
		sentinels: []error{domain.ErrTelegramUnreachable},
		status:    http.StatusServiceUnavailable,
		code:      "TELEGRAM_UNREACHABLE",
		message:   "We couldn't reach your Telegram chat. Try again in a minute.",
	},
	{
		// Every service meaning a genuine, nameable conflict already
		// translates domain.ErrAlreadyExists into its own sentinel before
		// this function sees it (HouseholdService.CreateSpace ->
		// ErrSpaceNameTaken, InviteService.Create ->
		// ErrInviteeAlreadyRegistered above), matched first since errors.Is
		// walks in table order. This row backstops the race those
		// translations can't close alone: two callers hitting the same
		// unique constraint at once, only one with a pre-check to lose --
		// e.g. InviteRepository.Accept, where two concurrent invites to the
		// same new address both pass Create's email-not-registered check
		// and only one CreateUser call can win the users.email unique
		// index. That is a real, rare conflict a retry can't paper over,
		// not a bug, so 409 -- not the generic 500 -- is right whenever
		// nothing more specific caught it.
		sentinels: []error{domain.ErrAlreadyExists},
		status:    http.StatusConflict,
		code:      "ALREADY_EXISTS",
		message:   "That already exists.",
	},
}

// logAndWriteInternal logs the real error -- which is never returned to the
// caller -- and answers 500 INTERNAL with the request ID, so a user can quote
// it when reporting the problem.
//
// A request whose own deadline passed answers 503 TIMEOUT and logs at warn;
// one whose caller left logs at info. Both are decided by the request's
// context, not the error: an unrelated timeout inside a live request is
// still a defect and keeps the 500.
func logAndWriteInternal(w http.ResponseWriter, r *http.Request, err error) {
	reqID := middleware.GetReqID(r.Context())
	switch r.Context().Err() {
	case context.DeadlineExceeded:
		slog.Warn("request ran out of time", "error", err, "request_id", reqID)
		WriteError(w, http.StatusServiceUnavailable, "TIMEOUT", requestTimeoutMessage, nil)
		return
	case context.Canceled:
		// Nobody reads this answer; it is written so the handler's path ends
		// the same way every time.
		slog.Info("caller left before the answer", "error", err, "request_id", reqID)
		WriteError(w, http.StatusServiceUnavailable, "TIMEOUT", requestTimeoutMessage, nil)
		return
	}
	slog.Error("unhandled error", "error", err, "request_id", reqID)
	WriteError(w, http.StatusInternalServerError, "INTERNAL",
		"Something went wrong. Please try again, or quote this reference if it keeps happening.",
		map[string]any{"requestId": reqID})
}

const requestTimeoutMessage = "Hearth took too long to answer. Try again in a moment."

// sessionRevocationWarning is the message a membership mutation's own
// success body carries when usecase.ErrSessionRevocationFailed comes back:
// the mutation already committed, so this never goes through
// MapDomainError's error envelope. member_handlers.go checks for this
// sentinel with errors.Is before calling MapDomainError, and builds a 200
// with the mutation's normal body plus this warning instead -- MapDomainError,
// given only the error, has no way to know what that body should contain.
const sessionRevocationWarning = "The change was saved, but we couldn't sign the member out of their other sessions. " +
	"They may still be able to use an old session until it expires."

// limitThings names each capped kind in the words a member sees. A kind
// missing here gets the generic sentence rather than an empty name.
var limitThings = map[domain.LimitKind]string{
	domain.LimitTransactions:       "transactions",
	domain.LimitAccounts:           "accounts",
	domain.LimitCategories:         "categories",
	domain.LimitGoals:              "goals",
	domain.LimitBills:              "bills",
	domain.LimitHoldings:           "holdings",
	domain.LimitSpaces:             "spaces",
	domain.LimitAgreementSections:  "agreement sections",
	domain.LimitGoalContributions:  "goal contributions",
	domain.LimitBillPayments:       "bill payments",
	domain.LimitHoldingEvents:      "holding buys and sells",
	domain.LimitHoldingValuations:  "holding valuations",
	domain.LimitHoldingIncome:      "holding income records",
	domain.LimitRetroActions:       "retro actions",
	domain.LimitAgreementProposals: "agreement proposals",
	domain.LimitMembers:            "members",
	domain.LimitPendingInvites:     "pending invites",
	domain.LimitActiveAPITokens:    "active API tokens",
	domain.LimitBudgetPresets:      "saved budgets",
}

// archivedCounts is the kinds that are archived rather than deleted. Their
// message says archived ones count, or the refusal looks wrong to a
// household that sees fewer on screen.
var archivedCounts = map[domain.LimitKind]bool{
	domain.LimitAccounts: true, domain.LimitCategories: true, domain.LimitGoals: true,
	domain.LimitBills: true, domain.LimitHoldings: true,
}

func limitReachedMessage(e *domain.LimitReachedError) string {
	if e.Kind == domain.LimitTransactionsInMonth {
		return fmt.Sprintf("%s already has %s transactions, the most Hearth keeps for one month.",
			e.Month.Format("January 2006"), thousands(e.Limit))
	}
	thing, ok := limitThings[e.Kind]
	if !ok {
		return "This household has reached one of Hearth's limits."
	}
	msg := fmt.Sprintf("This household has reached Hearth's limit of %s %s.", thousands(e.Limit), thing)
	if archivedCounts[e.Kind] {
		msg += " Archived " + thing + " count towards it."
	}
	return msg
}

var textFieldNames = map[domain.TextField]string{
	domain.TextName:        "A name",
	domain.TextDescription: "A description",
	domain.TextNote:        "A note",
	domain.TextUnit:        "A unit",
}

func textTooLongMessage(e *domain.TextTooLongError) string {
	what, ok := textFieldNames[e.Field]
	if !ok {
		what = "That text"
	}
	return fmt.Sprintf("%s can be at most %d characters.", what, e.Max)
}

// thousands writes n with comma separators: 3000 -> "3,000".
func thousands(n int) string {
	s := strconv.Itoa(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}
