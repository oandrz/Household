# Add-email pages polish, and no password on Telegram sign-up — design

**Status:** short design, for the product owner's approval, 2026-12-16.
**Builds on:** `2026-12-15-add-email-to-telegram-account-design.md`, on the
same branch (`feat/add-email-to-telegram-account`).

## Why

Testers walked the new add-email flow on phones and found it hard to follow:

1. The approve page doesn't say what pressing Approve does, and it lacks the
   "If you didn't ask for this…" line that the finish page has.
2. The email address breaks mid-word in the big heading on a small phone,
   for example `tom.chat.17974222` / `64@example.test`, and that is the one
   place the person has to read it carefully.
3. Dead ends: the used-link message says "Start again from Settings" with no
   link, and after "Done" the only way on is a small "Go to sign in" link
   (72×15 px).

There were also smaller issues:

- On a phone, "Your sign-in" is about three screens down Settings.
- Its errors are 11 px red text.
- On Telegram sign-up, a tester (Nadia) couldn't tell what the Password
  field was for. The honest answer is that it's for nothing. That password
  can never sign anyone in, because the account has no email to look it up
  by. And adding an email later sets a new password on the finish page and
  replaces it. The owner chose to **drop the field** (2026-12-16).

## Goals

- Every add-email page says what happens next, and has a big button to the
  next step.
- The address on these pages reads whole and only wraps at natural points.
- Telegram sign-up asks for no password, and the server stores none.

## Non-goals

- Moving "Your sign-in" to the top of Settings for everyone.
- Sending people back to the page they asked for after they sign in. The app
  doesn't do this anywhere today, and adding it is its own change.
- Email sign-up. It keeps its password exactly as it is.
- Clearing passwords already stored for earlier Telegram sign-ups. They're
  harmless: nothing can check them, and adding an email replaces them.

## Approaches

- **Telegram sign-up password: drop the field (chosen by the owner)**, or
  keep it and reword the label. Rewording was rejected because it still asks
  people to invent a password that is thrown away later.
- **Settings on a phone: link straight to the panel (our pick)**, or move
  "Your sign-in" to the top of Settings. We picked the link because it
  helps exactly the people being sent there, without reordering Settings
  for everyone else.

## The changes

### 1. The approve page (`AddEmailApproveScreen.tsx`)

```
Add this email to Walkuser's Hearth account?
  tom.chat.17974222
  64@example.test                ← its own line, see 2
[ Approve ]
We'll email a link to this address. You choose your password there.
If you didn't ask for this, close this page. Nothing changes.
```

### 2. The address display (approve and finish pages)

- The heading names the account only. The address sits on its own line
  below it, a little smaller than the heading.
- The address may break only right after "@" and after each ".". Only a
  single part too long for the line on its own may still break inside, so
  the address can never push the page sideways (changed during the build:
  shrinking text to fit needs measuring it, and this needs none).
- Take away the card-wide rule that lets any text break anywhere
  (`break-words` on `AddEmailCard`). The address line handles its own
  wrapping.
- Check it at a 320 px wide phone and at the 375 px mobile size.

### 3. No dead ends

- **The used-link message** (approve and finish) gets a full-width
  **Go to Settings** button. It goes to `/settings#your-sign-in`, and the
  "Your sign-in" panel gets that `id`, so the page jumps straight to it.
  Someone who isn't signed in lands on sign-in first; that's accepted, see
  Non-goals.
- **After "Done"**, "Go to sign in" becomes a full-width primary button, the
  same as Approve and Finish.
- Every button on these pages is at least 44 px tall.

### 4. Settings

- The sign-up sentence and the used-link button both link to
  `/settings#your-sign-in`.
- Error text in "Your sign-in" goes from 11 px to 13 px. That covers the
  add-email panel, Change password and Sign out everywhere, which share the
  same tiny red text.

### 5. No password on Telegram sign-up

- **Server, `SignupService.Complete`:**
  - For a Telegram sign-up, the password isn't checked, isn't hashed and
    isn't stored: Provision gets an empty hash, which is saved as NULL.
  - Any password sent anyway is ignored, never stored, and a test proves
    it.
  - The check that the password hasher isn't busy happens for email
    sign-ups only.
  - Email sign-ups keep every check they have today.
  - The password check now runs after looking the sign-up up by its token
    (that's the only way to know which kind it is). Looking up doesn't use
    the token up, so a refused password can still be fixed and sent again.
- **Request:** `password` becomes optional in the sign-up complete body.
- **Form (`SignUpCompleteScreen.tsx`):**
  - A Telegram sign-up shows no Password field.
  - The sentence reads: "You're signing up with Telegram. Your sign-in links
    come to that chat. To sign in with an email and password too, add an
    email in Settings → Your sign-in." The last part links to
    `/settings#your-sign-in`.
- **Docs:**
  - `docs/FEATURE_TRACKER.md`: the Telegram sign-up row.
  - `docs/SYSTEM_DESIGN.md`: the sign-up flow.
  - `docs/GUIDE.md`.
  - `docs/LEARNING.md`: "a required field that does nothing confuses people".

## Testing

- Tests on each page for:
  - the new wording;
  - the address line not breaking inside a word (check the markup, and look
    at it in a real browser);
  - the Go to Settings and Go to sign in buttons, and where they lead;
  - Telegram sign-up showing no password field.
- Go tests:
  - a Telegram sign-up completes with no password and stores NULL;
  - a password sent for a Telegram sign-up isn't stored;
  - email sign-up still refuses a short password without using up the
    link.
- A real-browser walk at phone width of the approve page, the finish page,
  the used-link page, "Done", and the Telegram sign-up form.

## Left to the builder

The exact sizes and spacing within the existing design, how the address
gets its break points (a small shared component is fine), and the test
names.

## Changes during the build

- **The approve page's "not you" line matches the bot.** It reads "If you
  didn't ask for this, someone may be signed in as you. Close this page and
  use Sign out everywhere in Settings." The person on the approve page is the
  account owner (the link came to their chat), so an unexpected request means
  someone else holds their session, which is what the bot's own message
  already says. The verify page keeps "Nothing changes": its reader may be a
  stranger whose mailbox was typed in.
- **The Telegram sign-up sentence names Settings → Your sign-in but does not
  link to it.** The account does not exist yet, so the link would bounce to
  sign-in and lose the half-filled form.
- **The heading wraps a long account name** (`break-words` on the heading),
  since the card no longer breaks text anywhere.
- **`SignupService.Complete` decides the kind with `signupChannel`**, the same
  as the preview: a row naming no channel is refused, and one naming both is
  treated as an email sign-up, so it needs a password.
