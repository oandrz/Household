package usecase

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
)

const (
	// emailClaimApproveTTL is how long the link sent to the Telegram chat
	// works. Short, because it is the proof that the person holding the chat
	// is the one asking.
	emailClaimApproveTTL = 15 * time.Minute

	// emailClaimsPerHourLimit bounds how many claims one account can start in
	// an hour, whatever state they ended in. Each one sends a Telegram message,
	// so an unbounded signed-in session could spam the chat.
	emailClaimsPerHourLimit = 3

	// emailClaimVerifyTTL is how long the mailed link works. Longer than the
	// chat link, because mail can be slow. The taken-address branch gets the
	// same expiry with no link, so both rows read the same until it passes.
	emailClaimVerifyTTL = time.Hour

	// emailClaimFinishTimeout bounds Verify's write, the rest of the
	// cut-off and the chat message once they no longer follow the caller's
	// context.
	emailClaimFinishTimeout = 10 * time.Second

	// emailClaimSendTimeout bounds the background send so a wedged relay
	// cannot hold a goroutine open forever.
	emailClaimSendTimeout = 30 * time.Second
)

// EmailClaimDeps is what NewEmailClaimService needs to build one.
type EmailClaimDeps struct {
	Claims   EmailClaimRepository
	Users    UserRepository
	Members  MembershipRepository
	Accounts TelegramAccountRepository
	Telegram TelegramSender
	Mailer   Mailer
	Hasher   PasswordHasher
	Tokens   TokenGenerator
	Access   AccessRevoker
	Clock    Clock
	BaseURL  string
}

// EmailClaimService lets a Telegram-only account add an email and password.
// It takes the userID the handler read from the session, not an actor
// (ADR 8): the service enforces what is valid, the HTTP edge enforces who is
// asking.
//
// The chat approves an address, never a password. The password is chosen on
// the verify page, by whoever opened the mailed link, so a stolen session
// that starts a request for the owner's own address still cannot pick the
// password the account ends up with.
type EmailClaimService struct{ d EmailClaimDeps }

func NewEmailClaimService(d EmailClaimDeps) *EmailClaimService {
	return &EmailClaimService{d: d}
}

// EmailClaimStart is what the browser needs after a request starts: the row
// it polls Status with, the address as stored, and when the chat link dies.
type EmailClaimStart struct {
	ID               string
	Email            string
	ApproveExpiresAt time.Time
}

// EmailClaimStatus is where a claim has got to, as the browser shows it.
type EmailClaimStatus string

const (
	EmailClaimAwaitingChat  EmailClaimStatus = "awaiting_chat"
	EmailClaimAwaitingEmail EmailClaimStatus = "awaiting_email"
	EmailClaimDone          EmailClaimStatus = "done"
	EmailClaimExpired       EmailClaimStatus = "expired"
)

// Start records the request and sends the approve link to the account's
// Telegram chat. Every refusal comes before any write, so a refused request
// costs nothing.
//
// Don't take a password here. Whoever holds the session would choose it, and
// the chat's approval only covers the address it is shown.
//
// Don't look the address up here to refuse a taken one: the answer would tell
// a signed-in member which addresses have accounts. A taken address is only
// revealed to its owner, by the mail the finish step sends there.
func (s *EmailClaimService) Start(ctx context.Context, userID, email string) (EmailClaimStart, error) {
	email = strings.TrimSpace(email)
	if !isPlausibleEmail(email) {
		return EmailClaimStart{}, domain.ErrEmailNotPlausible
	}

	user, err := s.d.Users.ByID(ctx, userID)
	if err != nil {
		return EmailClaimStart{}, fmt.Errorf("look up user: %w", err)
	}
	if user.Email != "" {
		return EmailClaimStart{}, domain.ErrEmailAlreadySet
	}
	binding, err := s.d.Accounts.ByUserID(ctx, userID)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return EmailClaimStart{}, domain.ErrNoTelegramChat
		}
		return EmailClaimStart{}, fmt.Errorf("look up telegram account: %w", err)
	}

	now := s.d.Clock.Now()
	count, err := s.d.Claims.CountSince(ctx, userID, now.Add(-time.Hour))
	if err != nil {
		return EmailClaimStart{}, fmt.Errorf("count email claims: %w", err)
	}
	if count >= emailClaimsPerHourLimit {
		return EmailClaimStart{}, domain.ErrEmailClaimsRateLimited
	}

	raw, tokenHash, err := s.d.Tokens.NewToken()
	if err != nil {
		return EmailClaimStart{}, fmt.Errorf("generate approve token: %w", err)
	}
	expiresAt := now.Add(emailClaimApproveTTL)
	id, err := s.d.Claims.Create(ctx, userID, email, tokenHash, expiresAt, now)
	if err != nil {
		return EmailClaimStart{}, fmt.Errorf("store email claim: %w", err)
	}

	text := fmt.Sprintf("Someone asked to add %s to your Hearth account, so it can be used to sign in.\n\n"+
		"If that was you, open this link to approve it. It works once, for 15 minutes:\n%s\n\n"+
		"If it wasn't you, ignore this message and use Sign out everywhere in Hearth's Settings.",
		email, s.d.BaseURL+"/account/email/approve?token="+raw)
	if err := s.d.Telegram.SendMessage(ctx, binding.ChatID, text); err != nil {
		// Close so the unusable row stops holding the account's one open
		// claim.
		if closeErr := s.d.Claims.Close(ctx, id, now); closeErr != nil {
			return EmailClaimStart{}, fmt.Errorf("close claim after telegram failure: %w", closeErr)
		}
		return EmailClaimStart{}, domain.ErrTelegramUnreachable
	}
	return EmailClaimStart{ID: id, Email: email, ApproveExpiresAt: expiresAt}, nil
}

