// This file holds the identity slice's ports: users, sessions, magic links,
// personal API tokens and the sign-in lockout ledger. ports.go lists every
// ports file.

package usecase

import (
	"context"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
)

// StoredUser carries the password hash, which never leaves the usecase layer.
//
// PasswordHash and the embedded domain.User.Email follow one convention:
// their columns (password_hash, email) are nullable, but sqlc's *string is
// deliberately not used here — SQL NULL maps to "", and "" maps to SQL
// NULL, in both directions. A repository must never turn a NULL into any
// other sentinel. AuthService.SignIn already treats PasswordHash == "" as
// "cannot sign in" for a credential-less member (e.g. an invited member
// with no password yet); users.email is also citext UNIQUE, so storing ""
// rather than NULL for two such members would collide where two NULLs
// would not.
type StoredUser struct {
	domain.User
	PasswordHash string
}

type UserRepository interface {
	ByEmail(ctx context.Context, email string) (StoredUser, error)
	ByID(ctx context.Context, id string) (StoredUser, error)
	// Create writes email and passwordHash following StoredUser's "" <-> NULL
	// convention: passing "" for either stores SQL NULL, not an empty string
	// in the column. Children (members with no login of their own) are
	// created this way, with email == "" and passwordHash == "".
	Create(ctx context.Context, email, passwordHash, displayName string) (domain.User, error)
	SetPasswordHash(ctx context.Context, userID, hash string) error
	// CreateWithMembership creates the user and their membership in one
	// transaction. Either both happen or neither does: a partial failure leaves an
	// orphaned user with no membership, and because a child's email is NULL there
	// is no unique constraint to make the retry fail loudly — it silently creates
	// another orphan each time.
	CreateWithMembership(ctx context.Context, email, passwordHash, displayName string,
		m domain.Membership) (domain.User, domain.Membership, error)
	// FindOrphanedChild returns the credential-less user (no email, no
	// password) with this exact display name that currently holds no
	// membership anywhere, or domain.ErrNotFound if there is none. This is
	// the state removing a membership leaves behind without deleting the
	// user row: a credential-less member has no email for a unique
	// constraint to protect, so nothing else stops a second create under the
	// same name from silently duplicating one.
	FindOrphanedChild(ctx context.Context, displayName string) (domain.User, error)
}

type SessionRecord struct {
	UserID      string
	HouseholdID string
	ExpiresAt   time.Time
	// AdminGrantExpiresAt is nil for every ordinary session. It is non-nil
	// only between a successful POST /admin/session and that grant's expiry.
	AdminGrantExpiresAt *time.Time
	// LastSeenAt is nil until the first Touch after migration 00013.
	// Readers treat nil as "use CreatedAt" -- see the migration's comment.
	LastSeenAt *time.Time
	// PasswordResetUntil is nil unless this session began with a one-time
	// sign-in link delivered by email; until then a new password may be
	// set without the current one.
	PasswordResetUntil *time.Time
}

type SessionRepository interface {
	Create(ctx context.Context, tokenHash []byte, userID, householdID string, expiresAt time.Time) error
	ByTokenHash(ctx context.Context, tokenHash []byte) (SessionRecord, error)
	Extend(ctx context.Context, tokenHash []byte, expiresAt time.Time) error
	RevokeByToken(ctx context.Context, tokenHash []byte) error
	RevokeAllForUser(ctx context.Context, userID string) error
	// GrantAdmin stamps this session's admin re-auth grant. A nil expiry
	// clears it. It writes one column: session extension and this must not
	// overwrite each other.
	GrantAdmin(ctx context.Context, tokenHash []byte, expiresAt *time.Time) error
	// GrantPasswordReset stamps the window in which this session may set a
	// new password without the current one. A nil value clears it. It
	// writes one column, password_reset_until: each session column has one
	// writer so none can overwrite another's.
	GrantPasswordReset(ctx context.Context, tokenHash []byte, until *time.Time) error
	// Touch records that the session was used at `at`. It writes one
	// column, last_seen_at, and must not be folded into Extend, GrantAdmin
	// or GrantPasswordReset: each of the four owns its column so none can
	// overwrite another's. Callers throttle it (middleware_session.go); the
	// repository does not.
	Touch(ctx context.Context, tokenHash []byte, at time.Time) error
	// Prune deletes sessions revoked or expired before `before`, except each
	// person's most recently used session in a household, which the admin
	// directory's "last active" reads. None of them can sign anyone in again.
	Prune(ctx context.Context, before time.Time) (int64, error)
}

