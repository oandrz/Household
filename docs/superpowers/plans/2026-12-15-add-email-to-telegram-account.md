# Add an Email and Password to a Telegram-only Account — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in member whose account has no email (they joined through
Telegram) can add an email address and a password from Settings. The request
is approved by a link sent to their Telegram chat, then finished by a link
mailed to the new address.

**Architecture:** There is a new `email_claims` table. Each row is one
attempt, and its state is read from which timestamps are set. A new
`EmailClaimService` (usecase) does the steps start → approve → verify,
against a narrow `EmailClaimRepository` port. The step that writes
`users.email` is a single repository transaction. Six HTTP routes are added:
two need a browser session, and four are public routes authorised by holding
a token. The frontend gets a Settings panel and two public pages.

**Tech Stack:** Go (chi, pgx v5, sqlc, goose), Postgres (citext), React +
TypeScript (TanStack Router/Query, zod, vitest).

**Spec:** `docs/superpowers/specs/2026-12-15-add-email-to-telegram-account-design.md`.
Read it before any task. Its "Why the row must look the same on both
branches" paragraph and its step-3 transaction rules are the two places a
plausible shortcut breaks the feature.

**Branch:** `feat/add-email-to-telegram-account`, cut from `main`. The repo
squash-merges, so keep everything on this one branch.

**One deviation from the spec:** the two signed-in routes are
`POST /api/v1/auth/email/requests` and `GET /api/v1/auth/email/requests/{id}`,
not `/auth/email` and `/auth/email/{id}`. That way they can't collide with
`/auth/email/approve` and `/auth/email/verify` in chi's tree, and no
frontend prefix covers both a signed-in route and a public one. Task 1 also
corrects the spec.

## Global Constraints

- Dependencies point inward: `internal/domain` uses only the standard library, `internal/usecase` adds only domain, and everything else lives under `internal/adapter/**` or `cmd/**` (`make lint-arch`).
- A missing row becomes `domain.ErrNotFound` at the adapter boundary. No pgx type leaves `internal/adapter/postgres`.
- Every 2xx except 204 carries a JSON body.
- A `switch` over a value read from a column or a request has a `default` that refuses.
- Comments state the rule, never a plan or task number or a line number (`make lint-comments`).
- Tokens are stored hashed only (`TokenGenerator.NewToken` / `HashToken`). A raw token never reaches a log line.
- Password rule: `validatePassword` (12–256 characters). Email format: `isPlausibleEmail` (`usecase/email.go`), after `strings.TrimSpace`.
- Approve link lifetime **15 minutes**. Verify link lifetime **1 hour**. Start limit **3 per user per hour**.
- Approve URL: `{BaseURL}/account/email/approve?token={raw}`. Verify URL: `{BaseURL}/account/email/verify?token={raw}`.
- Only an account whose `users.email` is NULL and that has a `telegram_accounts` row may start.
- Never log message text or URLs that contain a raw token. Never add a dev `TelegramSender` that logs text.
- Before running `go` or `make`, put `/Volumes/Oink_Machine/.local/opt/go-v1.24.2/bin` on `PATH` and export the colima `DOCKER_HOST` and `TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE` (CLAUDE.md, "Running it").

## Review Focus

1. **The same address in a different case** (`A@B.com` when `a@b.com` is registered). It must take the taken branch, because `users.email` is citext. Owned by Task 4: `TestApproveTreatsADifferentlyCasedRegisteredAddressAsTaken`.
2. **The approve link opened twice** (a link-preview robot plus a person, or a double tap). The GET preview changes nothing. A second POST answers 410, and only one mail goes out. Owned by Task 4: `TestApproveTwiceSendsOneMailAndTheSecondIsGone`.
3. **Sign out everywhere between approve and verify.** The emailed link answers 410 afterwards. Owned by Task 2: `TestRevokeAccessClosesAnOpenEmailClaimSoItsVerifyLinkIsDead`.
4. **Start pressed twice.** The first request's approve link is dead, and only one row is live. Owned by Task 1: `TestCreateClosesTheUsersEarlierOpenClaim`.
5. **An install with no bot configured.** The signed-in routes answer 404, the same as the Telegram routes do, and the panel shows the error instead of crashing. Owned by Task 5: `TestAddEmailRoutesAre404WithNoBotConfigured`.

---

### Task 1: Table, port and the simple repository methods

