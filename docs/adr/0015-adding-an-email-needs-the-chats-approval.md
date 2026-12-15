# 15. Adding an email needs the chat's approval

**Status:** Accepted — 2026-12-15. Built; the real-browser walk against a real
bot is still to do (see `docs/FEATURE_TRACKER.md`).

## Context

A Telegram sign-up leaves `users.email` NULL. Password sign-in, the emailed
sign-in link and `adminctl reset-password --email=` all find a person by email,
so for that account Telegram is the only door. A real user asked to add an
email and a password so they can sign in on the web.

The hard part is not checking the email. Proving you own an **address** says
nothing about who owns the **account**. Suppose someone steals a signed-in
browser session (a copied cookie, a borrowed laptop). With an email check alone
they could add their own address, finish from their own mailbox, set a password
and keep the account for good. "Sign out everywhere" would not help, because
they would just sign back in with the password. The owner closed the same kind
of hole on 2026-11-30, when a Telegram sign-in link stopped opening the
password-reset window.

There is a second shape of the same attack, which the first version of this
design missed: the thief starts a request for the **owner's own** address. The
owner sees a familiar address in the chat and approves it, then finishes from
their own mailbox. If the request carried a password, the account would now
have the thief's. Approving an address is not approving a password.

## Decision

**Adding an email needs two proofs: the account's Telegram chat approves, then
the mailbox confirms. The password is chosen only at the second, by whoever
holds the mailbox.** The thief has the browser but not the phone, and nothing
the browser sends becomes the password.

1. A signed-in browser session (never an API token) posts the email, and only
   the email. The bot sends an approve link to the account's bound chat.
2. Opening that link and pressing Approve proves you hold the chat. Hearth then
   emails the address a second link.
3. Opening the mailed link, typing a new password and pressing Finish writes
   the email and that password, and ends every session and API token, in one
   transaction. The chat is kept.

**Rule: when an approval step confirms one field, the request must carry no
other field that ends up on the account.** Whatever the approver was not shown
is unapproved. Here that means the password is never part of the request.

The flow is drawn in `docs/SYSTEM_DESIGN.md` §5.

### Approaches considered

| Option | Verdict |
|---|---|
| **An approve link sent to the chat** | **Chosen.** Reuses the "Continue signing in" page pattern (a GET only shows the page, a POST does the work, so a link-preview robot approves nothing). Nothing changes in how the bot reads messages. Cost: one extra browser hop on the phone |
| **Reply /yes in the chat** | Rejected. The pending question would have to move from memory into the database, it would need its own command so it does not clash with the spend `/yes`, and it adds a second kind of check to `Commander`, the bot's inbound edge ([ADR 8](0008-authorisation-at-each-channels-inbound-edge.md)). The most bot change for the least gain |
| **Inline Approve / Reject buttons** | Deferred. The nicest experience, but the poller, parser and client would all learn a new update type (`callback_query`), so it is all new code. It can replace step 2 later without changing anything else |
| **Email check only** | Rejected: it is the stolen-session hole above |

## What holds the design up

The whole decision rests on one fact: **a Telegram-only account's chat cannot be
swapped from the browser.** Three things make that true. Anyone changing any of
them has to re-read this ADR.

- **The `telegram_accounts.user_id` UNIQUE constraint** (migration `00011`). It
  is the real gate behind `ErrTelegramAlreadyLinked`: a user can have only one
  chat, whatever the service checked first.
- **`TelegramLinkService.Confirm` refuses to bind a second chat** to a user who
  already has one. The three write sites for a binding are listed in
  `ports_channel.go`; a new one must keep this rule.
- **`TelegramLinkService.Unlink` refuses for an account with no email**
  (`ErrTelegramUnlinkWouldLockOut`). Both refusals carry a comment pointing here.

### Why a bearer approve link is fine here

[ADR 10](0010-binding-a-chat-needs-a-confirm.md) rejected a bearer link for
*binding a chat*, because the link would let whoever held it choose which chat
joined the account. This link is different, for two reasons:

