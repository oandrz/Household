# Add-email Pages Polish and No Password on Telegram Sign-up — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the add-email pages readable and never a dead end on a phone,
and stop asking a Telegram sign-up for a password nothing can use.

**Architecture:** There is one small server change: `SignupService.Complete`
skips the password for a Telegram sign-up. Everything else is frontend
copy, layout and links, plus one shared `EmailAddress` component that tells
the browser where it may wrap an address.

**Tech Stack:** Go (usecase + HTTP tests). React + TypeScript (vitest,
Testing Library). Tailwind classes, as the pages already use.

**Spec:** `docs/superpowers/specs/2026-12-16-add-email-pages-polish-design.md`.
It builds on `2026-12-15-add-email-to-telegram-account-design.md`.

**Branch:** `feat/add-email-to-telegram-account` (already checked out; add to
it).

**One refinement of the spec:** the spec says long parts of an address
"shrink to fit". Instead, `EmailAddress` adds break points after "@" and
after each "." and keeps `overflow-wrap: break-word`. The browser only breaks
inside a part when that part alone is wider than the line. So a normal
address never breaks mid-word, and an absurdly long part still can't push
the page sideways. Task 3 also corrects this sentence in the spec.

## Global Constraints

- Approve-page copy, exactly:
  - heading `Add this email to {displayName}'s Hearth account?`
  - under the button, `We'll email a link to this address. You choose your password there.`
  - then `If you didn't ask for this, close this page. Nothing changes.`
- Finish-page heading: `Finish adding this email to {displayName}'s Hearth account?`. The address goes on its own line below it, as on the approve page.
- Used-link button: `Go to Settings`, linking to `/settings#your-sign-in`.
- After "Done": `Go to sign in`, a full-width primary button linking to `/sign-in`.
- Every button on these pages is at least 44 px tall (`min-h-11`).
- Telegram sign-up sentence, exactly: `You're signing up with Telegram. Your sign-in links come to that chat. To sign in with an email and password too, add an email in Settings → Your sign-in.` The words `Settings → Your sign-in` link to `/settings#your-sign-in`.
- Error text in "Your sign-in" is 13 px (`text-[13px]`), not 11 px.
- Comments state the rule, never plan or task numbers (`make lint-comments`).
- `web/package-lock.json` is modified in the working tree and is not ours. Never stage it.
- For any `go` or `make` command: `export PATH=/Volumes/Oink_Machine/.local/opt/go-v1.24.2/bin:$PATH`. For Docker-backed tests, also set the colima `DOCKER_HOST` and `TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE` (CLAUDE.md, "Running it").

## Review Focus

1. **A Telegram sign-up that sends a password anyway** (an old cached form, or a script). The account must be created with a NULL password; nothing is stored. Owned by Task 1: `TestCompleteForATelegramSignupStoresNoPasswordEvenWhenOneIsSent`.
2. **An email sign-up with a short password still doesn't use up the link,** now that the password check runs after the token lookup. Owned by Task 1: `TestCompleteRefusesAShortPasswordForAnEmailSignupAndTheLinkStillWorks`.
3. **Opening `/settings#your-sign-in` while the page is still loading.** It should still land on the panel once it renders. Owned by Task 4: `scrolls Your sign-in into view when the URL asks for it`.
4. **Copy and paste of the address.** The break points must not add characters: the visible text is exactly the address. Owned by Task 3: `EmailAddress keeps the address text exact`.
5. **A dead link on the approve page as well as the finish page.** Both show Go to Settings. Owned by Task 3, one test per page.

---

### Task 1: No password on Telegram sign-up (server)

**Files:**
- Modify: `api/internal/usecase/signup.go` (`SignupService.Complete`)
- Test: `api/internal/usecase/signup_test.go`, `api/internal/adapter/http/` (the sign-up complete API test file; grep for `sign-up/` + `/complete`)

**Interfaces:**
- Produces: `Complete(ctx, token, householdName, displayName, currency, timezone, password string)`. The signature is unchanged, and `password` is ignored for a Telegram sign-up. A Telegram sign-up is one where `details.TelegramChatID != nil`. The HTTP body's `password` may be absent.

The new order in `Complete`:
1. Validate the blueprint.
2. `ByTokenHash`, then `checkSignupLive`.
3. Email sign-up only: `Hasher.Full()` → `ErrHasherBusy`, `validatePassword`, then `Hash`.
4. Telegram sign-up: `passwordHash = ""`, which `Provision` already stores as NULL.

