package usecase_test

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// readLog records the ordered sequence of repository reads a service made.
// SignupService.Request must make the same reads, in the same order, on
// every branch -- a skipped read is the defect RequestMagicLink's "Don't
// skip ByEmail" comment warns against.
//
// Wired into the synchronous read methods only (userDouble.ByEmail,
// signupDouble.CountSince, signupDouble.CountForEmailSince), never
// mailerDouble, which runs async. No mutex on purpose: a racing write from
// that goroutine is exactly the bug -race exists to catch.
type readLog struct{ calls []string }

func (l *readLog) record(name string) { l.calls = append(l.calls, name) }
func (l *readLog) seq() []string      { return l.calls }

// --- Clock, hasher, token generator -----------------------------------

type fixedClock struct{ now time.Time }

func (c *fixedClock) Now() time.Time          { return c.now }
func (c *fixedClock) Advance(d time.Duration) { c.now = c.now.Add(d) }

// fakeHasher logs every Verify call by its encoded argument, so a test can
// tell a real verification against a member's own hash apart from
// AuthService's timing-parity decoy verification against an unrelated
// hash. verifyCallCount answers "was the hasher touched at all";
// verifyCallsWithEncoded answers "was it touched with THIS value" -- what
// TestUsersWithoutAPasswordCannotSignIn needs: an empty stored hash must
// never reach Verify, decoy or not.
type fakeHasher struct {
	verifyLog []string /* encoded arguments */
}

func (h *fakeHasher) Hash(_ context.Context, plain string) (string, error) {
	return "hashed:" + plain, nil
}
func (h *fakeHasher) Verify(_ context.Context, plain, encoded string) (bool, error) {
	h.verifyLog = append(h.verifyLog, encoded)
	return encoded == "hashed:"+plain, nil
}

func (h *fakeHasher) Full() bool { return false }

func (h *fakeHasher) verifyCallCount() int { return len(h.verifyLog) }

// verifyCallsWithEncoded counts Verify calls made against a specific encoded
// hash — e.g. a member's real (possibly empty) PasswordHash — independent of
// however many additional decoy calls, against a different encoded hash,
// also happened.
func (h *fakeHasher) verifyCallsWithEncoded(encoded string) int {
	n := 0
	for _, e := range h.verifyLog {
		if e == encoded {
			n++
		}
	}
	return n
}

type seqTokens struct {
	n int

	// failNextErr arms a one-shot failure for the next NewToken call, so a
	// test can exercise "token generation failed" without changing
	// HashToken, which callers still use to look up the failed request's
	// address hash.
	failNextErr error
}

func (t *seqTokens) NewToken() (string, []byte, error) {
	if t.failNextErr != nil {
		err := t.failNextErr
		t.failNextErr = nil
		return "", nil, err
	}
	t.n++
	raw := fmt.Sprintf("token-%d", t.n)
	return raw, t.HashToken(raw), nil
}
func (t *seqTokens) HashToken(raw string) []byte { return []byte("hash:" + raw) }

// failNext arms failNextErr: the next NewToken call returns err instead of a
// token, and every call after that succeeds normally again.
func (t *seqTokens) failNext(err error) { t.failNextErr = err }

// --- UserRepository ------------------------------------------------------

type userDouble struct {
	byID    map[string]usecase.StoredUser
	byEmail map[string]string // lower-cased email -> id; see emailKey
	n       int

	// byEmailCalls counts ByEmail invocations. RequestMagicLink must call it
	// exactly once per request regardless of outcome (see
	// magicLinkDouble.countSinceCalls). Safe unguarded: only mailerDouble's
	// state is touched from a background goroutine.
	byEmailCalls int

	// log, when set, additionally records "Users.ByEmail" into a shared
	// readLog for SignupService.Request's ordered-read test (see readLog).
	// nil by default, so other fixtures building a userDouble are unaffected.
	log *readLog

	// members is set once after construction (userDouble and membershipDouble
	// need a reference to each other), for CreateWithMembership's
	// transaction (see that method).
	members *membershipDouble

	// failNextMembershipCreate arms a one-shot failure for the next
	// CreateWithMembership call's membership half, mirroring the real
	// owners_hold_all_capabilities constraint rejecting a row
	// mid-transaction.
	failNextMembershipCreate error
}

func newUserDouble() *userDouble {
	return &userDouble{byID: map[string]usecase.StoredUser{}, byEmail: map[string]string{}}
}

// emailKey folds case the way users.email's citext column does, so
// "Me@Example.com" finds the account registered as "me@example.com".
func emailKey(email string) string { return strings.ToLower(email) }

func (d *userDouble) put(u usecase.StoredUser) {
	d.byID[u.ID] = u
	if u.Email != "" {
		d.byEmail[emailKey(u.Email)] = u.ID
	}
}

func (d *userDouble) ByEmail(_ context.Context, email string) (usecase.StoredUser, error) {
	d.byEmailCalls++
	if d.log != nil {
		d.log.record("Users.ByEmail")
	}
	id, ok := d.byEmail[emailKey(email)]
	if !ok {
		return usecase.StoredUser{}, domain.ErrNotFound
	}
	return d.byID[id], nil
}

func (d *userDouble) ByID(_ context.Context, id string) (usecase.StoredUser, error) {
	u, ok := d.byID[id]
	if !ok {
		return usecase.StoredUser{}, domain.ErrNotFound
	}
	return u, nil
}

func (d *userDouble) Create(_ context.Context, email, passwordHash, displayName string) (domain.User, error) {
	d.n++
	u := usecase.StoredUser{
		User:         domain.User{ID: fmt.Sprintf("user-%d", d.n), Email: email, DisplayName: displayName},
		PasswordHash: passwordHash,
	}
	d.put(u)
	return u.User, nil
}

// count reports how many users exist, for tests confirming an invite
// acceptance created exactly one — not zero, and not two from a botched
// retry.
func (d *userDouble) count() int { return len(d.byID) }

// mustCreate creates a user with its password hash already set (most
// fixtures build one with none, then set it separately), and fails the
// test immediately on error.
func (d *userDouble) mustCreate(t *testing.T, email, passwordHash, displayName string) domain.User {
	t.Helper()
	u, err := d.Create(context.Background(), email, passwordHash, displayName)
	if err != nil {
		t.Fatalf("mustCreate(%q): %v", email, err)
	}
	return u
}

// addTelegramOnly writes a user with the given id and no email -- the
// credential-less shape a Telegram sign-up leaves behind
// (SignupRepository.Provision). It puts TelegramLinkService.Unlink in front
// of the account domain.ErrTelegramUnlinkWouldLockOut protects.
func (d *userDouble) addTelegramOnly(id string) {
	d.byID[id] = usecase.StoredUser{User: domain.User{ID: id}}
}

// setMembers completes the two doubles' mutual reference: newMembershipDouble
// already takes a *userDouble, and CreateWithMembership needs the reverse
// direction to create the membership half of its transaction.
func (d *userDouble) setMembers(m *membershipDouble) { d.members = m }

// failNextCreateWithMembership arms failNextMembershipCreate: the next
// CreateWithMembership call fails its membership insert and rolls back
// the user insert already made, mirroring the real transaction's
// rollback. Every call after that succeeds normally again.
func (d *userDouble) failNextCreateWithMembership(err error) {
	d.failNextMembershipCreate = err
}

// CreateWithMembership mirrors UserRepo.CreateWithMembership: user and
// membership are created together, and a failure in the membership half
// undoes the user insert -- the same all-or-nothing guarantee the real
// transaction gives, reproduced here without a database.
func (d *userDouble) CreateWithMembership(ctx context.Context, email, passwordHash, displayName string,
	m domain.Membership) (domain.User, domain.Membership, error) {
	user, err := d.Create(ctx, email, passwordHash, displayName)
	if err != nil {
		return domain.User{}, domain.Membership{}, err
	}

	if d.failNextMembershipCreate != nil {
		err := d.failNextMembershipCreate
		d.failNextMembershipCreate = nil
		d.rollback(user)
		return domain.User{}, domain.Membership{}, err
	}

	m.UserID = user.ID
	membership, err := d.members.Create(ctx, m)
	if err != nil {
		d.rollback(user)
		return domain.User{}, domain.Membership{}, err
	}
	return user, membership, nil
}

// rollback undoes the user insert Create just made, for the two
// CreateWithMembership failure paths above -- the in-memory equivalent of
// the real transaction's Rollback.
func (d *userDouble) rollback(user domain.User) {
	delete(d.byID, user.ID)
	if user.Email != "" {
		delete(d.byEmail, emailKey(user.Email))
	}
}

func (d *userDouble) SetPasswordHash(_ context.Context, userID, hash string) error {
	u, ok := d.byID[userID]
	if !ok {
		// SetPasswordHash is :exec in the real repository — an unknown id is a
		// silent no-op there, not an error.
		return nil
	}
	u.PasswordHash = hash
	d.byID[userID] = u
	return nil
}

// FindOrphanedChild mirrors GetOrphanedCredentiallessUserByName: a
// credential-less user (no email, no password) with this display name and
// no membership anywhere. seed.go's ensureChild uses it to detect that
// state instead of creating a duplicate under the same name.
func (d *userDouble) FindOrphanedChild(_ context.Context, displayName string) (domain.User, error) {
	for _, u := range d.byID {
		if u.DisplayName != displayName || u.Email != "" || u.PasswordHash != "" {
			continue
		}
		if _, hasMembership := d.members.byUser[u.ID]; hasMembership {
			continue
		}
		return u.User, nil
	}
	return domain.User{}, domain.ErrNotFound
}

// --- MembershipRepository --------------------------------------------

type membershipDouble struct {
	users  *userDouble
	byID   map[string]domain.Membership
	byUser map[string]string // userID -> membershipID; the real query is LIMIT 1
	n      int
}

func newMembershipDouble(users *userDouble) *membershipDouble {
	return &membershipDouble{users: users, byID: map[string]domain.Membership{}, byUser: map[string]string{}}
}

func (d *membershipDouble) put(m domain.Membership) {
	d.byID[m.ID] = m
	d.byUser[m.UserID] = m.ID
}

func (d *membershipDouble) List(_ context.Context, householdID string) ([]usecase.MemberView, error) {
	var out []usecase.MemberView
	for _, m := range d.byID {
		if m.HouseholdID != householdID {
			continue
		}
		u := d.users.byID[m.UserID]
		out = append(out, usecase.MemberView{Membership: m, User: u.User})
	}
	return out, nil
}

// count reports how many memberships exist, the matching half of
// userDouble.count for invite-acceptance tests.
func (d *membershipDouble) count() int { return len(d.byID) }

func (d *membershipDouble) ByUser(_ context.Context, userID string) (domain.Membership, error) {
	id, ok := d.byUser[userID]
	if !ok {
		return domain.Membership{}, domain.ErrNotFound
	}
	return d.byID[id], nil
}

func (d *membershipDouble) Create(_ context.Context, m domain.Membership) (domain.Membership, error) {
	d.n++
	m.ID = fmt.Sprintf("membership-%d", d.n)
	d.put(m)
	return m, nil
}

// UpdateWithCheck honours the port's contract: decide sees current
// memberships and chooses what to write, a refusal writes nothing and is
// returned unchanged, and an unknown or wrong-household membership is
// domain.ErrNotFound. No lock to test (usecase tests are single-goroutine);
// races are covered against real Postgres in membership_repo_test.go and
// member_patch_race_api_test.go.
func (d *membershipDouble) UpdateWithCheck(_ context.Context, householdID, membershipID string,
	decide func([]domain.Membership) (domain.Role, domain.Capabilities, error)) error {
	role, caps, err := decide(d.householdMemberships(householdID))
	if err != nil {
		return err
	}
	m, ok := d.byID[membershipID]
	if !ok || m.HouseholdID != householdID {
		return domain.ErrNotFound
	}
	m.Role = role
	m.Capabilities = caps
	d.byID[membershipID] = m
	return nil
}

// DeleteWithCheck is UpdateWithCheck's contract for a removal: the check sees
// the memberships as they are before it.
func (d *membershipDouble) DeleteWithCheck(_ context.Context, householdID, membershipID string,
	check func([]domain.Membership) error) error {
	if err := check(d.householdMemberships(householdID)); err != nil {
		return err
	}
	m, ok := d.byID[membershipID]
	if !ok || m.HouseholdID != householdID {
		return domain.ErrNotFound
	}
	d.remove(m.ID)
	return nil
}

// remove deletes a membership with no check at all. It is a fixture helper
// for setting up a precondition (a departed owner, a rolled-back
// provisioning); production code has no unguarded delete to call.
func (d *membershipDouble) remove(membershipID string) {
	m, ok := d.byID[membershipID]
	if !ok {
		return
	}
	delete(d.byID, membershipID)
	if d.byUser[m.UserID] == membershipID {
		delete(d.byUser, m.UserID)
	}
}

func (d *membershipDouble) householdMemberships(householdID string) []domain.Membership {
	var out []domain.Membership
	for _, m := range d.byID {
		if m.HouseholdID == householdID {
			out = append(out, m)
		}
	}
	return out
}

// --- SessionRepository ----------------------------------------------

type sessionRow struct {
	UserID              string
	HouseholdID         string
	ExpiresAt           time.Time
	Revoked             bool
	AdminGrantExpiresAt *time.Time
	LastSeenAt          *time.Time
	PasswordResetUntil  *time.Time
}

type sessionDouble struct {
	clock   *fixedClock
	rows    map[string]*sessionRow // keyed by string(tokenHash)
	created int

	// failNextRevoke arms a one-shot failure for the next RevokeAllForUser
	// call, so a test can prove MemberService reports and logs a revocation
	// failure distinctly from the membership mutation itself failing -- the
	// real SessionRepository.RevokeAllForUser can fail on its own (a dead
	// connection, a statement timeout) even after a successful Update or
	// Remove.
	failNextRevoke error
}

func newSessionDouble(clock *fixedClock) *sessionDouble {
	return &sessionDouble{clock: clock, rows: map[string]*sessionRow{}}
}

func (d *sessionDouble) Create(_ context.Context, tokenHash []byte, userID, householdID string, expiresAt time.Time) error {
	d.rows[string(tokenHash)] = &sessionRow{UserID: userID, HouseholdID: householdID, ExpiresAt: expiresAt}
	d.created++
	return nil
}

func (d *sessionDouble) ByTokenHash(_ context.Context, tokenHash []byte) (usecase.SessionRecord, error) {
	row, ok := d.rows[string(tokenHash)]
	if !ok || row.Revoked || !row.ExpiresAt.After(d.clock.Now()) {
		return usecase.SessionRecord{}, domain.ErrNotFound
	}
	return usecase.SessionRecord{
		UserID:              row.UserID,
		HouseholdID:         row.HouseholdID,
		ExpiresAt:           row.ExpiresAt,
		AdminGrantExpiresAt: row.AdminGrantExpiresAt,
		LastSeenAt:          row.LastSeenAt,
		PasswordResetUntil:  row.PasswordResetUntil,
	}, nil
}

func (d *sessionDouble) Extend(_ context.Context, tokenHash []byte, expiresAt time.Time) error {
	if row, ok := d.rows[string(tokenHash)]; ok {
		row.ExpiresAt = expiresAt
	}
	return nil // ExtendSession is :exec — an unknown token is a silent no-op.
}

// GrantAdmin mirrors the real repository's one-column write: it must never
// touch ExpiresAt, the same separation TestExtendingASessionKeepsItsAdminGrant
// checks against Postgres.
func (d *sessionDouble) GrantAdmin(_ context.Context, tokenHash []byte, expiresAt *time.Time) error {
	if row, ok := d.rows[string(tokenHash)]; ok {
		row.AdminGrantExpiresAt = expiresAt
	}
	return nil
}

// GrantPasswordReset mirrors the real repository's one-column write: it
// touches neither ExpiresAt nor the admin grant.
func (d *sessionDouble) GrantPasswordReset(_ context.Context, tokenHash []byte, until *time.Time) error {
	if row, ok := d.rows[string(tokenHash)]; ok {
		row.PasswordResetUntil = until
	}
	return nil
}

// Touch mirrors the real repository's one-column write, the same
// separation Extend and GrantAdmin keep here.
func (d *sessionDouble) Touch(_ context.Context, tokenHash []byte, at time.Time) error {
	if row, ok := d.rows[string(tokenHash)]; ok {
		seen := at
		row.LastSeenAt = &seen
	}
	return nil // TouchSession is :exec -- an unknown token is a silent no-op.
}

func (d *sessionDouble) RevokeByToken(_ context.Context, tokenHash []byte) error {
	if row, ok := d.rows[string(tokenHash)]; ok {
		row.Revoked = true
	}
	return nil // RevokeSessionByToken is :exec — an unknown token is a silent no-op.
}

// failNextRevokeAllForUser arms failNextRevoke: the next RevokeAllForUser
// call returns err instead of revoking anything, and every call after that
// succeeds normally again.
func (d *sessionDouble) failNextRevokeAllForUser(err error) {
	d.failNextRevoke = err
}

func (d *sessionDouble) Prune(context.Context, time.Time) (int64, error) { return 0, nil }

func (d *sessionDouble) RevokeAllForUser(_ context.Context, userID string) error {
	if d.failNextRevoke != nil {
		err := d.failNextRevoke
		d.failNextRevoke = nil
		return err
	}
	for _, row := range d.rows {
		if row.UserID == userID {
			row.Revoked = true
		}
	}
	return nil
}

// count reports rows ever created; live reports rows that are neither
// revoked nor expired against the fixture's clock.
func (d *sessionDouble) count() int { return d.created }

func (d *sessionDouble) live() int {
	n := 0
	for _, row := range d.rows {
		if !row.Revoked && row.ExpiresAt.After(d.clock.Now()) {
			n++
		}
	}
	return n
}

// liveForUser is live()'s per-user counterpart, for a member-service test
// proving RevokeAllForUser was scoped to the one member touched -- that
// member's count drops to zero while an unrelated member's stays standing.
func (d *sessionDouble) liveForUser(userID string) int {
	n := 0
	for _, row := range d.rows {
		if row.UserID == userID && !row.Revoked && row.ExpiresAt.After(d.clock.Now()) {
			n++
		}
	}
	return n
}

// --- LoginAttemptRepository -------------------------------------------

type attemptRecord struct {
	ID          string
	HouseholdID *string
	UserID      *string
	Email       string
	Succeeded   bool
	At          time.Time
}

// loginAttemptDouble locks every method, because the burst tests call it
// from many goroutines at once.
type loginAttemptDouble struct {
	mu      sync.Mutex
	records []attemptRecord
	nextID  int
}

func newLoginAttemptDouble() *loginAttemptDouble { return &loginAttemptDouble{} }

func (d *loginAttemptDouble) Record(_ context.Context, householdID, userID *string, email string, succeeded bool, at time.Time) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.records = append(d.records, attemptRecord{HouseholdID: householdID, UserID: userID, Email: email, Succeeded: succeeded, At: at})
	return nil
}

// ReserveFailure mirrors the real repository: the earlier failures are the
// household's when there is one and the address's when there is not, with
// the strict "at > since" comparison the SQL uses. Holding the lock across
// the read and the write is this double's version of the real one's ledger
// lock: each reservation sees exactly the ones made before it.
func (d *loginAttemptDouble) ReserveFailure(_ context.Context, householdID, userID *string, email string, at, since time.Time) (usecase.FailureReservation, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	var earlier []time.Time
	for _, r := range d.records {
		if r.Succeeded || !r.At.After(since) {
			continue
		}
		if householdID != nil {
			if r.HouseholdID == nil || *r.HouseholdID != *householdID {
				continue
			}
		} else if r.Email != email {
			continue
		}
		earlier = append(earlier, r.At)
	}
	d.nextID++
	id := fmt.Sprintf("attempt-%d", d.nextID)
	earlier = newestFailures(earlier)
	d.records = append(d.records, attemptRecord{ID: id, HouseholdID: householdID, UserID: userID, Email: email, At: at})
	return usecase.FailureReservation{ID: id, Earlier: earlier}, nil
}

func (d *loginAttemptDouble) Withdraw(_ context.Context, attemptID string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	kept := make([]attemptRecord, 0, len(d.records))
	for _, r := range d.records {
		if r.ID == attemptID && !r.Succeeded {
			continue
		}
		kept = append(kept, r)
	}
	d.records = kept
	return nil
}

// failureCount is how many failed attempts are on record, for any household
// or address.
func (d *loginAttemptDouble) failureCount() int {
	d.mu.Lock()
	defer d.mu.Unlock()
	n := 0
	for _, r := range d.records {
		if !r.Succeeded {
			n++
		}
	}
	return n
}

// FailuresSince mirrors ListRecentFailures exactly, including the strict
// "at > since" comparison the SQL uses.
func (d *loginAttemptDouble) FailuresSince(_ context.Context, householdID string, since time.Time) ([]time.Time, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	var out []time.Time
	for _, r := range d.records {
		if r.Succeeded || r.HouseholdID == nil || *r.HouseholdID != householdID {
			continue
		}
		if r.At.After(since) {
			out = append(out, r.At)
		}
	}
	return newestFailures(out), nil
}

// newestFailures keeps the newest usecase.MaxEarlierFailures, as every real
// failure list does (ORDER BY at DESC LIMIT).
func newestFailures(at []time.Time) []time.Time {
	sorted := append([]time.Time(nil), at...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].After(sorted[j]) })
	if len(sorted) > usecase.MaxEarlierFailures {
		sorted = sorted[:usecase.MaxEarlierFailures]
	}
	return sorted
}

func (d *loginAttemptDouble) ClearFailures(_ context.Context, householdID string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	kept := make([]attemptRecord, 0, len(d.records))
	for _, r := range d.records {
		if !r.Succeeded && r.HouseholdID != nil && *r.HouseholdID == householdID {
			continue
		}
		kept = append(kept, r)
	}
	d.records = kept
	return nil
}

// Prune mirrors PruneLoginAttempts: every row with At before the cutoff is
// deleted, including the NULL-HouseholdID rows ClearFailures cannot reach,
// and the count of deleted rows is returned.
func (d *loginAttemptDouble) Prune(_ context.Context, before time.Time) (int64, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	kept := make([]attemptRecord, 0, len(d.records))
	var deleted int64
	for _, r := range d.records {
		if r.At.Before(before) {
			deleted++
			continue
		}
		kept = append(kept, r)
	}
	d.records = kept
	return deleted, nil
}

// --- MagicLinkRepository ------------------------------------------------

type magicLinkRow struct {
	UserID      string
	DeliveredBy usecase.LinkDelivery
	ExpiresAt   time.Time
	CreatedAt   time.Time
	ConsumedAt  *time.Time
}

type magicLinkDouble struct {
	clock *fixedClock
	users *userDouble
	rows  map[string]*magicLinkRow // keyed by string(tokenHash)

	// countSinceCalls counts CountSince invocations, matching
	// userDouble.byEmailCalls for "every outcome does the same reads."
	// Unguarded for the same reason: only touched from RequestMagicLink's
	// synchronous portion.
	countSinceCalls int

	// failNextCreate arms a one-shot failure for the next Create call.
	// Unguarded like countSinceCalls: Create runs synchronously on the
	// request goroutine, never sendMagicLinkAsync's.
	failNextCreate error
}

func newMagicLinkDouble(clock *fixedClock, users *userDouble) *magicLinkDouble {
	return &magicLinkDouble{clock: clock, users: users, rows: map[string]*magicLinkRow{}}
}

// count reports how many magic-link rows have ever been created, consumed
// or not, so a test can confirm a token was persisted even when the send
// that was supposed to follow it failed.
func (d *magicLinkDouble) count() int { return len(d.rows) }

// failNextMagicLinkCreate arms failNextCreate: the next call to Create
// returns err instead of persisting a row, and every call after that
// succeeds normally again.
func (d *magicLinkDouble) failNextMagicLinkCreate(err error) {
	d.failNextCreate = err
}

func (d *magicLinkDouble) Create(_ context.Context, userID string, tokenHash []byte, expiresAt time.Time, deliveredBy usecase.LinkDelivery) error {
	if d.failNextCreate != nil {
		err := d.failNextCreate
		d.failNextCreate = nil
		return err
	}
	d.rows[string(tokenHash)] = &magicLinkRow{
		UserID: userID, DeliveredBy: deliveredBy, ExpiresAt: expiresAt, CreatedAt: d.clock.Now(),
	}
	return nil
}

// Consume mirrors ConsumeMagicLink's guard — token_hash = $1 AND
// consumed_at IS NULL AND expires_at > now() — against the fixture's clock
// rather than wall time.
func (d *magicLinkDouble) Consume(_ context.Context, tokenHash []byte) (string, usecase.LinkDelivery, error) {
	row, ok := d.rows[string(tokenHash)]
	if !ok || row.ConsumedAt != nil || !row.ExpiresAt.After(d.clock.Now()) {
		return "", "", domain.ErrNotFound
	}
	now := d.clock.Now()
	row.ConsumedAt = &now
	return row.UserID, row.DeliveredBy, nil
}