**Files:**
- Create: `api/migrations/00028_email_claims.sql`
- Create: `api/internal/adapter/postgres/queries/email_claim.sql`
- Create: `api/internal/usecase/ports_identity_email_claim.go`
- Create: `api/internal/adapter/postgres/email_claim_repo.go`
- Create: `api/internal/adapter/postgres/email_claim_repo_test.go`
- Modify: `api/internal/usecase/ports.go` (list the new ports file)
- Modify: `api/internal/domain/errors.go` (new sentinels)
- Modify: `docs/superpowers/specs/2026-12-15-add-email-to-telegram-account-design.md` (route rename above)
- Regenerate: `api/internal/adapter/postgres/sqlcgen` (`make sqlc`)

**Interfaces:**
- Produces, in `domain`:
  `ErrEmailAlreadySet`, `ErrEmailTaken`, `ErrEmailNotPlausible`, `ErrNoTelegramChat`, `ErrEmailClaimsRateLimited`, `ErrTelegramUnreachable`. Each gets a one-line doc comment saying when it is returned.
- Produces, in `usecase` (`ports_identity_email_claim.go`):
  ```go
  type EmailClaim struct {
      ID, UserID, Email string
      PasswordHash      string     // "" once completed or closed
      ApproveExpiresAt  time.Time
      ApprovedAt        *time.Time
      HasVerifyToken    bool       // false on the taken-address branch
      VerifyExpiresAt   *time.Time // set on BOTH approve branches
      CompletedAt       *time.Time
      ClosedAt          *time.Time
  }
  type EmailClaimRepository interface {
      Create(ctx context.Context, userID, email, passwordHash string, approveTokenHash []byte, approveExpiresAt, now time.Time) (string, error)
      ByID(ctx context.Context, id string) (EmailClaim, error)
      LiveByApproveToken(ctx context.Context, approveTokenHash []byte, now time.Time) (EmailClaim, error)
      Approve(ctx context.Context, approveTokenHash []byte, now time.Time, verifyTokenHash []byte, verifyExpiresAt time.Time) (EmailClaim, error)
      LiveByVerifyToken(ctx context.Context, verifyTokenHash []byte, now time.Time) (EmailClaim, error)
      Complete(ctx context.Context, verifyTokenHash []byte, now time.Time) (EmailClaim, error) // Task 2
      Close(ctx context.Context, id string, at time.Time) error
      CountSince(ctx context.Context, userID string, since time.Time) (int, error)
      Prune(ctx context.Context, before time.Time) (int64, error)
  }
  ```
  Each method's doc comment carries its rule:
  - **Create** closes the user's open claim and inserts the new one in one transaction.
  - **Live\*** returns `domain.ErrNotFound` for an unknown, expired, approved (approve token), completed or closed row, and does not tell them apart.
  - **Approve** is one guarded UPDATE. It returns `ErrNotFound` when the row is not live, and it accepts `verifyTokenHash == nil` (the taken branch) while still setting `verify_expires_at`.
  - **Close** is idempotent and clears `password_hash`.
  - **CountSince** counts rows created, of any state.
  - **Prune** deletes rows completed, closed, or past their last expiry before `before`.
  - It is a *person's* claim, so ownership checks stay in the service (ADR 8).

- [ ] **Step 1: Create the branch and commit the spec**

```bash
git switch -c feat/add-email-to-telegram-account
git add docs/superpowers/specs/2026-12-15-add-email-to-telegram-account-design.md docs/superpowers/plans/2026-12-15-add-email-to-telegram-account.md
git commit -m "Spec and plan: add an email and password to a Telegram-only account"
```

- [ ] **Step 2: Write the migration** with the columns from the spec's Data table, plus:
  - `CHECK (verify_token_hash IS NULL OR approved_at IS NOT NULL)`
  - `CHECK (verify_expires_at IS NULL OR approved_at IS NOT NULL)`
  - `CHECK (NOT (completed_at IS NOT NULL AND closed_at IS NOT NULL))`
  - `CHECK (completed_at IS NULL OR verify_token_hash IS NOT NULL)`
  - `CREATE UNIQUE INDEX email_claims_one_open_per_user ON email_claims (user_id) WHERE completed_at IS NULL AND closed_at IS NULL`

  Add a `-- +goose Down` that drops the table. The migration's header comment explains why a taken-address row has an expiry and no token.

