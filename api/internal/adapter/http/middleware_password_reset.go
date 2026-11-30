package httpadapter

import (
	"context"
	"net/http"
	"time"
)

// passwordResetKey is the request-context key requireSession stores the
// session row's password-reset window under. Unexported so no other package
// can collide.
type passwordResetKey struct{}

// RequestPasswordReset reads the end of the password-reset window
// requireSession placed on r: the time until which this session may set a
// new password without the current one. The bool is false for any request
// that did not authenticate with a session cookie, an API token included,
// so a token can never borrow the window of the session that minted it.
// Treat false exactly like a nil window: closed.
func RequestPasswordReset(r *http.Request) (*time.Time, bool) {
	until, ok := r.Context().Value(passwordResetKey{}).(*time.Time)
	return until, ok
}

func withPasswordReset(ctx context.Context, until *time.Time) context.Context {
	return context.WithValue(ctx, passwordResetKey{}, until)
}