Update `Complete`'s doc comment: the password is checked after the lookup because the sign-up's kind decides whether there is one, and the lookup doesn't use up the token.

- [ ] **Step 1: Write the failing tests**
  - `TestCompleteForATelegramSignupNeedsNoPassword`: a Telegram sign-up with `password == ""` succeeds. The stored user's password hash is `""` (in the double; NULL in Postgres). The hasher is never called.
  - `TestCompleteForATelegramSignupStoresNoPasswordEvenWhenOneIsSent`: password `"correct horse battery"` gives the same result, with no hash stored and the hasher not called.
  - `TestCompleteRefusesAShortPasswordForAnEmailSignupAndTheLinkStillWorks`: an email sign-up with an 11-character password gives `ErrPasswordTooShort`. A second `Complete` with a good password succeeds.
  - An HTTP test: a Telegram sign-up `POST /api/v1/auth/sign-up/{token}/complete` with no `password` key answers 201 (or whatever success code the route uses today), and the user row's `password_hash IS NULL`.
- [ ] **Step 2: Run them and see them fail.** Run `cd api && go test ./internal/usecase/ -run 'TestComplete' -v`. Expected: the Telegram tests fail with `ErrPasswordTooShort`.
- [ ] **Step 3: Implement** the new order above.
- [ ] **Step 4: Run them and see them pass.** Run the usecase tests, the HTTP test, then `go vet ./...` and `make lint-arch lint-comments`. Mutation-check one test: re-add the unconditional `validatePassword` and watch the Telegram test fail. Then revert.
- [ ] **Step 5: Commit:** "Telegram sign-up asks for no password and stores none".

---

### Task 2: No password field on the Telegram sign-up form

**Files:**
- Modify: `web/src/features/auth/SignUpCompleteScreen.tsx`, `web/src/features/auth/useAuth.ts` (`useCompleteSignUp`: `password?: string`)
- Test: `web/src/features/auth/SignUpCompleteScreen.test.tsx`

**Interfaces:**
- Consumes: Task 1. The server accepts a Telegram sign-up's body without `password`.

- [ ] **Step 1: Write the failing tests**
  - `a Telegram sign-up shows no password field and sends none`: there is no `Password` label. Submitting sends a body without a `password` key.
  - `the Telegram sentence links to Your sign-in`: the exact sentence from Global Constraints, with a link named `Settings → Your sign-in` and `href="/settings#your-sign-in"`.
  - `an email sign-up still requires a 12-character password`: the existing behaviour, kept.
- [ ] **Step 2: Run them and see them fail.** Run `cd web && npx vitest run src/features/auth/SignUpCompleteScreen.test.tsx`.
- [ ] **Step 3: Implement.**
  - The password block and its client-side 12-character guard render, and run, only when `channel === "email"`.
  - Replace the comment above the Telegram sentence with today's rule: a Telegram sign-up has no password, and adding an email sets one on the finish page.
- [ ] **Step 4: Run them and see them pass.** Then run `npx tsc --noEmit -p .` and `npx eslint src/features/auth`.
- [ ] **Step 5: Commit:** "Sign-up: no password field for a Telegram sign-up".

---

### Task 3: Approve and finish pages: wording, address and no dead ends

**Files:**
- Create: `web/src/components/EmailAddress.tsx`, `web/src/components/EmailAddress.test.tsx`
- Modify:
  - `web/src/features/auth/AddEmailCard.tsx`: drop `break-words` from the card, and add `min-h-11` to `primaryButtonClass`.
  - `AddEmailApproveScreen.tsx`
  - `AddEmailVerifyScreen.tsx`
  - `useAddEmailLinks.ts`: the dead-link sentence drops "Start again from Settings." and becomes `This link has expired or has already been used.`
  - The spec sentence noted under "One refinement".
- Test: `AddEmailApproveScreen.test.tsx`, `AddEmailVerifyScreen.test.tsx`

**Interfaces:**
- Produces:
  - `EmailAddress({ address }: { address: string })`. It renders a `<span className="break-words">`. It puts a `<wbr />` right after the "@" and right after each "." of the address, and nowhere else.
  - `DeadLinkActions()`. It renders, in `AddEmailCard.tsx` or its own file, the dead-link sentence plus a full-width `<a href="/settings#your-sign-in">Go to Settings</a>` styled with `primaryButtonClass`. Both pages show it for a 410, whether from the preview or from the POST.