// Prune mirrors PruneMagicLinks: every link that expired before the
// cutoff, used or not.
func (d *magicLinkDouble) Prune(_ context.Context, before time.Time) (int64, error) {
	var n int64
	for key, row := range d.rows {
		if row.ExpiresAt.Before(before) {
			delete(d.rows, key)
			n++
		}
	}
	return n, nil
}

func (d *magicLinkDouble) CountSince(_ context.Context, email string, since time.Time) (int, error) {
	d.countSinceCalls++
	n := 0
	for _, row := range d.rows {
		u, ok := d.users.byID[row.UserID]
		if !ok || u.Email != email {
			continue
		}
		if row.CreatedAt.After(since) {
			n++
		}
	}
	return n, nil
}

// countFor counts magic-link rows minted for userID, consumed or not, for
// TelegramAuthService's tests -- that path mints by user id directly, with
// no address involved, rather than the email CountSince joins through.
func (d *magicLinkDouble) countFor(userID string) int {
	n := 0
	for _, row := range d.rows {
		if row.UserID == userID {
			n++
		}
	}
	return n
}

// --- InviteRepository -------------------------------------------------

type inviteRow struct {
	ID           string
	HouseholdID  string
	Email        string
	Name         string
	Role         domain.Role
	Capabilities domain.Capabilities
	InvitedBy    string
	Channel      domain.InviteChannel
	// The four knock columns, mirroring invites.knock_chat_id,
	// knock_chat_username, knock_code and knocked_at. KnockedAt nil means no
	// knock -- the same "one column decides" rule invite_repo.go's
	// ListPending applies to the real table.
	KnockChatID   int64
	KnockUsername string
	KnockCode     string
	KnockedAt     *time.Time
	ExpiresAt     time.Time
	AcceptedAt    *time.Time
	CreatedAt     time.Time
	// Seq is insertion order, standing in for ListPendingInvites' ORDER BY
	// created_at, id -- a fixed test clock gives every row the same
	// CreatedAt, so the timestamp alone cannot order them.
	Seq int
}

// inviteDouble stands in for invite_repo.go's InviteRepo:
// ByTokenHash joins through users and a household name like
// GetInviteByTokenHash's SQL, and Accept creates the user, membership and
// acceptance stamp together, mirroring the real Accept's one-transaction
// guarantee. It shares the fixture's userDouble and membershipDouble
// rather than private state, so a test can check "exactly one user, one
// membership" after InviteService.Accept.
type inviteDouble struct {
	clock      *fixedClock
	users      *userDouble
	members    *membershipDouble
	accounts   *telegramAccountRepoDouble
	familyName map[string]string // householdID -> family name, mirrors the households join
	rows       map[string]*inviteRow
	n          int

	// tokens hashes a raw token the same way the seeding service did, so
	// knockCode and knockChatID -- test-only introspection standing in for
	// reading the row back after a knock -- can find the row it belongs to.
	// Only newTelegramAuthService's fixture sets it; others leave it nil.
	tokens usecase.TokenGenerator

	// raceNextCreate arms a one-shot simulated race: the next Create call
	// writes its row but returns domain.ErrAlreadyExists instead of the ID,
	// exactly as translate maps the real UNIQUE (token_hash) violation. It
	// lets a test exercise the check-then-write tolerance branch
	// seed.go's issueChristineInviteAtNextRung relies on for the race
	// window between its own existence check and this call.
	raceNextCreate bool
}

// accounts is the same telegram_accounts double InviteDeps.Accounts is
// wired to everywhere: Admit writes the binding into it, the same table
// Knock reads before it touches an invite, so a test sees the two calls
// agree exactly as they must against real Postgres.
func newInviteDouble(clock *fixedClock, users *userDouble, members *membershipDouble,
	accounts *telegramAccountRepoDouble) *inviteDouble {
	return &inviteDouble{
		clock: clock, users: users, members: members, accounts: accounts,
		familyName: map[string]string{}, rows: map[string]*inviteRow{},
	}
}

func (d *inviteDouble) setFamilyName(householdID, name string) { d.familyName[householdID] = name }

// count reports how many invite rows have ever been created, for tests
// confirming the "limited member with no email" path writes no invite row
// at all, and the "rejected before any write" path writes none either.
func (d *inviteDouble) count() int { return len(d.rows) }

// Prune mirrors PruneExpiredInvites: never accepted, and expired before the
// cutoff.
func (d *inviteDouble) Prune(_ context.Context, before time.Time) (int64, error) {
	var n int64
	for key, row := range d.rows {
		if row.AcceptedAt == nil && row.ExpiresAt.Before(before) {
			delete(d.rows, key)
			n++
		}
	}
	return n, nil
}

func (d *inviteDouble) byID(inviteID string) *inviteRow {
	for _, row := range d.rows {
		if row.ID == inviteID {
			return row
		}
	}
	return nil
}

// failNextCreateWithAlreadyExists arms raceNextCreate: the next Create call
// writes its row but reports domain.ErrAlreadyExists instead of its ID, and
// every call after that succeeds normally again.
func (d *inviteDouble) failNextCreateWithAlreadyExists() {
	d.raceNextCreate = true
}

func (d *inviteDouble) Create(_ context.Context, householdID, email, name string, role domain.Role,
	caps domain.Capabilities, tokenHash []byte, invitedBy string, expiresAt time.Time) (string, error) {
	if _, exists := d.rows[string(tokenHash)]; exists {
		// Mirrors the real UNIQUE (token_hash) constraint: a second Create
		// under a hash that already has a row is rejected outright, exactly
		// as translate maps Postgres's unique-violation error.
		return "", domain.ErrAlreadyExists
	}

	d.n++
	id := fmt.Sprintf("invite-%d", d.n)
	d.rows[string(tokenHash)] = &inviteRow{
		ID: id, HouseholdID: householdID, Email: email, Name: name, Role: role,
		Capabilities: caps, InvitedBy: invitedBy, ExpiresAt: expiresAt,
		// Every invite through this method is an email invite -- the same
		// default migration 00021 gives existing rows, since Create's callers
		// always have a real address. CreateTelegram is the path for no
		// address.
		Channel:   domain.ChannelEmail,
		CreatedAt: d.clock.Now(), Seq: d.n,
	}

	if d.raceNextCreate {
		d.raceNextCreate = false
		// The row above is what a concurrent writer's insert would have
		// produced, landing between the caller's existence check and this
		// call -- it still exists afterwards; only the return value differs
		// from the ordinary success case.
		return "", domain.ErrAlreadyExists
	}
	return id, nil
}

// CreateTelegram mirrors Create but writes a row with no address: Email
// stays "" (this double's stand-in for the real table's NULL), and Channel
// is domain.ChannelTelegram rather than Create's hardcoded ChannelEmail.
func (d *inviteDouble) CreateTelegram(_ context.Context, householdID, name string, role domain.Role,
	caps domain.Capabilities, tokenHash []byte, invitedBy string, expiresAt time.Time) (string, error) {
	if _, exists := d.rows[string(tokenHash)]; exists {
		return "", domain.ErrAlreadyExists
	}

	d.n++
	id := fmt.Sprintf("invite-%d", d.n)
	d.rows[string(tokenHash)] = &inviteRow{
		ID: id, HouseholdID: householdID, Email: "", Name: name, Role: role,
		Capabilities: caps, InvitedBy: invitedBy, ExpiresAt: expiresAt,
		Channel:   domain.ChannelTelegram,
		CreatedAt: d.clock.Now(), Seq: d.n,
	}
	return id, nil
}

func (d *inviteDouble) ByTokenHash(_ context.Context, tokenHash []byte) (usecase.InviteDetails, error) {
	row, ok := d.rows[string(tokenHash)]
	if !ok {
		return usecase.InviteDetails{}, domain.ErrNotFound
	}
	return d.details(row), nil
}

// LiveInviteForEmail mirrors GetLiveInviteForEmail: the invite, if any, for
// this address in this household that is neither accepted nor expired.
func (d *inviteDouble) LiveInviteForEmail(_ context.Context, householdID, email string) (usecase.InviteDetails, error) {
	now := d.clock.Now()
	for _, row := range d.rows {
		if row.HouseholdID != householdID || row.Email != email {
			continue
		}
		if row.AcceptedAt != nil || !row.ExpiresAt.After(now) {
			continue
		}
		return d.details(row), nil
	}
	return usecase.InviteDetails{}, domain.ErrNotFound
}

// details projects one row the same way ByTokenHash and LiveInviteForEmail
// both need to: joined to its inviter's display name and its household's
// family name, mirroring the real GetInviteByTokenHash / GetLiveInviteForEmail
// SQL joins.
func (d *inviteDouble) details(row *inviteRow) usecase.InviteDetails {
	inviter := d.users.byID[row.InvitedBy]
	return usecase.InviteDetails{
		ID: row.ID, HouseholdID: row.HouseholdID, Email: row.Email, Name: row.Name,
		Role: row.Role, Capabilities: row.Capabilities, Channel: row.Channel,
		FamilyName: d.familyName[row.HouseholdID], InviterName: inviter.DisplayName,
		ExpiresAt: row.ExpiresAt, AcceptedAt: row.AcceptedAt,
	}
}

// MarkAccepted mirrors MarkInviteAccepted's guarded update -- accepted_at IS
// NULL AND expires_at > now() -- reporting domain.ErrInviteAlreadyAccepted
// for either an already-accepted or an expired invite, exactly as the SQL's
// zero-rows result does.
func (d *inviteDouble) MarkAccepted(_ context.Context, inviteID string) error {
	row := d.byID(inviteID)
	if row == nil || row.AcceptedAt != nil || !row.ExpiresAt.After(d.clock.Now()) {
		return domain.ErrInviteAlreadyAccepted
	}
	now := d.clock.Now()
	row.AcceptedAt = &now
	return nil
}

// Accept performs the guarded acceptance stamp first, then the user and
// membership creation, in that order -- the same order invite_repo.go's
// Accept uses: the guard makes a second, concurrent acceptance fail
// cheaply rather than colliding on the already-claimed email address.
func (d *inviteDouble) Accept(ctx context.Context, inviteID, email, passwordHash, displayName string,
	householdID string, role domain.Role, caps domain.Capabilities) (usecase.AcceptedInvite, error) {
	row := d.byID(inviteID)
	if row == nil || row.AcceptedAt != nil || !row.ExpiresAt.After(d.clock.Now()) {
		return usecase.AcceptedInvite{}, domain.ErrInviteAlreadyAccepted
	}
	now := d.clock.Now()
	row.AcceptedAt = &now

	user, err := d.users.Create(ctx, email, passwordHash, displayName)
	if err != nil {
		return usecase.AcceptedInvite{}, err
	}
	membership, err := domain.NewMembership("", householdID, user.ID, role, caps)
	if err != nil {
		return usecase.AcceptedInvite{}, err
	}
	created, err := d.members.Create(ctx, membership)
	if err != nil {
		return usecase.AcceptedInvite{}, err
	}
	return usecase.AcceptedInvite{UserID: user.ID, MembershipID: created.ID, HouseholdID: created.HouseholdID}, nil
}

// Admit mirrors invite_repo.go's own Admit: the guard is checked, and the
// chat's availability re-checked, before anything is written -- the same
// "all four or nothing" property the real transaction gives, proved by
// never writing until every check has passed rather than unwinding partial
// writes. No concurrent writer exists in a test to race, so checking first
// is observably identical to a rollback.
func (d *inviteDouble) Admit(ctx context.Context, householdID, inviteID string, now time.Time) (usecase.AdmittedInvite, error) {
	row := d.byID(inviteID)
	if row == nil || row.HouseholdID != householdID {
		return usecase.AdmittedInvite{}, domain.ErrNotFound
	}
	if row.AcceptedAt != nil {
		return usecase.AdmittedInvite{}, domain.ErrInviteAlreadyAccepted
	}
	// Channel, expiry and "somebody knocked" all collapse into the one
	// answer ClaimKnockedInvite's real guarded UPDATE gives for any of
	// them: there is nobody here to let in.
	if row.Channel != domain.ChannelTelegram || !row.ExpiresAt.After(now) || row.KnockedAt == nil {
		return usecase.AdmittedInvite{}, domain.ErrInviteNotKnocked
	}

	// Re-checks that the chat hasn't bound itself to a different account
	// between the knock and this call -- only the real UNIQUE constraint
	// can catch that race atomically.
	if _, err := d.accounts.ByChatID(ctx, row.KnockChatID); err == nil {
		return usecase.AdmittedInvite{}, domain.ErrChatAlreadyBound
	} else if !errors.Is(err, domain.ErrNotFound) {
		return usecase.AdmittedInvite{}, err
	}

	stamped := now
	row.AcceptedAt = &stamped

	user, err := d.users.Create(ctx, "", "", row.Name)
	if err != nil {
		return usecase.AdmittedInvite{}, err
	}
	membership, err := domain.NewMembership("", householdID, user.ID, row.Role, row.Capabilities)
	if err != nil {
		return usecase.AdmittedInvite{}, err
	}
	created, err := d.members.Create(ctx, membership)
	if err != nil {
		return usecase.AdmittedInvite{}, err
	}
	if err := d.accounts.Create(ctx, usecase.TelegramBinding{
		UserID: user.ID, ChatID: row.KnockChatID, ChatUsername: row.KnockUsername,
	}); err != nil {
		// Already ruled out by the ByChatID check above; reachable only if
		// this double's own bookkeeping ever drifts from it.
		return usecase.AdmittedInvite{}, domain.ErrChatAlreadyBound
	}

	return usecase.AdmittedInvite{
		UserID: user.ID, MembershipID: created.ID, Name: row.Name,
		Role: row.Role, Capabilities: row.Capabilities, ChatID: row.KnockChatID,
	}, nil
}

// ListPending mirrors ListPendingInvites: this household's rows that are
// neither accepted nor expired as of now, oldest first, never nil.
func (d *inviteDouble) ListPending(_ context.Context, householdID string, now time.Time) ([]usecase.InviteSummary, error) {
	rows := make([]*inviteRow, 0)
	for _, row := range d.rows {
		if row.HouseholdID == householdID && row.AcceptedAt == nil && row.ExpiresAt.After(now) {
			rows = append(rows, row)
		}
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].Seq < rows[j].Seq })
	out := make([]usecase.InviteSummary, 0, len(rows))
	for _, row := range rows {
		summary := usecase.InviteSummary{
			ID: row.ID, Name: row.Name, Email: row.Email, Role: row.Role,
			Capabilities: row.Capabilities, Channel: row.Channel,
			ExpiresAt: row.ExpiresAt, CreatedAt: row.CreatedAt,
		}
		if row.KnockedAt != nil {
			summary.Knock = &usecase.InviteKnock{
				Username: row.KnockUsername, Code: row.KnockCode, KnockedAt: *row.KnockedAt,
			}
		}
		out = append(out, summary)
	}
	return out, nil
}

// Delete mirrors DeleteUnacceptedInvite plus InviteAcceptedInHousehold: a
// row in another household is not found, an accepted row is refused and
// kept, anything else is removed.
func (d *inviteDouble) Delete(_ context.Context, householdID, inviteID string) error {
	for hash, row := range d.rows {
		if row.ID != inviteID || row.HouseholdID != householdID {
			continue
		}
		if row.AcceptedAt != nil {
			return domain.ErrInviteAlreadyAccepted
		}
		delete(d.rows, hash)
		return nil
	}
	return domain.ErrNotFound
}

// RecordKnock mirrors RecordInviteKnock's guarded UPDATE: every condition
// the real WHERE clause carries -- known token, telegram channel, not yet
// accepted, not expired, not already knocked -- is checked here too. Any
// mismatch reports domain.ErrNotFound, one answer for every case, exactly
// as the real guard's zero-rows result does.
func (d *inviteDouble) RecordKnock(_ context.Context, tokenHash []byte, chatID int64,
	username, code string, now time.Time) error {
	row, ok := d.rows[string(tokenHash)]
	if !ok || row.Channel != domain.ChannelTelegram || row.AcceptedAt != nil ||
		!row.ExpiresAt.After(now) || row.KnockedAt != nil {
		return domain.ErrNotFound
	}
	row.KnockChatID = chatID
	row.KnockUsername = username
	row.KnockCode = code
	knockedAt := now
	row.KnockedAt = &knockedAt
	return nil
}

// knockCode and knockChatID read back what RecordKnock stored for rawToken,
// hashing it the same way InviteService.Knock did -- test-only
// introspection standing in for a row read after a real knock. "" and 0
// mean either unknown token or no knock yet; callers already know which,
// so the two cases are not distinguished here.
func (d *inviteDouble) knockCode(rawToken string) string {
	row, ok := d.rows[string(d.tokens.HashToken(rawToken))]
	if !ok {
		return ""
	}
	return row.KnockCode
}

func (d *inviteDouble) knockChatID(rawToken string) int64 {
	row, ok := d.rows[string(d.tokens.HashToken(rawToken))]
	if !ok {
		return 0
	}
	return row.KnockChatID
}

// ReplaceToken mirrors invite_repo.go's own ReplaceToken: the guarded
// match -- this household, telegram channel, not yet accepted -- decides
// success like the real UPDATE's WHERE. A miss resolves the same
// two-branch way the real fallback read does: an unaccepted row in this
// household with some other channel is domain.ErrInviteNotTelegram;
// anything else (wrong household, unknown id, already accepted) is
// domain.ErrNotFound. The row is re-keyed by its new token hash, exactly
// as a real UPDATE of token_hash would move which hash finds it.
func (d *inviteDouble) ReplaceToken(_ context.Context, householdID, inviteID string,
	tokenHash []byte, expiresAt time.Time) (int64, error) {
	var oldHash string
	var row *inviteRow
	for hash, r := range d.rows {
		if r.ID == inviteID {
			oldHash, row = hash, r
			break
		}
	}
	if row == nil || row.HouseholdID != householdID || row.AcceptedAt != nil {
		return 0, domain.ErrNotFound
	}
	if row.Channel != domain.ChannelTelegram {
		return 0, domain.ErrInviteNotTelegram
	}

	previous := row.KnockChatID
	delete(d.rows, oldHash)
	row.ExpiresAt = expiresAt
	row.KnockChatID = 0
	row.KnockUsername = ""
	row.KnockCode = ""
	row.KnockedAt = nil
	d.rows[string(tokenHash)] = row
	return previous, nil
}

// --- SignupRepository -------------------------------------------------

type signupRow struct {
	ID             string
	Email          string
	TelegramChatID *int64
	CreatedAt      time.Time
	ExpiresAt      time.Time
	ConsumedAt     *time.Time
}

// signupDouble plays postgres.SignupRepo's role: Provision
// performs the household, owner user, owner membership, builtin-space and
// notification-preference writes together, mirroring the real Provision's
// one-transaction guarantee. It shares the fixture's
// household/user/membership/space/notification doubles rather than
// private state, so a test can check "exactly one household, one user,
// one membership" after SignupService.Complete.
type signupDouble struct {
	clock         *fixedClock
	households    *householdDouble
	users         *userDouble
	members       *membershipDouble
	spaces        *spaceDouble
	notifications *notificationDouble

	rows map[string]*signupRow // keyed by string(tokenHash)
	n    int

	// log, when set, additionally records "Signups.CountSince" and
	// "Signups.CountForEmailSince" into a shared readLog (see readLog). nil
	// by default, so other fixtures building a signupDouble are unaffected.
	log *readLog

	// emailCountOverride and globalCountOverride force CountForEmailSince
	// and CountSince to report a value without creating that many rows. A
	// map entry's presence, not its value, means "overridden" for
	// emailCountOverride, so a forced 0 stays distinguishable from "no
	// override"; globalCountOverride is a pointer for the same reason.
	emailCountOverride  map[string]int
	globalCountOverride *int

	// provisions counts Provision invocations, successful or not, so a test
	// can confirm exactly one provision happened per request -- the same
	// question userDouble.count/membershipDouble.count answer for invite
	// acceptance. Named provisions, not provisionCalls, since Go forbids a
	// field and a method of the same name (see provisionCalls below).
	provisions int

	// failProvide arms a one-shot failure for the next Provision call (the
	// same pattern as the other doubles' failNext* hooks). Named failProvide,
	// not failNextProvision, for the same field/method-name reason provisions
	// is not named provisionCalls -- failNextProvision is the arming method.
	failProvide error

	// failCreate arms a one-shot failure for the next Create call, letting a
	// signup test simulate "the signup insert fails" (a statement timeout, a
	// connection blip) the same way failProvide simulates a failed
	// Provision.
	failCreate error

	// lastPasswordHash records the passwordHash argument Provision was most
	// recently handed, so a test can confirm Complete hashed the password
	// before reaching the repository, not passed it through raw.
	lastPasswordHash string

	// countSinceArg records the since argument CountSince was last called
	// with, so a test can confirm a caller computed the right cutoff -- e.g.
	// TelegramAuthService's ceiling check must pass startOfDay(now), a
	// calendar-day boundary, not a rolling 24-hour window (signup.go's
	// Request). globalCountOverride answers before since is ever inspected,
	// so arming it alone would not catch a wrong cutoff.
	countSinceArg time.Time
}

func newSignupDouble(clock *fixedClock, households *householdDouble, users *userDouble,
	members *membershipDouble, spaces *spaceDouble, notifications *notificationDouble) *signupDouble {
	return &signupDouble{
		clock: clock, households: households, users: users, members: members,
		spaces: spaces, notifications: notifications, rows: map[string]*signupRow{},
		emailCountOverride: map[string]int{},
	}
}

// failNextProvision arms failProvide: the next Provision call returns err
// instead of provisioning anything, and every call after that succeeds
// normally again.
func (d *signupDouble) failNextProvision(err error) { d.failProvide = err }

// failNextCreate arms failCreate: the next Create call returns err instead of
// persisting a row, and every call after that succeeds normally again.
func (d *signupDouble) failNextCreate(err error) { d.failCreate = err }

// setEmailCount forces the next CountForEmailSince call for this exact
// address to report n, regardless of how many rows for it actually exist.
func (d *signupDouble) setEmailCount(email string, n int) { d.emailCountOverride[email] = n }

// setGlobalCount forces the next CountSince call to report n, regardless of
// how many rows actually exist.
func (d *signupDouble) setGlobalCount(n int) { d.globalCountOverride = &n }

// markConsumed stamps the row for tokenHash consumed at at, for a test that
// needs a signup which has already been used -- Preview and Complete must
// both report ErrSignupAlreadyUsed for it, not ErrTokenExpired.
func (d *signupDouble) markConsumed(tokenHash []byte, at time.Time) {
	if row, ok := d.rows[string(tokenHash)]; ok {
		row.ConsumedAt = &at
	}
}

// createCount reports how many signup rows have ever been created.
func (d *signupDouble) createCount() int { return len(d.rows) }

// telegramCount counts signup rows created for chatID via CreateForTelegram --
// the Telegram-sign-up equivalent of createCount, scoped to one chat rather
// than counting every row in the table.
func (d *signupDouble) telegramCount(chatID int64) int {
	n := 0
	for _, row := range d.rows {
		if row.TelegramChatID != nil && *row.TelegramChatID == chatID {
			n++
		}
	}
	return n
}

// provisionCalls is a read of provisions, the matching accessor to the
// method-vs-field naming split provisions/failProvide use above.
func (d *signupDouble) provisionCalls() int { return d.provisions }

// lastProvisionPasswordHash is a read of lastPasswordHash.
func (d *signupDouble) lastProvisionPasswordHash() string { return d.lastPasswordHash }

func (d *signupDouble) byID(signupID string) *signupRow {
	for _, row := range d.rows {
		if row.ID == signupID {
			return row
		}
	}
	return nil
}

func (d *signupDouble) Create(_ context.Context, email string, tokenHash []byte, expiresAt time.Time) error {
	if d.failCreate != nil {
		err := d.failCreate
		d.failCreate = nil
		return err
	}
	d.n++
	d.rows[string(tokenHash)] = &signupRow{
		ID: fmt.Sprintf("signup-%d", d.n), Email: email,
		CreatedAt: d.clock.Now(), ExpiresAt: expiresAt,
	}
	return nil
}

// CreateConsumed mirrors CreateConsumedSignup: a row is written like
// Create's, except ConsumedAt is stamped at insertion rather than left nil.
// It shares failCreate with Create -- both mean "the signup insert failed",
// and a test arming one need not care which branch calls it.
func (d *signupDouble) CreateConsumed(_ context.Context, email string, tokenHash []byte, expiresAt time.Time) error {
	if d.failCreate != nil {
		err := d.failCreate
		d.failCreate = nil
		return err
	}
	d.n++
	now := d.clock.Now()
	d.rows[string(tokenHash)] = &signupRow{
		ID: fmt.Sprintf("signup-%d", d.n), Email: email,
		CreatedAt: now, ExpiresAt: expiresAt, ConsumedAt: &now,
	}
	return nil
}

