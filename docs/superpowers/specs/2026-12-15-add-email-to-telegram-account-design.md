# Add an email address and password to a Telegram-only account — design

**Status:** draft for the product owner's approval, 2026-12-15.
**Closes:** `docs/FEATURE_TRACKER.md`, "Attach an email address to a
Telegram-only account" (⬜ since 2026-09-01).

## Why

A real user signed up through Telegram and now wants to sign in on the web
with an email address and a password. Today they can't. A Telegram sign-up
leaves `users.email` NULL, and every way in except Telegram looks a person up
by email:

- password sign-in (`AuthService.SignIn` → `Users.ByEmail`);
- "email me a sign-in link" (`AuthService.RequestMagicLink`);
- operator recovery (`adminctl reset-password --email=`).

So Telegram is that account's only door, and if the chat is lost the
operator's only fix is hand-written SQL. Settings → Your sign-in also hides
"Change password" for an account with no email, because that password signs
nothing in.

There are two kinds of Telegram-only account, and this feature serves both:

- **Born in a chat** (Telegram sign-up). They typed a password at sign-up.
  It is stored but has never been usable, so they may not remember it.
- **Let in through a Telegram invite** (the knock). They have no password
  at all.

## Goals

- A signed-in Telegram-only member can start adding an email address from
  Settings, and chooses the password on the page the emailed link opens.
  After that, password sign-in, emailed sign-in links and `adminctl
  reset-password --email=` all work for them, exactly as they do for an
  account that signed up by email.
- Their Telegram chat stays connected the whole time and afterwards.
- **A stolen browser session cannot do this.** This is the reason for the
  shape below (see "The threat").

## Non-goals

- Changing or removing an email address an account already has. Only an
  account with **no** email can use this.
- Telegram inline buttons (Approve / Reject under the bot's message). They
  were considered and can be added later; see Approaches.
- Signing a browser in from the emailed link. The emailed link finishes the
  change; signing in stays with the routes that already do it.
- Changing what Telegram sign-up asks for.

## Anti-goals (it fails even if it "works")

- An address that already belongs to another account gives a different
  answer, timing or mail than a free one, **to anyone who has not proved
  they own that address**. That would let anyone find out who has an
  account.
- The email is written before both the chat **and** the mailbox have said
  yes.
- The account ends up with a password the chat never approved. The chat
  approves an address; anything else the request carried would be
  unapproved, so the password is not carried by the request at all.
- A personal API token can start the change. A leaked token must never be
  able to add a way in that outlives the token's own revocation (ADR 7's
  rule, the same one `requireCookieSession` already enforces for
  connecting a chat).

## The threat, and why the chat has to approve

Checking the email address only proves who owns **the address**. It says
nothing about who owns **the account**. Suppose someone steals a signed-in
browser session (a copied cookie, a borrowed laptop). With email checking
alone they could add their own address, open the link in their own
mailbox, set a password, and keep the account permanently. "Sign out
everywhere" would not help, because they would simply sign back in with
the password.

The owner closed the same kind of hole on 2026-11-30, when a Telegram
sign-in link stopped opening the password-reset window.

A second shape of the same attack: the thief starts a request for the
**owner's own** address. The owner sees a familiar address in the chat,
approves it, and finishes from their own mailbox. If the password had been
typed at the start, the account would now have the thief's password. So the
password is chosen only at the last step, by whoever holds the mailbox.

So the request also has to be approved from the account's Telegram chat.
The thief has the browser but not the phone. This holds because a
Telegram-only account's chat **cannot be swapped from the browser**:

- `TelegramLinkService.Confirm` refuses to bind a second chat to a user who
  already has one (`ErrTelegramAlreadyLinked`).
- `TelegramLinkService.Unlink` refuses for an account with no email
  (`ErrTelegramUnlinkWouldLockOut`).

**Both refusals are now load-bearing for this feature.** Anyone changing
either one has to re-read this design. Each gets a comment at the point
someone would change it, and a test that names this feature.

## Approaches (how the chat approves)

