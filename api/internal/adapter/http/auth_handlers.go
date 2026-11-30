package httpadapter

import (
	"context"
	"net/http"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// --- Shared response DTOs --------------------------------------------------
// Used by auth_handlers.go, invite_handlers.go, member_handlers.go and
// household_handlers.go instead of duplicating per file.

type userDTO struct {
	ID            string `json:"id"`
	Email         string `json:"email"`
	DisplayName   string `json:"displayName"`
	AvatarInitial string `json:"avatarInitial"`
}

func toUserDTO(u domain.User) userDTO {
	return userDTO{ID: u.ID, Email: u.Email, DisplayName: u.DisplayName, AvatarInitial: u.AvatarInitial}
}

type householdDTO struct {
	ID                    string `json:"id"`
	Name                  string `json:"name"`
	FamilyName            string `json:"familyName"`
	PrimaryCurrency       string `json:"primaryCurrency"`
	ShowSecondaryCurrency bool   `json:"showSecondaryCurrency"`
	SecondaryCurrency     string `json:"secondaryCurrency"`
	FXRateMode            string `json:"fxRateMode"`
	// Timezone is the IANA zone the frontend computes "today" in, so that a
	// form's default date is the same day the server will accept.
	Timezone string `json:"timezone"`
}

func toHouseholdDTO(h domain.Household) householdDTO {
	return householdDTO{
		ID:                    h.ID,
		Name:                  h.Name,
		FamilyName:            h.FamilyName,
		PrimaryCurrency:       h.PrimaryCurrency,
		ShowSecondaryCurrency: h.ShowSecondaryCurrency,
		SecondaryCurrency:     h.SecondaryCurrency,
		FXRateMode:            h.FXRateMode,
		Timezone:              h.Timezone,
	}
}

type membershipDTO struct {
	ID           string   `json:"id"`
	HouseholdID  string   `json:"householdId"`
	UserID       string   `json:"userId"`
	Role         string   `json:"role"`
	Capabilities []string `json:"capabilities"`
}

func toMembershipDTO(m domain.Membership) membershipDTO {
	return membershipDTO{
		ID:           m.ID,
		HouseholdID:  m.HouseholdID,
		UserID:       m.UserID,
		Role:         string(m.Role),
		Capabilities: m.Capabilities.Strings(),
	}
}

type spaceDTO struct {
	ID                 string `json:"id"`
	Key                string `json:"key"`
	Name               string `json:"name"`
	Visibility         string `json:"visibility"`
	Position           int    `json:"position"`
	IsBuiltin          bool   `json:"isBuiltin"`
	RequiredCapability string `json:"requiredCapability,omitempty"`
}

func toSpaceDTO(s domain.Space) spaceDTO {
	return spaceDTO{
		ID:                 s.ID,
		Key:                s.Key,
		Name:               s.Name,
		Visibility:         string(s.Visibility),
		Position:           s.Position,
		IsBuiltin:          s.IsBuiltin,
		RequiredCapability: string(s.RequiredCapability),
	}
}

// toSpaceDTOs always returns a non-nil, JSON-array-marshaling slice, even for
// zero spaces: a nil slice marshals to `null`, and the frontend's apiFetch
// treats an unparseable-as-expected ok body as a failure.
func toSpaceDTOs(spaces []domain.Space) []spaceDTO {
	out := make([]spaceDTO, 0, len(spaces))
	for _, s := range spaces {
		out = append(out, toSpaceDTO(s))
	}
	return out
}

// meResponseBody is GET /auth/me's body, and what completeSignIn (below)
// answers with too. It carries everything the app shell needs in one
// response so the sidebar avoids a request waterfall.
type meResponseBody struct {
	User         userDTO       `json:"user"`
	Household    householdDTO  `json:"household"`
	Membership   membershipDTO `json:"membership"`
	Capabilities []string      `json:"capabilities"`
	Spaces       []spaceDTO    `json:"spaces"`
	// IsPlatformAdmin is what makes the sidebar's /admin link appear. It is
	// not authorization: requirePlatformAdmin decides that, and lying here
	// would only produce a link to a 404.
	IsPlatformAdmin bool `json:"isPlatformAdmin"`
	// Features carries every flag this build defines, resolved for this
	// caller. Every key is present, so the client never interprets an
	// absence.
	Features map[string]bool `json:"features"`
	// PasswordResetUntil is when this session's chance to set a password
	// without the current one ends, or null when it has none or it has
	// passed. Always sent, never omitted, so the client reads a closed
	// window from null rather than from a missing key. Display-only: handleChangePassword decides
	// from the session row, never from this.
	PasswordResetUntil *time.Time `json:"passwordResetUntil"`
}

// buildMeResponse assembles the GET /auth/me bundle for one caller. It is
// read-only: every caller but handleMe runs it before writing any session
// cookie, so a failure here must never leave a live cookie next to a 500.
//
// It resolves flags and admin status itself rather than reading Scope,
// because those other callers run before a Scope exists; only handleMe pays
// the extra lookups for a Scope it already has.
func buildMeResponse(ctx context.Context, deps Deps, userID, householdID string) (meResponseBody, error) {
	user, err := deps.Users.ByID(ctx, userID)
	if err != nil {
		return meResponseBody{}, err
	}
	membership, err := deps.Memberships.ByUser(ctx, userID)
	if err != nil {
		return meResponseBody{}, err
	}
	household, err := deps.Households.Get(ctx, householdID)
	if err != nil {
		return meResponseBody{}, err
	}
	spaces, err := deps.Households.Spaces(ctx, householdID, membership)
	if err != nil {
		return meResponseBody{}, err
	}
	flags, err := deps.Admin.FlagsFor(ctx, householdID)
	if err != nil {
		return meResponseBody{}, err
	}
	isAdmin, err := deps.Admin.IsPlatformAdmin(ctx, userID)
	if err != nil {
		return meResponseBody{}, err
	}
	features := flags.Strings()
	// telegram_sign_in's stored value says whether the household wants the
	// channel, not whether this install has a bot to offer it through.
	// Masking it here (not in the flag's default/resolution, which stays a
	// pure function of the stored rows) keeps those two questions separate:
	// a bot-less install (deps.Telegram nil, per Deps' doc comment) must
	// report the channel off regardless of the flag, so InviteMemberModal
	// shows its "unavailable" copy instead of a Send-invite button that
	// always answers 409 TELEGRAM_INVITES_UNAVAILABLE. Display-only:
	// requireFeature still reads the real, unmasked value from scope.Flags.
	if deps.Telegram == nil {
		features[string(domain.FlagTelegramSignIn)] = false
	}
	return meResponseBody{
		User:            toUserDTO(user.User),
		Household:       toHouseholdDTO(household),
		Membership:      toMembershipDTO(membership),
		Capabilities:    membership.Capabilities.Strings(),
		Spaces:          toSpaceDTOs(spaces),
		IsPlatformAdmin: isAdmin,
		Features:        features,
	}, nil
}

// completeSignIn is the common tail for every call site producing a
// usecase.SignInResult: each answers with the me bundle, a session cookie
// and a CSRF cookie, built and generated before either cookie is written so
// a failure never leaves a live cookie paired with an error response.
func completeSignIn(w http.ResponseWriter, r *http.Request, deps Deps, result usecase.SignInResult) {
	body, err := buildMeResponse(r.Context(), deps, result.UserID, result.HouseholdID)
	if err != nil {
		MapDomainError(w, r, err)
		return
	}
	body.PasswordResetUntil = result.PasswordResetUntil
	csrfToken, _, err := deps.Tokens.NewToken()
	if err != nil {
		MapDomainError(w, r, err)
		return
	}
	setSessionCookie(w, deps, result.SessionToken, result.ExpiresAt)
	setCSRFCookie(w, deps, csrfToken, result.ExpiresAt)
	WriteJSON(w, http.StatusOK, body)
}

type signInRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func handleSignIn(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req signInRequest
		if !decodeJSONBody(w, r, &req) {
			return
		}
		result, err := deps.Auth.SignIn(r.Context(), req.Email, req.Password)
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		completeSignIn(w, r, deps, result)
	}
}