- [ ] **Step 3: Write the failing repository tests** in `email_claim_repo_test.go`, using the testcontainers helper the other `*_repo_test.go` files use:
  - `TestCreateClosesTheUsersEarlierOpenClaim`: Create twice for one user. The first row's `ClosedAt` is set and `PasswordHash` is `""`. `LiveByApproveToken(firstHash)` is `ErrNotFound`. `LiveByApproveToken(secondHash)` succeeds.
  - `TestTheDatabaseAllowsOnlyOneOpenClaimPerUser`: a raw second INSERT with both rows open fails on `email_claims_one_open_per_user`.
  - `TestTheChecksRefuseAVerifyTokenOnAnUnapprovedRow` and `TestTheChecksRefuseARowBothCompletedAndClosed`: raw INSERTs are refused.
  - `TestApproveIsGuardedSoASecondApproveIsNotFound`: the first `Approve` returns the claim with `ApprovedAt` set. The second returns `domain.ErrNotFound`.
  - `TestApproveWithNoVerifyTokenStillSetsTheVerifyExpiry`: `HasVerifyToken == false`, `VerifyExpiresAt != nil`.
  - `TestLiveByApproveTokenIsNotFoundOnceExpired`: `now` is one second past `approve_expires_at`, and the result is `ErrNotFound`.
  - `TestPruneDeletesOnlyFinishedOrLapsedClaimsOlderThanTheCutoff`: one open and live row, one closed and old, one completed and old, one expired and old. Prune removes 3, and the live one stays.

- [ ] **Step 4: Run them and see them fail**

Run: `cd api && go test ./internal/adapter/postgres/ -run 'Claim|Approve|LiveBy|Prune.*Claim' -v`
Expected: FAIL to compile (`EmailClaimRepo` undefined).

- [ ] **Step 5: Write the sqlc queries and `EmailClaimRepo`** (`NewEmailClaimRepo(db *DB) *EmailClaimRepo`, with `var _ usecase.EmailClaimRepository = (*EmailClaimRepo)(nil)`). Every error goes through `translate`. `Complete` returns `errors.New("not implemented")` until Task 2. `make sqlc`.

- [ ] **Step 6: Run the tests and see them pass**

Run: `cd api && go test ./internal/adapter/postgres/ -run 'Claim|Approve|LiveBy|Prune.*Claim' -v`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add api/migrations/00028_email_claims.sql api/internal/adapter/postgres api/internal/usecase/ports_identity_email_claim.go api/internal/usecase/ports.go api/internal/domain/errors.go docs/superpowers/specs
git commit -m "Email claims: table, port and repository"
```

---

### Task 2: The finishing transaction, the cut-off, and retention

**Files:**
- Modify: `api/internal/adapter/postgres/email_claim_repo.go` (`Complete`)
- Modify: `api/internal/adapter/postgres/queries/email_claim.sql`, `queries/identity.sql`
- Modify: `api/internal/adapter/postgres/translate.go` (`users_email_key` → `domain.ErrEmailTaken`)
- Modify: `api/internal/adapter/postgres/access_revoke_repo.go` and `access_revoke_repo_test.go`
- Modify: `api/internal/usecase/ports_identity.go` (`AccessRevoker` doc: "every open email claim (closed)")
- Modify: `api/internal/usecase/retention.go` (+ `EmailClaims Pruner` in `RetentionDeps`, + `EmailClaims int64` in `PruneCounts`), `retention_test.go`
- Modify: `api/cmd/api/main.go` (retention wiring), `api/cmd/adminctl` prune output if it prints counts
- Test: `api/internal/adapter/postgres/email_claim_repo_test.go`, `retention_repo_test.go`

**Interfaces:**
- Consumes: Task 1's `EmailClaimRepository`.
- Produces: `Complete(ctx, verifyTokenHash, now) (EmailClaim, error)`, with this contract:
  1. One guarded UPDATE consumes the verify token. It requires an unexpired token, `completed_at IS NULL AND closed_at IS NULL`, and `verify_token_hash = $1`. Zero rows means `domain.ErrNotFound`.
  2. `UPDATE users SET email = $claim.email, password_hash = $claim.password_hash WHERE id = $user AND email IS NULL`. Zero rows means `domain.ErrEmailAlreadySet`. A violation of `users_email_key` means `domain.ErrEmailTaken`.
  3. Stamp `completed_at` and clear `password_hash`. Then commit.
  4. On `ErrEmailAlreadySet` or `ErrEmailTaken`, the transaction has rolled back, so a **separate** statement then closes the claim before returning the error.

  `Complete` does not check membership: `MemberService.Remove` calls `RevokeAccess`, which closes the claim.

- [ ] **Step 1: Write the failing tests**
  - `TestCompleteWritesTheEmailAndPasswordAndClearsTheStoredHash`: afterwards, `users.email` and `users.password_hash` hold the claim's values, the claim has `CompletedAt` set, and `PasswordHash == ""`.
  - `TestCompleteOnATakenAddressIsEmailTakenAndClosesTheClaim`: another user holds the same address in different case (`A@B.com` vs `a@b.com`). The result is `ErrEmailTaken`, the claim's `ClosedAt` is set, and the user's email is still NULL.
  - `TestCompleteForAUserWhoAlreadyHasAnEmailIsEmailAlreadySet`: the result is `ErrEmailAlreadySet`, and the claim is closed.
  - `TestCompleteTwiceIsNotFoundTheSecondTime`.
  - `TestRevokeAccessClosesAnOpenEmailClaimSoItsVerifyLinkIsDead`: approve, then `RevokeAccess(user, KeepChat)`, then `Complete` gives `ErrNotFound`.
  - Extend `TestEveryWayInIsCoveredByRevokeAccess` so it creates an open claim and asserts it is closed.
  - `TestRetentionPrunesEmailClaims` in the usecase retention test, using its existing double.

- [ ] **Step 2: Run them and see them fail**

Run: `cd api && go test ./internal/adapter/postgres/ ./internal/usecase/ -run 'Complete|RevokeAccess|EveryWayIn|Retention' -v`
Expected: FAIL (`Complete` is not implemented, and RevokeAccess leaves the claim open).

- [ ] **Step 3: Implement `Complete`**, add `CloseOpenEmailClaimsForUser` to `RevokeAccess`'s transaction, add the `translate.go` entry with its comment, and wire `EmailClaims` into `RetentionService` (`Prune` runs it next to `TelegramLinks`) and into `main.go`'s `RetentionDeps`. `make sqlc`.

- [ ] **Step 4: Run the tests and see them pass** (the same command). Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api
git commit -m "Email claims: finish in one transaction; sign-out and retention cover them"
```