// Status derives where a claim has got to from its timestamps. It never
// reads HasVerifyToken: the taken-address branch looks exactly like the
// fresh one, so the browser cannot tell them apart.
func (s *EmailClaimService) Status(ctx context.Context, userID, claimID string) (EmailClaimStatus, error) {
	claim, err := s.d.Claims.ByID(ctx, claimID)
	if err != nil {
		return "", err // ErrNotFound passes straight through
	}
	// An unknown row and another member's row are the same answer, so a row
	// id cannot be tested for existence.
	if claim.UserID != userID {
		return "", domain.ErrNotFound
	}
	now := s.d.Clock.Now()
	switch {
	case claim.CompletedAt != nil:
		return EmailClaimDone, nil
	case claim.ClosedAt != nil:
		return EmailClaimExpired, nil
	case claim.ApprovedAt == nil:
		if claim.ApproveExpiresAt.After(now) {
			return EmailClaimAwaitingChat, nil
		}
		return EmailClaimExpired, nil
	case claim.VerifyExpiresAt != nil && claim.VerifyExpiresAt.After(now):
		return EmailClaimAwaitingEmail, nil
	default:
		return EmailClaimExpired, nil
	}
}

// EmailClaimPreview is what the approve and verify pages show before anyone
// presses the button: the address being added, and the account it is being
// added to.
type EmailClaimPreview struct {
	Email       string
	DisplayName string
}

// EmailClaimVerified is the outcome of a finished claim. Every session and
// API token of the account is always ended by the time it is returned (that
// happens inside the write). SignedOutEverywhere is false when the rest of
// the cut-off failed: unused sign-in links and pending chat-link requests
// may still be open, so the page tells the person to sign out everywhere.
type EmailClaimVerified struct {
	Email               string
	SignedOutEverywhere bool
}

// PreviewApprove reads a live approve link without spending it.
func (s *EmailClaimService) PreviewApprove(ctx context.Context, token string) (EmailClaimPreview, error) {
	claim, err := s.d.Claims.LiveByApproveToken(ctx, s.d.Tokens.HashToken(token), s.d.Clock.Now())
	if err != nil {
		return EmailClaimPreview{}, deadLinkIsExpired(err)
	}
	user, err := s.d.Users.ByID(ctx, claim.UserID)
	if err != nil {
		return EmailClaimPreview{}, fmt.Errorf("look up user: %w", err)
	}
	return EmailClaimPreview{Email: claim.Email, DisplayName: user.DisplayName}, nil
}

