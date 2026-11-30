# Real email, and setting a new password after a sign-in link

Design, 2026-11-30. Owner choices: 1a (straight to Resend), 2a (15-minute
window), the app-wide banner, keeping the Telegram disconnect with a
warning, and (decided later the same day, after a security review) **only
emailed links open the window; Telegram links do not**. A builder check was
run; its answers are folded in below.

## Why

On 2026-11-30 the owner forgot their password and could not get back in by
themselves:

- **No email reaches anyone.** Production mail stops in Mailpit, an inbox on
  the box only the operator can read (ADR 3). "Email me a one-time sign-in
  link" and "Forgot?" both say a link was sent; it never arrives. The owner
  pressed it four times.
- **Even a delivered link would not have helped.** "Forgot?" sends a
  one-time *sign-in* link, and Settings → change password demands the
  current password. Someone who forgot it stays stuck. The only way out was
  `adminctl reset-password` on the box, run by the operator.

ADR 3's exit condition ("a real domain exists"; amended 2026-11-29) is met:
`oink.my.id` accepts `TXT` records, so DKIM works.

## Goals

1. Production email (sign-in links, sign-up links, invites,
   sign-up-for-existing-account) arrives in real inboxes, sent through
   **Resend** over SMTP.
2. For **15 minutes after signing in through a one-time link delivered by
   email**, a member can set a new password **without typing the current
   one**. A link delivered by Telegram signs in but opens no window (see
   "Which sign-ins grant it"). After that window the current password is required again,
   as today.
3. Docs say what is true: ADR 3, INFRASTRUCTURE, SYSTEM_DESIGN, PROVISION,
   `deploy/README.md`, `.env.example`, LEARNING, FEATURE_TRACKER.

## Non-goals

- A separate "reset your password" email with its own token and screen. The
  sign-in link already proves ownership of the address.
- Turning on email invites. `email_invites` stays as the owner has it (off);
  Telegram invites are untouched.
- Keeping Admin → Mail working in production (see Approaches, 1a).
- Changing the development stack: dev keeps Mailpit and its inspector.

## Anti-goals (a failure even if it works)

- **A stolen session can change the password at any time.** The skip must be
  bounded by time and tied to a link sign-in, never to "is signed in".
- **Strangers can use up the mail allowance.** If sign-up requests can spend
  Resend's 100-a-day allowance, the household's own sign-in links stop for
  the rest of the day.