---

### Task 3: Service — start and status

**Files:**
- Create: `api/internal/usecase/email_claim.go`
- Create: `api/internal/usecase/email_claim_test.go`
- Modify: `api/internal/usecase/testdouble_test.go` (an `emailClaimDouble`, plus the new mailer methods on `mailerDouble`)
- Modify: `api/internal/usecase/ports_platform.go` (two `Mailer` methods), `api/internal/adapter/mail/smtp.go`, the mailer fake in `api/internal/adapter/http/api_test.go`

**Interfaces:**
- Consumes: Task 1's port and sentinels. Also `UserRepository.ByID` and `.ByEmail`, `MembershipRepository.ByUser`, `TelegramAccountRepository.ByUserID`, `TelegramSender`, `Mailer`, `PasswordHasher`, `TokenGenerator`, `AccessRevoker` and `Clock`.
- Produces:
  ```go
  // Mailer gains:
  SendEmailVerification(ctx context.Context, to, name, url string) error
  SendEmailAlreadyInUse(ctx context.Context, to string) error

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
  func NewEmailClaimService(d EmailClaimDeps) *EmailClaimService
  type EmailClaimStart struct { ID, Email string; ApproveExpiresAt time.Time }
  type EmailClaimStatus string
  const (
      EmailClaimAwaitingChat  EmailClaimStatus = "awaiting_chat"
      EmailClaimAwaitingEmail EmailClaimStatus = "awaiting_email"
      EmailClaimDone          EmailClaimStatus = "done"
      EmailClaimExpired       EmailClaimStatus = "expired"
  )
  func (s *EmailClaimService) Start(ctx context.Context, userID, email, password string) (EmailClaimStart, error)
  func (s *EmailClaimService) Status(ctx context.Context, userID, claimID string) (EmailClaimStatus, error)
  ```
- **Start's order** (each refusal comes before any write or hash):
  1. Trim the email and check it with `isPlausibleEmail` (`ErrEmailNotPlausible`), then `validatePassword`.
  2. `Hasher.Full()` gives `ErrHasherBusy`.
  3. The user has an email: `ErrEmailAlreadySet`.
  4. No binding: `ErrNoTelegramChat`.
  5. `CountSince(user, now-1h) >= 3`: `ErrEmailClaimsRateLimited`.
  6. Hash the password, mint the token and `Create`.
  7. `Telegram.SendMessage`. On error, `Close(id)` and return `ErrTelegramUnreachable`.

  **Start never calls `Users.ByEmail`.**
- Bot text, exactly:
  `"Someone asked to add %s and a new password to your Hearth account.\n\nIf that was you, open this link to approve it. It works once, for 15 minutes:\n%s\n\nIf it wasn't you, ignore this message and use Sign out everywhere in Hearth's Settings."`
- **Status** follows the spec:
  - another user's claim, or an unknown id: `ErrNotFound`;
  - completed: `done`;
  - closed: `expired`;
  - not approved: `awaiting_chat` until the approve expiry, then `expired`;
  - approved: `awaiting_email` until `VerifyExpiresAt`, then `expired`.

  It never reads `HasVerifyToken`.