// Approve spends the chat link and mails the address: a verify link if the
// address is free, or a notice with no link if another account holds it.
//
// Whoever presses approve has not proved they own the mailbox, so the two
// branches must be indistinguishable to them. Both answer the claim's email
// with a nil error, both leave the row approved with the same verify expiry
// (Status reads them the same), and both mail off the request path, so the
// timing matches too. That is why every failure after the token check is
// logged and answered as success: a step that can fail on one branch only
// would otherwise put the branch on the wire. Don't add an error below the
// token check that only one branch can reach.
func (s *EmailClaimService) Approve(ctx context.Context, token string) (string, error) {
	now := s.d.Clock.Now()
	approveHash := s.d.Tokens.HashToken(token)
	claim, err := s.d.Claims.LiveByApproveToken(ctx, approveHash, now)
	if err != nil {
		return "", deadLinkIsExpired(err)
	}
	emailHash := hashPrefix(s.d.Tokens.HashToken(claim.Email), 12)

	// Every read and the token mint run on both branches, before the branch
	// is known, so neither the work done nor a failure in it depends on
	// whether the address is taken.
	user, err := s.d.Users.ByID(ctx, claim.UserID)
	if err != nil {
		slog.Error("email claim approve: user lookup failed", "error", err, "email_hash", emailHash)
		return claim.Email, nil
	}
	_, err = s.d.Users.ByEmail(ctx, claim.Email)
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		slog.Error("email claim approve: address lookup failed", "error", err, "email_hash", emailHash)
		return claim.Email, nil
	}
	taken := err == nil
	rawVerify, verifyHash, err := s.d.Tokens.NewToken()
	if err != nil {
		slog.Error("email claim approve: token generation failed", "error", err, "email_hash", emailHash)
		return claim.Email, nil
	}
	if taken {
		// The taken branch stores no verify token, so there is nothing a
		// mailed or guessed link could ever complete.
		rawVerify, verifyHash = "", nil
	}

	if _, err := s.d.Claims.Approve(ctx, approveHash, now, verifyHash, now.Add(emailClaimVerifyTTL)); err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			// A concurrent approve of the same link won; it sends the mail.
			return "", domain.ErrTokenExpired
		}
		slog.Error("email claim approve: write failed", "error", err, "email_hash", emailHash)
		return claim.Email, nil
	}

	if taken {
		s.sendAsync(emailHash, "already in use", func(ctx context.Context) error {
			return s.d.Mailer.SendEmailAlreadyInUse(ctx, claim.Email)
		})
	} else {
		url := s.d.BaseURL + "/account/email/verify?token=" + rawVerify
		s.sendAsync(emailHash, "verification", func(ctx context.Context) error {
			return s.d.Mailer.SendEmailVerification(ctx, claim.Email, user.DisplayName, url)
		})
	}
	return claim.Email, nil
}

// sendAsync fires a mail off the request path and returns at once, so a slow
// relay neither delays the answer nor makes one branch slower than the other.
// emailHash is computed by the caller, so the recover below never has to hash
// inside a panic handler.
func (s *EmailClaimService) sendAsync(emailHash, what string, send func(context.Context) error) {
	go func() {
		// Nothing supervises this goroutine: the HTTP recoverer guards only
		// the request goroutine, so an unrecovered panic here would take the
		// whole process down.
		defer func() {
			if r := recover(); r != nil {
				slog.Error("email claim mail panicked", "panic", r, "kind", what, "email_hash", emailHash)
			}
		}()
		ctx, cancel := context.WithTimeout(context.Background(), emailClaimSendTimeout)
		defer cancel()
		if err := send(ctx); err != nil {
			slog.Error("email claim mail failed to send", "error", err, "kind", what, "email_hash", emailHash)
		}
	}()
}

// PreviewVerify reads a live verify link without spending it. It names the
// account as well as the address, because the person is about to choose that
// account's password.
func (s *EmailClaimService) PreviewVerify(ctx context.Context, token string) (EmailClaimPreview, error) {
	claim, err := s.d.Claims.LiveByVerifyToken(ctx, s.d.Tokens.HashToken(token), s.d.Clock.Now())
	if err != nil {
		return EmailClaimPreview{}, deadLinkIsExpired(err)
	}
	user, err := s.d.Users.ByID(ctx, claim.UserID)
	if err != nil {
		return EmailClaimPreview{}, fmt.Errorf("look up user: %w", err)
	}
	return EmailClaimPreview{Email: claim.Email, DisplayName: user.DisplayName}, nil
}