type magicLinkRequest struct {
	Email string `json:"email"`
}

func handleRequestMagicLink(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req magicLinkRequest
		if !decodeJSONBody(w, r, &req) {
			return
		}
		// RequestMagicLink's contract is "always nil" (see usecase/auth.go),
		// but this still checks err so a future change to that contract
		// fails loudly here instead of being silently ignored.
		if err := deps.Auth.RequestMagicLink(r.Context(), req.Email); err != nil {
			MapDomainError(w, r, err)
			return
		}
		WriteJSON(w, http.StatusAccepted, map[string]string{"status": "accepted"})
	}
}

type magicLinkConsumeRequest struct {
	Token string `json:"token"`
}

func handleConsumeMagicLink(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req magicLinkConsumeRequest
		if !decodeJSONBody(w, r, &req) {
			return
		}
		result, err := deps.Auth.ConsumeMagicLink(r.Context(), req.Token)
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		completeSignIn(w, r, deps, result)
	}
}

// handleSignOut sits behind requireSession, so hearth_session is already
// known to be present and live. It re-reads the cookie here rather than
// threading it through Scope because SignOut needs the raw token to hash,
// and Scope carries only the identity middleware already resolved from it.
func handleSignOut(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		// A token has no session to end; `hearthctl token revoke` is its
		// sign-out. Refuse rather than clear cookies that were never sent.
		if scope, ok := RequestScope(r); ok && scope.AuthVia != authViaSession {
			WriteError(w, http.StatusForbidden, "SESSION_REQUIRED",
				"This action needs a signed-in browser session, not an API token.", nil)
			return
		}
		cookie, err := r.Cookie(sessionCookieName)
		if err == nil && cookie.Value != "" {
			if err := deps.Auth.SignOut(r.Context(), cookie.Value); err != nil {
				MapDomainError(w, r, err)
				return
			}
		}
		clearSessionCookie(w, deps)
		clearCSRFCookie(w, deps)
		w.WriteHeader(http.StatusNoContent)
	}
}

func handleMe(deps Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope, ok := RequestScope(r)
		if !ok {
			WriteError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "Sign in required.", nil)
			return
		}
		body, err := buildMeResponse(r.Context(), deps, scope.UserID, scope.HouseholdID)
		if err != nil {
			MapDomainError(w, r, err)
			return
		}
		// The row keeps its time after the window closes, so a lapsed one is
		// sent as null: the client never has to decide whether a time it
		// was handed is still open.
		if until, _ := RequestPasswordReset(r); until != nil && deps.Clock.Now().Before(*until) {
			body.PasswordResetUntil = until
		}
		WriteJSON(w, http.StatusOK, body)
	}
}