- [ ] **Step 1: Write the failing tests** in `email_claim_test.go`:
  - `TestStartSendsTheApproveLinkToTheBoundChat`: one Telegram message to the bound chat id, which contains the address and `/account/email/approve?token=`. The returned `ApproveExpiresAt` is now+15m.
  - `TestStartRefusesAnAccountThatAlreadyHasAnEmail` → `ErrEmailAlreadySet`, and no message is sent.
  - `TestStartRefusesAnAccountWithNoTelegramChat` → `ErrNoTelegramChat`.
  - `TestStartRefusesAShortPasswordBeforeHashing`: the 11-character case refuses, the hasher is never called, and no row is written.
  - `TestStartRefusesAnImplausibleAddress` → `ErrEmailNotPlausible`.
  - `TestStartIsLimitedToThreeAnHour`: the fourth gives `ErrEmailClaimsRateLimited`.
  - `TestStartNeverLooksTheAddressUp`: the user double records zero `ByEmail` calls.
  - `TestStartClosesTheRowWhenTheChatCannotBeReached`: the sender fails, so the result is `ErrTelegramUnreachable` and the row is closed.
  - `TestStatusMovesFromAwaitingChatToExpiredAfterFifteenMinutes`.
  - `TestStatusHidesAnotherMembersClaim` → `ErrNotFound`.

- [ ] **Step 2: Run them and see them fail**

Run: `cd api && go test ./internal/usecase/ -run 'TestStart|TestStatus' -v`
Expected: FAIL to compile.

- [ ] **Step 3: Implement** `Start` and `Status`, the two `Mailer` methods, the SMTP bodies, and the double methods.
  - SMTP subjects: `"Finish adding this email to Hearth"` and `"This email already has a Hearth account"`.
  - The verification body names the link's one-hour life.
  - The already-in-use body says nothing changed, and that if you meant to add it, the account that already uses it can sign in at `{BaseURL}/sign-in`.
  - The double methods `signalSent()` like `SendMagicLink`.

- [ ] **Step 4: Run the tests and see them pass** (the same command). Expected: PASS. Also run `go build ./...`.

- [ ] **Step 5: Commit**

```bash
git add api
git commit -m "Email claims: start from Settings, approve link to the chat, status"
```

---

### Task 4: Service — approve, verify, and the matching branches

**Files:**
- Modify: `api/internal/usecase/email_claim.go`, `email_claim_test.go`

**Interfaces:**
- Produces:
  ```go
  type EmailClaimPreview struct { Email, DisplayName string }
  type EmailClaimDone struct { Email string; SignedOutEverywhere bool }
  func (s *EmailClaimService) PreviewApprove(ctx context.Context, token string) (EmailClaimPreview, error)
  func (s *EmailClaimService) Approve(ctx context.Context, token string) (string, error)          // returns the email
  func (s *EmailClaimService) PreviewVerify(ctx context.Context, token string) (string, error)
  func (s *EmailClaimService) Verify(ctx context.Context, token string) (EmailClaimDone, error)
  ```
- A dead token (repository `ErrNotFound`) becomes `domain.ErrTokenExpired` in all four.
- **Approve:**
  1. `LiveByApproveToken`.
  2. `Users.ByEmail(claim.Email)`. This runs on every call, on both branches.
  3. Free address: mint a verify token. Taken address: verify hash `nil`.
  4. `Claims.Approve(hash, now, verifyHash, now+1h)`. `ErrNotFound` here means a concurrent approve won, so answer `ErrTokenExpired`.
  5. Send off the request path: `SendEmailVerification(email, displayName, {BaseURL}/account/email/verify?token=…)` or `SendEmailAlreadyInUse(email)`. Use a goroutine with `recover`, `context.Background()` and a timeout, the same as `sendMagicLinkAsync`.

  Every error after step 1 is logged with a hashed address and answered as success with the email. This is `RequestMagicLink`'s rule.
- **Verify:**
  1. `Claims.Complete` (`ErrEmailTaken` and `ErrEmailAlreadySet` pass through).
  2. `Access.RevokeAccess(userID, KeepChat)`. On error, log it and return `SignedOutEverywhere: false`. Never roll back.
  3. Look up the binding and send exactly `"%s was added to your Hearth account. You can now sign in with it and your new password."` to the chat. A failure is only logged.