// LinkDelivery records how a one-time sign-in link reached its holder.
// AuthService.ConsumeMagicLink opens the password-reset window only for
// LinkByEmail, and treats any other value -- including one this package
// never wrote -- as opening nothing.
type LinkDelivery string

const (
	// LinkByEmail is a link mailed to the account's address. Holding it
	// proves the mailbox, which a stolen browser session cannot change.
	LinkByEmail LinkDelivery = "email"
	// LinkByTelegram is a link the bot sent to a connected chat. It signs
	// in but opens no window: connecting a chat needs only a signed-in
	// browser, so a stolen session could connect the thief's own chat.
	LinkByTelegram LinkDelivery = "telegram"
)

type MagicLinkRepository interface {
	// Create stores one link. deliveredBy is required so that every way of
	// minting a link has to say how it is sent.
	Create(ctx context.Context, userID string, tokenHash []byte, expiresAt time.Time, deliveredBy LinkDelivery) error
	// Consume spends a live link and returns its owner and how it was
	// delivered, exactly as stored. A link created before the channel was
	// recorded returns an empty LinkDelivery, which opens no window.
	Consume(ctx context.Context, tokenHash []byte) (userID string, deliveredBy LinkDelivery, err error)
	CountSince(ctx context.Context, email string, since time.Time) (int, error)
	// Prune deletes links that expired before `before`, used or not. A link
	// lives fifteen minutes and CountSince looks back one hour, so a link
	// that lapsed before any sane cutoff is no longer anyone's way in and no
	// longer counts towards any limit.
	Prune(ctx context.Context, before time.Time) (int64, error)
}

// APITokenRepository stores a member's long-lived credentials. Only the
// hash of a token is ever persisted; the raw value is shown once and never
// written anywhere.
type APITokenRepository interface {
	// Create stores one token and returns the row. tokenHash is
	// TokenGenerator.HashToken of the raw secret; prefix is the raw
	// secret's opening characters, for listing.
	Create(ctx context.Context, tokenHash []byte, prefix string, t domain.APIToken) (domain.APIToken, error)
	// ByTokenHash resolves a live token: revoked or expired is
	// domain.ErrNotFound, indistinguishable from unknown. The middleware
	// depends on that -- it never checks expiry itself.
	ByTokenHash(ctx context.Context, tokenHash []byte) (domain.APIToken, error)
	// ListForUser returns one person's own tokens, newest first, with
	// revoked ones excluded but expired ones kept in -- unlike
	// HouseholdTokenLister.ListForHousehold (access_list.go), which answers
	// "what can get in right now" and drops expired rows, this answers
	// "what has this member ever minted".
	ListForUser(ctx context.Context, userID string) ([]domain.APIToken, error)
	// Revoke stamps one token, scoped to its owner: another user's id, an
	// unknown id and an already-revoked token are all domain.ErrNotFound.
	Revoke(ctx context.Context, userID, tokenID string) error
	// RevokeAllForUser ends every token one person holds. MemberService.Update
	// calls it on a role change, beside SessionRepository.RevokeAllForUser;
	// cutting a person off entirely is AccessRevoker.
	RevokeAllForUser(ctx context.Context, userID string) error
	// Touch records the last use. Callers throttle it; the repository
	// does not.
	Touch(ctx context.Context, tokenID string, at time.Time) error
	// Prune deletes tokens revoked or expired before `before`. Neither can
	// be used again, and pruning them is what stops rotating tokens from
	// piling up rows.
	Prune(ctx context.Context, before time.Time) (int64, error)
}

