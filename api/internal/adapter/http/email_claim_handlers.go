package httpadapter

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/andreasoentoro/hearth/api/internal/domain"
)

const emailTakenMessage = "This address can no longer be added. It belongs to another account."

// emailClaimStartRequest has no password field on purpose: the password is
// chosen on the verify page. A "password" sent here is ignored.
type emailClaimStartRequest struct {
	Email string `json:"email"`
}

type emailClaimStartResponse struct {
	ID               string    `json:"id"`
	Email            string    `json:"email"`
	ApproveExpiresAt time.Time `json:"approveExpiresAt"`
}

// handleEmailClaimStart records a request to add an email to this session's
// account and sends the approve link to its Telegram chat.
func handleEmailClaimStart(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if deps.EmailClaim == nil {
			writeNotFound(w)
			return
		}
		var req emailClaimStartRequest
		if !decodeJSONBody(w, r, &req) {
			return
		}
		scope, _ := RequestScope(r)
		start, err := deps.EmailClaim.Start(r.Context(), scope.UserID, req.Email)
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		WriteJSON(w, http.StatusAccepted, emailClaimStartResponse{
			ID: start.ID, Email: start.Email, ApproveExpiresAt: start.ApproveExpiresAt,
		})
	}
}

// handleEmailClaimStatus answers where a request has got to. A claim that
// belongs to someone else answers 404, never 403, so ids cannot be probed.
func handleEmailClaimStatus(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if deps.EmailClaim == nil {
			writeNotFound(w)
			return
		}
		scope, _ := RequestScope(r)
		status, err := deps.EmailClaim.Status(r.Context(), scope.UserID, chi.URLParam(r, "id"))
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]string{"status": string(status)})
	}
}

type emailClaimTokenRequest struct {
	Token string `json:"token"`
}

// handleEmailClaimApprovePreview reads the chat link without spending it, so
// a mail scanner or link preview that opens the URL cannot approve anything.
func handleEmailClaimApprovePreview(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if deps.EmailClaim == nil {
			writeNotFound(w)
			return
		}
		preview, err := deps.EmailClaim.PreviewApprove(r.Context(), chi.URLParam(r, "token"))
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]string{"email": preview.Email, "displayName": preview.DisplayName})
	}
}

// handleEmailClaimApprove spends the chat link. It answers the same for a
// free and a taken address: see EmailClaimService.Approve.
func handleEmailClaimApprove(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if deps.EmailClaim == nil {
			writeNotFound(w)
			return
		}
		var req emailClaimTokenRequest
		if !decodeJSONBody(w, r, &req) {
			return
		}
		email, err := deps.EmailClaim.Approve(r.Context(), req.Token)
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]string{"email": email})
	}
}

// handleEmailClaimVerifyPreview reads the mailed link without spending it. It
// names the account too, because the page asks for that account's password.
func handleEmailClaimVerifyPreview(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if deps.EmailClaim == nil {
			writeNotFound(w)
			return
		}
		preview, err := deps.EmailClaim.PreviewVerify(r.Context(), chi.URLParam(r, "token"))
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]string{"email": preview.Email, "displayName": preview.DisplayName})
	}
}

// emailClaimVerifyRequest carries the password because it is chosen here,
// by whoever holds the mailbox, never at Start.
type emailClaimVerifyRequest struct {
	Token    string `json:"token"`
	Password string `json:"password"`
}

type emailClaimVerifyResponse struct {
	Email               string `json:"email"`
	SignedOutEverywhere bool   `json:"signedOutEverywhere"`
}

// handleEmailClaimVerify spends the mailed link and finishes the claim with
// the password typed on the verify page. The body limit is POST
// /auth/password's, which fits a password at its ceiling after JSON escaping.
//
// It touches no cookies. The page is public and may be open in a browser
// signed in as another household member; clearing cookies there would sign
// the wrong person out. The account's own sessions are revoked server-side,
// and the next request from one of them answers 401.
//
// ErrEmailTaken is mapped here, not in domainErrorResponses: the database
// translation joins it into every duplicate address, so a global row would
// change what sign-up and invite-accept answer. Only this caller has proved
// they own the mailbox, so only here may the address be called taken.
func handleEmailClaimVerify(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if deps.EmailClaim == nil {
			writeNotFound(w)
			return
		}
		var req emailClaimVerifyRequest
		if !decodeJSONBodyLimit(w, r, &req, maxChangePasswordBodyBytes) {
			return
		}
		done, err := deps.EmailClaim.Verify(r.Context(), req.Token, req.Password)
		if errors.Is(err, domain.ErrEmailTaken) {
			WriteError(w, http.StatusConflict, "EMAIL_TAKEN", emailTakenMessage, nil)
			return
		}
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		WriteJSON(w, http.StatusOK, emailClaimVerifyResponse{Email: done.Email, SignedOutEverywhere: done.SignedOutEverywhere})
	}
}