- [ ] **Step 1: Write the failing tests:**
  - `TestApproveOnAFreeAddressMailsAVerifyLink`: one `SendEmailVerification` to the address, with a URL containing `/account/email/verify?token=`.
  - `TestApproveOnATakenAddressMailsTheInUseNoticeAndNoLink`: one `SendEmailAlreadyInUse`, and zero verification mails.
  - `TestApproveAnswersTheSameAndReadsTheSameOnBothBranches`: run a free claim and a taken claim side by side. Both `Approve` results equal the email with a nil error. Each sends exactly one mail. `Status` reads `awaiting_email` for both at +1m and at +59m, and `expired` for both at +61m.
  - `TestApproveTreatsADifferentlyCasedRegisteredAddressAsTaken`: the user double's `ByEmail` must fold case the way citext does. Add that to the double if it doesn't already.
  - `TestApproveTwiceSendsOneMailAndTheSecondIsGone`: the second call gives `ErrTokenExpired`, and the mail count is 1.
  - `TestPreviewApproveChangesNothing`: preview, then approve still works.
  - `TestVerifyWritesTheEmailSignsOutEverywhereAndTellsTheChat`: `RevokeAccess` was called with `KeepChat`, one chat message contains `was added`, and `SignedOutEverywhere == true`.
  - `TestVerifyReportsAFailedSignOutWithoutUndoingTheEmail`: `SignedOutEverywhere == false`, and the email is still set.
  - `TestVerifyOnADeadLinkIsTokenExpired`.

- [ ] **Step 2: Run them and see them fail**

Run: `cd api && go test ./internal/usecase/ -run 'TestApprove|TestPreview|TestVerify' -race -v`
Expected: FAIL.

- [ ] **Step 3: Implement** the four methods.

- [ ] **Step 4: Run the tests and see them pass** (the same command, with `-race`). Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/internal/usecase
git commit -m "Email claims: chat approval and mailed verification, identical on a taken address"
```

---

### Task 5: HTTP routes, error mapping and wiring

**Files:**
- Create: `api/internal/adapter/http/email_claim_handlers.go`
- Create: `api/internal/adapter/http/email_claim_api_test.go`
- Modify: `api/internal/adapter/http/router.go` (the `Deps.EmailClaim *usecase.EmailClaimService` field and the routes)
- Modify: `api/internal/adapter/http/errors.go` (new sentinels)
- Modify: `api/cmd/api/main.go` (construct the service only when a bot is configured, next to `telegramLinkSvc`)
- Modify: `api/cmd/hearthctl/routes_test.go` (the skip regex alternation becomes `(sign-up|magic-link|telegram|email)`)

**Interfaces:**
- Consumes: Tasks 3 and 4.
- **Routes** (all under `/api/v1/auth`). Keep each `.Post`/`.Get` on one line with its path, as `routes_test.go` expects.
  - Signed-in group: `requireSession`, `householdLimit`, `requireFeature(FlagTelegramSignIn)`, `requireCSRF`, `requireCookieSession`, plus a per-IP limiter at **10/hour** on the POST.
    - `POST /email/requests` with `{email,password}` (body limit `maxChangePasswordBodyBytes`) → `202 {"id","email","approveExpiresAt"}`.
    - `GET /email/requests/{id}` → `200 {"status"}`.
  - Public group with a per-IP limiter at **20/hour**, its own instance:
    - `GET /email/approve/{token}` → `200 {"email","displayName"}`.
    - `POST /email/approve` with `{token}` → `200 {"email"}`.
    - `GET /email/verify/{token}` → `200 {"email"}`.
    - `POST /email/verify` with `{token}` → `200 {"email","signedOutEverywhere"}`.
  - If `deps.EmailClaim == nil`, every route answers 404, following the same pattern the Telegram handlers use for a nil service.
  - `POST /email/verify` clears this browser's session and CSRF cookies when `signedOutEverywhere` is true, because that browser's session was just revoked.
- **errors.go entries:**

  | sentinel | status | code | message |
  |---|---|---|---|
  | `ErrEmailAlreadySet` | 409 | `EMAIL_ALREADY_SET` | "This account already has an email address." |
  | `ErrEmailTaken` | 409 | `EMAIL_TAKEN` | "This address can no longer be added. It belongs to another account." |
  | `ErrEmailNotPlausible` | 422 | `EMAIL_NOT_VALID` | "Enter a valid email address." |
  | `ErrNoTelegramChat` | 409 | `NO_TELEGRAM_CHAT` | "Connect Telegram first: it approves this change." |
  | `ErrEmailClaimsRateLimited` | 429 | `EMAIL_CLAIM_RATE_LIMITED` | "Too many attempts. Try again in an hour." |
  | `ErrTelegramUnreachable` | 503 | `TELEGRAM_UNREACHABLE` | "We couldn't reach your Telegram chat. Try again in a minute." |

- [ ] **Step 1: Write the failing API tests** in `email_claim_api_test.go`, using the harness `access_reset_api_test.go` uses:
  - `TestStartingAnEmailClaimNeedsABrowserSession`: an API token gets 401/403, the same as the Telegram link routes.
  - `TestStartingAnEmailClaimNeedsCSRF`.
  - `TestStartAnswers202WithTheRequestId`.
  - `TestApprovePreviewOfADeadTokenIs410`.
  - `TestApproveAnswersTheSameBodyForAFreeAndATakenAddress`: byte-equal bodies apart from the address.
  - `TestVerifyClearsTheCookiesOfTheBrowserItSignedOut`.
  - `TestAddEmailRoutesAre404WithNoBotConfigured`.

- [ ] **Step 2: Run them and see them fail**

Run: `cd api && go test ./internal/adapter/http/ -run 'EmailClaim|Approve|Verify|AddEmail' -v`
Expected: FAIL.

- [ ] **Step 3: Implement** the handlers, routes, errors and `main.go` wiring, and the `routes_test.go` regex.

- [ ] **Step 4: Run the tests and see them pass**

Run: `cd api && go test ./internal/adapter/http/ ./cmd/... -v -run 'EmailClaim|Approve|Verify|AddEmail|RouteTable'`
Expected: PASS, including `TestRouteTableMatchesRouterGo`.

- [ ] **Step 5: Commit**

```bash
git add api
git commit -m "Email claims: HTTP routes, guards and error mapping"
```

---

### Task 6: Settings panel

**Files:**
- Create: `web/src/features/settings/AddEmailPanel.tsx`, `AddEmailPanel.test.tsx`, `useAddEmail.ts`
- Modify: `web/src/features/settings/schemas.ts` (`emailClaimStartSchema`, `emailClaimStatusSchema` with `status: z.enum(["awaiting_chat","awaiting_email","done","expired"])`)
- Modify: `web/src/features/settings/YourSignInPanel.tsx` (render `<AddEmailPanel />` when `!hasEmail`), and its test

**Interfaces:**
- Consumes: the Task 5 routes.
- Produces: `useStartAddEmail()` (a mutation of `{email,password}` → `{id,email,approveExpiresAt}`) and `useAddEmailStatus(id: string | null)`. The status hook polls every 3 s while the status is `awaiting_chat` or `awaiting_email`, and stops otherwise. Reuse the shape of `telegramPollInterval`.
- **Panel states and copy:**
  - Form: "Add an email so you can sign in without Telegram." Fields Email and New password (with the hint "At least 12 characters"), and an "Add email" button.
  - `awaiting_chat`: "Approve it in your Telegram chat. The link there works for 15 minutes."
  - `awaiting_email`: "Check {email} for a link to finish. It works for an hour."
  - `done`: "Done. Sign in with {email} and your new password." In practice the session's revocation usually redirects to sign-in first.
  - `expired`: "That request ran out." with a "Start again" button.
  - Every state except the form has "Start again".
  - Errors come from `apiErrorMessage`.

- [ ] **Step 1: Write the failing tests:**
  - `shows the add-email form only for an account with no email`: render `YourSignInPanel` with `me.user.email` set to "", then to "a@b.com".
  - `refuses a password under 12 characters before sending`.
  - `moves from "approve in Telegram" to "check your email" as the status changes`, with a mocked fetch.
  - `offers Start again once the request expires`.

- [ ] **Step 2: Run them and see them fail**

Run: `cd web && npx vitest run src/features/settings/AddEmailPanel.test.tsx src/features/settings/YourSignInPanel.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement** the panel and hooks.