// Verify spends the mailed link: it writes the email and the password chosen
// here onto the account, signs the account out of every browser, and tells
// the chat.
//
// The password arrives here, not at Start, because the person on this page
// has proved they hold the mailbox and the chat has approved the address.
// No earlier step takes a password at all.
//
// Every refusal of the password comes before the token is spent, so a short
// password costs nothing and the link still works. A dead link is found
// before any hashing, so a guessed token never costs a hash.
//
// The caller has proved they own the mailbox, so here a taken address may be
// named: domain.ErrEmailTaken and domain.ErrEmailAlreadySet pass through.
//
// Signing out matters because from this moment the account has an email, so
// the chat can be unlinked from a browser; a session stolen earlier could
// otherwise swap in its own chat. Sessions and API tokens end inside
// Complete's transaction, so there is no moment with the email written and
// an old session alive. The rest of the cut-off (RevokeAccess, keeping the
// chat) runs after; its failure is reported, never rolled back over the
// email the person just proved.
func (s *EmailClaimService) Verify(ctx context.Context, token, password string) (EmailClaimVerified, error) {
	if err := validatePassword(password); err != nil {
		return EmailClaimVerified{}, err
	}
	now := s.d.Clock.Now()
	verifyHash := s.d.Tokens.HashToken(token)
	claim, err := s.d.Claims.LiveByVerifyToken(ctx, verifyHash, now)
	if err != nil {
		return EmailClaimVerified{}, deadLinkIsExpired(err)
	}

	// Complete does not check membership. Someone removed from the household
	// since approving must not gain a way to sign in; to them the link is
	// simply dead.
	if _, err := s.d.Members.ByUser(ctx, claim.UserID); err != nil {
		if !errors.Is(err, domain.ErrNotFound) {
			return EmailClaimVerified{}, fmt.Errorf("look up membership: %w", err)
		}
		// A failed close is logged, not answered: the link is dead to this
		// person either way, and a claim left open merely expires.
		if err := s.d.Claims.Close(ctx, claim.ID, now); err != nil {
			slog.Error("email claim verify: closing a removed member's claim failed", "error", err,
				"email_hash", hashPrefix(s.d.Tokens.HashToken(claim.Email), 12))
		}
		return EmailClaimVerified{}, domain.ErrTokenExpired
	}

	if s.d.Hasher.Full() {
		return EmailClaimVerified{}, ErrHasherBusy
	}
	hash, err := s.d.Hasher.Hash(ctx, password)
	if err != nil {
		return EmailClaimVerified{}, fmt.Errorf("hash password: %w", err)
	}

	// The write, the rest of the cut-off and the chat message run to the end
	// even if the caller leaves: a finish nobody is told about is worse than
	// a slow answer.
	finish, cancel := context.WithTimeout(context.WithoutCancel(ctx), emailClaimFinishTimeout)
	defer cancel()
	done, err := s.d.Claims.Complete(finish, verifyHash, hash, now)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			return EmailClaimVerified{}, domain.ErrTokenExpired
		}
		if errors.Is(err, domain.ErrEmailTaken) || errors.Is(err, domain.ErrEmailAlreadySet) {
			// Logged here because the error may carry a failed close of the
			// claim joined onto it, and the handler answers 409 without
			// logging.
			slog.Info("email claim verify: finish refused", "error", err, "user_id", claim.UserID)
		}
		return EmailClaimVerified{}, err // ErrEmailTaken and ErrEmailAlreadySet pass through
	}

	// Sessions and API tokens are already gone (Complete ended them).
	// RevokeAccess runs them again, harmlessly, and also spends unused
	// sign-in links and pending chat-link requests.
	signedOut := true
	if err := s.d.Access.RevokeAccess(finish, done.UserID, KeepChat); err != nil {
		slog.Error("email claim verify: rest of the cut-off failed", "error", err, "user_id", done.UserID)
		signedOut = false
	}
	s.tellChat(finish, done.UserID, done.Email)
	return EmailClaimVerified{Email: done.Email, SignedOutEverywhere: signedOut}, nil
}

// tellChat leaves a record of the change in the one place a thief holding
// only a browser session cannot reach. The email is already written, so a
// failure is only logged.
func (s *EmailClaimService) tellChat(ctx context.Context, userID, email string) {
	binding, err := s.d.Accounts.ByUserID(ctx, userID)
	if err != nil {
		slog.Error("email claim verify: chat lookup failed", "error", err, "user_id", userID)
		return
	}
	text := fmt.Sprintf("%s was added to your Hearth account. You can now sign in with it and your new password.", email)
	if err := s.d.Telegram.SendMessage(ctx, binding.ChatID, text); err != nil {
		slog.Error("email claim verify: chat message failed", "error", err, "user_id", userID)
	}
}

// deadLinkIsExpired turns the repository's "no live claim for this token"
// into the answer every dead link gets, whichever way it died.
func deadLinkIsExpired(err error) error {
	if errors.Is(err, domain.ErrNotFound) {
		return domain.ErrTokenExpired
	}
	return err
}