- **Silent non-delivery.** A send that fails must leave a trace an operator
  can find (it already does: `slog.Error` in the mailer's goroutine).

## Constraints

- Resend free plan: **100 emails a day, 3,000 a month**, sent and received
  counted together; SMTP included.
- Clean architecture (CLAUDE.md): the window is enforced in the usecase and
  exposed through the HTTP edge; no service takes an actor.
- **Authorisation exists only at the HTTP edge.** The window is a property
  of the *session* (like the admin grant), read by `requireSession`, not
  something a service looks up about the caller.
- Every 2xx except 204 carries a JSON body.
- The Resend API key is a secret. It lives only in the box's `deploy/.env`,
  and the owner types it in there themselves. It never goes into the repo,
  the chat, or a command line someone else can see.

## Approaches considered

### Mail delivery

| | Trade-off | Outcome |
|---|---|---|
| **1a. Straight to Resend** | Settings only (ADR 3's planned switch). Resend's dashboard shows delivered, bounced and spam per email. A refused send is logged by the API. Admin → Mail stops getting new mail in production | **Chosen** by the owner |
| 1b. Hearth → Mailpit → forwards to Resend | Admin → Mail keeps working, but adds a hop that fails silently (the app sees success), and keeps working sign-in links stored on the box | Rejected |

### Setting a password without the current one

| | Trade-off | Outcome |
|---|---|---|
| **2a. A 15-minute permission on the session, granted when a link is consumed** | Mirrors the admin re-auth grant (`sessions.admin_grant_expires_at`, read in `requireSession`). Bounded risk | **Chosen** by the owner |
| 2b. Any session that began from a link, no time limit | Simpler, but a stolen cookie could change the password for 30 days | Rejected |
| 2c. A separate reset-password email and screen | Most familiar, most work, and still needs email | Rejected (non-goal) |

## The design

### Part 1: email through Resend (no application code)

1. **Owner:** create a Resend account, add the domain `oink.my.id`, and add
   the DNS records Resend lists (DKIM, SPF, and the bounce MX on the sending
   subdomain) in hPanel. Wait for Resend to show the domain **Verified**.
   Create an API key with sending access only.
2. **Box `deploy/.env`**, following the existing block in `.env.example`
   ("TO SWITCH TO A HOSTED RELAY"):
   - `SMTP_ADDR=smtp.resend.com:587`
   - `SMTP_USERNAME=resend`
   - `SMTP_PASSWORD=<the API key>`, typed in by the owner
   - `SMTP_FROM="Hearth <noreply@oink.my.id>"` (already set)
   - delete `SMTP_TLS_MODE=none`, so the default `mandatory` applies
   - delete `MAILPIT_API_URL`
3. **`deploy/docker-compose.prod.yml`:** remove the `mailpit` service and
   anything that depends on it, its volume included if it has one.
   `deploy/README.md`'s Mailpit tunnel sections become dev-only or are
   removed.
4. **Mail-allowance ceiling:** lower `usecase.SignupGlobalDailyLimit` from
   1000 to **49**, and `signUpRequestsPerIPPerHour` from 5 to **2**. That
   keeps `router.go`'s rule true (2 × 24 = 48 < 49, so one IP alone cannot
   reach the global ceiling; `TestSignUpRateLimitsCompose` pins it, and its
   comparison is strict, which is why the ceiling is 49 and not 48) and leaves
   about half of Resend's 100 a day for the household's own sign-in links
   (headroom, not a guarantee: see "Known risks").
   *Decided 2026-11-30 (executor's call, owner did not object):* a third
   sign-up attempt from one network within an hour gets a 429. At one
   household that never happens; revisit when real sign-ups arrive.
5. **Admin → Mail copy:** when the inspector is not configured, the page
   currently says to set `MAILPIT_API_URL`. Say instead that this install
   sends through a relay and its dashboard is where messages are seen.
   *Builder's call on wording;* keep the dev behaviour.

### Part 2: the 15-minute window

**Where the permission lives.** A new nullable column,
`sessions.password_reset_until timestamptz`, written only when a session is
minted by consuming an emailed one-time link. Name it after the admin grant's shape;
*builder's call on the exact name*.

**Which sign-ins grant it.** A session minted by
`AuthService.ConsumeMagicLink` from a link **delivered by email**. Each
magic link records how it was delivered when it is created
(`magic_links.delivered_by`: `email` from `RequestMagicLink`, `telegram`
from the bot's `sendSignIn`), and the consume grants the window only for
exactly `email`. Anything else, including rows created before the column
existed (NULL), signs in with no window. Password sign-in, sign-up
completion, invite acceptance and `ChangePassword`'s own fresh session do
**not** grant it.

*Owner's decision, 2026-11-30, reversing the earlier "Telegram links count"
choice:* Telegram sign-in goes through the same consume, but a Telegram link
no longer opens the window. Why: connecting or disconnecting a Telegram chat
needs only a cookie session and CSRF (`requireCookieSession` on
`/telegram/link` and `DELETE /telegram`), not a password. A stolen browser
session could connect the thief's own chat, get a Telegram sign-in link,
open the window and replace the password without knowing it. An emailed
link proves the mailbox, which a stolen session cannot change (no route
changes an account's email). The cost: a member with an email who can reach
their Telegram chat but not their mailbox cannot reset a forgotten password
by themselves; they need the operator's `adminctl reset-password`. A
Telegram-only member is unaffected: their password signs nothing in and
Settings shows them no password form.

**How long.** 15 minutes from the consume, a named constant beside the
admin grant's.

**How it reaches the request.** `requireSession` already reads the session
row and carries `AdminGrantExpiresAt` into the context. It carries
`password_reset_until` the same way, and the change-password handler reads
it from the request, not from a service lookup.

**What the endpoint does.** `POST` change-password (the existing route,
handled by `handleChangePassword`):
- **Window open and `currentPassword` empty:** skip the current-password
  check. Everything else is as today: validate the new password, save,
  `RevokeAccess`, issue a fresh session, answer it.
- **Window open and `currentPassword` given:** verify it as today. A
  mistyped current password while the window is open is still refused.
- **Window closed:** exactly today's behaviour, including the reauth
  counter.
- The usecase signature grows one input saying "current password may be
  skipped", decided by the edge. The service keeps no notion of who is
  asking.

**The fresh session after the change does not carry the window.** One
link, one password change.

**How the browser knows.** `GET /auth/me` gains a field saying the window is
open and until when (*builder's call: `passwordResetUntil: string | null`*).
`ChangePasswordForm` hides "Current password" while it is open, and shows a
short line saying why ("You signed in with a one-time link, so you can set
a new password without the old one for the next 15 minutes."). When the
window has passed, a refused submit (`ErrCurrentPasswordWrong`'s existing
response) brings the field back; it must not sign the person out (no 401,
as today).

**Finding the form: an app-wide banner.** *Owner's choice.* While
`passwordResetUntil` is in the future, every signed-in page shows a banner:
"You signed in with a one-time link. Set a new password →", linking to the
password form in Settings. It disappears by itself when the window closes
(the browser compares against the time from `/auth/me`; no polling needed
beyond the next `/auth/me` read), and once the password is changed (the
fresh session carries no window). It shows after *any* emailed-link sign-in, not
only "Forgot?"; that is accepted, since both buttons send the same link.
Frontend only; `Forgot?`, the email and the consume screen do not change.

**After the change.** As today: every session, token and the Telegram chat
binding are revoked for accounts with an email (`chatRuleFor`). *Owner's
choice: keep this.* A person who changes the password loses the chat and
reconnects it, because whoever got into the account may also have the
chat. **The form warns before submit** when the member has a linked chat:
"Changing your password signs you out everywhere and disconnects Telegram.
You can reconnect it in Settings." *Builder's call on how the form knows a
chat is linked* (the Settings page already lists linked chats).

### Docs to update in the same change

- **ADR 3:** a new amendment (2026-11-30): mail now goes through Resend; the
  ADR's exit condition was met and acted on; status becomes Superseded for
  the "stays on the box" decision. Update the title or status line so it
  no longer reads as current.
- **INFRASTRUCTURE.md:** a **Resend** row (cost $0, 100 a day and 3,000 a
  month, what breaks without it: every sign-in and sign-up link, and where
  the key lives). Mailpit's row and the Telegram row's "no delivery at all"
  wording change to match. Data flows leaving the box: email now leaves,
  and carries working sign-in links to Resend.
- **SYSTEM_DESIGN.md:** the production diagram's mail path (Mailpit node out,
  Resend in, the `/admin/mail` arrow gone in production); the prose under
  it; the session table/ER note for the new column; the auth flow.
- **PROVISION.md / `deploy/README.md` / `.env.example`:** the Resend setup
  steps; Mailpit only for dev.
- **FEATURE_TRACKER.md:** a row for "set a new password after a sign-in
  link"; mail delivery's row updated.
- **LEARNING.md:** what this taught (a recovery path that cannot recover;
  "Forgot?" that only signs in).

## Known risks, accepted

- **Mail-allowance exhaustion** is bounded by the lowered global ceiling plus
  the existing per-IP and per-address limits, but not below Resend's 100 a
  day. **One IP is enough** to go over it: 2 sign-ups an hour is 48 a day,
  and 3 sign-in links an hour to one member's address
  (`magicLinkPerHourLimit`) is 72 a day, within that IP's 10 an hour.
  Together that is 120 emails, more than 100, and the rest of the day's
  sign-in links would not arrive. Knowing both members' addresses raises
  the sign-in part to 144. Accepted (executor's call, 2026-11-30): it needs
  a member's address and deliberate effort, at one household (owner's
  standing guidance: size to today's users). A shared daily mail budget is
  the fix if it ever happens.
- **One Telegram chat can use up the day's sign-ups.** Telegram sign-up
  (`TelegramAuthService.sendSignUp`) counts against the same
  `SignupGlobalDailyLimit` (49) as email sign-up, but its only other bound
  is per chat, 3 an hour (72 a day), so one chat sending `/start` can reach
  the ceiling alone and stop email sign-up until midnight.
  `TestSignUpRateLimitsCompose` proves the email per-IP limit composes with
  the ceiling; it says nothing about Telegram. It costs no mail (the bot
  answers in Telegram). Accepted (owner's ruling, 2026-11-30): sign-up is
  not used at one household; revisit when real sign-ups arrive.
- **Sign-in links now leave the box**, held by Resend and the recipient's
  mail provider. That is the price of delivery, and it is how every product
  that emails links works.


## Left to the builder

Exact names (column, constant, JSON field), the new ceiling's value within
"leaves headroom under 100", the Admin → Mail wording, the form's copy, test
names, migration number, and the order of the cut-over steps. The cut-over
must be planned so mail is never pointed at an unverified domain: Resend
domain verified first, `.env` second.