// CreateForTelegram mirrors Create, except the row names a chat id instead
// of an address (see SignupRepository.CreateForTelegram for why the two are
// mutually exclusive per row). It shares failCreate with Create and
// CreateConsumed for the same reason.
func (d *signupDouble) CreateForTelegram(_ context.Context, chatID int64, tokenHash []byte, expiresAt time.Time) error {
	if d.failCreate != nil {
		err := d.failCreate
		d.failCreate = nil
		return err
	}
	d.n++
	d.rows[string(tokenHash)] = &signupRow{
		ID: fmt.Sprintf("signup-%d", d.n), TelegramChatID: &chatID,
		CreatedAt: d.clock.Now(), ExpiresAt: expiresAt,
	}
	return nil
}

func (d *signupDouble) ByTokenHash(_ context.Context, tokenHash []byte) (usecase.SignupDetails, error) {
	row, ok := d.rows[string(tokenHash)]
	if !ok {
		return usecase.SignupDetails{}, domain.ErrNotFound
	}
	return usecase.SignupDetails{
		ID: row.ID, Email: row.Email, TelegramChatID: row.TelegramChatID,
		ExpiresAt: row.ExpiresAt, ConsumedAt: row.ConsumedAt,
	}, nil
}

// CountForEmailSince mirrors CountSignupsForEmailSince: created_at >= since,
// matched by address, with no join through users -- there is no user yet
// for a brand-new address. An override set via setEmailCount takes
// precedence, for a test that wants an address "at its hourly limit"
// without creating that many rows.
func (d *signupDouble) CountForEmailSince(_ context.Context, email string, since time.Time) (int, error) {
	if d.log != nil {
		d.log.record("Signups.CountForEmailSince")
	}
	if n, ok := d.emailCountOverride[email]; ok {
		return n, nil
	}
	n := 0
	for _, row := range d.rows {
		if row.Email == email && !row.CreatedAt.Before(since) {
			n++
		}
	}
	return n, nil
}

// CountSince mirrors CountSignupsSince: created_at >= since, over every row
// regardless of address. An override set via setGlobalCount takes
// precedence, for the same reason CountForEmailSince's override does.
func (d *signupDouble) CountSince(_ context.Context, since time.Time) (int, error) {
	if d.log != nil {
		d.log.record("Signups.CountSince")
	}
	d.countSinceArg = since
	if d.globalCountOverride != nil {
		return *d.globalCountOverride, nil
	}
	n := 0
	for _, row := range d.rows {
		if !row.CreatedAt.Before(since) {
			n++
		}
	}
	return n, nil
}

// lastCountSinceArg reports the since argument CountSince was most recently
// called with -- see countSinceArg's own doc comment for why this matters.
func (d *signupDouble) lastCountSinceArg() time.Time { return d.countSinceArg }

// Provision mirrors the real Provision's guarded consume-then-build: a
// consumed or expired signup reports domain.ErrTokenExpired, collapsing
// both cases into one answer like InviteRepository.Accept's guarded
// UPDATE, with nothing written either way. Otherwise it builds the
// household, creates the owner user and membership, seeds the builtin
// spaces, sets notification preferences and stamps the signup consumed.
//
// Every write is undone on a later step's failure -- the same
// all-or-nothing guarantee CreateWithMembership gives its two writes,
// extended to five: a partial provision would leave a users row occupying
// users.email's unique index with no membership under it, permanently
// blocking that address.
func (d *signupDouble) Provision(ctx context.Context, signupID, passwordHash string,
	b usecase.HouseholdBlueprint) (usecase.ProvisionedHousehold, error) {
	d.provisions++
	d.lastPasswordHash = passwordHash

	if d.failProvide != nil {
		err := d.failProvide
		d.failProvide = nil
		return usecase.ProvisionedHousehold{}, err
	}

	row := d.byID(signupID)
	if row == nil || domain.TokenLifecycle(d.clock.Now(), row.ExpiresAt, row.ConsumedAt) != domain.TokenLive {
		return usecase.ProvisionedHousehold{}, domain.ErrTokenExpired
	}

	household, err := d.households.Create(ctx, b.Household())
	if err != nil {
		return usecase.ProvisionedHousehold{}, err
	}

	user, err := d.users.Create(ctx, row.Email, passwordHash, b.OwnerDisplayName)
	if err != nil {
		delete(d.households.rows, household.ID)
		return usecase.ProvisionedHousehold{}, err
	}

	membership, err := domain.NewMembership("", household.ID, user.ID, b.OwnerRole, b.OwnerCapabilities)
	if err != nil {
		d.users.rollback(user)
		delete(d.households.rows, household.ID)
		return usecase.ProvisionedHousehold{}, err
	}
	created, err := d.members.Create(ctx, membership)
	if err != nil {
		d.users.rollback(user)
		delete(d.households.rows, household.ID)
		return usecase.ProvisionedHousehold{}, err
	}

	var madeSpaceIDs []string
	for _, s := range domain.BuiltinSpaces(household.ID) {
		created2, err := d.spaces.Create(ctx, s)
		if err != nil {
			d.removeSpaces(madeSpaceIDs)
			d.members.remove(created.ID)
			d.users.rollback(user)
			delete(d.households.rows, household.ID)
			return usecase.ProvisionedHousehold{}, err
		}
		madeSpaceIDs = append(madeSpaceIDs, created2.ID)
	}

	if _, err := d.notifications.Upsert(ctx, household.ID, b.Notifications); err != nil {
		d.removeSpaces(madeSpaceIDs)
		d.members.remove(created.ID)
		d.users.rollback(user)
		delete(d.households.rows, household.ID)
		return usecase.ProvisionedHousehold{}, err
	}

	now := d.clock.Now()
	row.ConsumedAt = &now

	return usecase.ProvisionedHousehold{
		UserID: user.ID, HouseholdID: household.ID, MembershipID: created.ID,
	}, nil
}

// removeSpaces undoes a partial run of Provision's builtin-space loop for
// its own rollback paths. spaceDouble has no Delete of its own (nothing
// else removes a space), so this reaches into its rows directly rather
// than adding a method no real caller needs.
func (d *signupDouble) removeSpaces(ids []string) {
	if len(ids) == 0 {
		return
	}
	drop := make(map[string]bool, len(ids))
	for _, id := range ids {
		drop[id] = true
	}
	kept := d.spaces.rows[:0]
	for _, s := range d.spaces.rows {
		if !drop[s.ID] {
			kept = append(kept, s)
		}
	}
	d.spaces.rows = kept
}

// Prune mirrors PruneSignups: created_at < before AND (consumed or expired).
// A live, unexpired row is never pruned no matter how old before is.
func (d *signupDouble) Prune(_ context.Context, before time.Time) (int64, error) {
	var deleted int64
	for hash, row := range d.rows {
		expiredOrConsumed := row.ConsumedAt != nil || !row.ExpiresAt.After(d.clock.Now())
		if row.CreatedAt.Before(before) && expiredOrConsumed {
			delete(d.rows, hash)
			deleted++
		}
	}
	return deleted, nil
}

var _ usecase.SignupRepository = (*signupDouble)(nil)

// --- Mailer ---------------------------------------------------------

type sentMail struct {
	To   string
	Name string
	URL  string
}

// signupMail is sentMail without a Name: neither SendSignupLink nor
// SendSignupForExistingAccount carries one (see Mailer's doc comments for
// why).
type signupMail struct {
	To  string
	URL string
}

// mailerDouble is touched from two goroutines, since
// AuthService.RequestMagicLink sends off the request path: the test's own
// goroutine, and the goroutine spawned to call SendMagicLink. mu guards
// every field for that reason. sent signals once per SendMagicLink call,
// success or failure alike, so a test can wait for the async send instead
// of racing it.
type mailerDouble struct {
	mu                     sync.Mutex
	magicLinks             []sentMail
	invites                []sentMail
	signupLinks            []signupMail
	existingAccountNotices []signupMail
	emailVerifications     []sentMail
	emailInUseNotices      []string
	failNext               error
	panicNext              string

	// sendErr, unlike failNext, is not one-shot: it stays armed until
	// cleared, mirroring a relay down for the rest of the test. It gates
	// the sends made off the request path by a goroutine -- the two sign-up
	// sends and the two email-claim sends (SendEmailVerification,
	// SendEmailAlreadyInUse) -- but not SendMagicLink, whose one-shot case
	// failNext already covers.
	sendErr error

	sent chan struct{}
}

func newMailerDouble() *mailerDouble {
	return &mailerDouble{sent: make(chan struct{}, 64)}
}

// failNextMagicLink arms a one-shot failure: the next SendMagicLink call
// returns err instead of recording a sent mail, and every call after that
// succeeds normally again.
func (d *mailerDouble) failNextMagicLink(err error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.failNext = err
}

// panicNextMagicLink arms a one-shot panic: the next SendMagicLink call
// panics with msg instead of returning, and every call after that behaves
// normally again. It proves sendMagicLinkAsync's recover() (auth.go) stops
// a panic in the send from escaping its goroutine -- without it, this
// panic would crash the whole test binary, not just fail an assertion.
func (d *mailerDouble) panicNextMagicLink(msg string) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.panicNext = msg
}

func (d *mailerDouble) SendMagicLink(_ context.Context, to, name, url string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	defer d.signalSent()
	if d.panicNext != "" {
		msg := d.panicNext
		d.panicNext = ""
		panic(msg)
	}
	if d.failNext != nil {
		err := d.failNext
		d.failNext = nil
		return err
	}
	d.magicLinks = append(d.magicLinks, sentMail{To: to, Name: name, URL: url})
	return nil
}

func (d *mailerDouble) SendInvite(_ context.Context, to, name, inviterName, u string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.invites = append(d.invites, sentMail{To: to, Name: name, URL: u})
	return nil
}

// invitesSentCount is a mutex-guarded read of len(invites). Unlike
// SendMagicLink, InviteService.Create calls SendInvite synchronously, so
// there is no background send to wait for -- this can be read immediately
// after Create returns.
func (d *mailerDouble) invitesSentCount() int {
	d.mu.Lock()
	defer d.mu.Unlock()
	return len(d.invites)
}

// lastInviteURL is a mutex-guarded read of the most recently sent invite
// email's URL, for a test that just called Create and wants the token that
// was mailed out.
func (d *mailerDouble) lastInviteURL() string {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.invites[len(d.invites)-1].URL
}

// SendSignupLink and SendSignupForExistingAccount record into their own
// slices, so a test can assert which of the two sign-up emails went out --
// the distinction Mailer.SendSignupForExistingAccount's oracle guard
// depends on. Both signal through sent and honour sendErr, since
// SignupService.sendAsync fires them off the request path exactly as
// sendMagicLinkAsync does.
func (d *mailerDouble) SendSignupLink(_ context.Context, to, url string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	defer d.signalSent()
	if d.sendErr != nil {
		return d.sendErr
	}
	d.signupLinks = append(d.signupLinks, signupMail{To: to, URL: url})
	return nil
}

func (d *mailerDouble) SendSignupForExistingAccount(_ context.Context, to, signInURL string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	defer d.signalSent()
	if d.sendErr != nil {
		return d.sendErr
	}
	d.existingAccountNotices = append(d.existingAccountNotices, signupMail{To: to, URL: signInURL})
	return nil
}

func (d *mailerDouble) SendEmailVerification(_ context.Context, to, name, url string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	defer d.signalSent()
	if d.sendErr != nil {
		return d.sendErr
	}
	d.emailVerifications = append(d.emailVerifications, sentMail{To: to, Name: name, URL: url})
	return nil
}

func (d *mailerDouble) SendEmailAlreadyInUse(_ context.Context, to string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	defer d.signalSent()
	if d.sendErr != nil {
		return d.sendErr
	}
	d.emailInUseNotices = append(d.emailInUseNotices, to)
	return nil
}

// failEverySend arms sendErr: every subsequent sign-up and email-claim send
// returns err instead of recording a sent mail, until cleared. It models a
// relay that stays down for the rest of the test, so nothing here clears it.
func (d *mailerDouble) failEverySend(err error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.sendErr = err
}

// emailClaimMail is a mutex-guarded copy of the two email-claim sends, for a
// test that has already drained the matching sent signals.
func (d *mailerDouble) emailClaimMail() (verifications []sentMail, inUseNotices []string) {
	d.mu.Lock()
	defer d.mu.Unlock()
	return append([]sentMail(nil), d.emailVerifications...), append([]string(nil), d.emailInUseNotices...)
}

// signalSent must be called with mu held. The channel is large enough
// that no realistic test sequence fills it; a full channel drops the
// signal rather than blocking the mailer's goroutine forever.
//
// Invariant: drain exactly one signal per send you expect, in order,
// before reading state. The channel is a bare counter with no identity,
// so draining too few risks reading a stale snapshot from an earlier
// send.
func (d *mailerDouble) signalSent() {
	select {
	case d.sent <- struct{}{}:
	default:
	}
}

// waitForSend blocks until RequestMagicLink's background goroutine has
// called SendMagicLink at least once since this was last drained, or fails
// the test after a generous timeout. It exists because the send is
// fire-and-forget: RequestMagicLink can return before the goroutine runs,
// so reading magicLinks immediately after would be a data race as well as
// flaky.
func (d *mailerDouble) waitForSend(t *testing.T) {
	t.Helper()
	select {
	case <-d.sent:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for the async magic-link send")
	}
}

// waitForSends is waitForSend's counted form: it drains n signals from
// sent, each with the same generous timeout, so a signup test knows the
// background send landed before reading signupLinks or
// existingAccountNotices. Like waitForSend, it exists because
// SignupService.Request's send is fire-and-forget.
func (d *mailerDouble) waitForSends(t *testing.T, n int) {
	t.Helper()
	for i := 0; i < n; i++ {
		select {
		case <-d.sent:
		case <-time.After(2 * time.Second):
			t.Fatalf("timed out waiting for async send %d of %d", i+1, n)
		}
	}
}

// assertNoSendsWithin is the one place a signup test waits on the clock
// rather than a synchronization channel: proving the negative "nothing was
// sent" has no event to wait for. It fails the test if any send signal
// arrives before d elapses.
func (d *mailerDouble) assertNoSendsWithin(t *testing.T, wait time.Duration) {
	t.Helper()
	select {
	case <-d.sent:
		t.Fatal("a send happened when none was expected")
	case <-time.After(wait):
	}
}

// lastMagicToken waits for the most recent RequestMagicLink call's
// background send to land, then extracts the "token" query parameter from
// the most recently sent magic-link URL, failing the test if no magic link
// was ever sent.
func (d *mailerDouble) lastMagicToken(t *testing.T) string {
	t.Helper()
	d.waitForSend(t)

	d.mu.Lock()
	defer d.mu.Unlock()
	if len(d.magicLinks) == 0 {
		t.Fatal("no magic link was sent")
	}
	last := d.magicLinks[len(d.magicLinks)-1]
	u, err := url.Parse(last.URL)
	if err != nil {
		t.Fatalf("magic link URL %q did not parse: %v", last.URL, err)
	}
	token := u.Query().Get("token")
	if token == "" {
		t.Fatalf("magic link URL %q carried no token parameter", last.URL)
	}
	return token
}

// sentCount is a mutex-guarded read of len(magicLinks), for tests that
// already called waitForSend (or know no send is pending) and just want the
// count without racing the mailer's internal state.
func (d *mailerDouble) sentCount() int {
	d.mu.Lock()
	defer d.mu.Unlock()
	return len(d.magicLinks)
}

// magicLinkURLAt is a mutex-guarded read of magicLinks[i].URL, for the same
// reason as sentCount.
func (d *mailerDouble) magicLinkURLAt(i int) string {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.magicLinks[i].URL
}

// --- HouseholdRepository -----------------------------------------------

type householdDouble struct {
	rows map[string]domain.Household
	n    int
}

func newHouseholdDouble() *householdDouble {
	return &householdDouble{rows: map[string]domain.Household{}}
}

func (d *householdDouble) put(h domain.Household) { d.rows[h.ID] = h }

func (d *householdDouble) Get(_ context.Context, householdID string) (domain.Household, error) {
	h, ok := d.rows[householdID]
	if !ok {
		return domain.Household{}, domain.ErrNotFound
	}
	return h, nil
}

// Update mirrors HouseholdRepo.Update: it persists every field on h, not a
// narrowed subset (see household_repo.go for the defect this guards
// against -- a query that silently dropped Name and SecondaryCurrency
// while still returning a nil error).
func (d *householdDouble) Update(_ context.Context, h domain.Household) (domain.Household, error) {
	if _, ok := d.rows[h.ID]; !ok {
		return domain.Household{}, domain.ErrNotFound
	}
	d.rows[h.ID] = h
	return h, nil
}

// Create mirrors HouseholdRepo.Create: it persists every field on h except
// ID (assigned here, the way the database assigns it) and FXRateMode
// (always "auto", the column default -- see household_repo.go for why
// nothing else is safe to assume at creation time).
func (d *householdDouble) Create(_ context.Context, h domain.Household) (domain.Household, error) {
	d.n++
	h.ID = fmt.Sprintf("household-%d", d.n)
	h.FXRateMode = "auto"
	d.rows[h.ID] = h
	return h, nil
}

// --- SpaceRepository -----------------------------------------------------

// spaceDouble sorts List's result by Position, mirroring ListSpaces' own
// ORDER BY position (identity.sql). domain.VisibleSpaces relies on its
// input already being in that order and does not sort itself, so a double
// returning insertion order would let a test pass even if a caller forgot
// the sort is the repo's job, not the domain's.
type spaceDouble struct {
	rows []domain.Space
	n    int

	// failNextCreate arms a one-shot failure for the next Create call, to
	// simulate the race HouseholdService.CreateSpace's list-then-compare
	// pre-check cannot close: a concurrent creator wins on the same derived
	// key, and the real Postgres adapter reports that as
	// domain.ErrAlreadyExists (translate's pgconn.PgError/23505 case).
	failNextCreate error
}

func newSpaceDouble() *spaceDouble { return &spaceDouble{} }

// seed adds spaces with IDs already assigned, for builtins constructed via
// domain.BuiltinSpaces (which deliberately leaves ID empty) that a fixture
// wants to look pre-seeded, as if the database had already assigned them.
func (d *spaceDouble) seed(spaces ...domain.Space) {
	for _, s := range spaces {
		d.n++
		if s.ID == "" {
			s.ID = fmt.Sprintf("space-%d", d.n)
		}
		d.rows = append(d.rows, s)
	}
}

func (d *spaceDouble) List(_ context.Context, householdID string) ([]domain.Space, error) {
	var out []domain.Space
	for _, s := range d.rows {
		if s.HouseholdID == householdID {
			out = append(out, s)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Position < out[j].Position })
	return out, nil
}

// failNextSpaceCreate arms failNextCreate: the next Create call returns err
// instead of persisting a row, and every call after that succeeds normally
// again.
func (d *spaceDouble) failNextSpaceCreate(err error) {
	d.failNextCreate = err
}

func (d *spaceDouble) Create(_ context.Context, s domain.Space) (domain.Space, error) {
	if d.failNextCreate != nil {
		err := d.failNextCreate
		d.failNextCreate = nil
		return domain.Space{}, err
	}
	d.n++
	s.ID = fmt.Sprintf("space-%d", d.n)
	d.rows = append(d.rows, s)
	return s, nil
}

func (d *spaceDouble) NextPosition(_ context.Context, householdID string) (int, error) {
	max := 0
	for _, s := range d.rows {
		if s.HouseholdID == householdID && s.Position > max {
			max = s.Position
		}
	}
	return max + 1, nil
}

// --- NotificationRepository ----------------------------------------------

type notificationDouble struct {
	rows map[string]usecase.NotificationPreferences
}

func newNotificationDouble() *notificationDouble {
	return &notificationDouble{rows: map[string]usecase.NotificationPreferences{}}
}

func (d *notificationDouble) put(householdID string, p usecase.NotificationPreferences) {
	d.rows[householdID] = p
}

func (d *notificationDouble) Get(_ context.Context, householdID string) (usecase.NotificationPreferences, error) {
	p, ok := d.rows[householdID]
	if !ok {
		return usecase.NotificationPreferences{}, domain.ErrNotFound
	}
	return p, nil
}

// Upsert mirrors UpsertNotificationPreferences' ON CONFLICT ... DO UPDATE:
// a household with no row yet gets one created, an existing row is replaced
// wholesale.
func (d *notificationDouble) Upsert(_ context.Context, householdID string, p usecase.NotificationPreferences) (usecase.NotificationPreferences, error) {
	d.rows[householdID] = p
	return p, nil
}

// --- fixture ----------------------------------------------------------

// fixture builds an AuthService over the in-memory doubles containing the
// design's household: Andreas with password "hunter2", Ethan with no
// password at all, both members of one household, and a fixedClock
// starting at 2026-07-18T09:41:00Z.
type fixture struct {
	auth           *usecase.AuthService
	invites        *usecase.InviteService
	memberSvc      *usecase.MemberService
	householdSvc   *usecase.HouseholdService
	householdUsage *usageDouble
	inviteUsage    *usageDouble
	clock          *fixedClock
	sessions       *sessionDouble
	apiTokens      *apiTokenDouble
	access         *accessRevokerDouble
	mailer         *mailerDouble
	hasher         *fakeHasher
	attempts       *loginAttemptDouble
	users          *userDouble
	members        *membershipDouble
	magicLinks     *magicLinkDouble
	inviteRepo     *inviteDouble
	chats          *inviteChatsDouble
	inviteAccounts *telegramAccountRepoDouble
	households     *householdDouble
	spaces         *spaceDouble
	notifications  *notificationDouble
	holdings       *holdingCounterDouble
	householdID    string
	andreasID      string
	ethanID        string
}

func newFixture(t *testing.T) *fixture {
	t.Helper()

	clock := &fixedClock{now: time.Date(2026, 7, 18, 9, 41, 0, 0, time.UTC)}
	users := newUserDouble()
	members := newMembershipDouble(users)
	users.setMembers(members)
	sessions := newSessionDouble(clock)
	attempts := newLoginAttemptDouble()
	magicLinks := newMagicLinkDouble(clock, users)
	mailer := newMailerDouble()
	hasher := &fakeHasher{}

	householdID := "household-1"

	andreas := usecase.StoredUser{
		User:         domain.User{ID: "user-andreas", Email: "andreas@hearth.family", DisplayName: "Andreas"},
		PasswordHash: mustHash(t, hasher, "hunter2"),
	}
	users.put(andreas)
	members.put(domain.Membership{
		ID: "membership-andreas", HouseholdID: householdID, UserID: andreas.ID,
		Role: domain.RoleOwner, Capabilities: domain.AllCapabilities(),
	})

	ethan := usecase.StoredUser{
		User: domain.User{ID: "user-ethan", Email: "ethan@hearth.family", DisplayName: "Ethan"},
		// PasswordHash left empty: a credential-less member cannot sign in.
		// Ethan still has an email, so TestUsersWithoutAPasswordCannotSignIn
		// exercises "found but no password," not the unknown-address branch.
	}
	users.put(ethan)
	members.put(domain.Membership{
		ID: "membership-ethan", HouseholdID: householdID, UserID: ethan.ID,
		Role: domain.RoleLimited, Capabilities: domain.Capabilities{domain.CapChores},
	})

	auth := usecase.NewAuthService(usecase.AuthDeps{
		Users:      users,
		Members:    members,
		Sessions:   sessions,
		Attempts:   attempts,
		MagicLinks: magicLinks,
		Mailer:     mailer,
		Hasher:     hasher,
		Tokens:     &seqTokens{},
		Clock:      clock,
		SessionTTL: 30 * 24 * time.Hour,
		BaseURL:    "http://localhost:5173",
	})

	// Read by Knock, before it ever touches the invite (see InviteDeps'
	// doc comment on Accounts) -- empty of bindings, so every chat starts
	// unbound. Built before inviteRepo so Admit writes into the same double
	// Knock reads from, exactly as production wires one real
	// telegram_accounts table behind both.
	inviteAccounts := newTelegramAccountRepoDouble()
	inviteRepo := newInviteDouble(clock, users, members, inviteAccounts)
	// Matches the design's household throughout: households.Create("Andreas
	// & Christine", "Oentoro") in invite_repo_test.go, and Andreas as the
	// inviter whose display name every invite-preview test expects.
	inviteRepo.setFamilyName(householdID, "Oentoro")
	chats := newInviteChatsDouble()

	inviteUsage := newUsageDouble()
	invites := usecase.NewInviteService(usecase.InviteDeps{
		Usage:             inviteUsage,
		Invites:           inviteRepo,
		Users:             users,
		Sessions:          sessions,
		Mailer:            mailer,
		Hasher:            hasher,
		Tokens:            &seqTokens{},
		Clock:             clock,
		SessionTTL:        30 * 24 * time.Hour,
		BaseURL:           "http://localhost:5173",
		BotUsername:       "HearthBot",
		TelegramInviteTTL: usecase.TelegramInviteTTL,
		Codes:             newPairingCodesDouble(),
		Accounts:          inviteAccounts,
		Chats:             chats,
	})

	apiTokens := newAPITokenDouble()
	apiTokens.clock = clock
	access := newAccessRevokerDouble(sessions, apiTokens)
	memberSvc := usecase.NewMemberService(usecase.MemberDeps{
		Members:   members,
		Sessions:  sessions,
		APITokens: apiTokens,
		Access:    access,
	})

	households := newHouseholdDouble()
	households.put(domain.Household{
		ID: householdID, Name: "Andreas & Christine", FamilyName: "Oentoro",
		PrimaryCurrency: "SGD", ShowSecondaryCurrency: true, SecondaryCurrency: "IDR", FXRateMode: "auto",
		Timezone: "Asia/Singapore",
	})

	spaces := newSpaceDouble()
	spaces.seed(domain.BuiltinSpaces(householdID)...)

	notifications := newNotificationDouble()
	notifications.put(householdID, usecase.NotificationPreferences{
		BillReminders: true, OverspendAlerts: true, RetroReminder: true, WeeklyDigest: true,
	})

	holdings := &holdingCounterDouble{}
	householdUsage := newUsageDouble()
	householdSvc := usecase.NewHouseholdService(usecase.HouseholdDeps{
		Households:    households,
		Spaces:        spaces,
		Notifications: notifications,
		Holdings:      holdings,
		Usage:         householdUsage,
	})

	return &fixture{
		auth: auth, invites: invites, memberSvc: memberSvc, householdSvc: householdSvc, householdUsage: householdUsage,
		inviteUsage: inviteUsage,
		clock:       clock, sessions: sessions, apiTokens: apiTokens, access: access, mailer: mailer, hasher: hasher,
		attempts: attempts,
		users:    users, members: members, magicLinks: magicLinks, inviteRepo: inviteRepo,
		chats:          chats,
		inviteAccounts: inviteAccounts,
		households:     households, spaces: spaces, notifications: notifications,
		holdings:    holdings,
		householdID: householdID, andreasID: andreas.ID, ethanID: ethan.ID,
	}
}