- [ ] **Step 4: Run the tests and see them pass** (the same command). Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/features/settings
git commit -m "Settings: add an email to a Telegram-only account"
```

---

### Task 7: Public approve and verify pages

**Files:**
- Create: `web/src/features/auth/AddEmailApproveScreen.tsx`, `AddEmailVerifyScreen.tsx`, `useAddEmailLinks.ts`, and a test for each screen
- Modify: `web/src/routes/router.tsx` (two root-level routes `/account/email/approve` and `/account/email/verify`, each with `validateSearch` for `token`, the same as `signInMagicRoute`)
- Modify: `web/src/routes/publicRoutes.ts`: add `"/account/email/"` to `PUBLIC_ROUTE_PREFIXES`, and add **only** `"/api/v1/auth/email/approve"` and `"/api/v1/auth/email/verify"` to `PRE_AUTH_API_PREFIXES`. Its comment says why `/api/v1/auth/email` itself must never be added (`startsWith`).
- Modify: `web/src/features/auth/SignUpCompleteScreen.tsx` and its test. The Telegram sentence becomes: "You are signing up with Telegram. Your sign-in links come to that chat. To sign in with an email and password too, add an email in Settings → Your sign-in."

**Interfaces:**
- Consumes: the Task 5 public routes.
- Screens:
  - **Approve:** the GET preview fills "Add {email} to {displayName}'s Hearth account?" with an [Approve] button that POSTs. Then "Check {email} for a link to finish." A 410 shows "This link has expired or has already been used. Start again from Settings."
  - **Verify:** the GET preview fills "Finish adding {email} to your Hearth account?" with a [Finish] button. Then "Done. You can now sign in with {email} and your new password." with a link to `/sign-in`. When `signedOutEverywhere` is false, it adds: "We couldn't sign out your other devices. Use Sign out everywhere in Settings." For a 409, show the server's message.
  - **Neither page calls `useMe()`.**

- [ ] **Step 1: Write the failing tests:**
  - `approve page shows the address before anything is approved`: only the GET was made.
  - `approve page posts only on the button`.
  - `verify page shows the sign-out warning when signedOutEverywhere is false`.
  - `a 410 on either page says the link is dead`.
  - The existing `publicRoutes.test.ts` must still pass, and should fail if the prefix is removed.

- [ ] **Step 2: Run them and see them fail**

Run: `cd web && npx vitest run src/features/auth/AddEmail src/routes/publicRoutes.test.ts src/features/auth/SignUpCompleteScreen.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement** the screens, hooks, routes and the prefix lists.