- A bound chat can already ask the bot for a sign-in link, so the approve link
  gives its holder nothing new.
- The result lands in a **mailbox**, not in the browser that asked. Approving
  does not sign anyone in or change who may reach the account; the mailed link
  and the database finish the job.

The approve page also **shows the email address** being added, so the person
holding the chat has real evidence to judge, the same way ADR 10's confirm
screen shows the chat's `@username`.

### A taken address must look like a free one

An address that already belongs to another account must not give a different
answer, timing, mail or status **to anyone who has not proved they own that
mailbox**, or the feature would let anyone find out who has an account. So:

- Start never looks the address up.
- Approve branches silently. Free: mint a verify token and mail a "finish" link.
  Taken: mail "this address is already in use" with no token. Both set the same
  timestamps, send mail off the request path and answer the same `200`.
- Both rows stay "waiting for your email" in the Settings poll until the same
  one-hour mark, then read "expired". If the taken row closed at once, the poll
  would leak the answer to the person who started the request.
- Only the verify POST, which proves the mailbox, says `EMAIL_TAKEN`. The
  unique index on `users.email` is the real gate there.

### Why finishing signs out every browser, in the same write

Before the email exists a stolen session cannot touch the chat. After it exists,
`Unlink` stops refusing, so an earlier-stolen session could disconnect the chat
and connect its own. So every session and API token ends **in the same
transaction that writes the email** (`EmailClaimRepository.Complete`): there is
no moment with the email committed and an old session alive. This costs almost
nothing, since no session is issued by the finish page anyway. After the
commit, `AccessRevoker.RevokeAccess(KeepChat)` ends the rest (unused sign-in
links, pending chat-link requests). Open requests are a credential too, so
`RevokeAccess` also closes them: "Sign out everywhere" cancels a request someone
else started.

### The threat model, in one table

| A thief with a stolen browser session tries to… | Stopped by |
|---|---|
| add **their own** address | the chat must approve it; the owner sees a stranger's address |
| add the **owner's own** address with the thief's password | Start takes no password; the password is typed on the verify page, which only the mailbox holder opens |
| swap in their own chat first | `Confirm` refuses a second chat; `Unlink` refuses while there is no email |
| unlink the chat the moment the email is written | sessions and API tokens end in the same transaction as the email |

## Consequences

- **A new table, `email_claims`** (migration `00028`), pruned by
  `RetentionService` after 30 days. It has no password column, by the rule
  above.
- **A password refused on the verify page does not spend the link**, so the
  person can fix it and press Finish again.
- **The bot message now carries an email address**, not just a URL. This amends
  [ADR 4](0004-telegram-as-a-second-delivery-channel.md)'s "only a URL crosses
  the chat". The later "was added" notice carries it too. Nothing else about a
  household crosses the channel.
- **A taken-address request stays the user's open request for an hour**, until
  the next Start closes it. Accepted: it is the price of the same-looking poll.
- **Three starts per user per hour**, and per-IP limits on the start route and
  on the four public routes.
- **The chat stays connected afterwards.** `chatRuleFor` now treats the account
  as an email account, so a later password change or Sign out everywhere
  disconnects it like any other.
- The feature is only available while the `telegram_sign_in` flag is on; the
  flag is checked on the two signed-in routes (start and status). The four
  public routes have no session, so they cannot check it.

## See also

- `docs/superpowers/specs/2026-12-15-add-email-to-telegram-account-design.md`
- [ADR 4](0004-telegram-as-a-second-delivery-channel.md),
  [ADR 7](0007-personal-api-tokens.md) (a token must never outlive its
  revocation), [ADR 8](0008-authorisation-at-each-channels-inbound-edge.md),
  [ADR 10](0010-binding-a-chat-needs-a-confirm.md)
- `docs/SYSTEM_DESIGN.md` §4 (routes), §5 (the flow), §6 (`email_claims`)