func mustHash(t *testing.T, hasher usecase.PasswordHasher, plain string) string {
	t.Helper()
	hash, err := hasher.Hash(context.Background(), plain)
	if err != nil {
		t.Fatalf("hash %q: %v", plain, err)
	}
	return hash
}

// --- AccountRepository ---------------------------------------------------

// fakeAccountRepo is the in-memory AccountRepository every AccountService test
// runs against. memberships maps a membership id to the household it belongs
// to, which is all MembershipBelongsToHousehold needs to answer.
type fakeAccountRepo struct {
	accounts    map[string]domain.Account
	memberships map[string]string
	movements   []usecase.AccountMonthMovement
	nextID      int
}

func newFakeAccountRepo() *fakeAccountRepo {
	return &fakeAccountRepo{
		accounts:    map[string]domain.Account{},
		memberships: map[string]string{},
	}
}

func (r *fakeAccountRepo) List(_ context.Context, householdID string, includeArchived bool) ([]usecase.AccountView, error) {
	var out []usecase.AccountView
	for _, a := range r.accounts {
		if a.HouseholdID != householdID {
			continue
		}
		if a.IsArchived() && !includeArchived {
			continue
		}
		out = append(out, usecase.AccountView{
			Account: a,
			Balance: a.OpeningBalance,
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Account.ID < out[j].Account.ID })
	return out, nil
}

// addMovement is how a trend test says "this account moved by this much in
// this month" without going near SQL.
func (r *fakeAccountRepo) addMovement(m usecase.AccountMonthMovement) {
	r.movements = append(r.movements, m)
}

// MonthlyMovements honours `since` and nothing else. It does not filter by
// household or opening date: every AccountService test runs one household,
// and re-implementing the real query's filters here would be test code
// asserting itself. Those filters have their own Postgres test.
func (r *fakeAccountRepo) MonthlyMovements(_ context.Context, _ string, since time.Time) ([]usecase.AccountMonthMovement, error) {
	var out []usecase.AccountMonthMovement
	for _, m := range r.movements {
		if m.Month.Before(since) {
			continue
		}
		out = append(out, m)
	}
	return out, nil
}

func (r *fakeAccountRepo) Get(_ context.Context, householdID, accountID string) (usecase.AccountView, error) {
	a, ok := r.accounts[accountID]
	if !ok || a.HouseholdID != householdID {
		return usecase.AccountView{}, domain.ErrNotFound
	}
	return usecase.AccountView{Account: a, Balance: a.OpeningBalance}, nil
}

func (r *fakeAccountRepo) Create(_ context.Context, a domain.Account) (domain.Account, error) {
	r.nextID++
	a.ID = fmt.Sprintf("acct-%d", r.nextID)
	a.ArchivedAt = nil
	r.accounts[a.ID] = a
	return a, nil
}

func (r *fakeAccountRepo) Update(_ context.Context, a domain.Account) (domain.Account, error) {
	existing, ok := r.accounts[a.ID]
	if !ok || existing.HouseholdID != a.HouseholdID {
		return domain.Account{}, domain.ErrNotFound
	}
	a.ArchivedAt = existing.ArchivedAt
	r.accounts[a.ID] = a
	return a, nil
}

func (r *fakeAccountRepo) SetArchived(_ context.Context, householdID, accountID string, archived bool, at time.Time) (domain.Account, error) {
	a, ok := r.accounts[accountID]
	if !ok || a.HouseholdID != householdID {
		return domain.Account{}, domain.ErrNotFound
	}
	if archived {
		stamp := at
		a.ArchivedAt = &stamp
	} else {
		a.ArchivedAt = nil
	}
	r.accounts[accountID] = a
	return a, nil
}

func (r *fakeAccountRepo) MembershipBelongsToHousehold(_ context.Context, householdID, membershipID string) (bool, error) {
	return r.memberships[membershipID] == householdID, nil
}

// fakeCategoryRepo records how many times EnsureSeeded actually inserted, so a
// test can tell "seeded once" from "seeded on every call".
type fakeCategoryRepo struct {
	categories []domain.Category
	seeds      int
	nextID     int
}

func (f *fakeCategoryRepo) List(_ context.Context, householdID string, includeArchived bool) ([]domain.Category, error) {
	out := []domain.Category{}
	for _, c := range f.categories {
		if c.HouseholdID != householdID {
			continue
		}
		if c.IsArchived() && !includeArchived {
			continue
		}
		out = append(out, c)
	}
	return out, nil
}

func (f *fakeCategoryRepo) EnsureSeeded(_ context.Context, householdID string, starter []domain.Category) error {
	for _, c := range f.categories {
		if c.HouseholdID == householdID {
			return nil
		}
	}
	f.seeds++
	for _, c := range starter {
		f.nextID++
		c.ID = fmt.Sprintf("cat-%d", f.nextID)
		c.HouseholdID = householdID
		f.categories = append(f.categories, c)
	}
	return nil
}

// nameTaken reports whether name is already used by another category in this
// household, archived rows included -- the same collision the database's
// UNIQUE (household_id, name) enforces regardless of archived_at. excludeID
// lets Rename check against every row but its own.
func (f *fakeCategoryRepo) nameTaken(householdID, name, excludeID string) bool {
	for _, c := range f.categories {
		if c.HouseholdID == householdID && c.Name == name && c.ID != excludeID {
			return true
		}
	}
	return false
}

func (f *fakeCategoryRepo) Create(_ context.Context, c domain.Category) (domain.Category, error) {
	if f.nameTaken(c.HouseholdID, c.Name, "") {
		return domain.Category{}, domain.ErrCategoryNameTaken
	}
	f.nextID++
	c.ID = fmt.Sprintf("cat-%d", f.nextID)
	c.ArchivedAt = nil
	maxOrder := 0
	for _, existing := range f.categories {
		if existing.HouseholdID == c.HouseholdID && existing.SortOrder > maxOrder {
			maxOrder = existing.SortOrder
		}
	}
	c.SortOrder = maxOrder + 1
	f.categories = append(f.categories, c)
	return c, nil
}

func (f *fakeCategoryRepo) Rename(_ context.Context, householdID, categoryID, name string) (domain.Category, error) {
	for i, c := range f.categories {
		if c.ID != categoryID {
			continue
		}
		if c.HouseholdID != householdID {
			return domain.Category{}, domain.ErrNotFound
		}
		if f.nameTaken(householdID, name, categoryID) {
			return domain.Category{}, domain.ErrCategoryNameTaken
		}
		c.Name = name
		f.categories[i] = c
		return c, nil
	}
	return domain.Category{}, domain.ErrNotFound
}

// SetArchived only stamps ArchivedAt the first time a category is archived,
// so calling it again with archived=true is a true no-op rather than moving
// the timestamp forward -- the idempotence the port's doc comment promises.
func (f *fakeCategoryRepo) SetArchived(_ context.Context, householdID, categoryID string, archived bool) (domain.Category, error) {
	for i, c := range f.categories {
		if c.ID != categoryID {
			continue
		}
		if c.HouseholdID != householdID {
			return domain.Category{}, domain.ErrNotFound
		}
		if archived {
			if c.ArchivedAt == nil {
				now := time.Now().UTC()
				c.ArchivedAt = &now
			}
		} else {
			c.ArchivedAt = nil
		}
		f.categories[i] = c
		return c, nil
	}
	return domain.Category{}, domain.ErrNotFound
}

// budgetKey collapses a household and month into the map key fakeBudgetRepo
// uses. Budget.Month is "any instant in the month", so the key normalizes
// to the first of the month the same way the database's UNIQUE
// (household_id, month) constraint would, rather than trusting callers to
// have already truncated it.
func budgetKey(householdID string, month time.Time) string {
	return householdID + "|" + time.Date(month.Year(), month.Month(), 1, 0, 0, 0, 0, time.UTC).Format("2006-01")
}

// fakeBudgetRepo is the in-memory BudgetRepository every BudgetService test
// runs against, one row per household-month -- the map-backed shape the
// port's Get/Upsert/History contract calls for.
type fakeBudgetRepo struct {
	budgets map[string]domain.Budget
	nextID  int

	// knownCategoryIDs, when non-nil, is the set Upsert checks every line's
	// CategoryID against, mirroring the real repository's
	// validateLineCategories (budget_repo.go), which refuses a line whose
	// category isn't this household's inside the write's transaction, so a
	// test can prove BudgetService.Save passes that error through rather
	// than pre-validating. nil means "accept anything," the default.
	knownCategoryIDs map[string]bool

	// latestWithCapsErr, when set, is what LatestWithCapsBefore answers, for
	// a test about a read that breaks.
	latestWithCapsErr error

	// rolledOver holds, per household-month key, the goal id a month's
	// unspent money was rolled into. domain.Budget also carries
	// RolledOverAt/RolloverGoalID, so this map is not the only place that
	// state lives -- RollOverToGoal and clearRolloverStamp must keep both
	// in sync. It stays as the quick "is this month rolled over" read
	// rolledOverGoalID gives tests.
	rolledOver map[string]string

	// goals is the GoalRepository double RollOverToGoal writes its
	// contribution into, and DeleteContribution reaches back through it to
	// clear rolledOver -- the same mutual-reference pattern userDouble and
	// membershipDouble use for CreateWithMembership. nil until setGoals is
	// called.
	goals *goalDouble
}

func newFakeBudgetRepo() *fakeBudgetRepo {
	return &fakeBudgetRepo{budgets: map[string]domain.Budget{}, rolledOver: map[string]string{}}
}

// setGoals completes the mutual reference RollOverToGoal and
// goalDouble.DeleteContribution both need: this double writes into goals on
// a rollover, and goalDouble reaches back through its budgets field to
// clear rolledOver when a rollover contribution is deleted. Call it once,
// after both doubles are constructed, as userDouble.setMembers is for its
// pair.
func (r *fakeBudgetRepo) setGoals(g *goalDouble) { r.goals = g }

// rolledOverGoalID is a read of rolledOver, for a test proving
// RollOverToGoal stamped a month or DeleteContribution cleared it again --
// the double's only way to answer "is this month rolled over" without
// reading a domain.Budget field.
func (r *fakeBudgetRepo) rolledOverGoalID(householdID string, month time.Time) (string, bool) {
	goalID, ok := r.rolledOver[budgetKey(householdID, month)]
	return goalID, ok
}

// clearRolloverStamp removes household+month's rollover stamp, if any. It
// is unexported, called only from goalDouble.DeleteContribution, mirroring
// RollOverToGoal's contract: deleting a budget_rollover contribution must
// clear the month's stamp in the same operation, or the household is left
// claiming a rollover with no contribution behind it.
func (r *fakeBudgetRepo) clearRolloverStamp(householdID string, month time.Time) {
	key := budgetKey(householdID, month)
	delete(r.rolledOver, key)
	if b, ok := r.budgets[key]; ok {
		b.RolledOverAt = nil
		b.RolloverGoalID = ""
		b.RolloverAmountMinor = nil
		r.budgets[key] = b
	}
}

// knownCategories arms the unknown-category check Upsert enforces below.
func (r *fakeBudgetRepo) knownCategories(ids ...string) {
	r.knownCategoryIDs = make(map[string]bool, len(ids))
	for _, id := range ids {
		r.knownCategoryIDs[id] = true
	}
}

func (r *fakeBudgetRepo) Get(_ context.Context, householdID string, month time.Time) (domain.Budget, error) {
	b, ok := r.budgets[budgetKey(householdID, month)]
	if !ok {
		return domain.Budget{}, domain.ErrNotFound
	}
	return b, nil
}

// Upsert always replaces every line wholesale, never merges -- the same
// full-replace contract the port requires of the real repository. b.ID and
// any line IDs the caller passed are ignored; an existing row keeps its own
// ID, a new one is assigned here.
func (r *fakeBudgetRepo) Upsert(_ context.Context, b domain.Budget) (domain.Budget, error) {
	if r.knownCategoryIDs != nil {
		for _, line := range b.Lines {
			if !r.knownCategoryIDs[line.CategoryID] {
				return domain.Budget{}, fmt.Errorf("fakeBudgetRepo: category %q does not belong to household %s",
					line.CategoryID, b.HouseholdID)
			}
		}
	}
	month := time.Date(b.Month.Year(), b.Month.Month(), 1, 0, 0, 0, 0, time.UTC)
	key := budgetKey(b.HouseholdID, month)
	if existing, ok := r.budgets[key]; ok {
		b.ID = existing.ID
	} else {
		r.nextID++
		b.ID = fmt.Sprintf("budget-%d", r.nextID)
	}
	b.Month = month
	lines := make([]domain.BudgetLine, len(b.Lines))
	copy(lines, b.Lines)
	b.Lines = lines
	r.budgets[key] = b
	return b, nil
}

// Merge changes only what m names, and creates the month's row only when m
// sets something, as the port requires of the real repository.
func (r *fakeBudgetRepo) Merge(ctx context.Context, m usecase.BudgetMerge) error {
	b, err := r.Get(ctx, m.HouseholdID, m.Month)
	if errors.Is(err, domain.ErrNotFound) {
		if m.SetIncome == nil && len(m.SetCaps) == 0 {
			return nil
		}
		b = domain.Budget{HouseholdID: m.HouseholdID, Month: m.Month}
	} else if err != nil {
		return err
	}

	if m.SetIncome != nil {
		b.ExpectedIncome = m.SetIncome
	}
	if m.ClearIncome {
		b.ExpectedIncome = nil
	}

	replaced := make(map[string]bool, len(m.SetCaps)+len(m.ClearCaps))
	for _, line := range m.SetCaps {
		replaced[line.CategoryID] = true
	}
	for _, id := range m.ClearCaps {
		replaced[id] = true
	}
	lines := make([]domain.BudgetLine, 0, len(b.Lines)+len(m.SetCaps))
	for _, line := range b.Lines {
		if !replaced[line.CategoryID] {
			lines = append(lines, line)
		}
	}
	b.Lines = append(lines, m.SetCaps...)

	_, err = r.Upsert(ctx, b)
	return err
}

// History walks backward from the viewed month, including it only if
// budgeted, then the `months` closed months before it -- skipping any month
// with no row rather than zero-filling it, exactly as the port requires.
// Order is newest first, since the walk runs newest to oldest.
func (r *fakeBudgetRepo) History(_ context.Context, householdID string, month time.Time, months int) ([]domain.Budget, error) {
	viewed := time.Date(month.Year(), month.Month(), 1, 0, 0, 0, 0, time.UTC)
	var out []domain.Budget
	if b, ok := r.budgets[budgetKey(householdID, viewed)]; ok {
		out = append(out, b)
	}
	for i := 1; i <= months; i++ {
		m := viewed.AddDate(0, -i, 0)
		if b, ok := r.budgets[budgetKey(householdID, m)]; ok {
			out = append(out, b)
		}
	}
	return out, nil
}

// LatestWithCapsBefore walks back from the month before `month` to the
// earliest month a budget could exist, returning the first that holds a line.
// It does not know which categories are archived: leaving those out is the real
// query's job, tested against Postgres.
func (r *fakeBudgetRepo) LatestWithCapsBefore(_ context.Context, householdID string, month time.Time) (time.Time, error) {
	if r.latestWithCapsErr != nil {
		return time.Time{}, r.latestWithCapsErr
	}
	viewed := time.Date(month.Year(), month.Month(), 1, 0, 0, 0, 0, time.UTC)
	for m := viewed.AddDate(0, -1, 0); m.Year() >= 2000; m = m.AddDate(0, -1, 0) {
		if len(r.budgets[budgetKey(householdID, m)].Lines) > 0 {
			return m, nil
		}
	}
	return time.Time{}, domain.ErrNotFound
}

// MonthsWithCapsFrom, like LatestWithCapsBefore above, does not know which
// categories are archived.
func (r *fakeBudgetRepo) MonthsWithCapsFrom(_ context.Context, householdID string, from time.Time) ([]usecase.MonthCategories, error) {
	months := []usecase.MonthCategories{}
	first := time.Date(from.Year(), from.Month(), 1, 0, 0, 0, 0, time.UTC)
	for i := 0; i <= domain.BudgetMonthsAhead; i++ {
		month := first.AddDate(0, i, 0)
		var ids []string
		for _, line := range r.budgets[budgetKey(householdID, month)].Lines {
			ids = append(ids, line.CategoryID)
		}
		if len(ids) > 0 {
			months = append(months, usecase.MonthCategories{Month: month, CategoryIDs: ids})
		}
	}
	return months, nil
}

func (r *fakeBudgetRepo) AddMissingCaps(ctx context.Context, m usecase.MissingCaps) ([]usecase.MonthCategories, error) {
	added := []usecase.MonthCategories{}
	for _, month := range m.Months {
		b, ok := r.budgets[budgetKey(m.HouseholdID, month)]
		if !ok || len(b.Lines) == 0 {
			continue
		}
		capped := map[string]bool{}
		for _, line := range b.Lines {
			capped[line.CategoryID] = true
		}
		var ids []string
		for _, line := range m.Caps {
			if !capped[line.CategoryID] {
				b.Lines = append(b.Lines, line)
				ids = append(ids, line.CategoryID)
			}
		}
		if len(ids) == 0 {
			continue
		}
		if _, err := r.Upsert(ctx, b); err != nil {
			return nil, err
		}
		added = append(added, usecase.MonthCategories{Month: month, CategoryIDs: ids})
	}
	return added, nil
}

// RollOverToGoal mirrors the real one-transaction write: stamp the month
// first, then write the contribution through r.goals, undoing the stamp
// if that write fails -- so a test never observes a stamped month with no
// contribution behind it. The stamp is checked and set before the write,
// mirroring the real conditional UPDATE (... AND rolled_over_at IS NULL):
// a second call for the same month finds it already stamped, the same way
// a second concurrent UPDATE finds zero rows to touch.
func (r *fakeBudgetRepo) RollOverToGoal(ctx context.Context, in usecase.RollOverToGoalInput) (domain.GoalContribution, error) {
	month := time.Date(in.Month.Year(), in.Month.Month(), 1, 0, 0, 0, 0, time.UTC)
	key := budgetKey(in.HouseholdID, month)
	b, ok := r.budgets[key]
	if !ok {
		return domain.GoalContribution{}, domain.ErrNotFound
	}
	if _, done := r.rolledOver[key]; done {
		return domain.GoalContribution{}, domain.ErrRolloverAlreadyDone
	}
	r.rolledOver[key] = in.GoalID

	c, err := r.goals.AddContribution(ctx, domain.GoalContribution{
		GoalID:            in.GoalID,
		HouseholdID:       in.HouseholdID,
		Amount:            in.Amount,
		OccurredOn:        in.OccurredOn,
		Source:            domain.ContributionBudgetRollover,
		SourceBudgetMonth: &month,
	})
	if err != nil {
		delete(r.rolledOver, key)
		return domain.GoalContribution{}, err
	}

	// Stamp the stored row itself, not just the parallel rolledOver map, so
	// a caller reading it back through Get (BudgetService.Month does this)
	// sees the same domain.Budget fields the real Postgres repository would
	// return after RollOverToGoal.
	stampedAt := in.OccurredOn
	b.RolledOverAt = &stampedAt
	b.RolloverGoalID = in.GoalID
	// Amount is frozen here, at write time -- the real Postgres repository's
	// Get reads it back off the goal_contributions row this call wrote,
	// never off a later recomputation.
	// TestBudgetMonthRolloverAmountSurvivesALaterTransaction pins this: a
	// later addExpense must not change what Get returns here.
	amount := in.Amount.Amount
	b.RolloverAmountMinor = &amount
	r.budgets[key] = b
	return c, nil
}

// --- GoalRepository --------------------------------------------------

// goalDouble is the in-memory GoalRepository every GoalService test and
// every BudgetService.RollOver test runs against -- the same map-backed
// shape the rest of this file uses. contributions is keyed by goal id;
// AddContribution only ever appends to its slice, so that slice's own
// order is a faithful creation-time record even though
// domain.GoalContribution carries no created_at column to sort by.
type goalDouble struct {
	goals         map[string]domain.Goal
	contributions map[string][]domain.GoalContribution // goal id -> contributions, in creation order
	n             int
	contribN      int

	// budgets, when set, is the fakeBudgetRepo whose rolledOver stamp
	// DeleteContribution clears when the removed row is a budget_rollover --
	// the reverse half of fakeBudgetRepo.setGoals's mutual reference. nil is
	// fine for a GoalService test that never touches a rollover
	// contribution.
	budgets *fakeBudgetRepo
}

func newGoalDouble() *goalDouble {
	return &goalDouble{goals: map[string]domain.Goal{}, contributions: map[string][]domain.GoalContribution{}}
}

// setBudgets completes fakeBudgetRepo.setGoals's mutual reference.
func (d *goalDouble) setBudgets(b *fakeBudgetRepo) { d.budgets = b }

// nameTaken reports whether name is already used by another goal in this
// household, archived rows included -- the same collision UNIQUE
// (household_id, name) enforces regardless of archived_at, and the same
// contract fakeCategoryRepo.nameTaken reproduces for categories. excludeID
// lets Update check every row but its own.
func (d *goalDouble) nameTaken(householdID, name, excludeID string) bool {
	for _, g := range d.goals {
		if g.HouseholdID == householdID && g.Name == name && g.ID != excludeID {
			return true
		}
	}
	return false
}

// contributedMinor sums every contribution a goal has -- starting balance
// and rollovers included -- which is GoalRecord.ContributedMinor, "how much
// has actually accumulated." MonthContributionTotals answers the narrower
// "how much arrived this month" and excludes starting_balance for its own,
// separately load-bearing reason.
func (d *goalDouble) contributedMinor(goalID string) int64 {
	var total int64
	for _, c := range d.contributions[goalID] {
		total += c.Amount.Amount
	}
	return total
}

func (d *goalDouble) List(_ context.Context, householdID string, includeArchived bool) ([]usecase.GoalRecord, error) {
	var out []usecase.GoalRecord
	for _, g := range d.goals {
		if g.HouseholdID != householdID {
			continue
		}
		if g.IsArchived() && !includeArchived {
			continue
		}
		out = append(out, usecase.GoalRecord{Goal: g, ContributedMinor: d.contributedMinor(g.ID)})
	}
	// Dated goals first (newest TargetMonth first), then dateless goals last
	// -- the port pins this NULL placement explicitly, so the ORDER BY
	// cannot silently choose the other one. Name is the tiebreak throughout,
	// so the order is fully deterministic and no test can flake on map
	// iteration.
	sort.Slice(out, func(i, j int) bool {
		ti, tj := out[i].Goal.TargetMonth, out[j].Goal.TargetMonth
		switch {
		case ti == nil && tj == nil:
			return out[i].Goal.Name < out[j].Goal.Name
		case ti == nil:
			return false
		case tj == nil:
			return true
		case !ti.Equal(*tj):
			return ti.After(*tj)
		default:
			return out[i].Goal.Name < out[j].Goal.Name
		}
	})
	return out, nil
}

func (d *goalDouble) Get(_ context.Context, householdID, goalID string) (usecase.GoalRecord, error) {
	g, ok := d.goals[goalID]
	if !ok || g.HouseholdID != householdID {
		return usecase.GoalRecord{}, domain.ErrNotFound
	}
	return usecase.GoalRecord{Goal: g, ContributedMinor: d.contributedMinor(goalID)}, nil
}

// Create mirrors the real Create's transaction: the goal row, then -- only
// when startingBalanceMinor is non-zero -- its opening contribution, dated
// createdOn and sourced starting_balance. A zero startingBalanceMinor
// writes no contribution row at all: goal_contributions' CHECK
// (amount_minor <> 0) refuses a zero row on the real table, and this
// double must never attempt one either.
func (d *goalDouble) Create(_ context.Context, g domain.Goal, startingBalanceMinor int64, createdOn time.Time) (domain.Goal, error) {
	if d.nameTaken(g.HouseholdID, g.Name, "") {
		return domain.Goal{}, domain.ErrGoalNameTaken
	}
	d.n++
	g.ID = fmt.Sprintf("goal-%d", d.n)
	g.ArchivedAt = nil
	d.goals[g.ID] = g

	if startingBalanceMinor != 0 {
		d.contribN++
		d.contributions[g.ID] = append(d.contributions[g.ID], domain.GoalContribution{
			ID:          fmt.Sprintf("contribution-%d", d.contribN),
			GoalID:      g.ID,
			HouseholdID: g.HouseholdID,
			Amount:      domain.Money{Amount: startingBalanceMinor, Currency: g.Target.Currency},
			OccurredOn:  createdOn,
			Source:      domain.ContributionStartingBalance,
		})
	}
	return g, nil
}

// Update replaces name, target amount, target month and planned monthly --
// the port's "every mutable column" list -- but never currency or
// ArchivedAt: a real UPDATE's SET list omits both, so g.Target.Currency
// and g.ArchivedAt are read back off the existing row, never trusted from
// g. GoalService.Update already refuses a currency change before reaching
// here; this double honours that immutability too.
func (d *goalDouble) Update(_ context.Context, g domain.Goal) (domain.Goal, error) {
	existing, ok := d.goals[g.ID]
	if !ok || existing.HouseholdID != g.HouseholdID {
		return domain.Goal{}, domain.ErrNotFound
	}
	if d.nameTaken(g.HouseholdID, g.Name, g.ID) {
		return domain.Goal{}, domain.ErrGoalNameTaken
	}
	g.Target.Currency = existing.Target.Currency
	g.ArchivedAt = existing.ArchivedAt
	d.goals[g.ID] = g
	return g, nil
}

// SetArchived takes at as a parameter rather than reaching for time.Now()
// itself -- the port requires this, so today is always supplied by the
// caller (GoalService's injected Clock), never read from the wall clock
// inside a port implementation. It stamps ArchivedAt only the first time a
// goal is archived; a repeated archived=true call is a no-op that keeps
// the FIRST timestamp -- the same idempotence CategoryRepository.SetArchived
// gives categories.
func (d *goalDouble) SetArchived(_ context.Context, householdID, goalID string, archived bool, at time.Time) (domain.Goal, error) {
	g, ok := d.goals[goalID]
	if !ok || g.HouseholdID != householdID {
		return domain.Goal{}, domain.ErrNotFound
	}
	if archived {
		if g.ArchivedAt == nil {
			stamp := at
			g.ArchivedAt = &stamp
		}
	} else {
		g.ArchivedAt = nil
	}
	d.goals[goalID] = g
	return g, nil
}

func (d *goalDouble) AddContribution(_ context.Context, c domain.GoalContribution) (domain.GoalContribution, error) {
	d.contribN++
	c.ID = fmt.Sprintf("contribution-%d", d.contribN)
	d.contributions[c.GoalID] = append(d.contributions[c.GoalID], c)
	return c, nil
}

// DeleteContribution scopes by household AND by goal, not by contribution
// id alone -- the port requires this because 00007_goals.sql gives
// goal_contributions.household_id no database-level guarantee of agreeing
// with its own goal_id's household. When the removed row is a
// budget_rollover, it also clears that month's stamp on the paired
// fakeBudgetRepo (through d.budgets, wired by setBudgets) in the same call
// -- the in-memory equivalent of the real one-transaction guarantee;
// leaving the stamp would strand the household.
func (d *goalDouble) DeleteContribution(_ context.Context, householdID, goalID, contributionID string) error {
	rows := d.contributions[goalID]
	for i, c := range rows {
		if c.ID != contributionID || c.HouseholdID != householdID {
			continue
		}
		d.contributions[goalID] = append(rows[:i:i], rows[i+1:]...)
		if c.Source == domain.ContributionBudgetRollover && d.budgets != nil && c.SourceBudgetMonth != nil {
			d.budgets.clearRolloverStamp(householdID, *c.SourceBudgetMonth)
		}
		return nil
	}
	return domain.ErrNotFound
}

// defaultContributionLimit and maxContributionLimit are ListContributions'
// own copy of TransactionRepository.List's clamp -- limit <= 0 becomes 50,
// anything above 200 is pulled down to it. A real SQL LIMIT 0 returns zero
// rows, the opposite of "no cap," so "no cap" was never a safe reading for
// limit <= 0 to give.
const (
	defaultContributionLimit = 50
	maxContributionLimit     = 200
)

// ListContributions reports newest first by OccurredOn, tie-broken by
// creation order (most recently added first): domain.GoalContribution
// carries no created_at the way the goal_contributions table does, so the
// double stands in for "created_at DESC" with the only ordering
// information it has -- AddContribution only ever appends, so the slice's
// order is already chronological.
func (d *goalDouble) ListContributions(_ context.Context, householdID, goalID string, limit int) ([]domain.GoalContribution, error) {
	if limit <= 0 {
		limit = defaultContributionLimit
	} else if limit > maxContributionLimit {
		limit = maxContributionLimit
	}

	rows := d.contributions[goalID]
	ordered := make([]domain.GoalContribution, 0, len(rows))
	for i := len(rows) - 1; i >= 0; i-- { // most recently added first, for the tiebreak below
		if rows[i].HouseholdID == householdID {
			ordered = append(ordered, rows[i])
		}
	}
	sort.SliceStable(ordered, func(i, j int) bool {
		return ordered[i].OccurredOn.After(ordered[j].OccurredOn)
	})
	if len(ordered) > limit {
		ordered = ordered[:limit]
	}
	return ordered, nil
}

// MonthContributionTotals sums each unarchived goal's contributions inside
// one calendar month, excluding source starting_balance -- the exclusion
// the port calls load-bearing. An archived goal is left out entirely. The
// result is sorted by goal id purely for test determinism; the port
// promises no order.
func (d *goalDouble) MonthContributionTotals(_ context.Context, householdID string, month time.Time) ([]usecase.GoalMonthTotal, error) {
	totals := map[string]int64{}
	for goalID, rows := range d.contributions {
		g, ok := d.goals[goalID]
		if !ok || g.HouseholdID != householdID || g.IsArchived() {
			continue
		}
		for _, c := range rows {
			if c.HouseholdID != householdID {
				continue
			}
			if c.Source == domain.ContributionStartingBalance {
				continue // load-bearing exclusion -- see the port's own doc comment
			}
			if c.OccurredOn.Year() != month.Year() || c.OccurredOn.Month() != month.Month() {
				continue
			}
			totals[goalID] += c.Amount.Amount
		}
	}
	out := make([]usecase.GoalMonthTotal, 0, len(totals))
	for goalID, amount := range totals {
		out = append(out, usecase.GoalMonthTotal{GoalID: goalID, AmountMinor: amount})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].GoalID < out[j].GoalID })
	return out, nil
}

