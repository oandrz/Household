# Real email and password recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Production email reaches real inboxes through Resend. For 15 minutes after a one-time-link sign-in, a member can set a new password without the old one, prompted by an app-wide banner.

**Architecture:** Mail is configuration only: SMTP settings in the box's `deploy/.env`, and Mailpit removed from the production compose file. The window copies the admin re-auth grant: a one-column session write (`GrantPasswordReset`) right after `ConsumeMagicLink` mints the session. `requireSession` carries it into the request; `handleChangePassword` decides whether the current password may be skipped. `/auth/me` and the sign-in response expose it to the browser.

**Tech Stack:** Go (chi, sqlc, pgx, goose migrations, testcontainers), React + TypeScript (TanStack Query/Router, zod, vitest), Caddy/Compose on the Hetzner box, Resend SMTP.

**Spec:** `docs/superpowers/specs/2026-11-30-real-email-and-password-recovery-design.md`

## Global Constraints

- The window is **15 minutes** from the link consume. Only `AuthService.ConsumeMagicLink` grants it, which covers email and Telegram links. Password sign-in, sign-up completion, invite acceptance and `ChangePassword`'s fresh session never grant it.
- Skip the current password only when **the window is open AND `currentPassword` is empty**. Window open with a wrong current password: refused as today. Window closed: today's behaviour exactly.
- After a change: as today, `RevokeAccess` with `chatRuleFor(user)`, which disconnects Telegram for accounts with an email. The owner chose to keep this. The form already says so ("…your Telegram chat is disconnected"); keep that line.
- Mail ceilings: `usecase.SignupGlobalDailyLimit = 49`, `signUpRequestsPerIPPerHour = 2`. Resend's free plan is 100 emails a day and 3,000 a month.
- Resend SMTP: `SMTP_ADDR=smtp.resend.com:587`, `SMTP_USERNAME=resend`, `SMTP_PASSWORD=<API key>`, `SMTP_FROM="Hearth <noreply@oink.my.id>"`. Delete `SMTP_TLS_MODE=none` and `MAILPIT_API_URL` on the box. **The owner types the API key into the box's `.env` themselves**; it never appears in the repo, the chat or a shared command line.
- Authorisation only at the HTTP edge; no service takes an actor. Every 2xx except 204 carries JSON. Comments state the rule, never plan or task numbers (`make lint-comments`).
- The dev stack keeps Mailpit and `MAILPIT_API_URL`.

## Review Focus

