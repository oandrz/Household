# Hearth — handover

Written 2026-07-27, after slices 0 and 1 shipped, updated the same day once
self-serve sign-up's code was done too, and again on 2026-07-30 when that
slice's browser walk finally ran (§1). This
is the document to read before picking the work back up, whether that is you
in three months or someone new.

---

## 1. Where things stand

> **A template can be edited, and its new categories added to the months
> ahead. Built on branch `feat/edit-template`, 2026-12-30. Not merged, not
> deployed.** Templates → **Edit** changes a template's income and caps. When
> the template gained a category, the dialog then offers the same cap to this
> month and later ones that already have caps. Two new routes:
> `GET /budgets/upcoming` and `POST /budgets/missing-caps`. **No migration and
> nothing to configure.** How it works: `docs/SYSTEM_DESIGN.md` §5, "Editing a
> template". Walked in Chromium at desktop width and 320px, and by keyboard
> alone; not tried on a real phone or with a screen reader.
> **Do not** make the months follow the template automatically: the owner chose
> to be asked, and each month keeps its own copy.

> **Budget is one page you edit in place. Merged to `main` as #126
> (`7c92054`), 2026-12-26. Not confirmed as deployed: check the build on the
> box.**
> The product owner said "I can't add my own category" and "I can't create my
> own budget": both were possible, but only inside the Edit budget dialog. That
> dialog is gone. Caps and income are typed on the page and save themselves,
> categories are managed in the rows, and any category field can create one. A
> month with no caps offers Copy, Use my usual spending and Templates (the new
> name for saved budgets). The Uncategorised row has "Sort these". New routes:
> `PATCH /budgets/{month}` and `GET /budgets/{month}/suggestions`. **No
> migration and nothing to configure.** How it works:
> `docs/SYSTEM_DESIGN.md` §5, "Budget — typing a cap on the page".
> The full browser walk is done, and what it found
> is fixed; the worst was a new household whose Budget page had no rows.
> **One question for the owner:** "Remaining" and "% used" count everything
> spent in the month, also in categories with no cap. Right after the first cap
> of S$100 in a month with S$2,000 of spending, they read far over budget. That
> is how it was before this branch too. Should they count only the categories
> that have a cap?
> **To try on a real phone**, because every check so far was on a
> computer (Chromium, and a little of WebKit): type three caps in a row and watch that the keyboard does not cover
> the next one; press ⋯ on a lower row straight after typing a cap; type `abc`
> in a cap, then open another page from the menu, and try both Stay and Leave
> without saving; press Back with a cap half typed; start next month with Copy;
> sort a few uncategorised expenses, where the keyboard may open by itself on
> the next row. On an iPhone and in Safari on a Mac if possible: Safari's Tab
> key skips "Use it" there, which is known. A screen reader has not been tried
> at all.
> **Known gaps** are in the tracker's 🟡 rows. One is wider than Budget: in nine
> other dialogs a late save can close a dialog that was reopened (tracker §2).
> `NewSectionModal` is the worst and the one to fix first.
> **Do not** fill a new month automatically (the owner refused it twice); send a
> `PUT` for a single cap (it would undo what the other owner just changed);
> treat a blank cap as 0; or go back to `useBlocker` or a move held open while a
> question is asked (`useLeaveGuard.ts` says why).

> **Saved budgets, and four Budget fixes from the persona test. Merged to
> `main` as #123 (`0aca080`), 2026-12-21. Not confirmed as deployed: check the
> build on the box; migration `00029` runs on deploy.** *Saved budgets are
> called Templates, and the Edit budget dialog described here is gone, since
> #126 above.*
> A household can save a month's income and caps under a name ("Normal
> month") and reuse it for any month: as a card on an empty month, through
> "Load a saved budget" in Edit budget, or "Save as a named budget…" from the
> dialog. A Saved budgets button beside History renames and deletes them.
> Each month keeps its own copy, so changing or deleting a saved budget never
> changes a month. Two tables (`budget_presets`, `budget_preset_lines`,
> migration `00029`), five owner-only routes under `/budget-presets`, a limit
> of 200 per household ([ADR 13](adr/0013-per-household-limits-on-stored-data.md)).
> The four fixes: category names get their own line on a phone, History says
> "over"/"under" in words, an Uncategorised row makes the categories add up
> to Spent, and a refused cap or income says what is wrong under that field.
> **Next:** confirm the deploy. The five known gaps this
> shipped with are closed on the branch above. The persona Playwright tests in
> `web-agent-testers/tests` were not replayed: `@playwright/test` is not
> installed in the project.
> **Do not** make saving a named budget save the month too, or let a
> saved budget cap an archived category: both were the product owner's
> explicit choices (spec `docs/superpowers/specs/2026-12-20-saved-budgets-and-budget-fixes-design.md`).

> **A Telegram-only account can add an email and password. Built and reviewed
> on branch `feat/add-email-to-telegram-account`, 2026-12-15. Not merged,
> not deployed, and not yet walked in a real browser against a real bot.**
> Settings → Your sign-in shows "Add an email" for an account with no email.
> The bot sends an approve link to the account's chat, then a mailed link
> opens a page where the person chooses the password and finishes (six routes
> under `/auth/email/`, table `email_claims`, migration `00028`). The chat
> approves first and the password is chosen only from the mailbox, so a stolen
> browser session cannot do it or pick the password
> ([ADR 15](adr/0015-adding-an-email-needs-the-chats-approval.md)).
> Finishing signs out every browser and deletes API tokens (inside the
> transaction that writes the email) but keeps the chat.
> **Next:** the local walks are done (including the verify page's password
> field); what is left is a walk with `HearthOinkBot` or the dev bot and a real chat (never add a sender
> that logs message text: approve links must not reach a log), sign in with
> the new password, then flip the row in `docs/FEATURE_TRACKER.md` from 🟡 to
> ✅. The migration runs on deploy; nothing to configure.
> **Do not loosen** `TelegramLinkService.Confirm`'s already-linked refusal or
> `Unlink`'s no-email refusal without reading ADR 15: the feature depends on
> both.

> **Production mail goes through Resend, and a link sign-in can set a new
> password. Merged as #112 (`9979647`) and deployed 2026-11-30; the email
> cut-over is done.** The production Compose file no longer runs
> Mailpit, `deploy/.env` on the box sends through `smtp.resend.com:587`
> (`SMTP_USERNAME=resend`, the key as `SMTP_PASSWORD`, `SMTP_FROM="Hearth
> <noreply@oink.my.id>"`), and the API logs `sending mail
> smtp_addr=smtp.resend.com:587 tls_mode=mandatory`. Sign-up mail
> is capped at 49 a day and 2 requests per IP per hour (Resend's free plan is
> 100 a day), and opening an **emailed** sign-in link starts a 15-minute
> window in which the new session may set a password without the old one
> (migration `00026`). A Telegram link signs in but opens no window
> (`magic_links.delivered_by`, migration `00027`): connecting a chat needs
> only a signed-in browser, so a stolen session could otherwise connect its
> own chat and replace the password. Both migrations ran in production.
> **Cut-over, done 2026-11-30:** `oink.my.id` is Verified in Resend (DNS
> records in `docs/INFRASTRUCTURE.md`); the old `mailpit` container was
> removed with `git pull --ff-only` then `docker compose -f
> docker-compose.prod.yml up -d --remove-orphans` (a plain `deploy.sh` does not
> remove it); nothing listens on 8025; a real sign-in email reached the
> owner's inbox. Resend click and open tracking stay off (tracking rewrites the
> links).
> **When an email does not arrive:** check the Resend dashboard first, then
> `docker compose logs api | grep "failed to send"` on the box. The send is
> fire-and-forget, so `/readyz` will not show it. Lessons from the cut-over
> are in `docs/LEARNING.md`.