- [ ] **Step 4: Run the tests and see them pass** (the same command). Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src
git commit -m "Public pages to approve and finish adding an email"
```

---

### Task 8: Load-bearing comments, ADR and docs

**Files:**
- Modify: `api/internal/usecase/telegram_link.go`. Add a comment on `Confirm`'s already-linked refusal and on `Unlink`'s no-email refusal: "Adding an email to a Telegram-only account relies on this (ADR 15): a stolen session must not be able to swap the chat that approves it."
- Create: `docs/adr/0015-adding-an-email-needs-the-chats-approval.md`, with the content the spec's "Documents to update" lists (it amends ADR 4's "only a URL crosses the chat")
- Modify: `docs/adr/0004-telegram-as-a-second-delivery-channel.md` (an amendment note pointing at ADR 15)
- Modify: `docs/SYSTEM_DESIGN.md`. Use the `maintaining-system-design` skill: the flow, the `email_claims` table, the six routes, and `RevokeAccess`'s new sweep.
- Modify: `docs/FEATURE_TRACKER.md`. The "Attach an email address…" row gets its status (✅ only after Task 9's walk, otherwise 🟡 with the gap named), and the summary table is recounted.
- Modify: `docs/GUIDE.md` (an "Add an email to a Telegram account" section), `docs/HANDOVER.md` (current state)

- [ ] **Step 1: Write the ADR and the code comments.** Run `make lint-comments` and expect PASS (no plan or task numbers in the comments).
- [ ] **Step 2: Update SYSTEM_DESIGN, GUIDE and HANDOVER** with the skill.
- [ ] **Step 3: Commit**

```bash
git add api/internal/usecase/telegram_link.go docs
git commit -m "ADR 15 and docs: adding an email needs the chat's approval"
```

---

### Task 9: Prove it — full suite, mutation check, real browser walk

- [ ] **Step 1: Run the full lint and suite**

Run: `make lint && make test`
Expected: both green.

- [ ] **Step 2: Mutation-check two tests** (use the `proving-tests-can-fail` skill):
  - In `Approve`, make the taken branch close the row (`Claims.Close`) instead of setting an expiry. `TestApproveAnswersTheSameAndReadsTheSameOnBothBranches` must fail.
  - Remove `CloseOpenEmailClaimsForUser` from `RevokeAccess`. `TestRevokeAccessClosesAnOpenEmailClaimSoItsVerifyLinkIsDead` must fail.

  Revert both mutations and confirm the suite is green again.

- [ ] **Step 3: Walk it in a real browser.** Use gstack `/browse` against `make dev` at http://localhost:5173 (check `lsof -i :5173` first, because two Docker engines can host the stack). Use a Telegram-only account bound to the dev bot ADR 8 records. Do the walk:
  1. Start in Settings.
  2. Read the bot message in the real chat and open the approve link.
  3. See the address on the approve page, then press Approve.
  4. Open the mail in Mailpit (http://localhost:8025) and finish.
  5. The Settings tab lands on sign-in.
  6. Sign in with the new email and password.
  7. "Sign out everywhere" now says the chat will be disconnected.

  Then repeat steps 1–4 with an address another account already uses. The panel must read "check your email" the same as before, and Mailpit must show the in-use notice. If the dev bot can't be reached from this machine, stop and say so. Do not invent a logging sender.

- [ ] **Step 4: Finish the docs.** Mark the FEATURE_TRACKER row ✅ (or 🟡 naming what the walk could not cover) and recount the summary. Add to `docs/LEARNING.md` what this taught. At least the poll-side leak the builder check found belongs as evidence under the existing enumeration/oracle pattern. Commit.

```bash
git add docs
git commit -m "Tracker and learning log: add an email to a Telegram-only account"
```