// var _ usecase.GoalRepository = (*goalDouble)(nil) below is load-bearing,
// not decoration: without it, a signature drift between this double and
// GoalRepository would surface only when a test first builds a
// GoalService with it -- the same reasoning convert.go's compile-time
// repository assertions give for the postgres adapters.
var _ usecase.GoalRepository = (*goalDouble)(nil)

// fxDouble is the one FX double. By default it knows exactly the pair
// fx.StaticProvider knows (SGD<->IDR) and answers every other pair with
// domain.ErrNoRate, as the real provider does.
//
//   - withNoRates empties the table, for "this currency has no rate".
//   - failWith makes every lookup fail with an error that is NOT ErrNoRate,
//     standing in for a provider outage. A caller must fail the request on it,
//     never leave the amount out.
//   - calls counts lookups, for the Converter's per-request cache.
type fxDouble struct {
	rates map[[2]string]domain.Rate
	fail  error
	calls int
}

func newFXDouble() *fxDouble {
	return &fxDouble{rates: map[[2]string]domain.Rate{
		{"SGD", "IDR"}: {Numerator: 12_410, Denominator: 1},
		{"IDR", "SGD"}: {Numerator: 1, Denominator: 12_410},
	}}
}

func (f *fxDouble) withNoRates() *fxDouble {
	f.rates = map[[2]string]domain.Rate{}
	return f
}

func (f *fxDouble) failWith(err error) *fxDouble {
	f.fail = err
	return f
}

func (f *fxDouble) Rate(_ context.Context, from, to string) (domain.Rate, error) {
	f.calls++
	if f.fail != nil {
		return domain.Rate{}, f.fail
	}
	if from == to {
		return domain.Rate{Numerator: 1, Denominator: 1}, nil
	}
	if r, ok := f.rates[[2]string{from, to}]; ok {
		return r, nil
	}
	return domain.Rate{}, fmt.Errorf("%w: %s to %s", domain.ErrNoRate, from, to)
}

// --- Transactions ------------------------------------------------------

type fakeTransactionRepo struct {
	transactions []domain.Transaction
	nextID       int

	// beforeFromOpening is the set of transaction ids MonthTotals reports as
	// dated before their from-account's opening balance -- the same
	// BeforeFromAccountOpening flag the real repository computes via a join
	// to Account.OpeningBalanceAsOf (transaction_repo.go). This fake has no
	// accounts to join against, so a test marks it directly with
	// markBeforeFromAccountOpening instead.
	beforeFromOpening map[string]bool
}

// markBeforeFromAccountOpening flags transactionID so MonthTotals reports
// its BeforeFromAccountOpening as true, for a test proving that a
// transaction the balance ignores still counts toward spend.
func (f *fakeTransactionRepo) markBeforeFromAccountOpening(transactionID string) {
	if f.beforeFromOpening == nil {
		f.beforeFromOpening = map[string]bool{}
	}
	f.beforeFromOpening[transactionID] = true
}

func (f *fakeTransactionRepo) Create(_ context.Context, t domain.Transaction) (domain.Transaction, error) {
	// The partial unique index from 00015, enforced here too: a fake that
	// accepted a duplicate key would let the service's replay branch go
	// untested while every test stayed green.
	if t.IdempotencyKey != "" {
		for _, existing := range f.transactions {
			if existing.HouseholdID == t.HouseholdID && existing.IdempotencyKey == t.IdempotencyKey {
				return domain.Transaction{}, domain.ErrIdempotencyKeyInUse
			}
		}
	}
	f.nextID++
	t.ID = fmt.Sprintf("txn-%d", f.nextID)
	f.transactions = append(f.transactions, t)
	return t, nil
}

func (f *fakeTransactionRepo) GetByIdempotencyKey(_ context.Context, householdID, key string) (domain.Transaction, error) {
	for _, t := range f.transactions {
		if t.HouseholdID == householdID && t.IdempotencyKey == key {
			return t, nil
		}
	}
	return domain.Transaction{}, domain.ErrNotFound
}

func (f *fakeTransactionRepo) Get(_ context.Context, householdID, id string) (usecase.TransactionView, error) {
	for _, t := range f.transactions {
		if t.ID == id && t.HouseholdID == householdID {
			return usecase.TransactionView{Transaction: t}, nil
		}
	}
	return usecase.TransactionView{}, domain.ErrNotFound
}

func (f *fakeTransactionRepo) Update(_ context.Context, t domain.Transaction) (domain.Transaction, error) {
	for i, existing := range f.transactions {
		if existing.ID == t.ID {
			f.transactions[i] = t
			return t, nil
		}
	}
	return domain.Transaction{}, domain.ErrNotFound
}

func (f *fakeTransactionRepo) Delete(_ context.Context, householdID, id string) error {
	for i, t := range f.transactions {
		if t.ID == id && t.HouseholdID == householdID {
			f.transactions = append(f.transactions[:i], f.transactions[i+1:]...)
			return nil
		}
	}
	return domain.ErrNotFound
}

func (f *fakeTransactionRepo) List(_ context.Context, householdID string, _ usecase.TransactionFilter) ([]usecase.TransactionView, error) {
	out := []usecase.TransactionView{}
	for _, t := range f.transactions {
		if t.HouseholdID == householdID {
			out = append(out, usecase.TransactionView{Transaction: t})
		}
	}
	return out, nil
}

func (f *fakeTransactionRepo) MonthTotals(_ context.Context, householdID string, month time.Time) ([]usecase.TransactionView, error) {
	out := []usecase.TransactionView{}
	for _, t := range f.transactions {
		if t.HouseholdID != householdID {
			continue
		}
		if t.OccurredOn.Year() == month.Year() && t.OccurredOn.Month() == month.Month() {
			view := usecase.TransactionView{Transaction: t}
			if f.beforeFromOpening[t.ID] {
				before := true
				view.BeforeFromAccountOpening = &before
			}
			out = append(out, view)
		}
	}
	return out, nil
}

// fakeCategoryLookup answers the two questions validation asks, and nothing
// else -- the narrow port it stands in for.
type fakeCategoryLookup struct {
	kinds    map[string]domain.CategoryKind // category id -> kind, for one household
	archived map[string]bool                // category ids archived since they were made
}

// BelongsToHousehold answers false for an archived category, as the Postgres
// adapter does: it means "a category somebody may choose now", not "a
// category that exists". Kind still answers for an archived one.
func (f *fakeCategoryLookup) BelongsToHousehold(_ context.Context, _, categoryID string) (bool, error) {
	_, ok := f.kinds[categoryID]
	return ok && !f.archived[categoryID], nil
}

// archive marks categories archived, the way the Budget page's one-click
// archive does after records already use them.
func (f *fakeCategoryLookup) archive(ids ...string) {
	if f.archived == nil {
		f.archived = map[string]bool{}
	}
	for _, id := range ids {
		f.archived[id] = true
	}
}

func (f *fakeCategoryLookup) Kind(_ context.Context, _, categoryID string) (domain.CategoryKind, error) {
	kind, ok := f.kinds[categoryID]
	if !ok {
		return "", domain.ErrNotFound
	}
	return kind, nil
}

// fakeAccountRecord is one account's currency and the household it actually
// belongs to. archived is used by BillService's archived-account guards
// (Create's pay-from check, MarkPaid's), and defaults to false so every
// existing fakeAccountRecord{...} literal elsewhere in this package --
// none of which name the field -- is unaffected.
type fakeAccountRecord struct {
	householdID string
	currency    string
	archived    bool
}

// fakeAccountLookup holds accounts keyed by id, each carrying its own
// household. Get refuses both an id it has never heard of and one that
// belongs to a different household -- the same collapse AccountLookup.Get's
// contract requires.
type fakeAccountLookup struct {
	accounts    map[string]fakeAccountRecord
	memberships map[string]string // membership id -> owning household
}

// archivedStamp is the fixed ArchivedAt every archived fakeAccountRecord
// gets. No test reads its value, only its non-nilness
// (domain.Account.IsArchived), so a fixed constant is used rather than
// time.Now() -- a test double has no business reading the wall clock.
var archivedStamp = time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC)

func (f *fakeAccountLookup) Get(_ context.Context, householdID, accountID string) (usecase.AccountView, error) {
	a, ok := f.accounts[accountID]
	if !ok || a.householdID != householdID {
		return usecase.AccountView{}, domain.ErrNotFound
	}
	acct := domain.Account{
		ID:             accountID,
		HouseholdID:    a.householdID,
		OpeningBalance: domain.Money{Currency: a.currency},
	}
	if a.archived {
		stamp := archivedStamp
		acct.ArchivedAt = &stamp
	}
	return usecase.AccountView{
		Account: acct,
		Balance: domain.Money{Currency: a.currency},
	}, nil
}

func (f *fakeAccountLookup) MembershipBelongsToHousehold(_ context.Context, householdID, membershipID string) (bool, error) {
	return f.memberships[membershipID] == householdID, nil
}

// --- BillRepository ------------------------------------------------------

// fakeBillRepo implements usecase.BillRepository entirely in memory. add
// assigns a sequential id ("bill-1", "bill-2", ...) to any record with no
// id of its own, mirroring how the postgres adapter's INSERT assigns one.
//
// RecordPayment and UndoPayment are deliberately minimal: RecordPayment
// records lastWrite and advances the matching bill's NextDue but does not
// enforce the real port's ErrAlreadyExists duplicate-occurrence rule;
// UndoPayment is a plain delete rather than the real port's
// most-recent-only guard (undoErr lets a test force that refusal
// directly).
type fakeBillRepo struct {
	records  []usecase.BillRecord
	payments []usecase.BillPaymentRecord
	n, payN  int

	// err, when set, is returned by every method below, RecordPayment
	// included. UndoPayment ignores it and returns undoErr instead, so a
	// test can make only the undo fail.
	err error

	// lastWrite is the PaymentWrite RecordPayment most recently received --
	// MarkPaid assertions read this directly, since it is what the service
	// assembled and is the thing actually worth pinning down.
	lastWrite usecase.PaymentWrite

	// undoErr, when set, is what UndoPayment returns unconditionally, letting
	// a test force the most-recent-only refusal (or any other repository
	// failure) without needing two real payments to construct it.
	undoErr error
}

// add appends rec, assigning a "bill-N" id when rec.Bill.ID is empty and
// "h1" as the household when rec.Bill.HouseholdID is empty -- fixture
// helpers in bill_test.go already set HouseholdID; this is a fallback.
func (r *fakeBillRepo) add(rec usecase.BillRecord) usecase.BillRecord {
	if rec.Bill.ID == "" {
		r.n++
		rec.Bill.ID = fmt.Sprintf("bill-%d", r.n)
	}
	if rec.Bill.HouseholdID == "" {
		rec.Bill.HouseholdID = "h1"
	}
	r.records = append(r.records, rec)
	return rec
}

func (r *fakeBillRepo) List(_ context.Context, householdID string, includeArchived bool) ([]usecase.BillRecord, error) {
	if r.err != nil {
		return nil, r.err
	}
	var out []usecase.BillRecord
	for _, rec := range r.records {
		if rec.Bill.HouseholdID != householdID {
			continue
		}
		if rec.Bill.IsArchived() && !includeArchived {
			continue
		}
		out = append(out, rec)
	}
	return out, nil
}

func (r *fakeBillRepo) Get(_ context.Context, householdID, billID string) (usecase.BillRecord, error) {
	if r.err != nil {
		return usecase.BillRecord{}, r.err
	}
	for _, rec := range r.records {
		if rec.Bill.ID == billID && rec.Bill.HouseholdID == householdID {
			return rec, nil
		}
	}
	return usecase.BillRecord{}, domain.ErrNotFound
}

// nameTaken mirrors goalDouble.nameTaken/fakeCategoryRepo.nameTaken for
// bills: a name already used in this household, archived rows included,
// collides -- the same UNIQUE (household_id, name) contract BillRepository
// states for Create and Update alike.
func (r *fakeBillRepo) nameTaken(householdID, name, excludeID string) bool {
	for _, rec := range r.records {
		if rec.Bill.HouseholdID == householdID && rec.Bill.Name == name && rec.Bill.ID != excludeID {
			return true
		}
	}
	return false
}

// Create mirrors BillRepository.Create's contract, with one known gap:
// BillRecord.Amount.Currency should come from the pay-from account's join,
// but this double has no accounts table to join against, and NewBillRow
// carries no currency to fall back on either. No test reads the resulting
// Amount.Currency, so the gap is left real rather than papered over with a
// guess; a future test that needs it should wire this double to the
// fakeAccountLookup it is already built alongside.
func (r *fakeBillRepo) Create(_ context.Context, in usecase.NewBillRow) (usecase.BillRecord, error) {
	if r.err != nil {
		return usecase.BillRecord{}, r.err
	}
	if r.nameTaken(in.HouseholdID, in.Name, "") {
		return usecase.BillRecord{}, domain.ErrBillNameTaken
	}
	due := in.NextDue
	rec := usecase.BillRecord{
		Bill: domain.Bill{
			HouseholdID:        in.HouseholdID,
			Name:               in.Name,
			Amount:             domain.Money{Amount: in.AmountMinor},
			Cadence:            in.Cadence,
			NextDue:            &due,
			DueAnchorDay:       in.DueAnchorDay,
			CategoryID:         in.CategoryID,
			PayFromAccountID:   in.PayFromAccountID,
			PaidByMembershipID: in.PaidByMembershipID,
			Autopay:            in.Autopay,
			IsSubscription:     in.IsSubscription,
		},
	}
	return r.add(rec), nil
}

// Update mirrors BillRepository.Update: it replaces b wholesale.
// CategoryName and AccountName are carried over from the existing record
// unchanged, since b (a domain.Bill) carries no names of its own -- the
// same "read the names back off the existing row" contract goalDouble.Update
// follows for a currency neither side may touch.
func (r *fakeBillRepo) Update(_ context.Context, b domain.Bill) (usecase.BillRecord, error) {
	if r.err != nil {
		return usecase.BillRecord{}, r.err
	}
	for i, rec := range r.records {
		if rec.Bill.ID != b.ID || rec.Bill.HouseholdID != b.HouseholdID {
			continue
		}
		if r.nameTaken(b.HouseholdID, b.Name, b.ID) {
			return usecase.BillRecord{}, domain.ErrBillNameTaken
		}
		r.records[i].Bill = b
		return r.records[i], nil
	}
	return usecase.BillRecord{}, domain.ErrNotFound
}

// SetArchived only stamps ArchivedAt the first time a bill is archived,
// mirroring goalDouble.SetArchived's own idempotence: calling it again with
// archived=true keeps the FIRST at rather than moving the timestamp forward.
func (r *fakeBillRepo) SetArchived(_ context.Context, householdID, billID string, archived bool, at time.Time) (usecase.BillRecord, error) {
	if r.err != nil {
		return usecase.BillRecord{}, r.err
	}
	for i, rec := range r.records {
		if rec.Bill.ID != billID || rec.Bill.HouseholdID != householdID {
			continue
		}
		if archived {
			if rec.Bill.ArchivedAt == nil {
				stamp := at
				r.records[i].Bill.ArchivedAt = &stamp
			}
		} else {
			r.records[i].Bill.ArchivedAt = nil
		}
		return r.records[i], nil
	}
	return usecase.BillRecord{}, domain.ErrNotFound
}

// RecordPayment -- see this type's own doc comment for what it deliberately
// does not do.
func (r *fakeBillRepo) RecordPayment(_ context.Context, in usecase.PaymentWrite) (usecase.BillPaymentRecord, error) {
	if r.err != nil {
		return usecase.BillPaymentRecord{}, r.err
	}
	r.lastWrite = in
	r.payN++
	pay := domain.BillPayment{
		ID:            fmt.Sprintf("pay-%d", r.payN),
		BillID:        in.BillID,
		HouseholdID:   in.HouseholdID,
		DueOn:         in.DueOn,
		PaidOn:        in.PaidOn,
		Amount:        domain.Money{Amount: in.AmountMinor, Currency: in.Currency},
		TransactionID: fmt.Sprintf("txn-%d", r.payN),
	}
	rec := usecase.BillPaymentRecord{Payment: pay, BillName: in.Description}
	r.payments = append(r.payments, rec)

	for i, existing := range r.records {
		if existing.Bill.ID == in.BillID && existing.Bill.HouseholdID == in.HouseholdID {
			r.records[i].Bill.NextDue = in.NextDue
		}
	}
	return rec, nil
}

// UndoPayment -- see this type's own doc comment for what it deliberately
// does not do.
func (r *fakeBillRepo) UndoPayment(_ context.Context, householdID, billID, paymentID string) error {
	if r.undoErr != nil {
		return r.undoErr
	}
	for i, p := range r.payments {
		if p.Payment.ID == paymentID && p.Payment.BillID == billID && p.Payment.HouseholdID == householdID {
			r.payments = append(r.payments[:i], r.payments[i+1:]...)
			return nil
		}
	}
	return domain.ErrNotFound
}

func (r *fakeBillRepo) ListPayments(_ context.Context, householdID string, month time.Time) ([]usecase.BillPaymentRecord, error) {
	if r.err != nil {
		return nil, r.err
	}
	var out []usecase.BillPaymentRecord
	for _, p := range r.payments {
		if p.Payment.HouseholdID != householdID {
			continue
		}
		if p.Payment.DueOn.Year() == month.Year() && p.Payment.DueOn.Month() == month.Month() {
			out = append(out, p)
		}
	}
	// Newest paid_on first, ties by bill name -- BillRepository.ListPayments'
	// own contract.
	sort.SliceStable(out, func(i, j int) bool {
		if !out[i].Payment.PaidOn.Equal(out[j].Payment.PaidOn) {
			return out[i].Payment.PaidOn.After(out[j].Payment.PaidOn)
		}
		return out[i].BillName < out[j].BillName
	})
	return out, nil
}