> **Change password, sign out everywhere, and a full cut-off on removal and
> reset are built, on branch `feat/cut-off-access`, since 2026-10-18. Not
> yet merged or deployed.** Settings has a "Your sign-in" card: change your
> password (every other device, every API token and your Telegram chat are
> cut off; this browser stays signed in on a fresh session) and "Sign out
> everywhere". Removing a member and `adminctl reset-password` use the same
> cut-off. All of it is one transaction, `usecase.AccessRevoker`
> (ADR 7, amended). An account with no email keeps its Telegram chat, its
> only way in. No migration and nothing to configure: a normal
> `./deploy.sh <sha>`.
>
> **Per-household request limits and time limits are merged (#82, `89edaf6`)
> and, per the owner, deployed on 2026-10-18.** Each
> household has a request allowance (60, refilling at 10 a second, at most 4
> running at once), answered `429` with `Retry-After` beyond it; every
> request has a 15-second deadline (`503 TIMEOUT`) and every query on the
> request pool 5 seconds; nginx reuses its connections to the API, paired
> with Go's idle timeout; the daily prune has its own pool; `hearthctl
> import` paces itself ([ADR 14](adr/0014-per-household-request-limits-and-time-limits.md)).
>
> **Per-household limits on stored data are merged (#81, `5abeb78`) and,
> per the owner, deployed on 2026-10-17.**
> What one household can store is capped (transactions per month and in
> total, named things, records, people, active tokens), text has length
> limits held by the domain and a database `CHECK`, and budgets can be saved
> only from January 2000 to two years ahead
> ([ADR 13](adr/0013-per-household-limits-on-stored-data.md)). The daily prune
> now also removes spent API tokens and sessions, keeping each person's most
> recently used session. The disk alarm (`deploy/disk-check.sh`,
> `deploy/PROVISION.md` §12) is installed by hand on the box; check it is.
>
> **One calendar per household is built, on branch `fix/qa-2026-10-01`, since
> 2026-10-01. Not pushed, not merged, not deployed.** It fixes QA ISSUE-002 to
> ISSUE-006: a household stores an IANA time zone and both the server and the
> frontend work out "today" in it ([ADR 12](adr/0012-one-calendar-per-household.md),
> spec `docs/superpowers/specs/2026-10-01-hearth-household-calendar-design.md`,
> build-order steps 1 to 7). Walked in a real browser on a separate stack.
>
> **Step 8 of that spec, the three owner-decided rules, is built on the same
> branch, also 2026-10-01, also not pushed.** A transaction, a bill payment
> and a goal contribution dated after the household's today are refused
> (`422 INVALID_DATE`; the date half of QA ISSUE-013); a retro can never be
> started for a month before the household was created; and Overview's "Next
> retro" card shows last month's draft while it is still open and this month
> has no retro. Each was a ⬜ row in `docs/FEATURE_TRACKER.md` and is ✅ now.
> Walked in a real browser on a separate stack.
>
> **A holding's worth is held to the amount ceiling, on the same branch, also
> 2026-10-01, also not pushed.** This closes the first gap of the amount
> ceiling (QA ISSUE-001): 100,000 units and a price of S$1 trillion each
> passed the per-amount ceiling, the price was stored, and `GET /holdings`
> answered 500 for the household from then on. Every write to a holding's
> events or prices is now checked before it is stored, under one row lock:
> the most the holding ever held × every recorded price must stay within
> `domain.MaxAmountMinor`, or the write answers 422 `HOLDING_VALUE_TOO_LARGE`.
> Design and build order:
> `docs/superpowers/specs/2026-10-01-hearth-holding-value-limit-design.md`
> (steps 1 to 4 built; no migration). Walked in a real browser on a separate
> stack, in both orders.
>
> **Before that is deployed: run the audit SQL at the end of that design,
> read-only, against production, and expect zero rows.** A holding already
> past the limit would refuse every write except the repair (delete the
> purchase, or re-enter that day's price lower), and the audit is how to
> know none exists. It has only been run against a local dev database.
> **Not built, on purpose:** step 5 of the design, the database CHECK
> constraints for the per-amount ceiling. It ships in a later release, after
> that audit. The Portfolio does not get a per-holding "value unavailable"
> state either; the owner declined it unless the audit finds a row the
> operator cannot correct.
>
> **Left from QA ISSUE-013:** a transaction description takes 600 characters
> without complaint, and unknown JSON fields in a request body are ignored
> rather than refused. Neither is started.
>
> **QA ISSUE-007 to ISSUE-012 are fixed on the same branch, also 2026-10-01,
> also not pushed.** Six small ones from the same QA run: the Spaces card's
> audience counts the kids who hold Money; a household whose second currency
> is its primary one is no longer offered an equivalents switch; the holding
> entries dialog shows the unit as a label; "1 member" on the admin list's
> phone layout; no literal "--" in copy; and an owner is told the primary
> currency is locked before Save (`primaryCurrencyLocked` on
> `GET /household`, owner only). Walked in a real browser on a separate stack
> at 1280px and 375px.
>
> **Found while fixing those, and left for a decision:**
>
> - **Is a holding's unit singular or plural?** The presets and the
>   placeholder are singular ("share", "gram", "unit"); the hint under the
>   field suggests plurals ("shares, grams, units"); the portfolio card and
>   each entry row print the count followed by the unit as typed, so a
>   default holding reads "10 share" and a typed plural reads "1 grams". The
>   dialog's labels no longer depend on the answer. Recommended: keep the
>   unit singular, and print the count through a small table for the three
>   presets ("1 share", "10 shares"), leaving any other unit as typed.
> - **An account's Type is still refused only after Save** when the account
>   holds investments (`ACCOUNT_HAS_HOLDINGS`), the same shape ISSUE-012 had.
>   `AccountModal.tsx`'s Type select is always enabled.
> - **`PATCH /household` accepts `showSecondaryCurrency: true`** for a
>   household whose second currency is its primary one. Nothing renders
>   equivalents anywhere yet, so nothing shows; it wants a rule when the
>   second-currency chooser is built.
>
> **One thing to know when this branch meets `tablet-touch-targets`.**
> `NextRetroCard.tsx` gained a second link that copies its neighbour's
> `min-h-11 … sm:min-h-0`. That branch moves the touch-size reset to `lg:`
> and has a test that fails on any `sm:` reset, so the new link needs the
> same one-word change when the two are merged.
>
> **Before this is deployed:** migration `00022_household_timezone.sql` sets
> every existing household to `Asia/Singapore`. That is the owner's decision
> for the households that exist today. Run it against a restored production
> dump first, as `00011`'s comment asks of any migration that touches a table
> holding real rows, and check no household on the box belongs somewhere
> else. The sign-up form and the API must be deployed together: the server
> now refuses a sign-up that sends no time zone.

> **Hearth is in production, since 2026-08-15.**
> <https://oink.my.id> (`oink.mywire.org` until 2026-11-29; it now redirects) — one Hetzner CX23 in Falkenstein, `5.75.239.188`,
> running the Compose stack behind Caddy. A real household exists on it and was
> created through the real sign-up form.
>
> **Ten of the twelve verification criteria pass**, recorded criterion by
> criterion in
> `docs/superpowers/plans/2026-08-10-hearth-production-verification.md`. Nothing
> in the product broke during the walk. Criterion 3 is deferred by
> [ADR 3](adr/0003-mail-stays-on-the-box.md) (no mail leaves the box), criterion
> 7 is half done (magic-link recovery proven, the lockout half not run), and
> criterion 8 (`adminctl unlock-household` against the live database) is simply
> unrun.
>
> **Backups run nightly to Cloudflare R2**, `age`-encrypted, since 2026-08-15.
> The whole loop is proven with real values — a backup was pulled back out of
> R2, decrypted and restored, reproducing all eleven tables and every monetary
> figure exactly. The private key is **not on the box**, so a box compromise
> yields ciphertext.
>
> **The escrow is real and tested, since 2026-08-15.** A printed recovery page
> is held outside this machine. It was proven by typing the key off the paper
> into a fresh file and restoring from that alone — all eleven tables and every
> monetary value matched live production. **The household now survives losing
> the box and losing the owner.**
>
> **A whole-tree code-quality pass, 2026-09-13, is on branch
> `review/codebase-cleanup` and not yet deployed.** The review and every fix
> are in `docs/reviews/2026-09-13-codebase-review.md`. One change touches
> production configuration: the API now believes `X-Real-IP` only from a peer
> inside `TRUSTED_PROXY_CIDRS`, which `deploy/docker-compose.prod.yml` sets to
> `172.28.0.0/16` itself, so deploying it needs no `.env` change. After
> deploying it, re-run the two-client check described below — two real
> addresses must still get two independent sign-up budgets — because a subnet
> that no longer matches would silently key every caller to nginx's address.
>
> Deploying is `deploy/deploy.sh <git-sha>` on the box, with `--current` and
> `--rollback`. CI builds SHA-tagged images on every push to `main`, after
> lint and tests pass on that commit; the box
> never updates itself, deliberately. `deploy/README.md` is the runbook.
>
> Two things measured on the box rather than assumed: a reboot recovers
> unattended in ~26 s with data, session and certificate intact; and the per-IP
> sign-up limiter genuinely keys on the real client (laptop `429` while a phone
> on mobile data was still accepted, with both real addresses in nginx's log
> rather than Caddy's `172.28.x.x`).

Everything shipped so far is walked end to end in a browser, Bills included
— its own walk ran 2026-08-10 and passed 15 of 15 (§4). Self-serve
sign-up's own 15-criterion walk ran on 2026-07-30 — three days after its code
was finished and reviewed — and **passed 15 of 15**, recorded in
`docs/superpowers/plans/2026-07-27-hearth-signup-verification.md`. No product
defect came out of it. Three criteria carry notes rather than silent passes:
the rate-limit criterion needed the API restarted first (the per-IP limiter is
in-memory and the walk's own earlier submissions had spent two of the five
requests), the private-window invite acceptance was met by signing out in the
same browser instead, and "four members" in Andreas's household reads as the
seeded state — three accepted members plus Christine's deliberately pending
invite.
Accounts (slice 2's first feature) closed that gap for itself: its walk ran
and passed, 15 of 15. Transactions (slice 2's second feature) is code-complete
and reviewed the same way, seventeen tasks deep with every task's own review
clean including fix rounds — and its own browser walk (Task 19, fifteen
criteria) has now run too. **Result: 15 of 15 pass**, recorded in
`docs/superpowers/plans/2026-07-29-hearth-transactions-verification.md`. One
real defect surfaced: the ledger's Kind filter (All/Expense/Income) hid its
real, keyboard-focusable `<input type="radio">`s with `sr-only`, and the
visible pill standing in for each one never reacted to the hidden input's
own focus state — Tab and arrow-key navigation moved real focus with no
visible indicator at all, catchable only in a real browser (`fireEvent.click`,
what every existing test used, never presses a key). Fixed in
`web/src/features/money/TransactionFilters.tsx`, and the fix's own first
attempt was itself caught half-wrong by the same walk: a single ring colour
was invisible against the selected pill's near-black background (two
screenshots, before and after, came back byte-identical), so the ring colour
had to become conditional on which of the two pill backgrounds it sits
against. Pinned by a new, mutation-checked test in
`TransactionsPage.test.tsx`. Two criteria were met by an interpreted rather
than fully literal path — the sidebar reached Transactions via Money →
Finances → "See all" rather than a direct sub-link at the time (the
finance-fixes branch has since added the design's grouped sidebar, giving
Money its own Finances and Transactions links directly), and the
limited-member capability was granted via
`adminctl create-invite --capabilities=money` before being additionally
exercised through the Settings toggle Andreas would actually use — both
recorded in the verification file rather than passed over quietly.

A final whole-branch review then found five more, one of them Critical and
now fixed: making `AccountView.Balance` a real sum changed what that value
*means*, and `AccountModal` — a file no task on the branch owned — went on
prefilling its Balance input from it and writing the result back as the
*opening* balance, so editing an account's currency silently restated
today's figure as the opening one and moved the household's net worth. The
wire now carries `openingBalance` alongside `balance` (both redacted for a
limited member), the form reads and is labelled "Starting balance", and it
shows the current balance read-only beside it. The other four were a port
doc comment describing the pre-Transactions world, two missing
balance-invariant tests the spec had named (a transfer leaves the pair's
total unchanged; a transfer straddling one account's opening date moves
exactly one balance and reports the two flags independently), two comments
asserting a Postgres row-comparison behaviour Postgres does not have, and no
test driving the three transactions write routes without a CSRF token.
`docs/LEARNING.md` pattern 1 carries the Critical one in full.

| Slice | Contents | State |
|---|---|---|
| 0 — Skeleton | Clean-architecture layout, Docker, Compose, Make, migrations, health endpoints | **Done** |
| 1 — Household & identity | Sign-in, magic link, invite acceptance, lockout, members, roles, capabilities, spaces, Settings | **Done** |
| — Self-serve sign-up | Sign-up, household provisioning, an ISO 4217 currency allowlist and list endpoint, `adminctl prune`, a per-IP rate limiter | **Done, browser walk 15/15** (2026-07-30) |
| 2 — Money | **Accounts**: manual entry, net worth, assets/liabilities breakdown, archive and restore — **done, browser walk 15/15**. **Transactions**: ledger, categories, filters, keyset paging, month-to-date spend — **done, browser walk 15/15**. **Budget**: envelope per category with pace, empty state and templates, Edit-budget modal with category create/rename/archive (replaced by editing on the page, 2026-12-25, top of this section), History modal and month picker — **done, browser walk 15/15** (2026-07-31, two defects found at criterion 9 and fixed mid-walk; see `docs/superpowers/plans/2026-07-30-hearth-budget-verification.md`). **Goals**: savings targets whose progress is a contributions ledger (not an account balance), the New/Edit goal modal, contributions add/delete/list by source, the Monthly contributions card, and Budget's own manual rollover into a goal — **done, browser walk 15/15** (2026-08-01, one defect found at criterion 12 and fixed mid-walk: archive and restore shipped with no way to *archive* — every layer existed and no screen called `useGoals.archiveGoal`, so "Show archived" and every Restore button led out of a state no household could enter, `82453ff`; see `docs/superpowers/plans/2026-08-01-hearth-goals-verification.md` and `docs/LEARNING.md` pattern 15). **Bills**: recurring bills on a one-off/monthly/quarterly/yearly cadence, Mark paid writing a real expense transaction and its undo reversing all three writes, archive and restore, a subscriptions rollup — **done, browser walk 15/15** (2026-08-10, one defect found at criterion 14 and swept for the class rather than fixed as one instance: `BillsPage.tsx` answered a limited member's routine "not the owner" 403 with the same red alert a genuine server failure gets, where sibling `GoalsPage.tsx` already distinguishes the two — and the identical gap turned out to be sitting in `BudgetPage.tsx` and `TransactionsPage.tsx` too, fixed the same walk; see `docs/superpowers/plans/2026-08-09-hearth-bills-verification.md` and `docs/LEARNING.md` pattern 1). Accounts, Transactions, Budget, Goals, Bills all built and walked; **slice 2 (Money) is done** | **Done** |
| 3 — Marriage | Retros, Vision, Agreements | **Retros**: code-complete and reviewed clean across fifteen code tasks, `docs/FEATURE_TRACKER.md`'s Marriage rows updated — **its own browser walk has run and passed, 15 of 15** (2026-08-18, Task 17), recorded in `docs/superpowers/plans/2026-08-16-hearth-retros-verification.md`. **Vision**: real end to end — `VisionPage.tsx` (task 11 of a 15-task plan) renders the theme, pillars and milestones `useVision` exposes, and `VisionModal.tsx` (task 12) is the whole-document editor all three of its entry points now open (the header's Edit vision button, "+ Add milestone" and the empty state's own call to action), so a household can set a year's vision, not only see it. **Vision's own browser walk (task 15) has run and passed, 15 of 15** (2026-08-29), recorded in `docs/superpowers/plans/2026-08-28-hearth-vision-verification.md`; no product defect needed a code fix, and one latent defect the final whole-branch review re-classified out of "accepted trade-off" is recorded rather than fixed here — editing a vision whose linked goal was deleted resets that measure to a typed `0 of 1`, dormant only because Goals has no `DELETE` route to reach it through the product, so the fix belongs to whoever builds that route. Merged as `6c48f6f`. **Agreements, Marriage's last feature, is code-complete, reviewed across eighteen tasks, and walked** — the whole-branch review was run against `f1631a4` on branch `agreements-spec`, and the branch is **merged to `main` as `a969f39`, [PR #20](https://github.com/oandrz/Household/pull/20)** (2026-09-06; its own fix wave's commits sit between the two): four tables (`agreement_sections`, `agreement_proposals`, `agreements`, `agreement_signatures`, the last two naming each other in a cycle closed by an `ALTER TABLE`), `AgreementRepository` and `AgreementService`, seven routes joining Retros' and Vision's own route group, and the frontend — `AgreementsPage.tsx`, its three modals, and the read-only "To discuss" block `RetrosPage.tsx` now mounts unconditionally. The propose → sign lifecycle is the first flow in this product with two authors and a gap in time between them: every change needs every **current** owner's signature (decision 4), the proposer signs implicitly in the same transaction that writes the proposal (decision 5), and signing locks the target agreement row, not the proposal (decision 12) — see `docs/SYSTEM_DESIGN.md` §5. Nothing is ever deleted (decision 9): a removal is a stamp, and Restore is an ordinary add proposal pre-filled with the removed wording (decision 18). It was blocked until 2026-09-05 on what "both sign" means in a household with one owner — **settled: fewer than two owners, no Agreements** — and the spec written the same day carries 22 numbered decisions in full. **Agreements' own fifteen-criterion browser walk ran 2026-09-06 and passed 15 of 15**, recorded in `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`, moving eight of `docs/FEATURE_TRACKER.md`'s Agreements rows from 🟡 to ✅. **The walk found and fixed one real product defect**: `ProposeAgreementModal.tsx` computed `previousBody` by reading it live off the `sections` prop at send time rather than snapshotting it when the target was chosen, so the first background refetch reaching an open modal after any edit or remove landed on its target (an edit or remove always retires the old row's id, decision 9) made that live lookup return `""` for a `targetId` that no longer resolved to anything — a shape the database's own `agreement_proposals_shape` CHECK refuses outright, surfacing as a dead-end generic error instead of the conflict banner this exact situation was built to show. Fixed, mutation-checked, re-verified live (`1325197`). **With the walk passed, slice 3 (Marriage) is done**: Retros, Vision and Agreements are all code-complete, reviewed, and each walked 15/15 in a real browser. |
| 4 — Family | Calendar | **Out of this release — deferred by the product owner, 2026-09-07.** Not cut and not blocked: its dependency on Bills (bill dates on the month grid) was satisfied on 2026-08-10 and nothing about it proved unbuildable. All three of `docs/FEATURE_TRACKER.md` §7's rows are 🚫, and the two deferred ones say what would bring them back. The dark-shipped `GET /api/v1/family/calendar` stub (`router.go:208-209`, behind `domain.FlagFamilyCalendar`, default off) **stays** — it is the flags spec's own dark-shipping proof, not calendar work |
| 5 — Overview | Read-only aggregation across 2–4 | **Interim page built** (2026-08-01, grown 2026-08-10, 2026-08-16) — `/` carries five of the design's **seven** cards (counted off `design/Household Dashboard.dc.html`'s own Overview screen — the money row of four, Marriage's "Next retro", "This week" and "Vision 2026"; its header "+ Add" is a button, not a card) that Money and Marriage can supply (net worth, this month's budget, goals on track, the next bill due, and — added by Retros — the next retro with its open action count), a setup checklist and a four-entry "+ Add" (Transaction, Account, Savings goal, Bill). The M2 walk on the first two cards and the two-entry menu ran **14 of 14**, one real defect found and fixed mid-walk; the goals card and its menu entry were covered by Goals' own walk at its criterion 11 (2026-08-01); the next-bill card by Bills' own Task 18 walk. **The next-retro card is new since and has now been checked for overflow, not for content** — Retros' own Task 17 walk (2026-08-18, 15/15) verified it at all four widths (criterion 15: 305/305, 360/360, 768/768, 1440/1440, no overflow), but unlike Goals' criterion 11 and Bills' Task 18 walk, no criterion in Task 17 exercised the card's own figures — `openActionCount` was already pinned by its own fix and test beforehand, not by this walk. **Vision's own two surfaces shipped 2026-08-29** (Vision task 13): the `Vision 2026` card (`VisionCard.tsx`, one line per pillar showing that pillar's first measure with live figures) and the Vision check-in strip inside `NextRetroCard.tsx`, both covered by Vision's own 15/15 walk — so `/` now carries **six** of the seven, not five. The one remaining card ("This week" agenda) needs Family — **which is out of this release as of 2026-09-07, so Overview closes this release at six of seven cards.** That row stays ⬜ rather than 🚫 in the tracker: the owner deferred the calendar, not this card. The page grows into the designed one rather than being replaced |

**`hearthctl` (2026-09-08)** sits outside the slice table: a command-line
client of the API at `api/cmd/hearthctl` (`make hearthctl`, manual in
`docs/CLI.md`, decision in [ADR 6](adr/0006-a-cli-as-the-automation-surface.md))
so a script or an AI agent can insert and read data without a browser. It goes
through every HTTP guard rather than around them, unlike `adminctl`. Walked
against the dev stack the same day; `docs/FEATURE_TRACKER.md` §10 has the
record. **Stacked on it, branch `hearthctl-agent` (same day):** `routes
--json`, the `hearth-cli` project skill, an `Idempotency-Key` header on
`POST /transactions` (migration `00015`, spec
`docs/superpowers/specs/2026-09-08-hearth-idempotent-import-design.md`), and
`hearthctl transaction import <file.csv>` — a keyed client-side loop, so the
same statement imported twice creates nothing new. Both walked live. **Then
personal API tokens** ([ADR 7](adr/0007-personal-api-tokens.md), migration
`00016`): `Authorization: Bearer hearth_…` resolves to the member's own
Scope, `hearthctl token create|list|revoke` and `login --token`; walked
live the same day. Settings now has a screen for tokens — the **Access
panel** (`AccessPanel.tsx`, tracker §10), built by the household access list
milestone. **Then
Telegram chat commands** ([ADR 8](adr/0008-authorisation-at-each-channels-inbound-edge.md)):
`/spend`, `/income`, `/balance`, `/recent` on the existing poller, guarded at
the adapter's edge — ✅, walked live against a development bot
(`@HearthOinkDevBot`, token in the local `.env` only) after the shared
production token proved unusable for a dev walk. **And free text through
a language model** (`usecase.IntentParser`, `adapter/openrouter`, an
open-weight model through OpenRouter, up to three ids tried in order): a
sentence is read into an intent, shown back, and written only on `/yes`.
Built first on Claude; the owner's first call was refused for lack of
credits, they chose free models, and the Claude adapter and its SDK were
removed the same day (git has it). ✅, walked live from the owner's chat:
a lunch row keyed by its update id, and a greeting refused. **Then the
daily digest** (stage 6, [ADR 9](adr/0009-scheduled-work-runs-inside-the-api.md),
migration `00017`): the bot speaks first — bills due within three days and
budget lines past 80%, one message per owner-with-Money chat per household
per day, at-most-once by a claimed row, `/nudges off` per chat, an
in-process 15-minute tick behind `NUDGES_AT` + `NUDGES_TIMEZONE`. ✅,
walked live: a bill due in two days, Telegram accepted the send, one ledger
row, and a restart that sent nothing. The roadmap ADR 6 set is complete; one zone for
the whole install is the digest's named gap. `docker compose
up -d api`, not `restart`, after any `.env` change (LEARNING h).

Self-serve sign-up carries no slice number on purpose: it was specified and
built between slices 1 and 2, ahead of Money (see "What to do next" below for
why), and the rest of the roadmap keeps its original numbers so every existing
reference to "slice 2 (Money)" elsewhere still points at the right thing.

The definition of done for slices 0 and 1 was walked in a real browser on a
wiped database: **10 of 10 criteria pass**. The record, including the three that
failed on the first walk and what was done about them, is in
`docs/superpowers/plans/2026-07-26-hearth-identity-verification.md`.

Self-serve sign-up's own definition of done is a 15-criterion walk, written
down in `docs/superpowers/plans/2026-07-27-hearth-self-serve-signup.md`
(Task 32) — a stranger creating a household, the endpoint's silence holding
across the first five rapid sign-ups and the per-IP limit correctly answering
`429` on the sixth, `adminctl
unlock-household --email` resolving the right household, and `adminctl prune`
refusing a window under seven days among them. **Result: 15 of 15 pass**, run
2026-07-30 from a wiped database and recorded in
`docs/superpowers/plans/2026-07-27-hearth-signup-verification.md` — including
the notes on the three criteria that needed interpreting (the in-memory
limiter restart, the sign-out-instead-of-private-window invite acceptance,
and "four members" meaning the seeded three plus Christine's pending invite).

Accounts' own definition of done is a 15-criterion walk, written down in
`docs/superpowers/plans/2026-07-28-hearth-accounts.md` (Task 41). **Result: 15
of 15 pass**, recorded in
`docs/superpowers/plans/2026-07-28-hearth-accounts-verification.md` — the sign
rule end to end (a loan reads positive in the accounts list and negative in
net worth), convert-then-add against a real database (an IDR account raised
net worth by the exchange rate's cent-accurate figure), the redaction at the
wire (a limited member's response carries no `balance` key, no `balanceAsOf`,
no `summary` at all), and the primary-currency-change state (switching to EUR
blanks the net worth figure with a named explanation, never a zero) among
them. The walk's own script had one defect: criterion 12 said "sign in as
Kayla in a private window", which is not executable — seeded children are
credential-less by design — so it was met instead by inviting a limited
member with real credentials, which is the more realistic path anyway. Fixed
in the record, not in the product.

The walk itself lost most of its first hour to something unrelated to the
feature: this machine runs two Docker engines, and a five-hour-old Docker
Desktop stack was silently holding the host ports colima's stack needed. See
`docs/LEARNING.md` for the lesson that cost the hour.

Transactions' own definition of done is also a 15-criterion walk, written down
in `docs/superpowers/plans/2026-07-29-hearth-transactions.md` (Task 19) — a
fresh household's category dropdown populated before any transaction exists,
the sign rule and the currency-mismatch rule both proven against a real
database (a cross-currency transfer credits the destination in the figure
actually typed, not a converted one), a transaction dated before its account's
opening balance saved and marked but still counted in "Spent this month," the
five filters each narrowing the ledger with the account filter matching a
transfer on both sides, keyset paging surviving a row inserted mid-scroll, and
a limited member holding Money refused the ledger itself (reads included, not
only writes) among them. **Result: 15 of 15 pass**, recorded in
`docs/superpowers/plans/2026-07-29-hearth-transactions-verification.md`. All
seven money-movement criteria (expense, income, same-currency transfer,
cross-currency transfer, a same-currency transfer's fee) reconciled to the
cent against a real database, including the account-opening-date boundary
that Task 9's designated mutation (`>` to `>=`) protects. One real defect
came out of the walk rather than a false claim from a stub: the Kind
filter's radios are `sr-only` and their visible label never reacted to the
hidden input's own focus state, so keyboard navigation moved real focus
with no visible sign of it at all — a defect no unit test using
`fireEvent.click` could ever have pressed a key to find. Fixed, and the
fix's own first version was itself caught half-wrong by the same walk
before-and-after screenshots (a single ring colour disappeared against the
selected pill's dark background) — pattern 3 of `docs/LEARNING.md` records
both. Two criteria were met by an interpreted path rather than a fully
literal one and are recorded as such in the verification file, the same
standard the Accounts walk set for its own criterion 12: the sidebar
reached Transactions through Money → Finances → "See all" rather than a
direct sub-link at the time, by the design's own documented single-nav-item
scoping — the finance-fixes branch has since built the grouped sidebar, so
Money now expands directly to Finances and Transactions links; and the
limited member's Money capability was granted at invite time via
`adminctl` before also being exercised through the Settings toggle the
criterion's wording names.

**The interim Overview (M2) shipped 2026-08-01**, after the UX-repair round
(M1) that preceded it. It added no endpoint, no table and no port — it is
composition over what Accounts, Transactions and Budget already expose — and
two extractions that stopped it being a fourth copy of one query and a second
copy of another. Its walk covered three member states because the seeded owner
exercises only one of them, and that is what caught the milestone's one real
defect: **a limited member holding `money` saw a page containing the word
"Overview" and nothing else.** Every unit test passed against it, before and
after, because each test covering that member asserted the *absence* of
something, and absence holds perfectly over a blank page. Recorded in
`docs/superpowers/plans/2026-07-31-hearth-interim-overview-verification.md`
and in `docs/LEARNING.md` pattern 2, which also carries the second finding
from the same milestone: the plan's own designated mutation could never go
red, because two guards defend that behaviour and removing either alone
changes nothing observable.

**Bills, Money's fifth and last feature, is code-complete, reviewed and now
walked — sixteen tasks deep, every task's own review clean including fix
rounds, plus Task 18's own 15-criterion browser walk (2026-08-10, 15 of 15
pass).** Two tasks landed real,
implementer-found defects along the way rather than review catching them
cold: Task 12's "All caught up" state could render directly above a bill
still overdue from a *prior* month, because such a bill contributes to
neither of the two totals the empty-state check compares — found and fixed
before commit, then verified live against the real backend before and after
(`17b2f78`); and Task 14's undo-refusal message ("only the most recent
payment, due X") could name a payment that no longer existed, with a sibling
staleness hole in Mark paid that review caught once the first was fixed —
another instance of "fix the class, not the instance" (§6 below), the
pattern this feature's own ledger names at least twice more on top of it.
Review also found and fixed three defects with no working state to
demonstrate them from: `SetBillNextDue` committing two of three writes
silently on a zero-row match (Task 5), a bill silently re-pointed at an
archived account with no way back to pay it (Task 9, carried into Task 10),
and `MarkPaid` answering a bare 403 for three different refusal reasons
where the design's own error table names two of them (Task 10). By the
ledger's own running tally, six separate prescribed mutations or proof
techniques across this feature's plan turned out to prove nothing, or the
wrong thing, and every one was caught before the task closed — see
`docs/LEARNING.md`'s Database-and-repositories catalogue (the pgx
transaction-leak instance) and Pattern 2 (the recurring NOT_FOUND-message
one) for two of the six in full.

**Task 18's own walk (2026-08-10) then found a seventh — and, once the sweep
it prompted ran, two more beyond that — of the shape "code-complete and
reviewed" cannot catch by construction: a limited member holding
`money` who visited `/money/bills` (the sidebar's own link, reachable because
the route guard checks only the capability, never the role) saw the same red
"Couldn't load your bills" alert a genuine server failure produces, for the
routine, expected 403 the money-AND-owner guard answers with. `GoalsPage.tsx`
carries the identical guard and already distinguishes the two states with its
own `goals-owner-only` explanation; `BillsPage.tsx` had not been given the
same branch, and no test — not even an absence test — covered either shape of
its `bills.error` case. Fixing it and re-reading `router.go`'s own comment —
which names transactions, categories, budgets, goals **and** bills as one
money-AND-owner group, not Bills alone — found the identical gap already
sitting in `BudgetPage.tsx` (one line worse: `budget.error || !budget.data`
collapsed the 403 into the same branch as the ordinary type-narrowing guard)
and `TransactionsPage.tsx` (no branch and no test either). All three fixed
to mirror `GoalsPage.tsx` exactly, each with its own copy and its own
mutation-checked test pair (`docs/LEARNING.md` pattern 1 — Goals fixed the
instance, and fixing Bills' instance is what prompted the sweep that found
the other two, rather than the task closing on Bills alone). Full record,
all fifteen criteria, the three-page sweep, and the answers to the walk's
three product questions (Paid-this-month buckets by `due_on` so a paid
prior-month bill is invisible there though the money is real on the ledger;
Spending by person is invisible for any month with no budget row, bills or
not; a no-rate subscription renders its row but not its total, with the page
footnote as the only explanation) are in
`docs/superpowers/plans/2026-08-09-hearth-bills-verification.md`.

Two screens the design marks "· not built" are deliberately absent: the **kids
view** and **custom space pages**. That is the design's own scoping, not an
omission.

**Every screen now works on a phone, as of 2026-08-16.** Before that round the
app was not merely cramped on mobile but unusable: `AppShell`'s fixed 236px
sidebar left `<main>` 124px wide at a 375px viewport, and `/sign-in` scrolled
sideways on a card with no max-width. Nothing was redesigned — the product
owner's constraint was "same UI, layout and structure" — so the sidebar became
an off-canvas drawer below `lg` (1024px) and everything else reflows at `sm`
(640px). Walked at 320/375/414/768/1024/1440 across every authenticated screen,
sign-in, sign-up and one modal from each family, with zero horizontal overflow
at any width; 1440 still measures 236 + 1204 exactly. The design file has no
mobile artwork to build against — it is a 1440px canvas with zero media
queries — so every mobile layout is invention, named as such in
`docs/superpowers/specs/2026-08-15-hearth-mobile-responsive-design.md`. Known
gaps are in §5 below, and the feature tracker's row is 🟡, not ✅, because of
them.

**The UI-polish round, 2026-08-28.** Three milestones off
`docs/superpowers/plans/2026-08-28-hearth-ui-polish.md`. **M1 merged** (PR #10,
`d83ff22`) — focus rings, the transition token, hover and active states, the
skip link, tabular figures, three unused font families dropped. **M2 merged** (PR #11,
`fa38c58`, branch `ui-defects`): the Transactions month contract
(the only Go change), the achieved-goal card, Hearth's own validation messages,
the ⌘K chip, the month filter's opening value, modal focus, and "<1% used" —
plus the fix that turns `main` green again, since
`TestOwnerSeesTheTwelveMonthTrend` had been failing daily on a clock pinned to
an absolute past date. **M3 merged** (PR #12, `425c7a7`, branch `ui-consistency`)
(Tasks 15-18): Bills' "All caught up" and Budget's insight panel get the border
their siblings have, Finances weights Net as the total it is, and the Retros
detail panel gets a composed empty state. **The plan is finished with M3** —
there is no M4 in it.

Two of M3's decisions are worth knowing before touching those files. The
caught-up and insight panels keep `bg-callout` and take `border-callout-border`
rather than becoming `bg-card` — their copy is `text-accent`/`text-accent-dark`,
which this app only ever puts on the callout tint. And the Net figure
deliberately did **not** take the plan's `text-[15px]`: `tabular-nums` aligns a
column at one size only, so a larger Net puts its decimal off the x-coordinate
of every row it sums. Both are commented at the line.

Three things about the dev box. **The dev database changed twice.** M2's walk
needed states that did not exist, so an achieved goal ("Japan 2027", S$10 of
S$10), an August budget (Food capped at S$800) and a S$2.00 "Kopi" expense on
2026-08-28 were created through the UI. M3's walk needed a household with at
least one bill and all of them paid to reach "All caught up" at all, and neither
household had any, so a monthly **"Internet" bill** (S$59.90, Utilities, next
due 2026-08-15, ticked as a subscription) was created and marked paid — which
**writes a real S$59.90 expense to the ledger**. That is why Net worth reads
−S$5,921.90 rather than M2's −S$5,862.00, and why Budget's Utilities row shows
S$59.90 against a S$0.00 cap. **Check which household you are signed into, and
which round's figures you are comparing against, before concluding a screen is
wrong.** And **`noValidate` is still absent from fourteen of the app's fifteen
forms** — only `TransactionModal` was fixed; `GoalModal` answered the walk with
Chrome's own "Please fill out this field.". That sweep is named in the spec's
Out of scope and is real work, not a hypothetical.

---

## 2. Running it

```bash
make dev      # everything, logs tailed — http://localhost:5173
make seed     # the design's household; prints Christine's invite URL
```

`make seed` gives you Andreas signed-in-able with a known development password,
a pending invite for Christine, Kayla (12) and Ethan (8) as credential-less
members, the three builtin spaces, and notification preferences.

Bare `make` lists every target. The ones you will actually use:

| | |
|---|---|
| `make dev` / `make down` | start and stop |
| `make dev-local` | API and web as native processes for a debugger; infra stays in Docker |
| `make seed` | the household above; refuses to run outside `APP_ENV=development` **and** against a non-local database |
| `make reset-password EMAIL=…` | prompts on stdin, never a flag; then revokes every session, API token and unused sign-in link that user has, and disconnects their Telegram chat |
| `make unlock-household` | clears a lockout without waiting 15 minutes |
| `make migrate-new NAME=…` | runs through the pinned dev image, not a host binary |
| `make lint` | arch lint, frontend typecheck, eslint, `go vet` |
| `make test` | Go suite (needs Docker) plus 465 frontend tests |

**Docker is colima on the original machine.** The Go suite uses testcontainers
and needs:

```bash
export DOCKER_HOST=unix:///Volumes/Oink_Machine/.colima/default/docker.sock
export TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock
```

This machine can also run Docker Desktop at the same time. If it is up, it
silently wins host ports 5173/8080/8025 out from under colima's stack, so
`make up` succeeds, `docker compose` manages colima's containers, and the
browser and every `curl` still talk to whatever Docker Desktop published —
check `docker ps` on both engines before concluding the code is broken.

**`make down` does not drop the Postgres volume.** It stops the containers but
leaves `hearth-pgdata` in place, so a re-seed after `make down && make up` can
silently carry forward old membership rows — a household that should start as
one owner plus a pending invite instead comes back with the invite already
accepted. Drop the volume explicitly for a truly fresh seed:

```bash
docker volume rm hearth_hearth-pgdata
```

Task 18's Agreements walk lost time to this before recognising the seeded
fixture was stale data, not a product regression.

**Host edits to `web/src/**` do not reliably reach the running dev server.**
Vite runs inside `hearth-web-1` against a bind mount, and chokidar misses the
host's filesystem events, so a change simply never arrives: the browser shows
the old bundle, and a hard reload changes nothing because the server is still
serving what it last built. `docker restart hearth-web-1` fixes it instantly.
Bills' own page task lost time to this before recognising it — the symptom
reads exactly like a change that did not compile, which is the wrong thing to
go looking for.

Mailpit catches all outbound mail at `http://localhost:8025`. Its API is
easier to drive than its UI:

```bash
curl -s "http://localhost:8025/api/v1/messages?limit=1"
curl -s "http://localhost:8025/api/v1/message/<ID>"
```

Magic links, invites and sign-up links all land there in development.

### Driving the app in a browser

Every "done" claim here needs a browser walk (see §1 and `CLAUDE.md`). Six
things cost previous walks real time, so they are written down rather than
rediscovered:

- **Both MCP browsers refuse to attach if a previous session left one
  running.** The M2 handover said to reach for the Playwright MCP when
  chrome-devtools answers `The browser is already running for
  .../chrome-profile. Use --isolated` — but M3 found Playwright answers the
  same way about its own profile (`Browser is already in use for
  .../ms-playwright-mcp/mcp-chrome-f265c67`). The orphan is an
  automation-profile Chrome, not the user's, and killing it scoped to that
  profile cannot touch a personal browser:

  ```bash
  pkill -f "user-data-dir=/Volumes/Oink_Machine/Library/Caches/ms-playwright-mcp/mcp-chrome-f265c67"
  ```

  Match on the `--user-data-dir=` path, never on `Google Chrome` — that would
  close whatever the person at the keyboard has open.
- **`touch` every file you edited before you trust what the browser shows.**
  Vite's watcher does not reliably see writes on this volume. M3 edited five
  files, four reached the browser and one did not, so the page rendered the
  new markup wrapped around an empty string — with the file correct on disk, a
  hard reload changing nothing (the staleness is server-side) and the
  type-check passing, so every signal pointed at the code being wrong. Check a
  suspect module by asking Vite for it directly, which is the discriminating
  test: `curl -s http://localhost:5173/src/<path> | grep <the new symbol>`.
  `docs/LEARNING.md`'s Tooling section has the fuller case, including the
  earlier deployment-round one.

- **Clicking by element reference goes stale.** A reference captured in the
  same batch as a navigation often points at a tree React has since
  re-rendered. Sign-out in particular has never fired reliably that way; it
  works immediately via page script:
  `document.querySelector('button[aria-label="Sign out"]').click()`.
- **React controlled inputs ignore synthetic typing.** Set them through the
  native setter and dispatch the event, or the component's state never
  updates:

  ```js
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(el, 'value'); el.dispatchEvent(new Event('input', { bubbles: true }));
  ```

  Use `'change'` and `HTMLSelectElement` for a `<select>`.
- **Screenshots are scaled and easy to misread.** A walk twice concluded an
  element was missing when it was rendered far to the right at a tiny scale.
  Assert on numbers — `getBoundingClientRect()`, or read `innerText` in page
  script — and keep screenshots as the record, not as the evidence.
- **Two byte-identical before/after screenshots mean the change did not
  land.** That exact failure is in `docs/LEARNING.md` from the finance-fixes
  branch. Compare hashes rather than eyeballing; the interim Overview's walk
  did (`shasum -a 256`, five files, five distinct hashes).

Creating the non-owner states a walk needs, since the seeded owner exercises
only one of them:

```bash
docker compose exec api go run ./cmd/adminctl create-invite \
  --email=someone@example.test --name=Someone --role=limited \
  --capabilities=money --inviter-email=<an existing member's address>
```

`adminctl` with no arguments prints its real subcommands; `--help` is not one
of them.

---

## 3. The shape of the code

```
api/
  cmd/api/            wiring only — read config, open the pool, build the router, serve
  cmd/adminctl/       seed, reset-password, unlock-household, create-invite, prune
  internal/domain/    rules. Imports the standard library and nothing else.
  internal/usecase/   services + every port interface (ports*.go)
  internal/adapter/   http, postgres, crypto, mail, clock, fx
  migrations/         goose
web/src/
  api/client.ts       apiFetch — the only way the app talks to the server
  components/         generic primitives only (Modal)
  features/           auth, shell, settings, money, placeholder
  routes/router.tsx   the route tree
```

**Dependencies point inward, and `make lint-arch` enforces it mechanically** —
including in test files. `internal/domain` may import stdlib only;
`internal/usecase` may add `internal/domain`. Everything else lives in an
adapter. The lint runs a real build first, because `go list` alone tolerates
breakage the compiler rejects.

The `internal/usecase/ports*.go` files are the contract (`ports.go` lists them).
Read the one for your slice before writing a service or a repository; it carries
doc comments that are load-bearing, not decorative (the `""` ⇄ SQL NULL
convention, the transactional-accept warning).

---

## 4. What to do next

**Partner-invite lobby: milestone 1 is built and walked, and milestone 2's
plan is next.** Branch `partner-invite-lobby` (2026-09-19) lets owners see and
withdraw pending invites in Settings, and gives Overview's checklist a fourth
step, "Invite your partner". `make lint && make test` are green, four mutation
checks ran, and it was walked 15 of 15 in a real browser
(`docs/superpowers/plans/2026-09-19-hearth-partner-invite-lobby-m1-verification.md`).
The whole-branch review's fix wave is in too. "Invite your partner" (Overview
and Agreements) now opens the invite modal on Parent (`?invite=partner`),
while "+ Invite" keeps Kid, and those flows were re-walked. The branch is
rebased onto `main` (the code-quality pass landed there as PR #26) and open
as **[PR #27](https://github.com/oandrz/Household/pull/27)**, not merged.
**Next is milestone 2 — Telegram invites and the knock — and it has a PRD and
a spec but no plan yet. Start from
`docs/superpowers/plans/2026-09-20-hearth-partner-invite-lobby-m2-handover.md`**,
which carries the code pointers, the decisions already made, what must be
settled before the plan is written, and the traps milestone 1 hit. One thing
for that plan to cover: the lobby's 3-second poll runs only for Telegram
invites, so an emailed invite accepted in another browser still reaches an
open Settings tab only on the next navigation.

**Unmerged: `hearth-portfolio-holdings` carries milestones 1 and 2 of the
Portfolio** (`.claude/prds/investment-portfolio-tracking.prd.md`). Holdings with
fractional quantities and average-cost basis, dated valuations, dividends and
fees, and the period report — profit per holding per quarter, half-year or
year, with a hand-built bar chart. `make lint && make test` green, both
milestones walked in a real browser (2026-09-12), 23 mutations run across the
two. **No PR is open.** What is deliberately NOT in it:

- **Net worth still excludes holdings** (milestone 3). Both pages say so on
  their face, reading a `notInNetWorth` flag from the server. It is gated on the
  PRD's open question 7 — whether an investment account also carries uninvested
  cash — which is a requirements question, not a design one.
- **moomoo** (milestone 4), gated on three unanswered questions, cheapest first:
  does its API need a locally-running gateway process. That one can kill the
  milestone and costs nothing to find out.
- Two known gaps are recorded in `docs/FEATURE_TRACKER.md` rather than fixed:
  a recorded price cannot be deleted (there is no
  `DELETE /holdings/{id}/valuations/{id}` route and no screen; a wrong price is
  corrected by posting the same date again), and the report's chart puts every
  holding on one linear axis, so a holding of a wildly different size flattens
  the rest.

**The build order changed once already: self-serve sign-up shipped ahead of
slice 2.** The original four-slice order below (Money, then Marriage, then
Family, then Overview) was dependency-driven and none of that changed. Sign-up
is a separate piece of work that cut the line for a different, recorded
reason: its own spec's decision 1 ships it before the platform admin console
that will manage it (a deferred, separate spec) so it earns real usage first
— and a household has to be able to exist before there is anything for that
console to administer.

**That console's first slice is merged — `main` at `b9dfd1f`, PR #15, 2026-09-02.**
It carries the authorization axis, the re-authentication grant, the audit log
and feature flags end to end; household metrics followed on 2026-09-02 (branch
`admin-households`, walked 15 of 15 with two caveats). **The outbound message
inspector is merged to `main` as `3eddbe2`, PR #17** (2026-09-04; it is
deployed to the box only once `deploy/deploy.sh` runs with that SHA):
a `MailOutbox` port and `AdminOutboxService` in `usecase`, a Mailpit
adapter that speaks to exactly two upstream endpoints, `MAILPIT_API_URL` in
config, two granted routes and the `/admin/mail` screen. Its own fifteen-
criterion browser walk (Task 9 of
`docs/superpowers/plans/2026-09-04-hearth-outbound-inspector.md`) ran the
same day and passed 15 of 15, finding and fixing one real defect — the
third nav link this feature added pushed the shared operator header 14px
past a 305px viewport on every `/admin/*` route, fixed with `flex-wrap` on
`AdminShell.tsx`'s nav. **The read-only database browse is built too, on
branch `admin-db-browse`, merged as
[PR #18](https://github.com/oandrz/Household/pull/18), `a44b111`
(2026-09-04) — code-complete, reviewed, and walked:
its fifteen-criterion walk ran the same day and passed 15 of 15**
(`docs/superpowers/plans/2026-09-04-hearth-database-browse-verification.md`),
finding and fixing one defect of its own — two comments explained the
`«null»` marker with a column that always renders `«redacted»` — and sweeping
the class across all 241 columns of the schema without finding a second. **So
all four features of this surface are now verified, not merely reviewed.** A
`SELECT`-only Postgres role reached through a *second* connection
pool, a `DatabaseBrowser` port with two implementations, two granted routes
and the `/admin/database` screen. It ships dark: `DATABASE_READONLY_URL` is
unset in production by the product owner's decision, so the panel is off on
the box until an operator runs `deploy/PROVISION.md` section 10 — and the role
is cluster-level, so it is provisioned rather than migrated and is in no
backup (`deploy/README.md`'s Restoring). **The operator surface is now
complete.** Read
[ADMIN_SURFACE_HANDOVER.md](ADMIN_SURFACE_HANDOVER.md) before touching either
or planning the next slice — it carries the decisions that are load-bearing,
the open items, and what each branch's own browser walk found.

**The build order changed a second time on 2026-09-02.** The product owner
reprioritised the four remaining platform-administration features ahead of any
further household work. `docs/FEATURE_TRACKER.md`'s "Suggested order" carries
the sequence, the reason for the order within it, and — stated plainly there
rather than buried — what the choice costs: sections 1–8 are the product a
customer buys, section 9 is the surface the operator uses to run the install,
and no household member can see any of it. **Family is the household area most
delayed by this**; it is the only one with nothing built at all. The case for
doing it anyway is that the install is live, sign-up is self-serve and ungated,
and three of the four exist to make a real install operable by someone who is
not sitting at its database. **The first of the four, the audit screen, was
built and walked the same day, then descoped by the product owner before
merge** as not needed — the log stays readable through `psql`, and the
tracker's row (section 9, now 🚫) records what existed and why it went. **The
second, households and metrics, was built later that same day** on branch
`admin-households` — an operator's household list with four counters and an
explicit search, and a read-only drill-in behind it — to its own spec,
`docs/superpowers/specs/2026-09-02-hearth-admin-households-design.md`, which
expands §6 of the admin-surface spec. Its browser walk ran the same day: 15 of
15 criteria pass, with two caveats — the "Nothing matches" message's own Clear
button restored the list but left the search box showing the stale query
(fixed in the same commit that recorded the walk), and criterion 12 was
confirmed against the drill-in's own lockout callout through the API rather
than the sign-in screen's local error state; section 9's row carries both.
**The third, the outbound message inspector, is merged as `3eddbe2`,
PR #17 (2026-09-04)** — see above. Its browser walk ran the same
day and passed 15 of 15, finding and fixing one real defect (the shared
operator header's nav overflowing at 305px once this feature's third link
was added).
**The fourth and last, the read-only database browse, was built the same day**
(§4, branch `admin-db-browse`, merged as
[PR #18](https://github.com/oandrz/Household/pull/18), `a44b111`, to its own spec
`docs/superpowers/specs/2026-09-04-hearth-database-browse-design.md`). It was
last of the four because it was the only one with an infrastructure dependency
and much the largest security surface, and the other three existed in part to
give the re-auth grant and the audit log real use before it arrived — which
paid off concretely: it needed no audit change at all. **Its browser walk ran
2026-09-04 and passed 15 of 15**
(`docs/superpowers/plans/2026-09-04-hearth-database-browse-verification.md`),
which moved its row in section 9 from 🟡 to ✅ — that row carried a 🟡 for two
reasons, and the walk closed the first. The second still holds and is not a
gap the walk could close: production ships with the feature switched off by
the owner's decision, so it is verified everywhere and running nowhere real
until an operator runs `deploy/PROVISION.md` section 10.
**So none of the four remains, and `docs/FEATURE_TRACKER.md`'s "Suggested
order" has moved on to the household product — item 6, Marriage's Agreements.**

**The build order changed a third time on 2026-09-07: the Family calendar is
out of this release.** The product owner's call, taken while answering "what's
next" — Family was the next slice by dependency and nothing about it was
blocked or unbuildable, so this is scope, not discovery. Its three tracker
rows are now 🚫 (§7), the two deferred ones say what would bring them back,
and `docs/FEATURE_TRACKER.md`'s legend grew a third meaning for 🚫 in the same
edit, because every previous 🚫 in that file meant *permanent* and a reader
would otherwise have concluded the calendar is dead. The dark-shipped
`GET /api/v1/family/calendar` stub stays exactly where it is: it belongs to
the flags spec's dark-shipping proof, not to the calendar. The recount is in
the tracker's own log — **86/18/15/5 = 124**, Built + Partial **104**, with
**119** the denominator that means anything for this release.

**"This release" is not defined in any document here** and never has been —
the product ships continuously to one box. It is read as the first sold
version. One line in the tracker's 2026-09-07 entry corrects that if the
owner means a different boundary.

**So the next work is not a slice.** With Family out, no remaining ⬜ row is
one; what is left across §§1–6 is eighteen 🟡 gaps and fifteen ⬜ rows that do
not share a shape. `docs/FEATURE_TRACKER.md`'s "Suggested order" now
recommends the one group with a single root cause: **Notifications delivery**
— four 🟡 rows (bill due, overspend, retro reminder, weekly digest), each
stored, served, editable, and never sent. It is the only place in the product
that currently tells a household something untrue: the design's copy promises
delivery and the switch delivers nothing. Two existing decisions it must
contradict *explicitly* rather than quietly — nothing here runs on a clock
(Budget decision 1 and Goals decision 4 refused this product's first scheduler
outright; Bills decision 3 records the consequence in the product's own copy),
and the Bills spec's own "Out of scope" section already calls bill reminders,
automatic goal contributions and automatic month-end rollover **"one missing
piece, not three gaps"** — so the work also closes §5's "Roll unspent into
savings", making it five 🟡 rows across two sections behind one cause. And
[ADR 3](adr/0003-mail-stays-on-the-box.md) means mail
reaches nobody in production, so Telegram ([ADR 4](adr/0004-telegram-as-a-second-delivery-channel.md))
is the channel and a household with no bot linked is the case to design for.
It is also the moment ADR 4's deferred `Notifier` port earns its existence on
ADR 4's own terms: a scheduled reminder is the second *caller*, the first code
here that must choose a channel.

**Slice 2 (Money) is done.** Accounts, Transactions, Budget, Goals and
Bills — all five features — are code-complete, reviewed, and now all
**walked in a browser**, each 15 of 15. Goals' own walk ran on 2026-08-01,
finding one real defect at criterion 12 and fixing it mid-walk (§1;
`docs/superpowers/plans/2026-08-01-hearth-goals-verification.md`). Bills' own
walk ran on 2026-08-10, finding one real defect at criterion 14 and fixing it
mid-walk (§1; `docs/superpowers/plans/2026-08-09-hearth-bills-verification.md`).
~~**The next work is not a feature — it is the first production deployment**~~
**Done, 2026-08-15.** The reasoning below held and is worth keeping, because
it is the argument for doing this kind of work before the next slice rather
than after: a stranger could already sign up and use the product, so there was
something worth deploying, and every deployment problem is cheaper to find with
zero users than with ten. Marriage is thirteen features and several weeks;
shipping it into a stack nobody had run in production would only have meant
meeting the same problems later with more code on top of them.

That call paid off immediately. Three things were wrong in ways only a real
deploy could have shown: the machine the ADR named had been renamed out of
existence by Hetzner, the region it chose does not sell the cheap instance line
at all and cost more than the AWS bill the move was meant to escape, and the
runbook still instructed the operator to configure a mail relay that ADR 3 had
already made impossible. All three were found at the order form or on the box,
none of them by a test.

**Marriage's first feature, Retros, is code-complete, reviewed and now
walked.** Fifteen code tasks deep, every one reviewed clean including fix
rounds (a sixteenth task wrote the documents this section is part of; a
seventeenth ran the walk below), `docs/FEATURE_TRACKER.md`'s
Marriage rows brought current in the same round as this document
(2026-08-17): retro history with mood, the twelve-month mood chart, the
single retro view (went well, was hard, actions, notes) and the Start/Edit
modal (mood, the ten-minute money check-in, the action composer and the
carry-over offer) are all ✅; carrying an unfinished action forward is ✅; and
deleting a draft retro — a real gap this section once named, a backend and
hook with **no screen that called either** — is ✅ too, closed the same round
`RetroModal.tsx` was given a Discard-draft control (`4d719b8`). **Retros' own
fifteen-criterion browser walk (Task 17) has now run and passed, 15 of 15**
(2026-08-18), the same bar every Money feature was held to, recorded in
`docs/superpowers/plans/2026-08-16-hearth-retros-verification.md`. No product
defect needed a code fix; two deliberate divergences from the design spec's
own prose came out of it and are recorded in `docs/FEATURE_TRACKER.md`'s
Marriage section rather than repeated here.

**With Retros' and Vision's walks both passed, the next work is Agreements
— Marriage's last feature.** That was always the order (spec: "Retros first because it is the smallest complete
loop... Agreements last because propose → both sign... carries a product
question that deserves its own conversation"). **Agreements had to settle one
question before its spec could be written: what "both sign" means in a
household with one owner. Settled 2026-09-05 by the product owner — a
household with fewer than two owners does not see Agreements at all.** Of the
three answers put to them (a single owner's own signature completes a
proposal; proposals pend until a second owner exists; hide the section until
there are two) the third was chosen, so "both sign" means two and never one.
The two accepted costs are named in `docs/FEATURE_TRACKER.md` §6 rather than
left to be discovered: the designed empty state with starter sets is
unreachable for a one-owner household, and Marriage shows a locked section
that the spec must design — which entered the tracker that day as its own
⬜ row, "Agreements locked until a second owner", because for every household
that signs up today it is the whole of Agreements. The reasoning behind the question stands: `domain.ValidateMembershipChange` refuses
`CapMarriage` to a limited member, so the signing set for any agreement is
exactly the household's owners — and self-serve sign-up provisions exactly
one owner per household, with a partner arriving later, if at all, only
through an accepted invite. A design that requires two signatures has
nothing to compare the first one against until a second owner exists — which
is exactly why the screen a one-owner household sees is a feature to build
rather than a case to handle.

**Agreements is code-complete, 2026-09-06 — Marriage's last feature is
finished, not just unblocked.** The spec settled above was written the same
day, in 22 numbered decisions
(`docs/superpowers/specs/2026-09-05-hearth-agreements-design.md`), and
eighteen tasks later the four tables, `AgreementRepository`,
`AgreementService`, all seven routes and both screens (`AgreementsPage.tsx`
and the "To discuss" block on Retros) are built and reviewed clean, and then
**walked: Agreements' own fifteen-criterion browser walk ran 2026-09-06 and
passed 15 of 15** (`docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`),
followed by the whole-branch review that ran against the resulting branch
head (`f1631a4` on `agreements-spec`, since merged to `main` as `a969f39`, PR #20) and this fix wave's
own commits closing its findings. `docs/FEATURE_TRACKER.md`'s Agreements
rows carry the locked state's both halves, the propose → sign lifecycle, and
two rows the design never drew — parking a proposal for the next retro,
restoring a removed one from history — and **eight of them moved 🟡 → ✅ when
the walk passed**, the same bar every other feature in this file was held to.
**Marriage (slice 3) is done**: Retros, Vision and Agreements are all
code-complete, reviewed, and each walked 15/15 in a real browser — the walk
also found and fixed one real product defect, a `previousBody` read live
instead of snapshotted in `ProposeAgreementModal.tsx` (`1325197`; the table
above has the full account). Nothing in it needs more design or a further
conversation with the product owner — the two rows still ⬜ (Vision's
marriage-duration row, the "Popular starting points" cards) are permanent
decisions, not open work. `docs/FEATURE_TRACKER.md`'s "Suggested order"
reflects this: item 6 needs no further build, and ~~item 7, Family, is where
the next spec opens~~ — **superseded 2026-09-07, when the product owner
deferred the Family calendar out of this release.** Item 7 is struck through
there, §7's three rows are 🚫, and the next spec opens on Notifications
delivery instead. See "What to do next" above.

With Marriage closed, the production deployment remains the other
settled item: ten of twelve criteria pass, backups run nightly and the
escrow has been exercised. What remains on the install is now **one item**:
a first run of `adminctl unlock-household` on a calm day (criterion 8 —
unrun because the agent's sandbox blocked the SSH, not because of the box;
the exact command is in
`docs/superpowers/plans/2026-08-10-hearth-production-verification.md` under
"What is outstanding"). The other two this line used to name are closed and
were closed after it was written: uptime monitoring exists and its alarm was
fired on purpose (`315eb7e`), and both R2 dashboard rules — the 30-day
Bucket Lock and the 90-day lifecycle expiry — were verified by exercising
them from the box, not merely configured (`22a3105`). Criterion 7's lockout
half is still unrun too; criterion 3 stays deferred under
[ADR 3](adr/0003-mail-stays-on-the-box.md).

### Deploying to production — the decision and what it still needs

Two ADRs carry the reasoning; read them before changing any of it:

- **`docs/adr/0001-optimise-for-exit-cost.md`** — the product owner intends to
  run Hearth for roughly forty years. No hosting provider is a forty-year bet,
  so hosts are chosen for how cheaply we can *leave* them, not how long they
  are expected to last. That is why plain Postgres, a static Go binary and our
  own identity layer are load-bearing properties rather than incidental ones,
  and why Vercel and Supabase were rejected on architecture rather than price.
- **`docs/adr/0002-first-production-host.md`** — the concrete purchase: a
  Hetzner CX23 in Falkenstein running the existing Compose stack, Caddy in
  front for automatic TLS, Postgres on the same box, nightly plain-SQL
  `pg_dump` off-provider, Resend's free plan for mail. Roughly S$10–13/month.

**Nothing has been deployed yet.** Seven things were listed here originally;
three are now done and struck below, so **four still stand** between the
decision and a live install — items 4, 5, 6 and 7, in this order. Item 5 is
half closed rather than open, and says exactly which half. The struck items
stay visible on purpose: what has already been settled is as useful to a
newcomer as what has not.

1. ~~**A production Compose file.**~~ **Done.** `deploy/docker-compose.prod.yml`
   declares the six production services on one private network with a fixed
   `172.28.0.0/16` subnet, reads every value from `deploy/.env`, and takes the
   project name `hearth-prod` so it cannot share a volume with the development
   stack. `deploy/Caddyfile` and `deploy/README.md` ship beside it.
   (`docker-compose.yml` remains development-only: `air` hot reload, bind
   mounts, Mailpit, Postgres published on the host, the password literally
   `hearth:hearth`, and no `.env` interpolation anywhere. `sslmode=disable` is
   **not** on that list: Postgres stays on the Compose bridge network and is
   never published, so the connection never crosses a network and requiring TLS
   would mean issuing certificates for a link that does not leave the machine.
   An earlier draft of this section listed `sslmode=require` as a production
   change; the deployment spec's decision 9 corrects it.)
2. ~~**An image that can administer production.**~~ **Done.** `api/Dockerfile`
   carries a third target, `admin`, on the same distroless base as `prod`,
   holding `goose` and `adminctl`. `docker-compose.prod.yml` runs it as a
   one-shot `migrate` service ahead of `api`, and as a `profiles: [manual]`
   `admin` service for `unlock-household`, `reset-password`, `create-invite`
   and `prune` — every command written down in `deploy/README.md`.
3. ~~**`set_real_ip_from` in `web/nginx.conf`.**~~ **Done.** `web/nginx.conf`
   carries `set_real_ip_from 172.28.0.0/16`, `real_ip_header X-Forwarded-For`
   and an explicit `real_ip_recursive off`. The trusted range is the whole
   compose subnet rather than Caddy alone, and `docs/SYSTEM_DESIGN.md` §1 says
   why that is accepted. Proven with two containers getting two independent
   budgets, and forged `X-Forwarded-For` / `X-Real-IP` / `True-Client-IP`
   headers failing to open a third.
4. **`APP_BASE_URL` set to the public HTTPS origin.** It is embedded in every
   magic link, invite and sign-up mail; wrong, and every mailed link points at
   `localhost`.
5. **Backups — half done.** Both scripts exist and are real: `deploy/backup.sh`
   dumps in plain SQL, gzips, encrypts with `age` and uploads off-provider,
   pinging its heartbeat only after a successful upload; `deploy/restore.sh`
   reverses it into a database you name, refusing any DSN that looks like the
   live one. A restore **has** been performed once — on a laptop, into a
   throwaway container, with the restored row counts matched against the
   source. What remains is only the part that needs the box: the nightly cron
   actually running on a schedule, and one restore decrypted with the
   **escrowed** copy of the key rather than the author's own, since an escrow
   that has never been used is a hope and not an escrow.
6. ~~**DNS**: the A record, plus Resend's SPF, DKIM and DMARC records.~~
   **Reduced to the A record**, and it exists: `oink.mywire.org` resolves, TTL
   120, currently pointed at the owner's own network and repointed at the box
   when there is one. The SPF/DKIM/DMARC half is **cancelled for now** —
   `docs/adr/0003-mail-stays-on-the-box.md` records why. Dynu refuses `TXT`
   records on free third-level hostnames under 30 days old, so DKIM cannot be
   published, so no hosted relay will verify the domain. Mail runs on
   Mailpit, on the box; the operator reads it through `/admin/mail` once
   `3eddbe2` is deployed to the box, or over an SSH tunnel to Mailpit's own UI as the
   fallback for when the API itself is broken (`deploy/README.md`, "Reading
   mail"). Caddy is unaffected: its ACME challenge is HTTP-01 over port 80
   and needs no DNS record.
   **Superseded 2026-11-30:** `oink.my.id` takes `TXT` records, and production
   mail goes through Resend since 2026-11-30 (see §1
   and `deploy/PROVISION.md` section 8). The Mailpit text above is historical.
7. **A browser walk against the deployed install**, to the same standard every
   feature here has been held to. First-run is exactly where these walks have
   found things before. **Two of its twelve criteria cannot run under ADR 3**
   and are deferred rather than passed: criterion 2 (sign-up from a phone on
   mobile data) and criterion 3 (mail arrives in a Gmail inbox, not spam). Run
   both the day a real domain lands — criterion 3 in particular, since it is
   the only thing that tells you whether outbound mail works at all.

**Slice 5 (Overview) is the exception to its own rule, deliberately.** The
original order put it last because it only aggregates, so building it early
means stubbing everything it reads. That still holds for the *designed*
Overview. What shipped on 2026-08-01, and grew twice since, is an interim
page built strictly on what already exists — two of the design's **seven**
cards at first (recounted directly off the mockup while correcting this
paragraph: the money row of four, Marriage's "Next retro", "This week" and
"Vision 2026" — the header's own "+ Add" button is not a card, and the
figure this paragraph carried before named eight), a third (goals on track)
the same day once Goals shipped, a fourth (next bill due) on 2026-08-10 once
Bills did, a fifth (the next retro, with its own open action count) on
2026-08-16 once Retros did, and a sixth (Vision 2026, plus the check-in
strip inside the next-retro card, which is a line the design draws inside
that card rather than a seventh card) on 2026-08-29 once Vision did — no
stubs, no invented figures, taken early because `/` was showing every
household "Arriving in slice 5" on every visit, established households
included. The one remaining card ("This week" agenda) still waits on
Family, and the same route and the same component grow into it.

Each slice gets its own spec → plan → implementation cycle, the same way these
did. The originating spec for slices 0–1 is
`docs/superpowers/specs/2026-07-26-hearth-foundation-design.md`; self-serve
sign-up's own is
`docs/superpowers/specs/2026-07-27-hearth-self-serve-signup-design.md`;
Accounts' own is `docs/superpowers/specs/2026-07-28-hearth-accounts-design.md`;
Transactions' own is
`docs/superpowers/specs/2026-07-29-hearth-transactions-design.md`; Budget's
own is `docs/superpowers/specs/2026-07-30-hearth-budget-design.md`; Goals'
own is `docs/superpowers/specs/2026-08-01-hearth-goals-design.md`; Bills'
own is `docs/superpowers/specs/2026-08-09-hearth-bills-design.md`. The
completed plans beside them are worth skimming for house style before writing
Marriage's.

### What Accounts through Bills closed, across all five Money features

Three things a prior review flagged as "must not be forgotten" before slice 2's
first task. Accounts closed the first, upheld the second, and pinned the start
of the third; Transactions pinned two more figures of its own, Budget pinned
three more, Goals pinned two more, and Bills pinned the last three the design
shows anywhere in Money:

1. **`requireCapability` middleware exists and no route uses it — closed.**
   The spec promised the server enforces capabilities independently of the
   UI; until Accounts, that promise was vacuous. `GET /api/v1/accounts` and
   its four write routes are now gated on the `money` capability (reads) and
   `money` plus owner (writes); Transactions, Categories, Budget, Goals and
   Bills go further — `money` **and** owner gate their reads too, not just
   their writes, because a ledger, a budget screen, a goal card or a bill row
   with every figure blank reads as broken rather than merely restricted
   (`docs/SYSTEM_DESIGN.md` §4). The route-walk test matrices under
   `api/internal/adapter/http/` cover all five shapes.
2. **Money is `int64` minor units plus an ISO 4217 code, everywhere — held.**
   `domain.Money` refuses to mix currencies; `AccountService.Summary`,
   `TransactionService.MonthSummary` and `GoalService.List` all convert into
   the household's primary currency before summing, for exactly that reason
   (`docs/LEARNING.md`, pattern 12). Budget held the line too, once under
   real pressure: the frontend's first 50/30/20 template split multiplied
   expected income by a float literal (`incomeMinor * 0.3`) before flooring,
   which drifted by a minor unit on at least one real income figure — caught
   in review, fixed to integer-first arithmetic (`docs/LEARNING.md`, Domain
   and money catalogue). Bills held it under a different pressure: it
   stores no currency of its own at all, deliberately — the pay-from
   account's currency is authoritative, resolved through the same
   `AccountLookup` `TransactionService.Create` already uses, so a bill
   cannot come to disagree with the expense it eventually writes
   (`docs/SYSTEM_DESIGN.md` §5). No `float64` survived in a monetary path
   anywhere in the stack, on any of the five features.
3. **The derived figures the design shows anywhere in Money are now all
   pinned and built.** Net worth (Accounts). `Count` and `Spent`, expenses
   only (Transactions). `66% used`, `S$137/day left` and `on pace to save
   S$1,780`, all Remaining-based rather than a run-rate projection (Budget
   spec decision 2 — a projection can contradict the mockup's own numbers
   with the mockup's own data). `X of Y on track` and the manual move of
   unspent budget into a nominated goal, both pinned in Goals' own formula
   table (`docs/superpowers/specs/2026-08-01-hearth-goals-design.md`) — the
   rollover deliberately not the design's automatic toggle, since a stored
   setting that acts only when clicked would read as automatic, the same
   dishonesty Budget's own spec had already refused for this row (Budget
   decision 1, Goals decision 4); the manual button ships instead
   (`docs/FEATURE_TRACKER.md`'s Budget row). And the last three anywhere in
   Money, Bills' own: the due-soon/later split, autopay's badge and copy,
   and the subscriptions monthly/annual totals, all pinned in Bills' own
   formula table (`docs/superpowers/specs/2026-08-09-hearth-bills-design.md`).

**Marriage does not inherit a clean slate from this section, and Retros is
what settled item 1's shape for the whole area.** Money closed all three
items above across five features in a row; Marriage is a different domain
(mood, retros, agreements, none of it money), so items 1 and 2 did not
transfer as written. Item 1 is now decided, not still open: `/marriage/retros`
is gated `requireCapability(marriage)` stacked on `requireOwner` (spec
decision 11 — redundant with `domain.ValidateMembershipChange` today, kept
so the route does not lean on an invariant enforced only one layer down),
the identical shape the money group already used, and `docs/SYSTEM_DESIGN.md`
§4 carries the reasoning. Vision and Agreements inherit that shape directly —
neither needs its own capability-gating decision, only its own route added
to the same guarded group. Item 2 still does not transfer: Marriage carries
no monetary figures to keep `int64`-honest. What *does* transfer is the
discipline behind item 3, and Retros already exercised it once (every figure
on the Retros screen is pinned in its own spec's formula table before any of
it was built): an implementer who invents Vision's or Agreements' own
derived figures — mood trends, agreement version diffs, whatever Vision's
"on track" turns out to mean — without a decision recorded first in that
feature's own spec is building on sand, the same warning this section has
now enforced across six features running.

### The seams slice 2 will use

- **Bank sync is not a port anyone has built.** SGFinDex is restricted to
  licensed institutions, so `BankSyncProvider` does not exist, and Accounts —
  Money's first feature — shipped without it: manual entry needs no port at
  all, and a port with one implementation and no second caller is the wrong
  shape. It arrives when CSV import gives it a second implementation to
  abstract over. The design's 3-step Link-account modal was cut to one step
  for the same reason: a chooser between "connect a bank" (permanently dead)
  and "manual account" teaches nothing with only one live branch, so
  `+ Add account` opens the manual form directly.
- **`AccountView.Balance` is a real sum, computed in the repository's SQL, not
  in a service.** Transactions is what made it one: before, `Balance` copied
  `opening_balance_minor` because there was nothing to add. See
  `docs/SYSTEM_DESIGN.md` §5.
- **A transaction is hard-deleted; an account never is.** Nothing references
  a transaction, so archiving one would only be a screen nobody asked for.
  Budget's category archiving follows the *account* pattern instead — a
  category is referenced by transactions, so it archives rather than deletes,
  the same reasoning, applied to a different table.
- **The sidebar renders from `me.spaces`**, filtered and ordered by the server.
  Accounts added a real page under the existing Money space (Finances,
  replacing its placeholder); Transactions added a second, real sibling route
  (`/money/transactions`) under the same guard rather than the placeholder's
  catch-all. The finance-fixes branch then gave the sidebar itself the
  design's grouped form: Money renders as an uppercase label plus a
  Finances/Transactions link pair, with the accent following the active
  route.
- **`components/Modal`** is the shared primitive. Roughly fifteen modals across
  slices 2–4 build on it. It reaches genuine `:modal` state — do not
  reintroduce a declarative `open` attribute.
- **`stubFetchRoutes`** matches on method and URL and throws on an unregistered
  request. Use it for every frontend test; a stub that ignores the URL has
  silently passed broken code twice in this project.

---

## 5. Remaining items

`docs/superpowers/plans/2026-07-26-hearth-follow-ups.md` is the full list, with
the reasoning for each. The headlines:

### Singtel mobile: re-test `oink.my.id` after 2026-12-31

Production moved to `oink.my.id` on 2026-11-29 because Singtel Mobile Protect
blocks Dynu's free names (`docs/LEARNING.md` pattern 3). The new name was
blocked too on the day it was bought, as a newly registered domain; older
`.my.id` names pass. A re-categorisation request goes to Palo Alto's URL
filtering site (urlfiltering.paloaltonetworks.com). **Re-test from Singtel
mobile after 2026-12-31**, about 32 days past registration:

```bash
curl -s -i http://oink.my.id/ | head -2   # a 302 to .../urlblock.php means still blocked
```

Until then, the two household members on Singtel use Wi-Fi, or turn Mobile
Protect off in the My Singtel app.

### Mobile: seven things measured and deliberately left

None of these blocks use of the product on a phone; each was measured, and each
was left for a reason worth reading before "fixing" it.

- **Four touch targets stay under the 44px floor.** `MembersPanel`'s role
  toggle (24.5px — raising it outgrows the 34px avatar beside it); the sixteen
  `ToggleSwitch` instances (23px — dense usages sit 6–14px apart, so larger
  targets would overlap each other, which is worse for hit accuracy than a
  small one); `BillRow`'s Mark paid / Archive / Restore / Undo (16.5px —
  raising them grows the stacked mobile cluster from ~89px to ~144px against a
  ~40px left block, and doing it properly needs the row restructure the spec
  forbids); and `BudgetRolloverCard`'s "Move into goal", which is genuinely
  inline mid-sentence so `min-height` does not apply to it at all.
- **`<main>` stays `inert` if the viewport crosses `lg` while the drawer is
  open** — the hamburger and backdrop are both `lg:hidden` by then. Recovery is
  Escape *or* any sidebar click (`<nav>` is a sibling of `<main>` and never
  inert). Reachable by tablet rotation; fixing it properly means reintroducing
  the JS viewport-watching `NavDrawer`'s design comment deliberately avoids.
- **A pre-existing `md:` breakpoint survives** in `FinancesPage.tsx`, against
  the two-breakpoint (`sm`/`lg`) convention most of the app follows. (The one in
  `BudgetStatCards.tsx` is gone; its four columns start at `xl` now.)
- **`NewSpaceModal`'s pill row stays `grid-cols-2` unconditionally.** Measured
  at 320px with no overflow; it holds two short pills.

### Decisions, not defects — do not "fix" these without a conversation

- **The lockout is household-wide, and that leaks which addresses share a
  household.** Someone who knows one member's address can confirm a second by
  watching the attempts countdown. Accepted deliberately: the design's copy says
  the household locks. Revisit only if the lock's scope changes.
- **The lock is uncapped**, so repeated guessing can hold a household locked
  indefinitely. Accepted: magic link is deliberately ungated and is the way back
  in.
- **Sign-up's rate-limit numbers (per-IP 2/hour, global 49/day, reset at
  midnight; 5/hour and 1000/day until 2026-11-30, lowered to fit Resend's free
  100 emails a day) were changed deliberately by the product owner**, after a
  whole-branch review found the previous pair (10/hour, 200/day) did not
  compose — one IP alone, inside its own hourly budget, could exhaust the
  global ceiling, after which sign-up silently mailed nothing platform-wide
  for up to a day. The two failure modes are asymmetric: a per-IP `429` is
  cheap and self-announcing, a tripped global ceiling is silent and
  platform-wide, so the global number must stay one that legitimate traffic
  never approaches. Do not change either number without re-reading
  `docs/LEARNING.md`'s pattern 11 and re-checking
  `TestSignUpRateLimitsCompose`, the test that asserts the two stay composed.
- **`RollOver` moves `Remaining` even on a month with excluded
  transactions, and that can read higher than the household's true unspent
  figure.** `BudgetService.Month`'s `Remaining` is `Budgeted − Spent`, and
  `Spent` excludes any expense with no available exchange rate — a
  pre-existing property of `Month`, not something Goals introduced. The
  owner's ruling (2026-08-01): move it, but say what was excluded. The
  rollover offer names the excluded count next to the button whenever it is
  positive (`BudgetRolloverCard.tsx`, commit `8a1114b`), and the button
  stays enabled — this is information, not a refusal. Do not "fix" this by
  blocking the button on a positive exclusion count without a further
  product conversation; see `docs/SYSTEM_DESIGN.md` §5's Goals flow for the
  full reasoning.
- **Autopay is a display flag; nothing pays a bill by itself.** Every bill,
  autopay or not, is marked paid by a person clicking a button — there is no
  scheduler anywhere in this codebase, and Budget decision 1 and Goals
  decision 4 both already refused to invent one for their own features
  (Bills spec decision 3). The accepted cost is real: a bill the bank has
  already auto-paid sits unpaid on screen, and can go overdue there, until a
  person confirms it. The flag exists precisely for that moment — it is what
  tells the household whether an overdue row is an errand or a five-second
  click — not to make the row disappear on its own. Do not "fix" the
  overdue-while-autopaying state by auto-stamping a payment on read: that
  writes a row during a `GET`, invents money the bank may not actually have
  taken (a failed GIRO would show as paid), and the amount would be a guess
  that moves net worth.

All five are documented in the code at the point a future editor would change them.

### Worth doing when convenient

Four items previously listed here are now done. Self-serve sign-up closed
three: `preAuthPathPrefixes`/`publicRoutePrefixes` became one
`web/src/routes/publicRoutes.ts` backed by a router-walk test; non-ASCII
display names now get a correct avatar initial (`initialOf` slices the first
rune and case-folds through `cases.Upper`, and `avatar_initial` widened to
`text` for the rare expansion case); and backend currency validation now
checks membership in a real ISO 4217 allowlist (`domain.ParseCurrency`) rather
than format only, so `ZZZ` is refused. Accounts closed the fourth:
`requireCapability` was unused and carried a deadline (§4 above) — it now
gates the accounts routes, and the route-walk matrices exercise it.

**Inherited from the interim Overview (M2), none of it blocking:**

- **Pending invites are exposed nowhere, and one checklist step is missing
  because of it.** `InviteService.Create` writes an emailed invite to the
  `invites` table only; `GET /household/members` reads `memberships` joined to
  `users`, so a pending invite is not a row there, and no endpoint lists one.
  Overview's setup checklist therefore has three steps rather than four — an
  "invite your partner" step could only tick once the partner *accepted*,
  leaving an owner who had just invited someone looking at an unticked step
  whose link goes to a Settings page showing no trace of the invite. The
  product owner chose to drop the step rather than ship that (2026-08-01), on
  the precedent of Budget spec decision 1. **A `GET` for pending invites is
  the follow-up**: it closes the checklist step *and* gives Settings something
  to show, which is the larger gap of the two.
- **The not-found page is a dead end, and that is a product decision, not a
  bug.** M1 deleted the Marriage and Family routes, so their URLs reach
  `notFoundComponent` — which sits *above* the authenticated shell, so the 404
  renders with no sidebar and no link home, and a signed-out visitor with an
  old bookmark gets bare "Page not found." text instead of the sign-in screen.
  Both are documented in `router.tsx`'s header comment and pinned by
  `router.test.tsx`. Only URLs that never shipped to a customer are affected.
  The smallest fix is a `<Link to="/">` inside `notFoundComponent`; making the
  signed-out case redirect needs the route moved under the shell, which is
  structural. **Ask before doing either — it is the owner's call.**
- **`.claude/worktrees/transactions/` is a registered git worktree holding
  pre-M1 copy.** It affects neither lint nor tests, but it is a live decoy for
  exactly the repo-root grep sweeps `docs/LEARNING.md` now warns about — a
  re-sweep of the audience copy gets eight false positives from it. Removing
  it deletes a directory, so it needs the owner's consent:
  `git worktree remove .claude/worktrees/transactions`.
- Three cosmetic items parked at M1's final review, any of which is fair game
  if you are already in the file: in `docs/SYSTEM_DESIGN.md` §7, the
  three-cases-not-two paragraph about `SPACE_PAGES` contains the parenthetical
  "no space is in that state today" — "that state" has no unambiguous
  antecedent (loose, not wrong). Quoted rather than given a line number
  deliberately: the number it used to carry was already stale by the time this
  entry moved here;
  `SignUpCompleteScreen.tsx:43,47`, two action labels still reading "Create a
  household" for a click that navigates to the email form — defensible as a
  call-to-action, and a fourth phrasing that escaped the same sweep that
  missed "you both".
- **The interim Overview's limited-member panel is gated on
  `accounts.isSuccess`, and that gate has no test.** It exists so the panel
  does not flash at an owner while `/accounts` is still in flight (`summary`
  is equally undefined then). Mutating it to the looser condition leaves every
  test green. A test would have to assert a transient loading state, which is
  the shape `docs/LEARNING.md` records as having produced a worthless guard
  test before — so it was left uncovered deliberately rather than covered
  badly.

**Deferred whole out of Goals, by its own spec's decision, none of it
blocking:**

- **Automatic monthly contributions, and any scheduler, do not exist.**
  Contributions are entered by a person; nothing in this codebase runs on a
  clock yet. The design shows "S$2,050 auto-saved on the 1st of each month"
  and "next transfer Aug 1" — neither ships. Inventing this codebase's first
  scheduler inside a feature that arrived with four undefined figures was
  judged the wrong trade (Goals spec, "This is the M-sized Goals,
  deliberately"). **The follow-up is its own later spec**, written once real
  households have goals to point contributions at — there is no scheduling
  infrastructure anywhere else in the product to build it on top of yet.
  **That same missing scheduler is why four Settings rows moved ✅ → 🟡 on
  2026-08-16**: bill due reminders, overspend alerts, the monthly retro
  reminder and the weekly family digest are all stored, served and editable,
  and none of them is ever sent — `usecase.Mailer` has three methods (magic
  link, invite, sign-up) and no caller reads `notification_preferences` to mail
  anything. The design's copy promises delivery ("Bill due reminders (3 days
  before)"), so the toggles are a promise the product does not keep. Whoever
  writes the scheduler spec should cover both — automatic contributions and
  rollover, and these four — since they are one missing piece, not two.
  `docs/LEARNING.md` pattern 15 carries the finding.
- **Automatic month-end rollover does not exist; only the manual button
  does.** The design's "Roll unspent into savings" toggle implies money
  moves by itself at midnight on the 1st; Goals decision 4 refused that
  shape for the same reason Budget's own spec already refused it once
  (Budget decision 1) — a setting that acts only when clicked reads as
  automatic, and that is a dishonesty this product's own "· not built"
  convention exists to prevent. The accepted cost: a household that never
  revisits last month's Budget page never rolls anything, and nothing
  happens silently. **The follow-up is the same later spec as automatic
  contributions** — the two are the same missing piece (a scheduler this
  product does not have yet), not two independent gaps.

- `apiFetch` has no timeout or abort, so a request that never settles leaves its
  control disabled indefinitely.
- `CurrencyPanel` and `NotificationsPanel` are correct but unprotected: neither
  has a test that would catch a regression to the non-awaited invalidation.
- **`make up` can silently skip a migration.** `api` declares `depends_on:
  migrate` with `service_completed_successfully`, but Compose only
  re-evaluates that condition when it recreates `api` — so a stack left
  running across a newly added migration keeps its already-succeeded
  `migrate` container and never reruns it. `make dev-local` already runs
  `make migrate` explicitly before starting anything; `make up` and a bare
  `docker compose up` do not. Found while grounding this slice's own docs
  update, not by a test — `make down && make up` (which forces recreation) or
  an explicit `make migrate` sidesteps it for now.

Transactions' reviews flagged nine more, judged non-blocking at the time.
Five are worth doing before they compound; four were judged noise and are
left out of this list on purpose (a redundant `var _ AccountLookup`
assertion that duplicates a check `main.go` already pins; the ordering of
`requireCSRF` before or after `requireOwner` on transactions versus accounts,
which has no observable effect either way; `seedSize = 13` coupling the
adapter to the starter-set count, which fails loudly and is already commented
where it would bite; and no dedicated index on `categories(household_id)`,
which needs none — `UNIQUE (household_id, name)` already puts `household_id`
as that index's leading column, so an equality lookup on it alone is served
by the same index a name lookup uses):

- **The goose `Down` migration for `00005_transactions.sql` is correct by
  inspection but no test has ever run it.** Every other migration in this
  project is in the same position, `00006_budgets.sql` (Budget's own) now
  included; this is not a new gap, just a fresh reminder of an old one.
- `api/internal/adapter/http/api_test.go` split by feature area is
  **done** — Budget's Task 1 did it before its own routes could add a fifth
  block to the 2036-line file: `auth_api_test.go`, `household_api_test.go`,
  `accounts_api_test.go`, `transactions_api_test.go` and
  `budget_api_test.go` now each own their feature's route-walk matrices,
  with `api_test.go` itself left holding only the shared test harness.
- `web/src/features/money/TransactionsPage.tsx` is still over 500 lines
  doing fetch orchestration, pagination, PATCH-body translation and row
  rendering together — **not split**. Budget dodged repeating the shape
  rather than fixing it: its own spec (decision 11) put `BudgetPage.tsx`'s
  fetch orchestration in a dedicated hook (`useBudget.ts`) from day one
  instead of copying `TransactionsPage.tsx`'s pattern and splitting later,
  so `BudgetPage.tsx` itself never grew the debt. `TransactionsPage.tsx`
  itself is exactly as it was; still worth splitting on its own before a
  third page copies it wholesale.
- `RecentTransactionsCard` has its own date formatter, duplicating one
  `TransactionsPage` already has. Small today; this is exactly the "fixed in
  one place, left in the sibling" shape pattern 1 warns about, so worth
  merging before a date-formatting bug has two places to hide in.
- Only two of the four `clearReceivedAmount` input combinations have a test
  (see `docs/LEARNING.md`'s Task 16 entry for what the other two would need
  to assert). Cheap to close while the PATCH-translation logic is still
  fresh in mind.
- `admin_directory_api_test.go`'s no-match search
  (`TestAdminHouseholdsSearchByMemberEmailNamesTheMatch`) only checks the
  *decoded* `Households` slice has length 0 -- a Go slice decodes `null` and
  `[]` identically, so a regression that serialized `"households":null`
  instead of `"households":[]` would pass silently. Assert the raw response
  body contains the literal `"households":[]`. Separately,
  `TestAdminHouseholdDrillInShowsMembersAndTheLockout` seeds a household with
  no invites, so its `assertKeys` calls never run over a
  `pendingInvites[0]` -- create one invite in the test so that shape gets
  checked too.
- The drill-in's "‹ Households" back link hard-codes `search={{ q: "", limit:
  50 }}` (`AdminHouseholdPage.tsx`), so an operator who searched, then
  clicked into a household, loses that search on the way back. Carrying `q`
  through needs the row `Link` in `AdminHouseholdsPage.tsx` to pass its own
  `search` down to the drill-in link instead of the drill-in reconstructing
  a blank one.
- **Resolved 2026-09-13:** chi's deprecated `middleware.RealIP`
  (GHSA-3fxj-6jh8-hvhx) is gone. `trustedProxyRealIP`
  (`api/internal/adapter/http/middleware_realip.go`) believes `X-Real-IP`
  only from a peer inside `TRUSTED_PROXY_CIDRS` and never reads
  `True-Client-IP` or `X-Forwarded-For`. Unset trusts nobody; production
  sets `172.28.0.0/16` in `deploy/docker-compose.prod.yml`, which must stay
  equal to the `hearth` network subnet and nginx's `set_real_ip_from`.
- **Agreements' date labels render in the viewer's timezone, not the
  timestamp's own offset.** `agreementDateLabel`/`historyDateLabel`
  (`web/src/features/marriage/agreementCopy.ts`) both call
  `toLocaleDateString` on the browser's local clock. A proposal or a
  signature stamped at, say, 23:30 in Singapore reads as one calendar date
  on the proposer's own screen and the next day's on a partner's, if that
  partner is somewhere with an earlier local time — and this design's own
  household is Singapore with family in Indonesia, so it is a real everyday
  case, not a hypothetical one. It never touches the signing logic itself
  (`previous_body`, the lock, the accepted timestamp are all still exact),
  only what a household is shown, so it is recorded here as a known limit
  rather than fixed in this branch — verbatim brief code, a spec-level call
  rather than an implementation defect, worth a look whenever Agreements is
  next open.

### Before this is deployed anywhere real

> **It is deployed now — 2026-08-15.** This list is kept because it is the
> record of what had to be true first, and because most of it is still live
> advice for the *next* box. Items proven on the running install are marked
> below. What is emphatically **not** closed: backups (§1), which were never on
> this list because the list was about what blocks a deploy, not about what
> makes one survivable.

- ~~**TLS termination in front is mandatory.**~~ **Satisfied in production.**
  Caddy terminates TLS and issued for `oink.mywire.org` on the first attempt;
  verified from outside the box, and the session cookie confirmed on the wire as
  `HttpOnly; Secure; SameSite=Lax`. The underlying constraint is unchanged and
  still bites any new environment: cookies are `Secure` outside development
  while nginx listens on plain `:80`, so without TLS in front the browser never
  returns the session cookie and everything 401s. The API logs a warning at
  startup; `.env.example` and `web/nginx.conf` say so.
- **SMTP now takes TLS policy and credentials from configuration**, defaulting
  to mandatory TLS outside development. Set `SMTP_USERNAME` / `SMTP_PASSWORD`
  for a hosted relay. If mail cannot leave the box, magic link — the only way
  back into a locked household — fails silently by design.
- The two production images have no wiring between them. `web/nginx.conf`
  hard-codes `proxy_pass http://api:8080`, so `hearth-web` cannot start alone.
- **In development the sign-up per-IP limiter is one shared bucket, not a
  spoofable one (since 2026-09-13).** `docker-compose.yml` has no nginx
  service — Vite proxies `/api` straight to `api:8080` — and dev sets no
  `TRUSTED_PROXY_CIDRS`, so `trustedProxyRealIP` ignores any client-sent
  `X-Real-IP` and every browser request keys to the Vite container's address.
  Under chi's `RealIP` those headers were believed from anyone, so dev was
  fully spoofable; now many sign-ups from one dev browser simply exhaust one
  budget. The browser walk (§1) still cannot exercise the production chain
  either way. The global daily mail ceiling
  (49/day, reset at midnight, counted from `signups`) is what actually bounds
  the damage in the meantime.
- ~~**The production image cannot administer itself, and that is a lockout
  with no key.**~~ **Done.** `api/Dockerfile`'s `prod` target still has no
  shell, `goose` or `adminctl` — that stays deliberate, so a deployed `api`
  container carries nothing an intruder could use either. What changed is
  that it is no longer the only image: a third target, `admin`, on the same
  distroless base, carries both binaries, and `docker-compose.prod.yml` wires
  it in as a one-shot `migrate` service plus a `profiles: [manual]` `admin`
  service. So in production today: migrations run automatically ahead of
  `api`, and `unlock-household`, `reset-password`, `create-invite` and
  `prune` are all reachable via `docker compose run --rm admin ...` —
  documented end to end in `deploy/README.md`. The chain this used to
  describe (household-wide uncapped lockout, magic link as the only
  documented way back in, mail failing silently) is unchanged in its own
  right, but is no longer a dead end: `unlock-household --email` now exists
  as the second way back in. **Read "exists" narrowly.** The command is built
  and wired, and the `admin` image has been run against the live database
  (`goose status`, 2026-08-15) — but `unlock-household` itself has **never been
  run in production**. It is criterion 8 of the verification walk and that
  criterion is unrun, so this is a path believed to work, not one shown to.
  Anyone relying on it during an actual lockout would be trying it for the
  first time under pressure. Run it once on a calm day. `make reset-password` remains the *product's*
  only self-serve-adjacent recovery path in the sense the tracker's 🟡 on
  "Forgot?" describes — that gap is about the missing UI flow, not about
  whether an operator can reach the database.
- ~~**Putting any second proxy in front of nginx silently disables the per-IP
  sign-up limiter.**~~ **Configured, and now PROVEN on the live box
  (2026-08-15).** Criterion 10 of the verification walk exhausted the laptop's
  budget (five `202`s then a `429`) and then had a phone on mobile data accepted
  in the same window. nginx recorded `43.230.96.126` and `119.234.36.111` — two
  real client addresses, not Caddy's `172.28.x.x`. Mailpit corroborated
  independently: five laptop messages and one from the phone, with the sixth
  laptop request producing no mail at all, so the limiter fires before the send.
  Everything below stays true as a description of the trap for anything that
  *replaces* Caddy.

  **Putting any second proxy in front of nginx silently disables the per-IP
  sign-up limiter.** `web/nginx.conf` overwrites `X-Real-IP` with
  `$remote_addr` and strips `True-Client-IP` precisely so a client cannot spoof
  the limiter's key — and that comment assumes nginx is the edge. Put Caddy, a
  Cloudflare tunnel or a managed load balancer in front and `$remote_addr`
  becomes *the proxy's* address on every request, so `trustedProxyRealIP` keys
  every caller to one value and the per-IP limit becomes one global bucket.
  Per the rate-limit note above, a tripped global ceiling is silent and
  platform-wide. **Configured now, for Caddy**: `set_real_ip_from`,
  `real_ip_header X-Forwarded-For` and an explicit `real_ip_recursive off` are
  in `nginx.conf`, trusting the whole `172.28.0.0/16` compose subnet because
  Docker assigns Caddy's address from it (`docs/SYSTEM_DESIGN.md` §1 covers the
  trade-off). Anything that *replaces* Caddy as the thing talking to nginx
  needs its own address or CIDR added there and must write the true peer as
  the last `X-Forwarded-For` element. Anything put in front of *Caddy* is a
  different fix: `trusted_proxies` in `deploy/Caddyfile`.
- **Spoof-resistance has no permanent test home.** Forged `X-Forwarded-For` /
  `X-Real-IP` / `True-Client-IP` headers failing to open a fresh rate-limit
  bucket (the bullet above) was proven end to end through the real Caddy →
  nginx chain, but only by a throwaway script deleted once it passed. The
  deployment walk's own criterion 10 does not cover the gap: it exercises only
  the two-client property (two callers get two independent budgets), never the
  forged-header case. The Go suite now covers half of it: since 2026-09-13
  `middleware_realip_test.go` proves the API ignores `X-Real-IP` from an
  untrusted peer and never reads `True-Client-IP` or `X-Forwarded-For`
  (mutation-checked). The other half — nginx rewriting those headers before
  they reach the trusted peer — lives in nginx's config, above the Go process
  entirely. So a regression in nginx's header
  rewriting would be caught by no test and no walk criterion today. Closing
  this needs either a scripted probe kept in the repo (not just run once and
  discarded) or a criterion added to the next verification walk that sends
  forged headers, not just two distinct source addresses.
- **The domain is the most fragile asset here — more fragile than the server.**
  `APP_BASE_URL` is embedded in every magic link and invite; SPF and DKIM bind
  to the domain; the cookie origin is the domain. A dead server is restored in
  an hour from the dump. A domain that lapses and is re-registered by someone
  else is gone permanently, and takes the only account-recovery path with it.
  Register long, auto-renew, and point the registrar's expiry notices at an
  address that is not hosted on that domain.
- **Succession is unanswered.** Over the forty-year horizon in
  `docs/adr/0001`, this holds a family's complete financial history on a VPS
  account and a registrar account in one person's name, behind a household-wide
  uncapped lockout whose only recovery is email. If that person is unavailable,
  nobody else can get in — not to the product, not to the box, not to the
  domain. This is a product question, not ops trivia, and it is the only item
  in this section that cannot be retrofitted after the fact.
- **A backup is not a backup until it has been restored.** Dumps in plain SQL
  rather than custom format (any future Postgres can load them, and a human can
  read them), at least one copy off the hosting provider entirely — a lapsed
  payment card takes the server and its snapshots together — and one restore
  actually performed and timed before it is needed for real.

### Assumptions with a long horizon, recorded rather than fixed

Neither of these is wrong today. Both are written down here because the
forty-year horizon in `docs/adr/0001` is what turns them from "fine" into
"someone will meet this and need to know it was a decision".

- **Argon2 parameters are frozen at the moment each password is set.**
  `ARGON2_TIME=3` and `ARGON2_MEMORY_KIB=65536` are appropriate for 2026 and
  will not be in twenty years. **The port makes a rehash-on-login impossible as
  written**, which is a sharper statement than "nobody implemented one":
  `usecase.PasswordHasher` is `Hash(plain) (string, error)` and
  `Verify(plain, encoded) bool`, so there is no channel to report that a stored
  hash's parameters differ from the configured ones.
  `Argon2Hasher.Verify` does parse `m`, `t` and `p` out of the stored
  string — it has to, to re-derive the key — and then discards them with the
  `bool`. Sign-in (`usecase/auth.go`) calls `Verify` and nothing else. So
  raising the configured cost protects only passwords set after the change, and
  every existing hash keeps its creation-time cost forever. The fix, whenever
  it is wanted, starts at the port rather than the adapter: widen the `Verify`
  result so a caller can learn "correct, but stored below the configured cost",
  then re-hash on that signal during a successful sign-in — the one moment the
  plaintext is in hand.
- **Money assumes two decimal places, everywhere.** `Money.String()` hard-codes
  them, which is why the ISO 4217 allowlist offers only two-minor-unit codes
  (see the tracker's Household settings section). A currency's minor unit can be
  redefined — Indonesian rupiah redenomination has been on the legislative
  agenda repeatedly, and this product is SGD/IDR by design — and the schema has
  no way to express "this amount predates the change". Deliberately not built
  for: the cost of carrying a per-row scale today is real and the event may
  never come.

---

## 6. Conventions worth keeping

These were each learned from a defect that shipped past a green test suite.

- **Fix the class, not the instance.** Fourteen times in this project a defect
  was fixed at one site while its siblings kept the bug — a PATCH corrected in
  two of three endpoints, an error oracle closed at the mailer and left two
  lines away, a non-awaited invalidation fixed in one panel with two untouched,
  a `time.Truncate`-and-location mistake that shipped at two separate call
  sites before a third, correctly-written one got its test, and (most recently)
  Bills' whole-branch review, where an archived-account refusal added by an
  earlier task in the same branch turned a rename into a dead end because the
  form beside it restated the field unconditionally. **`docs/LEARNING.md`
  pattern 1 is the list, one bullet per instance, and the count there is
  authoritative — recount it rather than copying this sentence.** When you fix
  something, grep for its shape.
- **Verify UI behaviour in a real browser.** jsdom's `<dialog>` is a stub, so
  five passing tests hid a modal that threw on every open in production. If a
  behaviour depends on the platform, a simulated DOM cannot tell you it works.
- **A test that cannot fail is not protecting anything.** Mutate it: break the
  code deliberately, confirm the test goes red, restore. This caught a sidebar
  ordering test whose fixture agreed with the wrong answer, and a guard test
  that asserted a transient state.
- **Ask what a caller can measure, not just what it is told.** Two enumeration
  oracles here were built from timing and from which deadline moved, not from
  error codes.
- **Pin tool versions.** Floating `@latest` broke this build twice.
- **Every 2xx except 204 carries a JSON body.** `apiFetch` throws on an ok
  response it cannot parse.

---

## 7. If you are handing this to an agent

The completed plans are the format that worked:
`docs/superpowers/plans/2026-07-26-hearth-skeleton.md`, `…-identity.md`, and
`2026-07-27-hearth-self-serve-signup.md`. All three were executed task-by-task
with a fresh implementer per task, an independent review after each, and fix
rounds until clean. Every task found a real defect in the plan — budget for
that rather than treating it as failure.

The most valuable review instruction was not "check this task" but **"what
sibling of this defect exists elsewhere?"**