1. **The fresh session after a change carries no window.** One link gives one password change. Pinned in Task 4 Step 1 (`passwordResetUntil` is null on the fresh session's `/auth/me`).
2. **A window that has just expired, with an empty current password**, must answer the existing current-password-wrong error (403), never a 401 that signs the browser out. Pinned in Task 4 Step 1 (clock advanced 16 minutes).
3. **The admin grant and the reset window never overwrite each other.** `GrantAdmin` and `GrantPasswordReset` each write only their own column. Pinned in Task 2 Step 1.
4. **The form when the window has passed but the page is stale:** the browser still thinks the window is open, the server refuses. The form must show the error and bring "Current password" back. Pinned in Task 5 Step 1.
5. **An API-token request** (hearthctl `--token`) has no session row: `passwordResetUntil` is null and the current password is required. Pinned in Task 4 Step 1.

---

### Task 1: Mail ceilings that fit Resend's free plan

**Files:**
- Modify: `api/internal/usecase/signup.go` (`SignupGlobalDailyLimit`)
- Modify: `api/internal/adapter/http/router.go` (`signUpRequestsPerIPPerHour` and its comment)
- Modify: `api/internal/adapter/http/telegram_api_test.go` (the test that spends sign-up's per-IP budget assuming `== 5`)
- Test: `api/internal/adapter/http/middleware_ratelimit_test.go`

- [ ] **Step 1: Write the failing test** in `middleware_ratelimit_test.go`:

```go
// Resend's free plan sends 100 a day. Sign-up mail must leave the
// household's own sign-in links at least half of it.
func TestSignUpMailLeavesHalfOfResendsDailyAllowance(t *testing.T) {
	const resendDailyAllowance = 100
	if usecase.SignupGlobalDailyLimit > resendDailyAllowance/2 {
		t.Fatalf("SignupGlobalDailyLimit = %d, want <= %d", usecase.SignupGlobalDailyLimit, resendDailyAllowance/2)
	}
}
```

- [ ] **Step 2: Run it:** `cd api && go test ./internal/adapter/http -run 'TestSignUpMailLeavesHalf|TestSignUpRateLimitsCompose' -count=1`. Expected: the new test FAILS (1000 > 50); Compose passes.
- [ ] **Step 3: Set `SignupGlobalDailyLimit = 49` and `signUpRequestsPerIPPerHour = 2`.** Update the `router.go` comment: 2 is still enough for a household setting itself up, and 2 × 24 = 48 < 49 keeps the composition rule (it is strict: per-IP × 24 must be below the ceiling). Update `telegram_api_test.go`'s per-IP spending to the new constant, using the constant rather than a literal.
- [ ] **Step 4: Run** `cd api && go test ./internal/adapter/http ./internal/usecase -count=1 2>&1 | tail -5`. Expected: `ok` for both.
- [ ] **Step 5: Commit** `git commit -m "Fit sign-up mail ceilings inside Resend's 100 a day"`

### Task 2: The session stores a password-reset window

**Files:**
- Create: `api/migrations/00026_session_password_reset.sql`
- Modify: `api/internal/adapter/postgres/queries/identity.sql` (`GetLiveSession` selects the column; new `GrantPasswordResetSession`)
- Regenerate: `api/internal/adapter/postgres/sqlcgen/*` via `make sqlc`
- Modify: `api/internal/usecase/ports_identity.go` (`SessionRecord.PasswordResetUntil *time.Time`; `SessionRepository.GrantPasswordReset`)
- Modify: `api/internal/adapter/postgres/session_repo.go`, `api/internal/usecase/testdouble_test.go` (`sessionDouble`)
- Test: `api/internal/adapter/postgres/admin_repo_test.go` (next to the grant tests), or a new `session_repo_test.go` if that reads better

**Interfaces:**
- Produces: `SessionRepository.GrantPasswordReset(ctx context.Context, tokenHash []byte, until *time.Time) error` (nil clears; writes only `password_reset_until`). `SessionRecord.PasswordResetUntil *time.Time`.

- [ ] **Step 1: Write the failing repo test** `TestGrantPasswordResetAndGrantAdminWriteOnlyTheirOwnColumn`: create a session; `GrantAdmin(t1)`; `GrantPasswordReset(t2)`; `ByTokenHash` shows both. `GrantAdmin(nil)` leaves `PasswordResetUntil == t2`. `Extend` and `Touch` leave it too.
- [ ] **Step 2: Run** `cd api && go test ./internal/adapter/postgres -run TestGrantPasswordReset -count=1`. Expected: FAIL to compile (`GrantPasswordReset` undefined).
- [ ] **Step 3: Migration** `00026_session_password_reset.sql`: `ALTER TABLE sessions ADD COLUMN password_reset_until timestamptz;` with a Down that drops it. The comment says why (a one-time-link sign-in may set a password without the current one until this time), plus the one-column-writer rule. Add the query `-- name: GrantPasswordResetSession :exec` / `UPDATE sessions SET password_reset_until = $2 WHERE token_hash = $1;` and the column in `GetLiveSession`. Run `make sqlc`. Implement the repo method and map the column in `ByTokenHash`. Mirror both in `sessionDouble`, like its `GrantAdmin`.
- [ ] **Step 4: Run** `cd api && go test ./internal/adapter/postgres ./internal/usecase -count=1 2>&1 | tail -3`. Expected: `ok`.
- [ ] **Step 5: Commit** `git commit -m "Store a password-reset window on the session"`

### Task 3: A link sign-in opens the window; ChangePassword may skip the current password

**Files:**
- Modify: `api/internal/usecase/auth.go` (`ConsumeMagicLink`; new `const PasswordResetWindow = 15 * time.Minute`; `SignInResult.PasswordResetUntil *time.Time`)
- Modify: `api/internal/usecase/access_reset.go` (`ChangePassword` signature)
- Modify: `api/internal/adapter/http/access_reset_handlers.go` (call site compiles; edge logic is Task 4)
- Test: `api/internal/usecase/auth_test.go`, `api/internal/usecase/access_reset_test.go`

**Interfaces:**
- Consumes: `SessionRepository.GrantPasswordReset` (Task 2).
- Produces: `SignInResult.PasswordResetUntil *time.Time` (set only by `ConsumeMagicLink`). `func (s *AccessResetService) ChangePassword(ctx context.Context, userID, householdID, current, next string, skipCurrent bool) (SignInResult, error)`. `usecase.PasswordResetWindow`.

- [ ] **Step 1: Write the failing tests.**
  - `TestConsumingAMagicLinkOpensAFifteenMinutePasswordResetWindow`: with a fixed clock `now`, the result's `PasswordResetUntil` equals `now.Add(15*time.Minute)`, and the session double's row for the session hash has the same value.
  - `TestPasswordSignInOpensNoPasswordResetWindow`: `PasswordResetUntil == nil` and the row's column is nil.
  - `TestChangePasswordMaySkipTheCurrentPasswordWhenTheEdgeSaysSo`: `skipCurrent=true` with `current=""` saves the new password, revokes access, issues a fresh session, and the reauth counter records nothing.
  - `TestChangePasswordChecksAGivenCurrentPasswordEvenWhenItMaySkip`: `skipCurrent=true` with a wrong `current` returns `ErrCurrentPasswordWrong`.
  - `TestChangePasswordsFreshSessionHasNoResetWindow`: the result's `PasswordResetUntil == nil`.
- [ ] **Step 2: Run** `cd api && go test ./internal/usecase -run 'PasswordResetWindow|MaySkip|FreshSessionHasNoReset|EvenWhenItMaySkip' -count=1`. Expected: FAIL (compile).
- [ ] **Step 3: Implement.** In `ConsumeMagicLink`, after `issueSession`, call `GrantPasswordReset(ctx, s.d.Tokens.HashToken(result.SessionToken), &until)` and set `result.PasswordResetUntil`. If that write fails, return the error: the session exists, but the caller gets a failure, consistent with "on error nothing is promised". In `ChangePassword`, skip `Reauth.Verify` only when `skipCurrent && current == ""`. Existing call sites pass `false`.
- [ ] **Step 4: Run** `cd api && go test ./internal/usecase -count=1 2>&1 | tail -3`. Expected: `ok`. Mutation-check one test: make the skip ignore `current == ""`, and watch `EvenWhenItMaySkip` fail. Then revert.
- [ ] **Step 5: Commit** `git commit -m "Open a 15-minute password window after a link sign-in"`

### Task 4: The HTTP edge carries and enforces the window

**Files:**
- Modify: `api/internal/adapter/http/middleware_session.go` (`requireSession` stores `record.PasswordResetUntil`)
- Modify: `api/internal/adapter/http/middleware_admin.go`, or a small new `middleware_password_reset.go` beside it: `passwordResetKey{}`, `withPasswordReset`, `RequestPasswordReset(r) (*time.Time, bool)`
- Modify: `api/internal/adapter/http/auth_handlers.go` (`meResponseBody.PasswordResetUntil *time.Time \`json:"passwordResetUntil"\``; `completeSignIn` sets it from `result.PasswordResetUntil`; `handleMe` from `RequestPasswordReset(r)`)
- Modify: `api/internal/adapter/http/access_reset_handlers.go` (`skipCurrent := req.CurrentPassword == "" && until != nil && deps.Clock.Now().Before(*until)`)
- Test: `api/internal/adapter/http/access_reset_api_test.go`

**Interfaces:**
- Consumes: Task 2's `SessionRecord.PasswordResetUntil`, Task 3's `ChangePassword(..., skipCurrent bool)` and `SignInResult.PasswordResetUntil`.
- Produces: JSON field `passwordResetUntil: string | null` (RFC 3339) on `/auth/me` and on every sign-in response.

- [ ] **Step 1: Write the failing API tests.** Use `newTestEnvWithClock` and a controllable clock like `middleware_household_limit_test.go`'s. Add a `signInWithMagicLink` helper if none exists: request the link, read it from the test outbox or repo, `POST /auth/magic-link/consume`.
  - `TestAMagicLinkSignInMayChangeThePasswordWithoutTheCurrentOne`: the consume response and `/auth/me` both have non-null `passwordResetUntil`. `POST` password with `{"currentPassword":"","newPassword":"a-brand-new-password"}` returns 200. The fresh session's `/auth/me` has `passwordResetUntil: null`. Signing in with the new password works.
  - `TestAnExpiredResetWindowNeedsTheCurrentPasswordAndIsNot401`: advance the clock 16 minutes. The same empty-current request returns 403 with the existing current-password-wrong code.
  - `TestAPasswordSignInHasNoResetWindow`: `/auth/me` has `passwordResetUntil: null`; empty current returns 403.
  - `TestATokenRequestHasNoResetWindow`: bearer token, `/auth/me` returns `passwordResetUntil: null`.
- [ ] **Step 2: Run** `cd api && go test ./internal/adapter/http -run 'ResetWindow|WithoutTheCurrentOne' -count=1`. Expected: FAIL.
- [ ] **Step 3: Implement** as the Files block says.
- [ ] **Step 4: Run** `cd api && go test ./internal/adapter/http -count=1 2>&1 | tail -3`. Expected: `ok`.
- [ ] **Step 5: Commit** `git commit -m "Let a fresh link sign-in set a password without the old one"`

### Task 5: The browser shows the window: banner and form

**Files:**
- Modify: `web/src/features/auth/schemas.ts` (me schema: `passwordResetUntil: z.string().nullable().default(null)`)
- Create: `web/src/features/shell/PasswordResetBanner.tsx` and its test
- Modify: `web/src/features/shell/AppShell.tsx` (render the banner above the page content)
- Modify: `web/src/features/settings/ChangePasswordForm.tsx` and its test; `YourSignInPanel.tsx` (give the form `id="change-password"`)

**Interfaces:**
- Consumes: `passwordResetUntil` from `/auth/me` (Task 4).
- Produces: `isPasswordResetOpen(until: string | null, now: Date): boolean`, exported from the banner file and reused by the form.

- [ ] **Step 1: Write the failing tests.**
  - Banner: with `passwordResetUntil` 10 minutes ahead, the text "You signed in with a one-time link. Set a new password" is shown, with a link to `/settings#change-password`. With `null`, or a time in the past, nothing renders.
  - Form, window open: no "Current password" field; the line "You signed in with a one-time link, so you can set a new password without the old one for the next 15 minutes." is shown; submit is enabled with only a new password, and sends `currentPassword: ""`.
  - Form, window passed or `null`: "Current password" is shown, as today.
  - Form, stale window (Review Focus 4): the window is open but the server answers 403 current-password-wrong. The error is shown and "Current password" reappears, by invalidating `me`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/features/shell/PasswordResetBanner.test.tsx src/features/settings/ChangePasswordForm.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** with the exact copy above. Keep the existing "Every other device is signed out… Telegram chat is disconnected" line.
- [ ] **Step 4: Run** `cd web && npx vitest run && npx tsc --noEmit`. Expected: all pass.
- [ ] **Step 5: Commit** `git commit -m "Show the password window: a banner and a form without the old password"`

### Task 6: Production mail goes to Resend; docs follow

**Files:**
- Modify: `deploy/docker-compose.prod.yml` (remove the `mailpit` service, `api`'s `depends_on: mailpit`, any Mailpit volume, and the memory-budget comment's Mailpit share)
- Modify: `deploy/.env.example` (the Resend values become the defaults; remove `SMTP_TLS_MODE=none` and `MAILPIT_API_URL`; keep dev notes)
- Modify: `web/src/features/admin/AdminMailPage.tsx` and its test (the not-configured copy: this install sends through a relay and its dashboard shows sent mail; dev still sets `MAILPIT_API_URL`)
- Modify docs: `docs/adr/0003-mail-stays-on-the-box.md` (amendment 2026-11-30; status Superseded), `docs/INFRASTRUCTURE.md` (Resend row, data flows, Mailpit and Telegram wording), `docs/SYSTEM_DESIGN.md` (diagram: Mailpit out, Resend in, `/admin/mail` arrow dev-only; the sessions column; the auth flow note; the prose), `deploy/PROVISION.md` and `deploy/README.md` (Resend setup; Mailpit tunnel sections marked dev-only or removed), `docs/FEATURE_TRACKER.md` (new row, mail row updated, totals recounted), `docs/LEARNING.md` (entry: a recovery path that could not recover)

- [ ] **Step 1: Write the failing check:** `AdminMailPage.test.tsx`'s not-configured case expects the new relay wording, and still expects `MAILPIT_API_URL` to be mentioned for dev.
- [ ] **Step 2: Run** `cd web && npx vitest run src/features/admin/AdminMailPage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Make the changes** in the Files block.
- [ ] **Step 4: Verify.** First: `cd deploy && printf 'DOMAIN=a\nOLD_DOMAIN=b\nACME_EMAIL=c\nIMAGE_TAG=x\n' > /tmp/e && docker compose --env-file /tmp/e -f docker-compose.prod.yml config --services; rm /tmp/e`. Expected: no `mailpit`. Then `make lint && make test`. Expected: both green (needs colima and the Go PATH from CLAUDE.md).
- [ ] **Step 5: Commit** `git commit -m "Send production mail through Resend; Mailpit stays in dev"`

### Task 7: Cut over production

Owner actions are marked **(owner)**. Nothing secret passes through the executor.

- [ ] **Step 1 (owner): Resend.** Create the account, add the domain `oink.my.id`, and add Resend's listed DNS records in hPanel. Wait until Resend shows **Verified**. Create a sending-only API key. Executor check: `dig +short TXT resend._domainkey.oink.my.id @1.1.1.1` returns the DKIM record, and the SPF/MX records Resend listed resolve.
- [ ] **Step 2: PR and merge** (superpowers:finishing-a-development-branch; open decisions in the body). Wait for CI green and `main`'s images for the merge SHA.
- [ ] **Step 3 (owner): edit the box's `.env`.** Run `ssh -t hearth 'nano ~/Household/deploy/.env'`. Set the four SMTP lines from Global Constraints, typing the API key; delete `SMTP_TLS_MODE=none` and `MAILPIT_API_URL`. Executor check, without printing the key: `ssh hearth 'cd Household/deploy && grep -E "^(SMTP_ADDR|SMTP_USERNAME|SMTP_FROM)=" .env; grep -c "^SMTP_PASSWORD=re_" .env; grep -c -E "^(SMTP_TLS_MODE|MAILPIT_API_URL)=" .env'`. Expected: the three values, `1`, `0`.
- [ ] **Step 4: Deploy.** `ssh hearth 'cd Household/deploy && git pull --ff-only && ./deploy.sh <merge sha> && docker compose -f docker-compose.prod.yml up -d --remove-orphans'`. Expected: readyz ok, and no `mailpit` container left (`docker compose ps -a`).
- [ ] **Step 5: Real email arrives.** With the owner's go-ahead, request one sign-in link to the owner's address from the sign-in page, through the box tunnel (`ssh -D 1080` + `BROWSE_PROXY_URL`). The owner confirms it arrived in their real inbox, not spam. Executor checks `docker compose logs api` for no `email failed to send`, and the Resend dashboard (owner) shows it as Delivered.
- [ ] **Step 6: Walk the window** in the tunnelled browser, with the owner opening the emailed link in that window. The banner shows; Settings → the form has no current-password field; the owner sets a new password (typed by them); the banner is gone; signing in with the new password works. Then the owner reconnects Telegram in Settings.
- [ ] **Step 7: Note** in `docs/HANDOVER.md` that production mail is live through Resend, and where to look when an email doesn't arrive: the Resend dashboard, then `docker compose logs api | grep "failed to send"`.
