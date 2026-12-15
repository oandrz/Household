package usecase

import (
	"context"
	"errors"
	"fmt"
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
// Telegram chat. Every refusal comes before any hash or write, so a refused
// request costs nothing.
//
// Don't look the address up here to refuse a taken one: the answer would tell
// a signed-in member which addresses have accounts. A taken address is only
// revealed to its owner, by the mail the finish step sends there.
func (s *EmailClaimService) Start(ctx context.Context, userID, email, password string) (EmailClaimStart, error) {
	email = strings.TrimSpace(email)
	if !isPlausibleEmail(email) {
		return EmailClaimStart{}, domain.ErrEmailNotPlausible
	}
	if err := validatePassword(password); err != nil {
		return EmailClaimStart{}, err
	}
	if s.d.Hasher.Full() {
		return EmailClaimStart{}, ErrHasherBusy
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

	hash, err := s.d.Hasher.Hash(ctx, password)
	if err != nil {
		return EmailClaimStart{}, fmt.Errorf("hash password: %w", err)
	}
	raw, tokenHash, err := s.d.Tokens.NewToken()
	if err != nil {
		return EmailClaimStart{}, fmt.Errorf("generate approve token: %w", err)
	}
	expiresAt := now.Add(emailClaimApproveTTL)
	id, err := s.d.Claims.Create(ctx, userID, email, hash, tokenHash, expiresAt, now)
	if err != nil {
		return EmailClaimStart{}, fmt.Errorf("store email claim: %w", err)
	}

	text := fmt.Sprintf("Someone asked to add %s and a new password to your Hearth account.\n\n"+
		"If that was you, open this link to approve it. It works once, for 15 minutes:\n%s\n\n"+
		"If it wasn't you, ignore this message and use Sign out everywhere in Hearth's Settings.",
		email, s.d.BaseURL+"/account/email/approve?token="+raw)
	if err := s.d.Telegram.SendMessage(ctx, binding.ChatID, text); err != nil {
		// Close so the unusable row stops holding the account's one open
		// claim and its stored password hash.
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