The bot can only send plain text today. Its one confirmation ("Reply /yes
or /no" for logging a spend) keeps the pending question in memory, so a
restart forgets it.

1. **An approval link sent to the chat — chosen by the product owner.** The
   bot sends a link to a Hearth page with an **Approve** button. Having
   the link proves you have the chat. It reuses the "Continue signing in"
   page pattern that magic links already use (a GET only shows the page,
   and a POST does the work, so a link-preview robot that opens the URL
   approves nothing). Nothing changes in how the bot reads messages. Cost:
   one extra browser hop on the phone.
2. **Reply /yes in the chat.** Rejected. The pending question would have to
   move from memory into the database. It would need its own command so it
   doesn't clash with the spend /yes. And it adds a second kind of check
   to `Commander`, the bot's other inbound edge (ADR 8). That is the most
   bot change for the least gain.
3. **Inline Approve / Reject buttons.** Deferred. It is the nicest
   experience, but the poller, the parser and the client would all have to
   learn a new kind of Telegram update (`callback_query`), so it is all new
   code with nothing to reuse. It can replace step 2 below later without
   changing anything else.

## What the person sees

```
Settings → Your sign-in            (only for an account with no email)
  "Add an email so you can sign in without Telegram. You'll choose a
   password when you finish from the email."
  [ Email ]  [ Add email ]
      ↓
  "Approve it in your Telegram chat. The link there works for 15 minutes."
      ↓  bot message in their chat:
  "Someone asked to add a@b.com to your Hearth account, so it can be used
   to sign in. If that was you, open this link to approve it: <link>
   If it wasn't you, ignore this and use Sign out everywhere in Settings."
      ↓  the link opens /account/email/approve
  "Add a@b.com to Andreas's Hearth account?"   [ Approve ]
      ↓
  "Check a@b.com for a link to finish."  (Settings: "...You'll choose your
   password there.")
      ↓  email to a@b.com ("you'll choose your password on that page"),
         link opens /account/email/verify
  "Finish adding a@b.com to Andreas's Hearth account?"
  "If you didn't ask for this, close this page. Nothing changes."
  [ New password (at least 12 characters) ]   [ Finish ]
      ↓
  "Done. You can now sign in with a@b.com and your new password."
  Bot posts to the chat: "a@b.com was added to your Hearth account."
```

The Settings panel polls while a request is open and moves through
*waiting for Telegram → waiting for your email → done / expired*. "Start
again" is always offered.

The approve page **shows the address**. That is the piece of evidence the
chat holder needs, the same way ADR 10's confirm screen shows the chat's
`@username`. Without it, the page would only be asking "approve something?",
and that is not a real confirmation.

## Design

### Step 1 — start (signed-in browser)

`POST /api/v1/auth/email/requests` with `{ email }` (no password: see step 3).
It needs a browser session: `requireSession`, `requireCSRF`,
`requireCookieSession` and the household limit, plus its own per-IP limiter
(it sends a chat message). If
`FlagTelegramSignIn` is off, the route refuses: the chat could not be
reached. The flag is checked on the two signed-in routes (start and status). Flags
are worked out per household from the session, and the four public routes
(approve and verify, GET and POST) have no session, so they cannot check it. The service:

1. Refuses if the account already has an email (409). Refuses if it has no
   Telegram binding (409, which covers a child's profile with neither).
   Refuses over **3 requests per user per hour** (429).
2. Checks the email's format. **It does not check whether the address is
   taken.** That check happens later, and only the mailbox ever learns the
   answer.
3. Writes a request row (see Data) with a hashed approve token that expires
   in **15 minutes**. Any earlier open request
   from the same user is closed in the same transaction, so a user has at
   most one live request.
4. Sends the bot message to the bound chat, **after the commit**. If the
   send fails, the row is closed and the route answers an error saying the
   chat could not be reached. Nothing here can leak which addresses are
   taken: the caller is signed in, the chat is theirs, and the address has
   not been looked at yet.
5. Answers `202 { id, email, approveExpiresAt }`.

`GET /api/v1/auth/email/requests/{id}` (same guards) answers the status for the
panel to poll. Someone else's row id answers 404, the same as an unknown
id (the `TelegramLinkService.Status` rule).

### Step 2 — approve (whoever holds the chat link; no session)

- `GET /api/v1/auth/email/approve/{token}` is a public preview. It answers
  `{ email, displayName }` for a live token, and `410` for an unknown,
  expired or used one (one answer for all three).
- `POST /api/v1/auth/email/approve` with `{ token }` is public and has its
  own per-IP limiter, because it sends mail. It marks the row approved and
  then branches **silently**:
  - **Address free:** mint a verify token (expires in **1 hour**, because
    mail can be slow) and mail `SendEmailVerification(to, name, url)`.
  - **Address already belongs to someone:** set `approved_at` and a
    `verify_expires_at` exactly as the free branch does, but **no verify
    token, and leave `closed_at` empty**. Then mail
    `SendEmailAlreadyInUse(to)` instead. It contains no token, and says an
    account already uses this address, and that if you meant to add it,
    nothing has changed. The mail is as load-bearing as
    `SendSignupForExistingAccount`: if only the free branch sent mail, the
    *missing* email would be the leak.
  - **Why the row must look the same on both branches:** the signed-in
    person who started the request has *not* proved they own the mailbox,
    and the Settings panel polls `GET /auth/email/requests/{id}`. If the taken branch
    closed the row, the panel would flip to "expired" straight away while a
    free address sat on "waiting for your email". That would be the same
    leak, just read from the poll. So both rows stay "waiting for your
    email" until the same one-hour mark, then read "expired". The cost:
    a taken-address row stays the user's live request for that hour, until
    the next Start closes it.
  - Approve is **one guarded UPDATE** (live approve token, not expired,
    `approved_at`, `completed_at` and `closed_at` all NULL), checked by
    rows affected. A second POST of the same link therefore mints no
    second token and sends no second mail.
  - Both branches answer the same `200 { email }`, and both send off the
    request path (the `sendMagicLinkAsync` pattern), so timing cannot tell
    them apart either. Every failure after the token check is logged and
    answered as success. That is `RequestMagicLink`'s rule: any step that
    can only be reached on one branch must never put an error on the wire.

### Step 3 — finish (whoever holds the emailed link; no session)

- `GET /api/v1/auth/email/verify/{token}` is a preview. It answers
  `{ email, displayName }` (the page is about to ask for that account's
  password), or 410.
- `POST /api/v1/auth/email/verify` with `{ token, password }`. **The
  password is chosen here**, by whoever holds the mailbox; the chat approved
  only the address. Before anything is spent, the password is checked with
  `validatePassword` (12–256; a refusal answers 422 and leaves the link
  usable), the token is checked to be live (a dead one answers 410 before
  any hash runs), membership is checked, and a full hasher queue answers
  503. Then the password is hashed and, in one transaction:
  1. Consume the verify token with one guarded UPDATE that requires an
     unexpired token **and** `completed_at IS NULL AND closed_at IS NULL`.
     Unknown, used, expired **or closed** all answer 410. The closed case
     matters: after Sign out everywhere closes the request (see Data), the
     emailed link must stop working.
  2. Check the membership still exists. If not, close the claim, write
     nothing and answer 410 (link expired). It reveals nothing to a link
     holder.
  3. `UPDATE users SET email = …, password_hash = … WHERE id = $1 AND
     email IS NULL`, checked by rows affected (0 rows means the account
     already has an email: 409). Write it this way, not as a read followed
     by a write. `users.email` is citext UNIQUE, and **that constraint, not
     an earlier check, is the real gate**. A clash (the address was taken
     between approve and finish) is mapped to its own named error, the way
     `InviteRepository.Admit` maps its clashes. Today `users_email_key` is
     not in `uniqueConstraintErrors` (`postgres/translate.go`), so it would
     otherwise arrive as a bare `ErrAlreadyExists`. It answers 409
     `EMAIL_TAKEN`, "this address can no longer be added". Saying so here is fine: the caller
     has just proved they own the address. A unique violation aborts the
     Postgres transaction, so closing the request happens in a **separate
     statement after the rollback**.
  4. Revoke every session and API token of the account, **in this same
     transaction**. Here is why. Before this moment, a stolen session
     cannot touch the chat. From the moment the email is committed,
     `TelegramLinkService.Unlink` stops refusing, and a session stolen
     earlier could disconnect the chat and connect its own. Revoking inside
     the transaction leaves no moment where both are true.
  5. Mark the request completed.
- After the commit, `AccessRevoker.RevokeAccess(userID, KeepChat)` does the
  rest of the cut-off (unused sign-in links, pending chat-link requests,
  open claims), keeping the chat. This costs almost nothing: no session is
  issued here anyway, and the person is sent to sign in with the new
  password. A failed `RevokeAccess` is logged and reported on the page
  ("your other devices are signed out, but we couldn't cancel every old
  sign-in link; use Sign out everywhere"), never rolled back over the
  email.
- After that, the bot posts "a@b.com was added to your Hearth
  account." to the chat. This gives the person a record in the place the
  thief can't reach. A failed send is logged, not answered as an error.
- Answers `200 { email, signedOutEverywhere }`. **No session is issued, and no cookie is set or
  cleared** (the verify page is public and may be open in a browser signed
  in as a different member). The person tries their
  new password on the sign-in screen, which is also the best proof that it
  worked.

### What does not change, deliberately

- **Every browser session and API token is revoked when the email is
  added (inside the writing transaction), but the chat is kept** (step 3). This includes the browser that
  started it, so the Settings tab lands on the sign-in screen once it sees
  "done". *Our call; the owner can reverse it.*
- **The chat stays connected.** From now on `chatRuleFor` treats the
  account as an email account, so a later password change or Sign out
  everywhere disconnects the chat, like any email account's. The panel's
  success text says so in one line.
- The password typed at Telegram sign-up is replaced by the new one.

### Data

New table `email_claims` (migration `00028`). It is one row per attempt,
and the state is read from which timestamps are set. It has **no password
column**: the password arrives with the verify POST and goes straight onto
`users` in the finishing transaction.

| column | |
|---|---|
| `id` uuid PK | |
| `user_id` → `users` ON DELETE CASCADE | |
| `email` citext NOT NULL | the address asked for, not unique here |
| `approve_token_hash` bytea UNIQUE NOT NULL | |
| `approve_expires_at` timestamptz NOT NULL | |
| `approved_at` timestamptz NULL | |
| `verify_token_hash` bytea UNIQUE NULL | set on approve, free branch only |
| `verify_expires_at` timestamptz NULL | |
| `completed_at` / `closed_at` timestamptz NULL | finished, or superseded / refused / send failed |
| `created_at` timestamptz NOT NULL | |

CHECK constraints keep the states coherent: a verify token and
`verify_expires_at` only exist once the row is approved; completed and
closed are never both set; a completed row has a verify token. An approved
row **may** have `verify_expires_at` with no verify token: that is the
taken-address branch, kept looking live on purpose (see step 2). A partial unique index on `user_id`
where `completed_at IS NULL AND closed_at IS NULL` makes "one live request
per user" a database rule rather than only a service rule.

`RetentionService` prunes rows completed, closed or expired more than 30
days ago, the same as `telegram_link_requests` and `magic_links`.

**Open requests are a credential, so `AccessRevoker.RevokeAccess` closes
them** in its existing transaction, next to unused magic links and open
Telegram link requests (its contract in `ports_identity.go` says a new kind
of credential belongs there). That way the bot message's advice, "use Sign
out everywhere", really does cancel a request someone else started. The
same holds for a password change, member removal and `adminctl
reset-password`. Its sweep test gains the new table.

### Where the code goes

- **Usecase:** an `EmailClaimService` with Start, Status, PreviewApprove,
  Approve, PreviewVerify and Verify, in its own file. A narrow
  `EmailClaimRepository` port goes in `ports_identity.go` (with a doc
  comment carrying the rules above). There are two new `Mailer` methods,
  and the existing `TelegramSender` is used for both bot messages.
- **Postgres adapter:** the repository, with the step-3 transaction living
  in one repository method (the `SignupRepository.Provision` pattern),
  so the email write and the claim's completion can't half-happen.
- **HTTP:** the six routes above, with errors mapped in `errors.go`. Every
  2xx carries JSON.
- **Web:** an `AddEmailPanel` inside `YourSignInPanel`, shown only when
  `me.user.email` is empty, and two public pages, `/account/email/approve`
  and `/account/email/verify`, added to `publicRoutes.ts`. Add only the two
  exact API prefixes `/api/v1/auth/email/approve` and
  `/api/v1/auth/email/verify` to `PRE_AUTH_API_PREFIXES`
  (`web/src/api/client.ts`). Never add `/api/v1/auth/email` itself: the
  list is matched with `startsWith`, so that would silently swallow a 401
  on the signed-in start and poll routes. The sentence on
  `SignUpCompleteScreen` ("the password below is saved for later but will
  not sign you in yet") is changed to point at Settings.
- **`hearthctl`:** no new command, because only a browser session can use
  these routes. But add `email` to the skip regex in
  `api/cmd/hearthctl/routes_test.go`, or `TestRouteTableMatchesRouterGo`
  fails on all six new routes.
- **Ports file:** put the port in its own `ports_identity_email_claim.go`,
  following the sibling files, and list it in `ports.go`. Add the pruner as
  a named field in `RetentionDeps`.

### Documents to update in the same change

- A new **ADR 15**, "Adding an email needs the chat's approval". It
  records the threat and the three approaches. It says what holds the
  design up: the `telegram_accounts.user_id` UNIQUE constraint (migration
  `00011`), which is the real gate behind `ErrTelegramAlreadyLinked`; the
  three-write-sites contract in `ports_channel.go`; and `Unlink`'s
  no-email refusal. It also argues why a bearer approve link is fine
  here, when ADR 10 rejected one for binding a chat. A bound chat can
  already ask the bot for a sign-in link, so the approve link gives its
  holder nothing new, and the result lands in a mailbox, not in the browser
  that asked. Finally, it amends ADR 4's "only a URL crosses the chat",
  because this bot message also carries the email address.
- `docs/SYSTEM_DESIGN.md`: the flow, the table and the routes.
- `docs/FEATURE_TRACKER.md`: the row goes to ✅ (or 🟡 with the gap named),
  and the summary table is recounted.
- `docs/LEARNING.md` and `docs/GUIDE.md` ("Add an email to a Telegram
  account").

## Testing and the walk

- Usecase tests against in-memory doubles, covering each refusal and both
  approve branches. Include a test that the taken-address branch and the
  free branch give identical answers, each send exactly one mail, **and
  read the same from `Status` at every point until the one-hour mark**.
- Postgres tests for the step-3 transaction, the CHECKs and the partial
  unique index, including the clash on `users.email`.
- HTTP tests for the guards: an API token gets refused, and no CSRF gets
  refused.
- Frontend tests for the panel's states and both pages.
- A test that a request closed by `RevokeAccess` makes its verify link
  answer 410.
- **Browser walk.** It needs the real bot message, so use the dev bot ADR 8
  already records, or the owner's own chat with `HearthOinkBot`. **Do not**
  add a dev `TelegramSender` that logs message text: approve links work for
  anyone holding them, so they must never reach a log. The walk then
  signs in with the new password, which is the claim the feature makes.

## Left to the builder

The exact copy, the polling interval (reuse `telegramPollInterval`), the
rate-limit constants beyond those named, the email format check (reuse
`isPlausibleEmail` in `usecase/email.go`, a loose guard, the same one
sign-up uses), and the file split inside each layer.

## Calls made without the owner (each can be reversed)

1. No session is issued from the emailed link. The person signs in with
   the new password instead.
2. Adding the email signs out every browser and deletes API tokens, but
   keeps the chat. This includes the browser that started it.
3. The approve link lasts 15 minutes and the verify link lasts 1 hour.
4. A taken address is told so only in that mailbox, never on screen.
5. The bot posts a "was added" notice to the chat afterwards.
6. A taken-address request looks exactly like a free one in the Settings
   poll until it expires an hour later.
7. Sign out everywhere (and every other cut-off) cancels an open request.

## Changes during the build

Decisions made while building that differ from the text above (the text above
has been corrected to match):

1. **A verify for an account no longer in a household answers 410** (link
   expired), not 409. It reveals nothing to a link holder, and the claim is
   closed.
2. **`POST /email/verify` sets and clears no cookies.** The verify page is
   public and may be opened in a browser signed in as a different member. The
   starting tab's revoked session answers 401 on its next request and the app
   redirects to sign-in.
3. **`EMAIL_TAKEN` is mapped only in the verify handler.** `users_email_key`
   violations now carry both `ErrEmailTaken` and `ErrAlreadyExists`, and a
   global error row would change what sign-up and invite-accept answer.
4. **The service mints a verify token on both approve branches and discards
   it on the taken one**, so a failed mint cannot happen on one branch alone.
5. **The signed-in routes live under `/auth/email/requests`** (`POST` to start,
   `GET /{id}` for status), as written above.
6. **The password moved from Start to the verify page** (found by the final
   whole-branch review). Start used to take `{email, password}` and store the
   hash on the claim. A stolen session could then ask for the owner's *own*
   address with the *thief's* password; the owner would approve a familiar
   address, finish from their own mailbox, and hand the account a password
   the thief knew. **Consent to an address is not consent to a password.**
   Start now takes only `{email}`, `email_claims.password_hash` is gone
   (migration `00028` edited in place: it was never deployed), and the verify
   POST takes `{token, password}`, refusing a bad password before the link is
   spent. The verify page names the account it is changing.
7. **Sessions and API tokens are revoked inside the finishing transaction**
   (same review). They used to be revoked by `RevokeAccess` after the commit,
   which left a moment where the account had an email (so `Unlink` stopped
   refusing) while a stolen session was still alive. `RevokeAccess` still
   runs after the commit for the rest; `signedOutEverywhere` reports that
   part.