// MonthTotals reproduces the port's own union rule (see BillRepository):
// dueMinor is every unarchived bill's amount still due in month, plus every
// payment due in month; paidMinor is payments due in month alone. Both are
// keyed by currency -- bills.Amount.Currency (via its pay-from account) is
// the only currency this double, like the real schema, ever carries.
func (r *fakeBillRepo) MonthTotals(_ context.Context, householdID string, month time.Time) (map[string]int64, map[string]int64, error) {
	if r.err != nil {
		return nil, nil, r.err
	}
	dueMinor := map[string]int64{}
	paidMinor := map[string]int64{}

	for _, rec := range r.records {
		b := rec.Bill
		if b.HouseholdID != householdID || b.IsArchived() || b.NextDue == nil {
			continue
		}
		if b.NextDue.Year() == month.Year() && b.NextDue.Month() == month.Month() {
			dueMinor[b.Amount.Currency] += b.Amount.Amount
		}
	}
	for _, p := range r.payments {
		if p.Payment.HouseholdID != householdID {
			continue
		}
		if p.Payment.DueOn.Year() == month.Year() && p.Payment.DueOn.Month() == month.Month() {
			paidMinor[p.Payment.Amount.Currency] += p.Payment.Amount.Amount
			dueMinor[p.Payment.Amount.Currency] += p.Payment.Amount.Amount
		}
	}
	return dueMinor, paidMinor, nil
}

// var _ usecase.BillRepository = (*fakeBillRepo)(nil) below is load-bearing,
// not decoration -- see goalDouble's own identical assertion for why.
var _ usecase.BillRepository = (*fakeBillRepo)(nil)

// --- RetroRepository ---------------------------------------------------

// retroRow is one retro as the double stores it: RetroRecord plus the
// household scope, which RetroRecord has no field for (RetroRecord embeds
// no domain type to carry it, unlike goalDouble's map, which reads
// HouseholdID off the embedded domain.Goal -- so the row keeps it
// alongside instead).
type retroRow struct {
	usecase.RetroRecord
	HouseholdID string
}

// retroRepoDouble is the in-memory RetroRepository every RetroService test
// runs against, both read-path and write-path tests sharing this double.
// It implements every method the port declares, including ones no test
// calls directly (Create, Update, Complete, DeleteDraft): satisfying only
// the tested methods would violate Liskov (CLAUDE.md).
//
// Every seeded and created row lives under householdID "hh," the one value
// every test in this package uses; List/ByMonth/etc still filter on it
// explicitly.
type retroRepoDouble struct {
	rows map[string]*retroRow // keyed by id
	n    int

	// writes counts every call that mutates a row -- Create, Update,
	// Complete, DeleteDraft -- the same role userDouble.count and
	// sessionDouble.count play for their own repositories.
	// TestRetroSaveRefusesAnImpossibleMood reads it after a refused Save to
	// prove the refusal happened before any repository call, the "no
	// partial write" question guarding-partial-writes asks everywhere else.
	writes int

	// actions, when wired via setActions, is the RetroActionRepository
	// double List reads ActionCount from -- the same mutual-reference
	// pattern goalDouble.budgets/fakeBudgetRepo.setGoals uses, since one
	// double supplies a figure a real repository would only know via a SQL
	// join. nil means List reports ActionCount 0 for every row.
	actions *retroActionRepoDouble
}

func newRetroRepoDouble() *retroRepoDouble {
	return &retroRepoDouble{rows: map[string]*retroRow{}}
}

// setActions wires the actions double List reads ActionCount from. It is not
// required when a test only exercises this repository's own port in
// isolation.
func (d *retroRepoDouble) setActions(a *retroActionRepoDouble) { d.actions = a }

// seed inserts a retro directly, bypassing Create, for a test that wants
// one to already exist. mood == 0 means "nobody has picked one"
// (RetroRecord.Mood is a pointer for that reason); any other value is
// stored as that mood, since a mood can be picked before the retro is
// finished. finished stamps CompletedAt at the retro's own month; a
// draft's CompletedAt stays nil, the same state Create leaves.
func (d *retroRepoDouble) seed(month time.Time, mood int, notes string, finished bool) usecase.RetroRecord {
	d.n++
	row := &retroRow{
		RetroRecord: usecase.RetroRecord{
			ID:      fmt.Sprintf("retro-%d", d.n),
			Month:   month,
			Notes:   notes,
			Version: 1,
		},
		HouseholdID: "hh",
	}
	if mood != 0 {
		m := mood
		row.Mood = &m
	}
	if finished {
		at := month
		row.CompletedAt = &at
	}
	d.rows[row.ID] = row
	return row.RetroRecord
}

// Create mirrors the real Create's own UNIQUE (household_id, month)
// constraint: a second Create for a month that already has a row reports
// domain.ErrAlreadyExists rather than overwriting it, which is what makes a
// double-clicked "Start retro" button harmless in the real adapter too.
func (d *retroRepoDouble) Create(_ context.Context, householdID string, month time.Time) (usecase.RetroRecord, error) {
	for _, row := range d.rows {
		if row.HouseholdID == householdID && row.Month.Equal(month) {
			return usecase.RetroRecord{}, domain.ErrAlreadyExists
		}
	}
	d.n++
	d.writes++
	row := &retroRow{
		RetroRecord: usecase.RetroRecord{ID: fmt.Sprintf("retro-%d", d.n), Month: month, Version: 1},
		HouseholdID: householdID,
	}
	d.rows[row.ID] = row
	return row.RetroRecord, nil
}

// ByMonth reports domain.ErrNotFound when the month has no retro -- the
// port's own contract, and the distinction RetroService.Month relies on to
// tell "not started" apart from a real failure.
func (d *retroRepoDouble) ByMonth(_ context.Context, householdID string, month time.Time) (usecase.RetroRecord, error) {
	for _, row := range d.rows {
		if row.HouseholdID == householdID && row.Month.Equal(month) {
			return row.RetroRecord, nil
		}
	}
	return usecase.RetroRecord{}, domain.ErrNotFound
}

// List returns every retro for householdID, newest month first -- the
// port's ordering contract, which RetroService.List relies on rather than
// re-sorting. ActionCount and OpenActionCount are computed from the wired
// actions double (see setActions) when one is set -- standing in for the
// real repository's two correlated subqueries against retro_actions -- and
// 0 when none is wired. Neither figure may be hardcoded: the port
// documents both as real contract, not decoration.
func (d *retroRepoDouble) List(_ context.Context, householdID string) ([]usecase.RetroSummary, error) {
	var out []usecase.RetroSummary
	for _, row := range d.rows {
		if row.HouseholdID != householdID {
			continue
		}
		summary := usecase.RetroSummary{Retro: row.RetroRecord}
		if d.actions != nil {
			for _, a := range d.actions.rows {
				if a.HouseholdID == householdID && a.RetroID == row.ID {
					summary.ActionCount++
					if a.DoneAt == nil {
						summary.OpenActionCount++
					}
				}
			}
		}
		out = append(out, summary)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Retro.Month.After(out[j].Retro.Month) })
	return out, nil
}

// Update mirrors the real repository's guarded UPDATE: a row is matched
// by id, household AND month (a zero-row match on id+household alone
// cannot tell "no such retro" apart from "the version moved," so the real
// adapter re-reads ByMonth to decide; this double keys the match on Month
// directly instead). A stale version reports domain.ErrRetroChanged and
// writes nothing; a success returns the record with the new version.
func (d *retroRepoDouble) Update(_ context.Context, u usecase.RetroUpdate) (usecase.RetroRecord, error) {
	row, ok := d.rows[u.RetroID]
	if !ok || row.HouseholdID != u.HouseholdID || !row.Month.Equal(u.Month) {
		return usecase.RetroRecord{}, domain.ErrNotFound
	}
	if row.Version != u.Version {
		return usecase.RetroRecord{}, domain.ErrRetroChanged
	}
	d.writes++
	row.Mood = u.Mood
	row.WentWell = u.WentWell
	row.WasHard = u.WasHard
	row.Notes = u.Notes
	row.Version++
	return row.RetroRecord, nil
}

// Complete stamps CompletedAt with at, idempotently: completing an
// already-finished retro leaves the FIRST stamp rather than moving it
// forward, the same idempotence goalDouble.SetArchived gives archiving.
func (d *retroRepoDouble) Complete(_ context.Context, householdID, retroID string, at time.Time) (usecase.RetroRecord, error) {
	row, ok := d.rows[retroID]
	if !ok || row.HouseholdID != householdID {
		return usecase.RetroRecord{}, domain.ErrNotFound
	}
	d.writes++
	if row.CompletedAt == nil {
		stamp := at
		row.CompletedAt = &stamp
	}
	return row.RetroRecord, nil
}

// DeleteDraft mirrors the real repository's WHERE ... AND completed_at IS
// NULL: a finished retro's zero-row match reports domain.ErrNotFound, the
// same as a retro that never existed -- id and household matching alone
// is not enough to delete a draft.
func (d *retroRepoDouble) DeleteDraft(_ context.Context, householdID, retroID string) error {
	row, ok := d.rows[retroID]
	if !ok || row.HouseholdID != householdID || row.CompletedAt != nil {
		return domain.ErrNotFound
	}
	d.writes++
	delete(d.rows, retroID)
	return nil
}

// var _ usecase.RetroRepository = (*retroRepoDouble)(nil) below is
// load-bearing, not decoration -- see goalDouble's own identical assertion
// for why.
var _ usecase.RetroRepository = (*retroRepoDouble)(nil)

// --- RetroActionRepository ----------------------------------------------

// retroActionRow is one action as the double stores it: RetroActionRecord
// plus the household scope and the month it belongs to. RetroActionRecord
// carries neither -- only RetroID -- so a real repository answers
// OpenInMonth by joining retro_actions back to retros; this double keeps
// that joined fact on the row directly.
type retroActionRow struct {
	usecase.RetroActionRecord
	HouseholdID string
	Month       time.Time
}

// retroActionRepoDouble is the in-memory RetroActionRepository every
// RetroService test runs against, implementing every port method for the
// same Liskov reason retroRepoDouble does.
type retroActionRepoDouble struct {
	rows map[string]*retroActionRow
	n    int
}

func newRetroActionRepoDouble() *retroActionRepoDouble {
	return &retroActionRepoDouble{rows: map[string]*retroActionRow{}}
}

// seedOpen inserts an open (unticked) action for retroID, against month,
// for the "Still open from July" fixture OpenInMonth answers, and for
// ForRetro. retroID must stay caller-supplied, never defaulted to "":
// ForRetro(ctx, hh, someRetroID) would then return nothing for a seeded
// action regardless of which retro a test meant, hiding a Month
// implementation that never calls ForRetro. Household "hh" matches
// retroRepoDouble.seed's fixed household.
func (d *retroActionRepoDouble) seedOpen(retroID string, month time.Time, body string) usecase.RetroActionRecord {
	d.n++
	row := &retroActionRow{
		RetroActionRecord: usecase.RetroActionRecord{ID: fmt.Sprintf("action-%d", d.n), RetroID: retroID, Body: body},
		HouseholdID:       "hh",
		Month:             month,
	}
	d.rows[row.ID] = row
	return row.RetroActionRecord
}

// Add writes one action. RetroActionInput carries a RetroID but no month
// (an action has no month column -- only its retro does), and this double
// does not join back to a retro, so Month stays the zero value: an action
// created through Add is findable through ForRetro, never OpenInMonth. A
// test that needs an open action in a month seeds it with seedOpen, which
// is told the month directly.
func (d *retroActionRepoDouble) Add(_ context.Context, in usecase.RetroActionInput) (usecase.RetroActionRecord, error) {
	d.n++
	row := &retroActionRow{
		RetroActionRecord: usecase.RetroActionRecord{
			ID:                    fmt.Sprintf("action-%d", d.n),
			RetroID:               in.RetroID,
			Body:                  in.Body,
			CarriedFrom:           in.CarriedFrom,
			AssigneeMembershipIDs: in.AssigneeMembershipIDs,
		},
		HouseholdID: in.HouseholdID,
	}
	d.rows[row.ID] = row
	return row.RetroActionRecord, nil
}