// AccessRevoker cuts off every way a person can act as themselves, at once:
// every session (an admin grant lives on its session row and goes with it),
// every API token, every unused magic link (marked used), every Telegram
// link request still open (expired), every open email claim (closed, so its
// emailed link is dead), and the Telegram chat binding unless chat is
// KeepChat.
//
// All of it happens in one transaction: on error nothing was revoked, so the
// caller can truthfully say nothing changed. It is idempotent. A new kind of
// credential is added here; access_revoke_repo_test.go's sweep fails until
// it is.
//
// The password is not touched. A caller that changes it does so first, so a
// session minted with the old password before the change is caught here.
type AccessRevoker interface {
	RevokeAccess(ctx context.Context, userID string, chat ChatRule) error
}

// ChatRule says what RevokeAccess does with the person's Telegram chat. The
// zero value is refused, so a caller that forgot to choose fails loudly
// instead of silently picking either behaviour.
type ChatRule int

const (
	_ ChatRule = iota
	// RevokeChat removes the binding. A bound chat can ask the bot for a
	// sign-in link (TelegramAuthService), so a binding left behind is a way
	// back in.
	RevokeChat
	// KeepChat leaves the binding. For an account with no email address the
	// chat is its only way to sign in; TelegramLinkService.Unlink refuses to
	// remove it for the same reason.
	KeepChat
)

// FailureReservation is a failed attempt written before its password is
// checked, together with the failures that were already on record.
//
// The attempt is written first because the count decides who gets a real
// check. Counting before writing lets every request in a burst read "no
// failures yet" and all be checked. Writing first, in a fixed order, gives
// every attempt a place in line: each one sees exactly the attempts ahead
// of it, so only the first few find room.
type FailureReservation struct {
	// ID names the attempt, for Withdraw.
	ID string
	// Earlier holds the failures on record since the cutoff that were
	// reserved or recorded before this attempt.
	Earlier []time.Time
}

// MaxEarlierFailures caps every list of earlier failures a repository
// returns -- ReserveFailure's and FailuresSince's, in both attempt ledgers --
// to the newest ones. domain.LockoutPolicy needs a count up to its limit and
// the latest time, so a household with thousands of failures on record costs
// the same read as one with three. A policy whose limit is above this would
// never see itself reached; TestTheLockoutPolicyFitsTheEarlierFailuresCap
// holds the default to it.
const MaxEarlierFailures = 10

type LoginAttemptRepository interface {
	Record(ctx context.Context, householdID, userID *string, email string, succeeded bool, at time.Time) error
	// ReserveFailure writes a failed attempt at `at`, then answers with the
	// failures already on record after `since`.
	//
	// The earlier failures are the household's when householdID is set. A nil
	// householdID is an address with no household behind it; its earlier
	// failures are every one recorded for that address, so a stranger sees
	// the same countdown a member does and cannot tell the two apart.
	//
	// An implementation must put the attempts on one household (or one
	// address) in a single order: each reservation sees every one made
	// before it and none made after. Writing and then reading with nothing
	// holding that order is not enough. Attempts that overlap would then
	// count against each other in both directions, and two members signing
	// in correctly a moment apart could each be refused because of the
	// other.
	ReserveFailure(ctx context.Context, householdID, userID *string, email string, at, since time.Time) (FailureReservation, error)
	// Withdraw removes a reserved failure whose password check never ran.
	// It is for that case only: a check that ran and failed keeps its row.
	// An id that matches nothing is not an error.
	Withdraw(ctx context.Context, attemptID string) error
	FailuresSince(ctx context.Context, householdID string, since time.Time) ([]time.Time, error)
	ClearFailures(ctx context.Context, householdID string) error
	// Prune deletes attempts older than before, including the
	// NULL-household_id rows an unknown-address attempt records, which
	// ClearFailures cannot reach (it is scoped WHERE household_id = $1,
	// which never matches NULL). The caller must pass a cutoff well outside
	// domain.LockoutPolicy.Window -- deleting a row still inside that window
	// would clear a live lockout, a security regression dressed as a cleanup.
	Prune(ctx context.Context, before time.Time) (int64, error)
}