- [ ] **Step 1: Write the failing tests**
  - `EmailAddress keeps the address text exact`: the rendered text of `tom.chat.17974222.64@example.test` is exactly that string.
  - `EmailAddress offers a break only after @ and dots`: it renders 5 `wbr` elements, and each one comes right after a "." or the "@".
  - Approve page:
    - `explains what Approve does`: the heading text, the address via `EmailAddress`, and both sentences under the button, exactly as in Global Constraints.
    - `a dead link offers Go to Settings`: a preview 410 shows a link named `Go to Settings` with `href="/settings#your-sign-in"`.
  - Finish page:
    - `names the account and shows the address on its own line`.
    - `a dead link offers Go to Settings`: the same check as on the approve page.
    - `Done offers a full-width Go to sign in button`: a link named `Go to sign in`, `href="/sign-in"`, whose class contains `w-full` and `min-h-11`.
  - Update the existing tests that pin the old heading text and the old dead-link sentence.
- [ ] **Step 2: Run them and see them fail.** Run `cd web && npx vitest run src/components/EmailAddress.test.tsx src/features/auth/AddEmail`.
- [ ] **Step 3: Implement.** The address moves out of the `<h1>` onto its own line: `text-[15px]`, `font-medium`, `mt-1 mb-4`.
- [ ] **Step 4: Run them and see them pass.** Then run tsc and eslint.
- [ ] **Step 5: Commit:** "Add-email pages: say what Approve does, keep the address whole, no dead ends".

---

### Task 4: Settings: jump to Your sign-in, readable errors

**Files:**
- Modify:
  - `web/src/features/settings/YourSignInPanel.tsx`: add `id="your-sign-in"` to the `<section>`. Add a `useEffect` that scrolls it into view once `me.isSuccess`, when `window.location.hash === "#your-sign-in"`.
  - `AddEmailPanel.tsx`, `ChangePasswordForm.tsx`, and the Sign out everywhere error in `YourSignInPanel.tsx`: every `text-[11px]` alert or status becomes `text-[13px]`.
- Test: `YourSignInPanel.test.tsx`, `AddEmailPanel.test.tsx`, `ChangePasswordForm.test.tsx`

**Interfaces:** None new. Tasks 2 and 3 link to `/settings#your-sign-in`.

- [ ] **Step 1: Write the failing tests**
  - `scrolls Your sign-in into view when the URL asks for it`:
    - set `window.location.hash = "#your-sign-in"`;
    - stub `Element.prototype.scrollIntoView`;
    - render with `me` still loading, then resolve it;
    - assert `scrollIntoView` was called once, on the element with `id="your-sign-in"`.
  - `does not scroll without the hash`.
  - `errors in Your sign-in are 13px`: one assertion per file, on the alert's class.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and see them pass.** Then run the full `npx vitest run`, tsc and eslint.
- [ ] **Step 5: Commit:** "Settings: jump to Your sign-in from a link; larger error text".

---

### Task 5: Docs, full checks, and a phone-width walk

**Files:**
- Modify:
  - `docs/FEATURE_TRACKER.md`: the Telegram sign-up row says no password is asked, and the add-email row mentions the polish.
  - `docs/SYSTEM_DESIGN.md`: the sign-up flow. Use the `maintaining-system-design` skill.
  - `docs/GUIDE.md`
  - `docs/LEARNING.md`: a required field that does nothing confuses people. Pair it with the review lesson from the add-email work.

- [ ] **Step 1: Update the docs.** Run `make lint-comments`.
- [ ] **Step 2: Run the checks.** Run `make lint` and `make test`. Lint-vuln fails on a known problem in Go's standard library that predates this branch (go.mod pins 1.26.11). Every other target must pass.
- [ ] **Step 3: Walk the change** with gstack `$B` against the local stack. First restart `api` and `web` and hit a new route, because the colima mounts don't hot-reload. Then:
  - At 320 px and at 375 px wide (`$B viewport` or `$B responsive`), check the approve page, the finish page, the used-link page and "Done".
  - Read that the address wraps only after "@" or ".".
  - Tap Go to Settings and Go to sign in.
  - Open the Telegram sign-up form (a signup row with a chat id) and see no password field. Create the household and confirm `password_hash IS NULL`.
  - Open `/settings#your-sign-in` signed in, and see it land on the panel.
- [ ] **Step 4: Commit the docs:** "Docs: Telegram sign-up has no password; add-email pages polish".