// ForRetro returns a retro's actions in insertion order. Map iteration
// order is not that, so this sorts by id, which encodes creation order:
// both seedOpen and Add assign "action-N" with N increasing.
func (d *retroActionRepoDouble) ForRetro(_ context.Context, householdID, retroID string) ([]usecase.RetroActionRecord, error) {
	var out []usecase.RetroActionRecord
	for _, row := range d.rows {
		if row.HouseholdID == householdID && row.RetroID == retroID {
			out = append(out, row.RetroActionRecord)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

// SetDone ticks or unticks, clearing DoneAt on done=false rather than
// stamping a "not done" time -- the port's own contract -- and reports
// domain.ErrNotFound on a zero-row match.
func (d *retroActionRepoDouble) SetDone(_ context.Context, householdID, actionID string, done bool, at time.Time) error {
	row, ok := d.rows[actionID]
	if !ok || row.HouseholdID != householdID {
		return domain.ErrNotFound
	}
	if done {
		stamp := at
		row.DoneAt = &stamp
	} else {
		row.DoneAt = nil
	}
	return nil
}

// Remove hard-deletes an action, reporting domain.ErrNotFound on a zero-row
// match -- the same convention TransactionRepository.Delete and
// GoalRepository.DeleteContribution use for their own unqualified deletes.
func (d *retroActionRepoDouble) Remove(_ context.Context, householdID, actionID string) error {
	row, ok := d.rows[actionID]
	if !ok || row.HouseholdID != householdID {
		return domain.ErrNotFound
	}
	delete(d.rows, actionID)
	return nil
}

// OpenInMonth returns month's unticked actions -- the "Still open from
// July" offer -- scoped to exactly that month, never a range: a household
// that skipped months must not be handed an unbounded backlog.
func (d *retroActionRepoDouble) OpenInMonth(_ context.Context, householdID string, month time.Time) ([]usecase.RetroActionRecord, error) {
	var out []usecase.RetroActionRecord
	for _, row := range d.rows {
		if row.HouseholdID == householdID && row.Month.Equal(month) && row.DoneAt == nil {
			out = append(out, row.RetroActionRecord)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out, nil
}

// var _ usecase.RetroActionRepository = (*retroActionRepoDouble)(nil) below
// is load-bearing, not decoration -- see goalDouble's own identical
// assertion for why.
var _ usecase.RetroActionRepository = (*retroActionRepoDouble)(nil)

// --- Vision ---------------------------------------------------------------

// visionRepoDouble is the in-memory VisionRepository every VisionService
// test runs against, implementing every port method for the same Liskov
// reason retroRepoDouble does.
type visionRepoDouble struct {
	rows map[string]domain.Vision // keyed by visionRowKey(householdID, year)
}

func newVisionRepoDouble() *visionRepoDouble {
	return &visionRepoDouble{rows: map[string]domain.Vision{}}
}

func visionRowKey(householdID string, year int) string {
	return fmt.Sprintf("%s/%d", householdID, year)
}

// seed inserts a vision directly, bypassing Save, for a test that wants one
// to already exist -- the same role retroRepoDouble.seed plays for retros.
func (d *visionRepoDouble) seed(v domain.Vision) domain.Vision {
	d.rows[visionRowKey(v.HouseholdID, v.Year)] = v
	return v
}

// Get reports domain.ErrNotFound for a household-year nobody has saved yet
// -- the port's own contract, and the distinction VisionService.Get turns
// into the empty vision the screen renders rather than an error page.
func (d *visionRepoDouble) Get(_ context.Context, householdID string, year int) (domain.Vision, error) {
	row, ok := d.rows[visionRowKey(householdID, year)]
	if !ok {
		return domain.Vision{}, domain.ErrNotFound
	}
	return row, nil
}

// Save mirrors the real VisionRepo.Save's version guard, the port's own
// two-case contract: Version 0 must be a create, refused with
// domain.ErrVisionChanged if a row is already there; a positive Version
// must match the stored one exactly or be refused the same way. The double
// implements this fully regardless of what current tests exercise, the
// same Liskov reason retroRepoDouble does.
func (d *visionRepoDouble) Save(_ context.Context, v domain.Vision) (domain.Vision, error) {
	key := visionRowKey(v.HouseholdID, v.Year)
	existing, ok := d.rows[key]
	if v.Version == 0 {
		if ok {
			return domain.Vision{}, domain.ErrVisionChanged
		}
	} else if !ok {
		// Deleted, not raced -- a row that no longer exists must read back
		// as ErrNotFound, never as "the other partner saved first," which
		// would send a household to reload and retry against a row that
		// can never come back.
		return domain.Vision{}, domain.ErrNotFound
	} else if existing.Version != v.Version {
		return domain.Vision{}, domain.ErrVisionChanged
	}
	v.Version++
	d.rows[key] = v
	return v, nil
}

// var _ usecase.VisionRepository = (*visionRepoDouble)(nil) below is
// load-bearing, not decoration -- see goalDouble's own identical assertion
// for why.
var _ usecase.VisionRepository = (*visionRepoDouble)(nil)

// goalProgressDouble is the in-memory GoalProgressReader every
// VisionService test runs against. A goal id absent from progress is a
// miss, not an error -- the port's contract for a linked measure whose
// goal was deleted.
type goalProgressDouble struct {
	progress map[string]usecase.GoalProgress
}

func newGoalProgressDouble() *goalProgressDouble {
	return &goalProgressDouble{progress: map[string]usecase.GoalProgress{}}
}

// ProgressByIDs answers only the ids it is asked about, the same scoping
// the real SQL implementation gets from its WHERE clause -- a test that
// seeded progress for a goal nobody linked to must never see it leak into
// an unrelated measure.
func (d *goalProgressDouble) ProgressByIDs(_ context.Context, _ string, goalIDs []string) (map[string]usecase.GoalProgress, error) {
	out := map[string]usecase.GoalProgress{}
	for _, id := range goalIDs {
		if p, ok := d.progress[id]; ok {
			out[id] = p
		}
	}
	return out, nil
}

var _ usecase.GoalProgressReader = (*goalProgressDouble)(nil)

// --- TelegramLinkRepository -------------------------------------------

type telegramLinkRow struct {
	CreatedAt    time.Time
	ExpiresAt    time.Time
	ConsumedAt   *time.Time
	ChatID       int64
	UserID       string
	ChatUsername string
}

// telegramLinkRepoDouble plays postgres's TelegramLinkRepo role: Consume
// stamps a row consumed and records the redeeming chat in one step,
// mirroring the real Consume's one-statement guarantee.
//
// It holds a reference to the same seqTokens the fixture wires into the
// service, so hasHashOf and mintLive agree with what the service itself
// computes calling Tokens.HashToken(payload).
type telegramLinkRepoDouble struct {
	clock  *fixedClock
	tokens *seqTokens
	rows   map[string]*telegramLinkRow // keyed by string(nonceHash)
	n      int
}

func newTelegramLinkRepoDouble(clock *fixedClock, tokens *seqTokens) *telegramLinkRepoDouble {
	return &telegramLinkRepoDouble{clock: clock, tokens: tokens, rows: map[string]*telegramLinkRow{}}
}

// Create returns the row's id -- string(nonceHash), the same key ByID reads
// by (see ByID's own doc comment below) -- mirroring the real repository's
// RETURNING id: TelegramLinkService.Start hands this straight back to the
// browser to poll with, so a double that swallowed it could never stand in
// for that service.
func (d *telegramLinkRepoDouble) Create(_ context.Context, userID string, nonceHash []byte, expiresAt time.Time) (string, error) {
	id := string(nonceHash)
	d.rows[id] = &telegramLinkRow{CreatedAt: d.clock.Now(), ExpiresAt: expiresAt, UserID: userID}
	return id, nil
}

// Consume mirrors ConsumeTelegramLinkRequest's guard -- nonce_hash = $1 AND
// consumed_at IS NULL AND expires_at > now() -- against the fixture's clock
// rather than wall time. An unknown, expired or already-consumed nonce all
// report domain.ErrNotFound, indistinguishably, as
// TelegramLinkRepository.Consume requires.
func (d *telegramLinkRepoDouble) Consume(_ context.Context, nonceHash []byte, chatID int64, chatUsername string) (usecase.TelegramLinkRedemption, error) {
	row, ok := d.rows[string(nonceHash)]
	if !ok || row.ConsumedAt != nil || !row.ExpiresAt.After(d.clock.Now()) {
		return usecase.TelegramLinkRedemption{}, domain.ErrNotFound
	}
	now := d.clock.Now()
	row.ConsumedAt = &now
	row.ChatID = chatID
	row.ChatUsername = chatUsername
	return usecase.TelegramLinkRedemption{ID: string(nonceHash), UserID: row.UserID}, nil
}

// CountLinksSince mirrors CountTelegramLinksSince's SQL exactly: chat_id =
// $1 AND consumed_at >= $2 -- inclusive of the boundary, not exclusive.
// This double is the only place that boundary is exercised
// (TestHandleStartRateLimitCountsARedemptionExactlyOnTheSinceBoundary in
// telegram_auth_test.go); the repository tests never covered it.
func (d *telegramLinkRepoDouble) CountLinksSince(_ context.Context, chatID int64, since time.Time) (int, error) {
	n := 0
	for _, row := range d.rows {
		if row.ConsumedAt == nil || row.ChatID != chatID {
			continue
		}
		if !row.ConsumedAt.Before(since) {
			n++
		}
	}
	return n, nil
}

// hasRaw reports whether raw itself -- not its hash -- was ever stored as a
// row key. TestStartLinkMintsADeepLinkAndStoresTheNonceHashed relies on
// this being a real check, not a tautology: seqTokens.HashToken produces
// "hash:"+raw, different from raw itself, so a service that stored the raw
// nonce by mistake would be caught here.
func (d *telegramLinkRepoDouble) hasRaw(raw string) bool {
	_, ok := d.rows[raw]
	return ok
}

// hasHashOf reports whether a row was stored keyed by the hash the fixture's
// own token generator would produce for raw.
func (d *telegramLinkRepoDouble) hasHashOf(raw string) bool {
	_, ok := d.rows[string(d.tokens.HashToken(raw))]
	return ok
}

// mintLive writes a live (unconsumed, unexpired-per-expiresAt) row directly
// into the double, standing in for a prior call to StartLink, and returns
// the raw nonce a test can hand to HandleStart. t is used only for
// t.Helper() and tolerates nil, since two call sites in
// TestHandleStartAnswersIdenticallyForEveryDeadNonce mint from a bare
// function value with no *testing.T in scope.
func (d *telegramLinkRepoDouble) mintLive(t *testing.T, expiresAt time.Time) string {
	if t != nil {
		t.Helper()
	}
	d.n++
	raw := fmt.Sprintf("nonce-%d", d.n)
	d.rows[string(d.tokens.HashToken(raw))] = &telegramLinkRow{CreatedAt: d.clock.Now(), ExpiresAt: expiresAt}
	return raw
}

// mintLiveFor is mintLive's link-nonce counterpart: it mints a live row
// that names userID, standing in for a prior call to
// TelegramLinkService.Start, which a signed-in member's Settings panel
// uses to start a link. mintLive keeps minting unbound rows -- StartLink's
// sign-in nonces still carry no user.
func (d *telegramLinkRepoDouble) mintLiveFor(t *testing.T, userID string, expiresAt time.Time) string {
	t.Helper()
	d.n++
	raw := fmt.Sprintf("nonce-%d", d.n)
	d.rows[string(d.tokens.HashToken(raw))] = &telegramLinkRow{CreatedAt: d.clock.Now(), ExpiresAt: expiresAt, UserID: userID}
	return raw
}

// markConsumed stamps the row for raw consumed by chatID, for a test that
// needs a nonce which has already been redeemed once.
func (d *telegramLinkRepoDouble) markConsumed(raw string, chatID int64) {
	if row, ok := d.rows[string(d.tokens.HashToken(raw))]; ok {
		now := d.clock.Now()
		row.ConsumedAt = &now
		row.ChatID = chatID
	}
}

// isConsumed reports whether raw's row has been consumed.
func (d *telegramLinkRepoDouble) isConsumed(raw string) bool {
	row, ok := d.rows[string(d.tokens.HashToken(raw))]
	return ok && row.ConsumedAt != nil
}

// recordRedemptions writes n already-consumed rows for chatID, each
// consumed at exactly at, standing in for n prior /start redemptions.
// TestHandleStartRateLimitsPerChatWithTheSameAnswer uses this to put a
// chat at its hourly limit without n real nonces through the service.
func (d *telegramLinkRepoDouble) recordRedemptions(chatID int64, n int, at time.Time) {
	for i := 0; i < n; i++ {
		d.n++
		raw := fmt.Sprintf("redeemed-%d", d.n)
		consumedAt := at
		d.rows[string(d.tokens.HashToken(raw))] = &telegramLinkRow{
			CreatedAt: at, ExpiresAt: at.Add(time.Hour), ConsumedAt: &consumedAt, ChatID: chatID,
		}
	}
}

// ByID mirrors GetTelegramLinkRequest. The double has no separate uuid
// concept of its own, so id is the same string(nonceHash) key Consume
// returns as TelegramLinkRedemption.ID -- a caller of this double never sees
// the difference, the same way a caller of the real repository never sees
// that a Postgres uuid is underneath it.
func (d *telegramLinkRepoDouble) ByID(_ context.Context, id string) (usecase.TelegramLinkRequest, error) {
	row, ok := d.rows[id]
	if !ok {
		return usecase.TelegramLinkRequest{}, domain.ErrNotFound
	}
	return usecase.TelegramLinkRequest{
		ID:           id,
		UserID:       row.UserID,
		ChatID:       row.ChatID,
		ChatUsername: row.ChatUsername,
		Consumed:     row.ConsumedAt != nil,
		ExpiresAt:    row.ExpiresAt,
	}, nil
}

// redeem stamps the row for id consumed by chatID and chatUsername, standing
// in for the bot's /start handler calling Consume against the raw nonce --
// which TelegramLinkService.Start's caller never sees again, only the id.
// Unlike markConsumed (which looks a row up by its raw nonce, for
// TelegramAuthService's own tests), redeem addresses the row the same way a
// browser polling TelegramLinkService.Status does: by id.
func (d *telegramLinkRepoDouble) redeem(id string, chatID int64, chatUsername string) {
	row, ok := d.rows[id]
	if !ok {
		return
	}
	now := d.clock.Now()
	row.ConsumedAt = &now
	row.ChatID = chatID
	row.ChatUsername = chatUsername
}

// CountMintsSince mirrors CountTelegramLinkMintsSince's SQL exactly: user_id
// = $1 AND created_at >= $2, inclusive of the boundary, counting a row
// whether or not it has been redeemed yet.
func (d *telegramLinkRepoDouble) CountMintsSince(_ context.Context, userID string, since time.Time) (int, error) {
	n := 0
	for _, row := range d.rows {
		if row.UserID != userID {
			continue
		}
		if !row.CreatedAt.Before(since) {
			n++
		}
	}
	return n, nil
}

// Prune mirrors PruneTelegramLinkRequests: created_at < before AND (consumed
// or expired). A live, unexpired row is never pruned no matter how old
// before is -- the same shape as signupDouble.Prune, for the same table
// shape.
func (d *telegramLinkRepoDouble) Prune(_ context.Context, before time.Time) (int64, error) {
	var deleted int64
	for hash, row := range d.rows {
		expiredOrConsumed := row.ConsumedAt != nil || !row.ExpiresAt.After(d.clock.Now())
		if row.CreatedAt.Before(before) && expiredOrConsumed {
			delete(d.rows, hash)
			deleted++
		}
	}
	return deleted, nil
}

var _ usecase.TelegramLinkRepository = (*telegramLinkRepoDouble)(nil)

// --- TelegramAccountRepository -----------------------------------------

type telegramAccountRepoDouble struct {
	byChatID map[int64]string                   // chatID -> userID
	byUserID map[string]usecase.TelegramBinding // userID -> binding

	// failNextCreate arms a one-shot race for the next Create call. It
	// carries the binding a concurrent request is imagined to have already
	// committed: Create plants it into both maps (what a real UNIQUE
	// violation implies) and returns domain.ErrAlreadyExists, so a re-read
	// afterwards -- what Confirm's conflict handling does -- sees what a
	// real Postgres transaction would see after losing the race, even
	// though this call's own pre-checks, run before the race landed, saw
	// nothing.
	failNextCreate *usecase.TelegramBinding
}

func newTelegramAccountRepoDouble() *telegramAccountRepoDouble {
	return &telegramAccountRepoDouble{
		byChatID: map[int64]string{},
		byUserID: map[string]usecase.TelegramBinding{},
	}
}

func (d *telegramAccountRepoDouble) ByChatID(_ context.Context, chatID int64) (string, error) {
	userID, ok := d.byChatID[chatID]
	if !ok {
		return "", domain.ErrNotFound
	}
	return userID, nil
}

func (d *telegramAccountRepoDouble) ByUserID(_ context.Context, userID string) (usecase.TelegramBinding, error) {
	b, ok := d.byUserID[userID]
	if !ok {
		return usecase.TelegramBinding{}, domain.ErrNotFound
	}
	return b, nil
}

// failNextCreateWithConflict arms failNextCreate: the next Create call plants
// conflicting -- standing in for the row a concurrent request already
// committed -- and returns domain.ErrAlreadyExists instead of writing b.
// Every call after that succeeds normally again.
func (d *telegramAccountRepoDouble) failNextCreateWithConflict(conflicting usecase.TelegramBinding) {
	d.failNextCreate = &conflicting
}

// Create mirrors the two UNIQUEs telegram_accounts enforces in Postgres --
// one chat per user, one user per chat -- so a test exercising
// TelegramLinkService.Confirm against this double sees the same
// domain.ErrAlreadyExists a real database would return.
func (d *telegramAccountRepoDouble) Create(_ context.Context, b usecase.TelegramBinding) error {
	if d.failNextCreate != nil {
		conflicting := *d.failNextCreate
		d.failNextCreate = nil
		d.byUserID[conflicting.UserID] = conflicting
		d.byChatID[conflicting.ChatID] = conflicting.UserID
		return domain.ErrAlreadyExists
	}
	if _, ok := d.byUserID[b.UserID]; ok {
		return domain.ErrAlreadyExists
	}
	if _, ok := d.byChatID[b.ChatID]; ok {
		return domain.ErrAlreadyExists
	}
	// LinkedAt is assigned by the store, the same as the real repository's
	// DEFAULT now(): a caller-supplied value on b is ignored, never trusted.
	b.LinkedAt = time.Now()
	d.byUserID[b.UserID] = b
	d.byChatID[b.ChatID] = b.UserID
	return nil
}

// Delete is idempotent, same as the real repository: removing a binding
// that is not there is not an error.
func (d *telegramAccountRepoDouble) Delete(_ context.Context, userID string) error {
	b, ok := d.byUserID[userID]
	if !ok {
		return nil
	}
	delete(d.byUserID, userID)
	delete(d.byChatID, b.ChatID)
	return nil
}

// bind pre-populates a chat -> user binding, standing in for the binding
// SignupRepository.Provision writes inside its own transaction. It writes
// both maps directly, bypassing Create's uniqueness checks, since the
// tests calling it are setting up a fixture, not exercising binding rules.
func (d *telegramAccountRepoDouble) bind(chatID int64, userID string) {
	d.byChatID[chatID] = userID
	d.byUserID[userID] = usecase.TelegramBinding{UserID: userID, ChatID: chatID, LinkedAt: time.Now()}
}

// userForChat is test-only introspection standing in for reading
// telegram_accounts back after Admit's transaction commits: "" means no
// user is bound to this chat.
func (d *telegramAccountRepoDouble) userForChat(chatID int64) string {
	return d.byChatID[chatID]
}

var _ usecase.TelegramAccountRepository = (*telegramAccountRepoDouble)(nil)

// --- TelegramSender ------------------------------------------------------

// telegramSenderDouble stands in for *telegram.Client. Unlike mailerDouble
// it need not model an async send: TelegramAuthService.say calls it
// synchronously on the request path.
type telegramSenderDouble struct {
	sentTo map[int64]string // chatID -> most recently sent text
	calls  int              // every SendMessage attempt, failed or not
	err    error            // when set, SendMessage fails with it and records nothing
}

func newTelegramSenderDouble() *telegramSenderDouble {
	return &telegramSenderDouble{sentTo: map[int64]string{}}
}

func (d *telegramSenderDouble) SendMessage(_ context.Context, chatID int64, text string) error {
	d.calls++
	if d.err != nil {
		return d.err
	}
	d.sentTo[chatID] = text
	return nil
}

// lastTo returns the most recent message sent to chatID, or "" if none was.
func (d *telegramSenderDouble) lastTo(chatID int64) string {
	return d.sentTo[chatID]
}

var _ usecase.TelegramSender = (*telegramSenderDouble)(nil)

// defaultTestHouseholdID is the household every seedTelegramInvite variant
// in this fixture writes its invite against. Tests never assert on the
// household itself, only on what HandleStart says back to the chat.
const defaultTestHouseholdID = "household-1"

// --- PairingCodes ---------------------------------------------------------

// pairingCodesDouble draws a fixed four-digit code rather than a live
// random one, so a test can assert on it without an RNG in the way.
// crypto.PairCodes is the real implementation and carries its own test
// (paircode_test.go); this double only needs to hand Knock something to
// pass through.
type pairingCodesDouble struct{ code string }

func newPairingCodesDouble() *pairingCodesDouble { return &pairingCodesDouble{code: "4812"} }

func (d *pairingCodesDouble) NewCode() (string, error) { return d.code, nil }

var _ usecase.PairingCodes = (*pairingCodesDouble)(nil)

// --- InviteChats ------------------------------------------------------

// inviteChatsDouble stands in for TelegramAuthService on the two messages
// InviteService.NewLink causes, recording each call so a test can assert
// which chat was told what -- the "record, don't behave" shape this
// file's other -Double types use for a side-effecting port.
type inviteChatsDouble struct {
	signInChats       []int64
	signInUsers       []string
	cancelledChats    []int64
	failNextCancelled error
	failNextSignInErr error
}

func newInviteChatsDouble() *inviteChatsDouble { return &inviteChatsDouble{} }

// failNextSignIn arms a one-shot failure for Admit's post-commit send: the
// next SendSignIn call still records the chat and user it was asked to
// tell (the real send genuinely reached the network and failed after the
// fact, not before) but returns an error instead of nil, the same
// one-shot shape failNextSendLinkCancelled gives the other message.
func (d *inviteChatsDouble) failNextSignIn() {
	d.failNextSignInErr = errors.New("telegram is down")
}

func (d *inviteChatsDouble) SendSignIn(_ context.Context, chatID int64, userID string) error {
	d.signInChats = append(d.signInChats, chatID)
	d.signInUsers = append(d.signInUsers, userID)
	if d.failNextSignInErr != nil {
		err := d.failNextSignInErr
		d.failNextSignInErr = nil
		return err
	}
	return nil
}

// lastSignInChat is 0 if SendSignIn was never called -- 0 is not a real
// chat id, the same sentinel lastCancelledChat below uses for its own
// message.
func (d *inviteChatsDouble) lastSignInChat() int64 {
	if len(d.signInChats) == 0 {
		return 0
	}
	return d.signInChats[len(d.signInChats)-1]
}

// failNextSendLinkCancelled arms a one-shot failure: the next
// SendLinkCancelled call still records the chat it was asked to tell (the
// real send genuinely reached the network and failed after the fact, not
// before) but returns err instead of nil.
func (d *inviteChatsDouble) failNextSendLinkCancelled(err error) {
	d.failNextCancelled = err
}

func (d *inviteChatsDouble) SendLinkCancelled(_ context.Context, chatID int64) error {
	d.cancelledChats = append(d.cancelledChats, chatID)
	if d.failNextCancelled != nil {
		err := d.failNextCancelled
		d.failNextCancelled = nil
		return err
	}
	return nil
}

// lastCancelledChat is 0 if SendLinkCancelled was never called -- 0 is not
// a real chat id (migration 00021's invites_knock_chat_is_a_person requires
// one positive), the same sentinel InviteRepository.ReplaceToken itself
// uses for "nobody had knocked".
func (d *inviteChatsDouble) lastCancelledChat() int64 {
	if len(d.cancelledChats) == 0 {
		return 0
	}
	return d.cancelledChats[len(d.cancelledChats)-1]
}

var _ usecase.InviteChats = (*inviteChatsDouble)(nil)

// --- TelegramAuthService fixture ----------------------------------------

// telegramDoubles holds every double newTelegramAuthService wires together,
// so a test can reach into whichever one its assertion needs.
type telegramDoubles struct {
	links      *telegramLinkRepoDouble
	accounts   *telegramAccountRepoDouble
	magicLinks *magicLinkDouble
	signups    *signupDouble
	sender     *telegramSenderDouble
	// invites is the invite repository double behind TelegramAuthDeps'
	// InviteKnocker -- see newTelegramAuthService's own comment for why the
	// knocker itself is a real *usecase.InviteService built over this same
	// double, rather than a double of InviteKnocker directly.
	invites *inviteDouble
	tokens  *seqTokens
	clock   *fixedClock
}

// newTelegramAuthService builds a TelegramAuthService over its own set of
// in-memory doubles, separate from the fixtures auth_test.go and
// signup_test.go use, because TelegramAuthService is the one caller that
// needs a TelegramLinkRepository and TelegramAccountRepository alongside a
// MagicLinkRepository and a SignupRepository all at once.
//
// The clock is seeded to real wall-clock time, not an arbitrary fixed date
// like this file's other fixtures: several tests in telegram_auth_test.go
// compute nonce expiry with time.Now() directly (two mint from a bare
// function value with no *testing.T in scope), so this fixture's "now"
// must agree with real time for "10 minutes from now" and "1 minute ago"
// to land on the correct side of live/expired.
func newTelegramAuthService(t *testing.T) (*usecase.TelegramAuthService, *telegramDoubles) {
	t.Helper()

	clock := &fixedClock{now: time.Now()}
	tokens := &seqTokens{}

	users := newUserDouble()
	members := newMembershipDouble(users)
	users.setMembers(members)
	households := newHouseholdDouble()
	spaces := newSpaceDouble()
	notifications := newNotificationDouble()

	links := newTelegramLinkRepoDouble(clock, tokens)
	accounts := newTelegramAccountRepoDouble()
	magicLinks := newMagicLinkDouble(clock, users)
	signups := newSignupDouble(clock, households, users, members, spaces, notifications)
	sender := newTelegramSenderDouble()

	// InviteKnocker's only real implementation is *usecase.InviteService
	// (see InviteKnocker's doc comment), so the double is built one layer down,
	// at InviteRepository, and handed to a real InviteService -- exactly
	// the shape main.go wires accounts and codes into.
	invites := newInviteDouble(clock, users, members, accounts)
	invites.tokens = tokens
	invites.setFamilyName(defaultTestHouseholdID, "Oentoro")
	codes := newPairingCodesDouble()
	inviteSvc := usecase.NewInviteService(usecase.InviteDeps{
		Usage:    newUsageDouble(),
		Invites:  invites,
		Codes:    codes,
		Accounts: accounts,
		Tokens:   tokens,
		Clock:    clock,
	})

	svc := usecase.NewTelegramAuthService(usecase.TelegramAuthDeps{
		Links:       links,
		Accounts:    accounts,
		MagicLinks:  magicLinks,
		Signups:     signups,
		Sender:      sender,
		Tokens:      tokens,
		Clock:       clock,
		BaseURL:     "http://localhost:5173",
		BotUsername: "HearthBot",
		Invites:     inviteSvc,
	})

	return svc, &telegramDoubles{
		links: links, accounts: accounts, magicLinks: magicLinks,
		signups: signups, sender: sender, invites: invites, tokens: tokens, clock: clock,
	}
}

// seedTelegramInvite writes a live Telegram invite directly through the
// invite repository double -- bypassing InviteService.CreateTelegram,
// already exercised in invite_test.go -- and returns the raw token
// HandleStart is tapped with.
func (d *telegramDoubles) seedTelegramInvite(t *testing.T, householdID, name string) string {
	t.Helper()
	raw, hash, err := d.tokens.NewToken()
	if err != nil {
		t.Fatalf("NewToken: %v", err)
	}
	if _, err := d.invites.CreateTelegram(context.Background(), householdID, name, domain.RoleOwner,
		domain.AllCapabilities(), hash, "inviter-1", d.clock.Now().Add(24*time.Hour)); err != nil {
		t.Fatalf("CreateTelegram: %v", err)
	}
	return raw
}

// seedExpiredTelegramInvite is seedTelegramInvite with an expiry already in
// the past, for the "expired" case in the one-bland-reply matrix.
func (d *telegramDoubles) seedExpiredTelegramInvite(t *testing.T) string {
	t.Helper()
	raw, hash, err := d.tokens.NewToken()
	if err != nil {
		t.Fatalf("NewToken: %v", err)
	}
	if _, err := d.invites.CreateTelegram(context.Background(), defaultTestHouseholdID, "Christine", domain.RoleOwner,
		domain.AllCapabilities(), hash, "inviter-1", d.clock.Now().Add(-time.Hour)); err != nil {
		t.Fatalf("CreateTelegram: %v", err)
	}
	return raw
}

// seedEmailInvite writes an ordinary email-channel invite, for the
// "wrong channel" case in the one-bland-reply matrix: RecordKnock's own
// guard requires channel = 'telegram', so tapping an email invite's token
// must refuse exactly like an unknown one.
func (d *telegramDoubles) seedEmailInvite(t *testing.T) string {
	t.Helper()
	raw, hash, err := d.tokens.NewToken()
	if err != nil {
		t.Fatalf("NewToken: %v", err)
	}
	if _, err := d.invites.Create(context.Background(), defaultTestHouseholdID, "christine@example.com", "Christine",
		domain.RoleOwner, domain.AllCapabilities(), hash, "inviter-1", d.clock.Now().Add(7*24*time.Hour)); err != nil {
		t.Fatalf("Create: %v", err)
	}
	return raw
}

// seedAcceptedTelegramInvite is seedTelegramInvite plus stamping the row
// accepted, for the "already accepted" case in the one-bland-reply matrix.
// It reaches into the row directly rather than going through Accept, which
// refuses a Telegram-channel invite outright (see InviteService.Accept) --
// this double's own accepted_at is what RecordKnock's guard actually reads.
func (d *telegramDoubles) seedAcceptedTelegramInvite(t *testing.T) string {
	t.Helper()
	raw := d.seedTelegramInvite(t, defaultTestHouseholdID, "Christine")
	row, ok := d.invites.rows[string(d.tokens.HashToken(raw))]
	if !ok {
		t.Fatal("seeded invite vanished")
	}
	now := d.clock.Now()
	row.AcceptedAt = &now
	return raw
}

// seedBoundChat binds a fresh chat id to some Hearth user, standing in for
// an account this chat already belongs to (a prior sign-up or link), and
// returns the chat id -- the one case an invite knock answers with
// something other than the bland dead-link reply.
func (d *telegramDoubles) seedBoundChat(t *testing.T) int64 {
	t.Helper()
	const boundChatID = int64(600001)
	d.accounts.bind(boundChatID, "user-already-bound")
	return boundChatID
}

// seedSignInNonce mints an ordinary sign-in nonce -- the payload
// HandleStart's non-inv_ branch has always handled -- so a test can prove
// that branch is unchanged.
func (d *telegramDoubles) seedSignInNonce(t *testing.T) string {
	t.Helper()
	return d.links.mintLive(t, time.Now().Add(10*time.Minute))
}

// --- TelegramLinkService fixture -----------------------------------------

// telegramLinkDoubles holds every double newTelegramLinkService wires
// together, so a test can reach into whichever one its assertion needs.
type telegramLinkDoubles struct {
	links    *telegramLinkRepoDouble
	accounts *telegramAccountRepoDouble
	users    *userDouble
	tokens   *seqTokens
	clock    *fixedClock
}

// newTelegramLinkService builds a TelegramLinkService over its own set of
// in-memory doubles: this service needs a UserRepository (Unlink's lockout
// check) and neither a MagicLinkRepository nor a SignupRepository, unlike
// TelegramAuthService.
//
// It pre-creates one user with an email, landing on id "user-1"
// (userDouble.Create's counter) -- the id every test below relies on
// already existing, with an email to fall back on.
// TestUnlinkRefusesAnAccountWithNoEmail adds its own credential-less user
// under a different id.
func newTelegramLinkService(t *testing.T) (*usecase.TelegramLinkService, *telegramLinkDoubles) {
	t.Helper()

	clock := &fixedClock{now: time.Now()}
	tokens := &seqTokens{}

	users := newUserDouble()
	users.mustCreate(t, "andreas@hearth.family", "", "Andreas") // becomes "user-1"

	links := newTelegramLinkRepoDouble(clock, tokens)
	accounts := newTelegramAccountRepoDouble()

	svc := usecase.NewTelegramLinkService(usecase.TelegramLinkDeps{
		Links:       links,
		Accounts:    accounts,
		Users:       users,
		Tokens:      tokens,
		Clock:       clock,
		BotUsername: "HearthBot",
	})

	return svc, &telegramLinkDoubles{links: links, accounts: accounts, users: users, tokens: tokens, clock: clock}
}

// --- Platform admin doubles: PlatformAdminRepository, FeatureFlagRepository,
// AdminAuditRepository, AdminReauthAttemptRepository -----------------------
//
// The household-scoped LoginAttemptRepository double these reuse for
// TestAdminReauthFailuresStayOutOfTheHouseholdLedger is loginAttemptDouble,
// above -- there is no separate "fakeLoginAttemptRepo" here, because a second
// one under a different name would be exactly the duplicate this file's
// fakes are meant to avoid.

// fakeAdminRepo is PlatformAdminRepository: a set of user ids that are
// platform admins, keyed the same way the real admin_platform table is (by
// user_id, its primary key).
type fakeAdminRepo struct {
	admins map[string]domain.PlatformAdmin
}

func newFakeAdminRepo() *fakeAdminRepo {
	return &fakeAdminRepo{admins: map[string]domain.PlatformAdmin{}}
}

func (d *fakeAdminRepo) Get(_ context.Context, userID string) (domain.PlatformAdmin, error) {
	a, ok := d.admins[userID]
	if !ok {
		return domain.PlatformAdmin{}, domain.ErrNotFound
	}
	return a, nil
}

func (d *fakeAdminRepo) Grant(_ context.Context, userID, note string) error {
	d.admins[userID] = domain.PlatformAdmin{UserID: userID, Note: note}
	return nil
}

func (d *fakeAdminRepo) Revoke(_ context.Context, userID string) error {
	delete(d.admins, userID)
	return nil
}

func (d *fakeAdminRepo) List(_ context.Context) ([]usecase.PlatformAdminListing, error) {
	out := make([]usecase.PlatformAdminListing, 0, len(d.admins))
	for _, a := range d.admins {
		out = append(out, usecase.PlatformAdminListing{UserID: a.UserID, Note: a.Note, CreatedAt: a.CreatedAt})
	}
	return out, nil
}

var _ usecase.PlatformAdminRepository = (*fakeAdminRepo)(nil)

// fakeFlagRepo is FeatureFlagRepository. The two layers are separate maps,
// matching the two-table shape (feature_flags for global,
// household_feature_flags for per-household) the real repository sits
// over -- a single map with a magic "" for global would hide bugs
// domain.ResolveFlags is meant to catch.
type fakeFlagRepo struct {
	global    map[string]bool
	household map[string]map[string]bool // householdID -> key -> enabled
}

func newFakeFlagRepo() *fakeFlagRepo {
	return &fakeFlagRepo{global: map[string]bool{}, household: map[string]map[string]bool{}}
}

func (d *fakeFlagRepo) OverridesFor(_ context.Context, householdID string) (map[string]bool, map[string]bool, error) {
	return d.global, d.household[householdID], nil
}

func (d *fakeFlagRepo) GlobalOverrides(_ context.Context) (map[string]bool, error) {
	return d.global, nil
}

func (d *fakeFlagRepo) AllHouseholdOverrides(_ context.Context) ([]usecase.HouseholdFlagOverride, error) {
	var out []usecase.HouseholdFlagOverride
	for householdID, overrides := range d.household {
		for key, enabled := range overrides {
			out = append(out, usecase.HouseholdFlagOverride{HouseholdID: householdID, Key: key, Enabled: enabled})
		}
	}
	return out, nil
}

func (d *fakeFlagRepo) SetGlobal(_ context.Context, key string, enabled bool, _ string) error {
	d.global[key] = enabled
	return nil
}

func (d *fakeFlagRepo) SetHousehold(_ context.Context, householdID, key string, enabled bool, _ string) error {
	if d.household[householdID] == nil {
		d.household[householdID] = map[string]bool{}
	}
	d.household[householdID][key] = enabled
	return nil
}

func (d *fakeFlagRepo) ClearHousehold(_ context.Context, householdID, key string) error {
	delete(d.household[householdID], key)
	return nil
}

var _ usecase.FeatureFlagRepository = (*fakeFlagRepo)(nil)

// fakeAuditRepo is AdminAuditRepository: it keeps every recorded entry, in
// order, so a test can read back what was written.
type fakeAuditRepo struct {
	entries []usecase.AdminAuditEntry
}

func newFakeAuditRepo() *fakeAuditRepo { return &fakeAuditRepo{} }

func (d *fakeAuditRepo) Record(_ context.Context, entry usecase.AdminAuditEntry) error {
	d.entries = append(d.entries, entry)
	return nil
}

var _ usecase.AdminAuditRepository = (*fakeAuditRepo)(nil)

// reauthAttemptRecord is one row of fakeReauthAttemptRepo's ledger -- the
// admin surface's own lockout table, kept by userID rather than by
// household, unlike attemptRecord above.
type reauthAttemptRecord struct {
	ID        string
	UserID    string
	Succeeded bool
	At        time.Time
}

// fakeReauthAttemptRepo is AdminReauthAttemptRepository: the same shape as
// loginAttemptDouble, keyed by userID instead of householdID, because the
// admin re-auth lockout is per-operator, not per-household (see
// domain.ErrAdminLocked's doc comment). It locks every method for the same
// reason loginAttemptDouble does.
type fakeReauthAttemptRepo struct {
	mu      sync.Mutex
	records []reauthAttemptRecord
	nextID  int
}

func newFakeReauthAttemptRepo() *fakeReauthAttemptRepo { return &fakeReauthAttemptRepo{} }

func (d *fakeReauthAttemptRepo) Record(_ context.Context, userID string, succeeded bool, at time.Time) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.records = append(d.records, reauthAttemptRecord{UserID: userID, Succeeded: succeeded, At: at})
	return nil
}

// ReserveFailure mirrors the real repository, including its "at >= since"
// comparison, which is not the strict one login_attempts uses.
func (d *fakeReauthAttemptRepo) ReserveFailure(_ context.Context, userID string, at, since time.Time) (usecase.FailureReservation, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	var earlier []time.Time
	for _, r := range d.records {
		if r.Succeeded || r.UserID != userID || r.At.Before(since) {
			continue
		}
		earlier = append(earlier, r.At)
	}
	d.nextID++
	id := fmt.Sprintf("reauth-attempt-%d", d.nextID)
	earlier = newestFailures(earlier)
	d.records = append(d.records, reauthAttemptRecord{ID: id, UserID: userID, At: at})
	return usecase.FailureReservation{ID: id, Earlier: earlier}, nil
}

func (d *fakeReauthAttemptRepo) Withdraw(_ context.Context, attemptID string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	kept := make([]reauthAttemptRecord, 0, len(d.records))
	for _, r := range d.records {
		if r.ID == attemptID && !r.Succeeded {
			continue
		}
		kept = append(kept, r)
	}
	d.records = kept
	return nil
}

// failureCount is how many failed attempts are on record for userID.
func (d *fakeReauthAttemptRepo) failureCount(userID string) int {
	d.mu.Lock()
	defer d.mu.Unlock()
	n := 0
	for _, r := range d.records {
		if r.UserID == userID && !r.Succeeded {
			n++
		}
	}
	return n
}

func (d *fakeReauthAttemptRepo) ClearFailures(_ context.Context, userID string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	kept := make([]reauthAttemptRecord, 0, len(d.records))
	for _, r := range d.records {
		if r.UserID == userID && !r.Succeeded {
			continue
		}
		kept = append(kept, r)
	}
	d.records = kept
	return nil
}

var _ usecase.AdminReauthAttemptRepository = (*fakeReauthAttemptRepo)(nil)

// --- AgreementRepository ---------------------------------------------

// agreementRepoDouble is the in-memory AgreementRepository every
// AgreementService test runs against. It implements every port method,
// including ones no test calls (Liskov, CLAUDE.md), and honours the
// refusals the real one makes: a caller must never need to know which
// implementation it holds. writes counts only calls that actually changed
// a row, so "refused" is distinguishable from "refused eventually" -- the
// counter the one-owner test depends on.
//
// Wire setMembers, or Sign can never complete a set: completion requires
// counting every CURRENT owner through memberships, the same way the real
// transaction does.
type agreementRepoDouble struct {
	sections   []usecase.AgreementSectionRecord
	agreements []usecase.AgreementRecord
	// removed is the removed_at stamp: removal never deletes the row, it
	// keeps the stamp and reads filter it out. It lives in a side map
	// because AgreementRecord is the LIVE shape and carries no removed_at
	// -- the port's contract, not an omission.
	removed   map[string]time.Time
	proposals []*usecase.AgreementProposalRecord
	members   *membershipDouble
	writes    int
	// lastWithdrawBy is the byMembershipID the service last handed over, set
	// before any refusal. The service must never branch on that id -- the
	// proposer check belongs to the handler -- and this is the only way a
	// test can see whether it did.
	lastWithdrawBy string
	n              int
}

var agreementSeedAt = time.Date(2026, 7, 1, 9, 0, 0, 0, time.UTC)

func newAgreementRepoDouble() *agreementRepoDouble {
	return &agreementRepoDouble{removed: map[string]time.Time{}}
}

func (d *agreementRepoDouble) setMembers(m *membershipDouble) { d.members = m }
func (d *agreementRepoDouble) id(kind string) string          { d.n++; return fmt.Sprintf("%s-%d", kind, d.n) }

func (d *agreementRepoDouble) seedSection(name string) usecase.AgreementSectionRecord {
	s := usecase.AgreementSectionRecord{ID: d.id("section"), Name: name, CreatedAt: agreementSeedAt}
	d.sections = append(d.sections, s)
	return s
}

func (d *agreementRepoDouble) seedAgreement(sectionID, body string) usecase.AgreementRecord {
	a := usecase.AgreementRecord{ID: d.id("agreement"), SectionID: sectionID, Body: body,
		AddedByProposalID: "seeded", CreatedAt: agreementSeedAt}
	d.agreements = append(d.agreements, a)
	return a
}

// seedProposal writes one row at any of the four statuses, always proposed by
// m1: the version test needs all four, since count(accepted) and count(*)
// agree on anything less. Edits and removes are made through Propose in the
// tests that need them, so they arrive with the section the target gave them.
func (d *agreementRepoDouble) seedProposal(status, kind, sectionID, body string,
	resolvedAt *time.Time, signers ...string) *usecase.AgreementProposalRecord {
	p := &usecase.AgreementProposalRecord{ID: d.id("proposal"), Kind: kind, Status: status,
		SectionID: sectionID, Body: body, ProposedByMembershipID: "m1", CreatedAt: agreementSeedAt,
		ResolvedAt: resolvedAt, SignedByMembershipIDs: signers}
	d.proposals = append(d.proposals, p)
	return p
}

func (d *agreementRepoDouble) Document(_ context.Context, _ string) (usecase.AgreementDocument, error) {
	doc := usecase.AgreementDocument{
		Sections:   append([]usecase.AgreementSectionRecord{}, d.sections...),
		Agreements: make([]usecase.AgreementRecord, 0, len(d.agreements)),
		Open:       []usecase.AgreementProposalRecord{},
		Accepted:   []usecase.AgreementProposalRecord{},
	}
	for _, a := range d.agreements {
		if _, gone := d.removed[a.ID]; gone {
			continue // removed_at IS NULL, which belongs in SQL and never in a caller
		}
		doc.Agreements = append(doc.Agreements, a)
	}
	for _, p := range d.proposals {
		switch p.Status {
		case "pending", "parked":
			doc.Open = append(doc.Open, *p)
		case "accepted":
			doc.Accepted = append(doc.Accepted, *p)
		}
		// withdrawn lands in neither slice, excluded in SQL by the real one.
	}
	// Accepted is resolved_at asc, which is NOT creation order: two proposals
	// created A then B can be accepted B then A, and the version a change
	// produced is its position in THIS order. Open keeps insertion order,
	// which is created_at asc because every seeded row shares a timestamp.
	sort.SliceStable(doc.Accepted, func(i, j int) bool {
		l, r := doc.Accepted[i].ResolvedAt, doc.Accepted[j].ResolvedAt
		if l == nil || r == nil {
			return false
		}
		return l.Before(*r)
	})
	return doc, nil
}

func (d *agreementRepoDouble) Proposal(_ context.Context, _, proposalID string) (usecase.AgreementProposalRecord, error) {
	for _, p := range d.proposals {
		if p.ID == proposalID {
			return *p, nil
		}
	}
	return usecase.AgreementProposalRecord{}, domain.ErrNotFound
}

func (d *agreementRepoDouble) CreateSection(_ context.Context, _, name string,
	createdAt time.Time) (usecase.AgreementSectionRecord, error) {
	for _, s := range d.sections {
		if s.Name == name {
			return usecase.AgreementSectionRecord{}, domain.ErrAgreementSectionNameTaken
		}
	}
	d.writes++
	s := usecase.AgreementSectionRecord{ID: d.id("section"), Name: name, CreatedAt: createdAt}
	d.sections = append(d.sections, s)
	return s, nil
}

// CreateSections is ON CONFLICT DO NOTHING then a read-back: a name already
// there is skipped without a write, and every name asked for comes back,
// which is how the caller proves all four landed.
func (d *agreementRepoDouble) CreateSections(ctx context.Context, householdID string, names []string,
	createdAt time.Time) ([]usecase.AgreementSectionRecord, error) {
	out := make([]usecase.AgreementSectionRecord, 0, len(names))
	for _, name := range names {
		s, err := d.CreateSection(ctx, householdID, name, createdAt)
		if err != nil {
			for _, existing := range d.sections {
				if existing.Name == name {
					s = existing
				}
			}
		}
		out = append(out, s)
	}
	return out, nil
}

// CreateProposal writes the proposal row AND the proposer's implicit
// signature as one unit, so writes moves by one and not two. For an edit
// or a remove it verifies the target BEFORE counting a write and copies
// the target's section onto the proposal -- what the real statement does,
// and what makes Validate's refusal of a caller-supplied section safe
// rather than lossy.
func (d *agreementRepoDouble) CreateProposal(_ context.Context,
	in usecase.AgreementProposalWrite) (usecase.AgreementProposalRecord, error) {
	sectionID := in.SectionID
	if in.Kind != "add" {
		target, err := d.liveAgreement(in.TargetAgreementID)
		if err != nil {
			return usecase.AgreementProposalRecord{}, err
		}
		if target.Body != in.PreviousBody {
			return usecase.AgreementProposalRecord{}, domain.ErrAgreementChanged
		}
		sectionID = target.SectionID
	}
	d.writes++
	p := &usecase.AgreementProposalRecord{ID: d.id("proposal"), Kind: in.Kind, Status: "pending",
		SectionID: sectionID, TargetAgreementID: in.TargetAgreementID, Body: in.Body,
		PreviousBody: in.PreviousBody, Note: in.Note, ProposedByMembershipID: in.ProposedByMembershipID,
		CreatedAt: in.CreatedAt, SignedByMembershipIDs: []string{in.ProposedByMembershipID}}
	d.proposals = append(d.proposals, p)
	return *p, nil
}

// Sign completes only when every CURRENT owner has signed and there are at
// least MinAgreementOwners of them -- what the real transaction counts inside
// itself. The target check is step 2 and runs before the signature of step 3,
// because after step 4 a middle signer's agreement is recorded against
// wording that has already moved.
func (d *agreementRepoDouble) Sign(ctx context.Context,
	in usecase.AgreementSignatureWrite) (usecase.AgreementProposalRecord, error) {
	p, err := d.open(in.ProposalID)
	if err != nil {
		return usecase.AgreementProposalRecord{}, err
	}
	var target usecase.AgreementRecord
	if p.Kind != "add" {
		target, err = d.liveAgreement(p.TargetAgreementID)
		if err != nil {
			return usecase.AgreementProposalRecord{}, err
		}
		if target.Body != p.PreviousBody {
			return usecase.AgreementProposalRecord{}, domain.ErrAgreementChanged
		}
	}
	// Step 3's INSERT selects the signer through memberships (this
	// household, role = 'owner'); zero rows there is ErrForbidden, the
	// backstop behind requireOwner. No current test needs it, and it is
	// here anyway: a double that skips a refusal its port documents is a
	// double a caller can pass and the real thing cannot.
	signerIsOwner, err := d.isOwner(ctx, in.HouseholdID, in.MembershipID)
	if err != nil {
		return usecase.AgreementProposalRecord{}, err
	}
	if !signerIsOwner {
		return usecase.AgreementProposalRecord{}, domain.ErrForbidden
	}
	d.writes++
	if !signedBy(p.SignedByMembershipIDs, in.MembershipID) {
		p.SignedByMembershipIDs = append(p.SignedByMembershipIDs, in.MembershipID)
	}
	views, err := d.members.List(ctx, in.HouseholdID)
	if err != nil {
		return usecase.AgreementProposalRecord{}, err
	}
	var owners, signed int
	for _, v := range views {
		if v.Membership.Role != domain.RoleOwner {
			continue
		}
		owners++
		if signedBy(p.SignedByMembershipIDs, v.Membership.ID) {
			signed++
		}
	}
	if owners < domain.MinAgreementOwners || signed != owners {
		return *p, nil // not complete: commit here, status unchanged
	}
	// Step 5, in a switch with a refusing default. An edit is a remove and an
	// add together, so the agreement's ID CHANGES and the new row sorts last
	// in its section -- exactly where created_at, id puts it in the real one.
	switch p.Kind {
	case "add":
		d.addAgreement(p, in.At)
	case "edit":
		d.removed[target.ID] = in.At
		d.addAgreement(p, in.At)
	case "remove":
		d.removed[target.ID] = in.At
	default:
		return usecase.AgreementProposalRecord{}, domain.ErrUnknownAgreementProposalKind
	}
	at := in.At
	p.Status, p.ResolvedAt = "accepted", &at
	return *p, nil
}

func (d *agreementRepoDouble) addAgreement(p *usecase.AgreementProposalRecord, at time.Time) {
	d.agreements = append(d.agreements, usecase.AgreementRecord{ID: d.id("agreement"),
		SectionID: p.SectionID, Body: p.Body, AddedByProposalID: p.ID, CreatedAt: at})
}

func (d *agreementRepoDouble) Park(_ context.Context, _, proposalID, note string,
	_ time.Time) (usecase.AgreementProposalRecord, error) {
	p, err := d.open(proposalID)
	if err != nil {
		return usecase.AgreementProposalRecord{}, err
	}
	d.writes++
	p.Status, p.ParkNote = "parked", note
	return *p, nil
}

// Withdraw runs the port's four legs in order: gone, resolved, then the
// WHERE clause's backstop -- proposer-only until the proposer is no longer
// an owner here. The backstop is here rather than in the service because a
// caller must never need to know which implementation it holds, and
// because it lets a test prove the SERVICE was not the thing that decided.
func (d *agreementRepoDouble) Withdraw(ctx context.Context, householdID, proposalID,
	byMembershipID string, at time.Time) (usecase.AgreementProposalRecord, error) {
	d.lastWithdrawBy = byMembershipID
	p, err := d.open(proposalID)
	if err != nil {
		return usecase.AgreementProposalRecord{}, err
	}
	if byMembershipID != p.ProposedByMembershipID {
		stillOwner, err := d.isOwner(ctx, householdID, p.ProposedByMembershipID)
		if err != nil {
			return usecase.AgreementProposalRecord{}, err
		}
		if stillOwner {
			return usecase.AgreementProposalRecord{}, domain.ErrForbidden
		}
	}
	d.writes++
	stamp := at
	p.Status, p.ResolvedAt = "withdrawn", &stamp
	return *p, nil
}

// open is the guarded UPDATE's WHERE clause and its first two diagnose legs:
// gone is ErrNotFound, resolved is ErrAgreementNotOpen, and NEITHER
// increments writes -- or a refusal is indistinguishable from a write.
func (d *agreementRepoDouble) open(proposalID string) (*usecase.AgreementProposalRecord, error) {
	for _, p := range d.proposals {
		if p.ID != proposalID {
			continue
		}
		status, err := domain.ParseAgreementProposalStatus(p.Status)
		if err != nil {
			return nil, err
		}
		if !status.IsOpen() {
			return nil, domain.ErrAgreementNotOpen
		}
		return p, nil
	}
	return nil, domain.ErrNotFound
}

// liveAgreement is step 2's SELECT ... FOR UPDATE minus the lock. A target
// that is gone, removed or reworded is ErrAgreementChanged and never
// ErrNotFound: "it vanished" and "someone changed it" are the same answer to
// the caller, and a different answer from "no such proposal".
func (d *agreementRepoDouble) liveAgreement(id string) (usecase.AgreementRecord, error) {
	for _, a := range d.agreements {
		if a.ID != id {
			continue
		}
		if _, gone := d.removed[a.ID]; gone {
			return usecase.AgreementRecord{}, domain.ErrAgreementChanged
		}
		return a, nil
	}
	return usecase.AgreementRecord{}, domain.ErrAgreementChanged
}

func (d *agreementRepoDouble) isOwner(ctx context.Context, householdID, membershipID string) (bool, error) {
	views, err := d.members.List(ctx, householdID)
	if err != nil {
		return false, err
	}
	for _, v := range views {
		if v.Membership.ID == membershipID && v.Membership.Role == domain.RoleOwner {
			return true, nil
		}
	}
	return false, nil
}

func signedBy(ids []string, id string) bool {
	for _, got := range ids {
		if got == id {
			return true
		}
	}
	return false
}

var _ usecase.AgreementRepository = (*agreementRepoDouble)(nil)

// apiTokenDouble is APITokenRepository in memory. Live means not revoked;
// expiry is checked against the clock a test hands it (nil clock: never
// expires), mirroring GetLiveAPIToken's WHERE clause.
type apiTokenDouble struct {
	rows   map[string]*domain.APIToken // keyed by string(tokenHash)
	clock  *fixedClock
	nextID int
}

func newAPITokenDouble() *apiTokenDouble { return &apiTokenDouble{rows: map[string]*domain.APIToken{}} }

func (d *apiTokenDouble) Create(_ context.Context, tokenHash []byte, prefix string, t domain.APIToken) (domain.APIToken, error) {
	d.nextID++
	t.ID = fmt.Sprintf("tok-%d", d.nextID)
	t.Prefix = prefix
	if d.clock != nil {
		t.CreatedAt = d.clock.Now()
	}
	d.rows[string(tokenHash)] = &t
	return t, nil
}

func (d *apiTokenDouble) ByTokenHash(_ context.Context, tokenHash []byte) (domain.APIToken, error) {
	t, ok := d.rows[string(tokenHash)]
	if !ok || t.RevokedAt != nil || (d.clock != nil && !t.ExpiresAt.After(d.clock.Now())) {
		return domain.APIToken{}, domain.ErrNotFound
	}
	return *t, nil
}

func (d *apiTokenDouble) ListForUser(_ context.Context, userID string) ([]domain.APIToken, error) {
	var out []domain.APIToken
	for _, t := range d.rows {
		if t.UserID == userID && t.RevokedAt != nil == false {
			out = append(out, *t)
		}
	}
	return out, nil
}

func (d *apiTokenDouble) Revoke(_ context.Context, userID, tokenID string) error {
	for _, t := range d.rows {
		if t.ID == tokenID && t.UserID == userID && t.RevokedAt == nil {
			now := time.Now()
			t.RevokedAt = &now
			return nil
		}
	}
	return domain.ErrNotFound
}

func (d *apiTokenDouble) Prune(context.Context, time.Time) (int64, error) { return 0, nil }

func (d *apiTokenDouble) RevokeAllForUser(_ context.Context, userID string) error {
	for _, t := range d.rows {
		if t.UserID == userID && t.RevokedAt == nil {
			now := time.Now()
			t.RevokedAt = &now
		}
	}
	return nil
}

// accessRevokerDouble stands in for the one-transaction AccessRevoker. It
// ends the person's sessions and tokens in the same doubles the fixture
// already reads, so existing "were they signed out" assertions keep working,
// and records each call so a test can check which chat rule was chosen.
// failNext makes the next call fail having changed nothing, as the real
// transaction would.
type accessRevokerDouble struct {
	sessions *sessionDouble
	tokens   *apiTokenDouble
	calls    []revokeCall
	failErr  error
}

type revokeCall struct {
	UserID string
	Chat   usecase.ChatRule
}

func newAccessRevokerDouble(sessions *sessionDouble, tokens *apiTokenDouble) *accessRevokerDouble {
	return &accessRevokerDouble{sessions: sessions, tokens: tokens}
}

func (d *accessRevokerDouble) failNext(err error) { d.failErr = err }

func (d *accessRevokerDouble) RevokeAccess(ctx context.Context, userID string, chat usecase.ChatRule) error {
	if d.failErr != nil {
		err := d.failErr
		d.failErr = nil
		return err
	}
	if chat != usecase.RevokeChat && chat != usecase.KeepChat {
		return fmt.Errorf("unknown chat rule %d", chat)
	}
	d.calls = append(d.calls, revokeCall{UserID: userID, Chat: chat})
	if err := d.sessions.RevokeAllForUser(ctx, userID); err != nil {
		return err
	}
	return d.tokens.RevokeAllForUser(ctx, userID)
}

func (d *apiTokenDouble) Touch(_ context.Context, tokenID string, at time.Time) error {
	for _, t := range d.rows {
		if t.ID == tokenID {
			t.LastUsedAt = &at
		}
	}
	return nil
}

func (d *apiTokenDouble) liveCount(userID string) int {
	n := 0
	for _, t := range d.rows {
		if t.UserID == userID && t.RevokedAt == nil {
			n++
		}
	}
	return n
}

// --- Cashflow ------------------------------------------------------------

// cashflowRowsDouble is the in-memory CashflowRowReader. Rows are returned
// exactly as planted, so a test controls their order.
type cashflowRowsDouble struct{ rows []usecase.CashflowRow }

func (d *cashflowRowsDouble) Rows(context.Context, string) ([]usecase.CashflowRow, error) {
	return d.rows, nil
}

// cashflowConfirmationDouble is the in-memory CashflowConfirmationRepository.
// Like the real one, the first confirmation of a month is the one kept.
type cashflowConfirmationDouble struct {
	rows        []usecase.CashflowConfirmation
	calls       int    // every Confirm and Unconfirm, to prove a refusal never reached it
	lastMembers string // the membership id the last Confirm received
}

func (d *cashflowConfirmationDouble) List(context.Context, string) ([]usecase.CashflowConfirmation, error) {
	return d.rows, nil
}

func (d *cashflowConfirmationDouble) Confirm(_ context.Context, _ string, month time.Time, membershipID string, at time.Time) (usecase.CashflowConfirmation, error) {
	d.calls++
	d.lastMembers = membershipID
	for _, row := range d.rows {
		if row.Month.Equal(month) {
			return row, nil
		}
	}
	row := usecase.CashflowConfirmation{Month: month, ConfirmedByName: "Someone", ConfirmedAt: at}
	d.rows = append(d.rows, row)
	return row, nil
}

func (d *cashflowConfirmationDouble) Unconfirm(_ context.Context, _ string, month time.Time) error {
	d.calls++
	for i, row := range d.rows {
		if row.Month.Equal(month) {
			d.rows = append(d.rows[:i], d.rows[i+1:]...)
			break
		}
	}
	return nil
}

// fakeBudgetPresetRepo is the in-memory BudgetPresetRepository. It honours
// the port's contract where a service test depends on it: every call is
// scoped by household, a missing id is domain.ErrNotFound, and a name another
// preset holds, ignoring case, is domain.ErrBudgetPresetNameTaken. writes
// counts every Create, Replace, Rename and Delete that reached it, so a test
// can prove a refusal happened before any write.
type fakeBudgetPresetRepo struct {
	presets map[string]domain.BudgetPreset
	nextID  int
	writes  int
}

func newFakeBudgetPresetRepo() *fakeBudgetPresetRepo {
	return &fakeBudgetPresetRepo{presets: map[string]domain.BudgetPreset{}}
}

func (r *fakeBudgetPresetRepo) nameTaken(householdID, exceptID, name string) bool {
	for _, p := range r.presets {
		if p.HouseholdID == householdID && p.ID != exceptID && strings.EqualFold(p.Name, name) {
			return true
		}
	}
	return false
}

func (r *fakeBudgetPresetRepo) List(_ context.Context, householdID string) ([]domain.BudgetPreset, error) {
	out := []domain.BudgetPreset{}
	for _, p := range r.presets {
		if p.HouseholdID == householdID {
			out = append(out, p)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	return out, nil
}

func (r *fakeBudgetPresetRepo) Get(_ context.Context, householdID, presetID string) (domain.BudgetPreset, error) {
	p, ok := r.presets[presetID]
	if !ok || p.HouseholdID != householdID {
		return domain.BudgetPreset{}, domain.ErrNotFound
	}
	return p, nil
}

func (r *fakeBudgetPresetRepo) Create(_ context.Context, p domain.BudgetPreset) (domain.BudgetPreset, error) {
	r.writes++
	if r.nameTaken(p.HouseholdID, "", p.Name) {
		return domain.BudgetPreset{}, domain.ErrBudgetPresetNameTaken
	}
	r.nextID++
	p.ID = fmt.Sprintf("preset-%d", r.nextID)
	r.presets[p.ID] = p
	return p, nil
}

func (r *fakeBudgetPresetRepo) Replace(ctx context.Context, p domain.BudgetPreset) (domain.BudgetPreset, error) {
	r.writes++
	if _, err := r.Get(ctx, p.HouseholdID, p.ID); err != nil {
		return domain.BudgetPreset{}, err
	}
	if r.nameTaken(p.HouseholdID, p.ID, p.Name) {
		return domain.BudgetPreset{}, domain.ErrBudgetPresetNameTaken
	}
	r.presets[p.ID] = p
	return p, nil
}

func (r *fakeBudgetPresetRepo) Rename(ctx context.Context, householdID, presetID, name string) (domain.BudgetPreset, error) {
	r.writes++
	p, err := r.Get(ctx, householdID, presetID)
	if err != nil {
		return domain.BudgetPreset{}, err
	}
	if r.nameTaken(householdID, presetID, name) {
		return domain.BudgetPreset{}, domain.ErrBudgetPresetNameTaken
	}
	p.Name = name
	r.presets[presetID] = p
	return p, nil
}

func (r *fakeBudgetPresetRepo) Delete(ctx context.Context, householdID, presetID string) error {
	r.writes++
	if _, err := r.Get(ctx, householdID, presetID); err != nil {
		return err
	}
	delete(r.presets, presetID)
	return nil
}
