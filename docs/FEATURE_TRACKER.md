# Hearth — feature tracker

Every feature in `design/Household Dashboard.dc.html`, and whether it exists
yet — plus a handful of rows the design does not draw, where a design feature
needed them to exist (see "Where things stand" below).

**Legend**

| | |
|---|---|
| ✅ | Built and verified |
| 🟡 | Partly built — the gap is named |
| ⬜ | Not started |
| 🚫 | Out of scope — three different reasons, and **the row always says which**: marked "· not built" by the design itself; cut outright by the product owner (the audit screen, §9 — the code was deleted); or **deferred past the current release** by the product owner, meaning it is expected back later (the Family calendar, §7). A 🚫 is not a promise that something will never exist — it is a statement that it is not this release's work, and the row says what would bring it back |

**Where things stand:** 165 of 184 features built or partly built — and **five of the 184 are 🚫**, so the honest denominator for this release is 179.

> **Recounted 2026-12-30 (edit a template)**. One row the design does not draw
> is added to Money's Budget table: "Edit a template, and add its new
> categories to the months ahead", 🟡 with the gap in the row. Money goes
> 44/11/8 → 44/12/8. Totals **137/28/14/5 = 184**, Built + Partial **165**,
> denominator **179**. Recounted by script before and after the edit; the first
> run reproduced the previous table (137/27/14/5 = 183) exactly.

> **Recounted 2026-12-25 (Budget as one editable page)**. The Edit budget
> dialog is gone and its work is done on the page. In Money, "Edit budget
> (modal)" becomes "Edit the budget on the page" and goes ✅ → 🟡 (not tried
> on a real phone or with a screen reader), "Saved budgets" becomes
> "Templates" and stays 🟡 (its five old gaps are closed, two smaller ones are
> named), and three rows are added, all 🟡 with the gap in the row: suggested
> caps, sorting uncategorised spending, and creating a category from any
> picker. Money goes 45/7/8 → 44/11/8. Totals **137/27/14/5 = 183**
> (25+7+18+9+44+17+0+0+7+10 = 137 built; 2+1+8+2+11+2+0+0+1+0 = 27 partial;
> 0+1+2+1+8+2+0+0+0+0 = 14 not started; 3+1+1 = 5 out of scope), Built +
> Partial **164**, denominator **178**. Recounted by script before and after
> the edit; the first run reproduced the previous table (138/23/14/5 = 180)
> exactly.
> *Later the same day the last fixes went in (a new household's empty Budget
> page, a template wiping an income just typed, keyboard focus, Safari). One of
> the two gaps in "Templates" is closed; no row changed its mark, so the counts
> stand.*

> **Recounted 2026-12-20 (saved budgets, and the Budget fixes)**. Two rows
> the design does not draw are added to Money's Budget table:
> "Uncategorised row on the category list", ✅, and "Saved budgets — name a
> budget and reuse it for any month", 🟡 with its known gaps named in the
> row (three at this recount; two more named 2026-12-21, still 🟡). Money goes 44/6/8 → 45/7/8. Totals
> **138/23/14/5 = 180** (25+7+18+9+45+17+0+0+7+10 = 138 built;
> 2+1+8+2+7+2+0+0+1+0 = 23 partial; 0+1+2+1+8+2+0+0+0+0 = 14 not started;
> 3+1+1 = 5 out of scope), Built + Partial **161**, denominator **175**.
> Recounted by script before and after the edit; the first run reproduced
> the previous table (137/22/14/5 = 178) exactly.

> **Review fixes 2026-12-15 (a Telegram-only account can add an email)**. The
> final whole-branch review moved the password from the Settings form to the
> verify page, and the sign-out into the transaction that writes the email
> (see the row). A second local walk the same day covered the change: the
> email-only Settings form and the verify page's password field.
> The row stays 🟡 and nothing moves between columns: totals
> **137/22/14/5 = 178**, Built + Partial **159**, denominator **173**.

> **Walked 2026-12-15 (a Telegram-only account can add an email)**. The row
> "Attach an email address to a Telegram-only account" stays 🟡, with a
> narrower gap (named in its row): the bot's delivery to a real chat and two
> Settings panel states are not walked yet. Nothing moves between columns,
> so the counts below are unchanged: totals **137/22/14/5 = 178**,
> Built + Partial **159**, denominator **173**.

> **Recounted 2026-12-15 (a Telegram-only account can add an email)**. One row
> moves in §1: "Attach an email address to a Telegram-only account" ⬜ → 🟡.
> At the time of this recount it was built and reviewed but not yet walked;
> the local walk followed later the same day (the "Walked" note above), and
> the real-bot walk is still to do. Entry &
> authentication goes 25/1/1 → 25/2/0. Totals **137/22/14/5 = 178**,
> Built + Partial **159**, denominator **173**. Recounted by script before
> and after the edit; the first run reproduced the previous table exactly.

> **Recounted 2026-11-30 (Resend cut-over done)**. One row moves in §1:
> "Production mail delivery through Resend" 🟡 → ✅, because the cut-over
> happened and a real email arrived. Entry & authentication goes 24/2/1 →
> 25/1/1. Totals **137/21/15/5 = 178**, Built + Partial **158** (unchanged:
> a partial became built), denominator **173**. Recounted by script.

> **Recounted 2026-11-30 (real email and password recovery)**. Three rows
> change in §1. "Forgot?" password recovery moves 🟡 → ✅. Two rows the design
> does not draw are added: "Set a new password after a sign-in link", ✅, and
> "Production mail delivery through Resend" (🟡 then; ✅ after the
> cut-over, see the recount above). Entry & authentication goes 22/2/1 → 24/2/1: built +2 (one moved
> up from partial, one new), partial −1 +1. Totals **136/22/15/5 = 178**,
> Built + Partial **158**, denominator **173**. Recounted by script before and
> after the edit; the section-1 count reproduced the previous table first.

> **Recounted 2026-10-25 (Cashflow review fixes)**. One row the design does
> not draw is added to Money, ✅: "Cashflow — how money out adds up from the
> ledger". Money goes 43/6/8 → 44/6/8. Totals **134/22/15/5 = 176**,
> Built + Partial **156**, denominator **171**. Recounted by script before
> and after the edit; the first run reproduced the previous table exactly.

> **Recounted 2026-10-25 (Cashflow design review)**. "Cashflow — monthly
> view" moves 🟡 → ✅: the month table now fits at phone width. Money goes
> 42/7/8 → 43/6/8. Totals **133/22/15/5 = 175**, Built + Partial **155**,
> denominator **170**. Recounted by script before and after the edit; the
> first run reproduced the previous table exactly.

> **Recounted 2026-10-25 (Cashflow)**. Six rows the design does not draw are
> added to Money: five ✅ and "Cashflow — monthly view" 🟡 (the month table
> scrolls sideways at phone width). Money goes 37/6/8 → 42/7/8. Totals
> **132/23/15/5 = 175**, Built + Partial **155**, denominator **170**.
> Recounted by script before and after the edit; the first run reproduced the
> previous table exactly.

> **Recounted 2026-10-18 (cutting a person's access off)**. Three rows the
> design does not draw are added to §1, ✅: "Change password", "Sign out
> everywhere", and "One cut-off for member removal and the operator's
> password reset". Entry & authentication goes 19 → 22 built. Totals
> **127/22/15/5 = 169**, Built + Partial **149**, denominator **164**.

> **Recounted 2026-10-17 (Recurring bills total)**. Two rows the design does
> not draw are added to Money's Bills table: "Recurring bills total, by
> category", ✅, and its follow-up "Paid on bills, last 6 months", ⬜. The
> "Subscriptions summary" row stays ✅ and says where it now lives. Money
> goes 37 → 38 built and 7 → 8 not started. Recounted by script before and
> after the edit; the first run reproduced the previous table exactly.
> Totals **124/21/15/5 = 165**, Built + Partial **145**, denominator **160**.
> Later the same day the pre-landing review found two gaps, so the new row
> moves ✅ → 🟡 with both named: Money 38 → 37 built, 5 → 6 partial. Totals
> **123/22/15/5 = 165**, Built + Partial **145**, denominator **160**.
> Merged with the request-limits recount below, which added one ✅ row to
> §3: totals **124/22/15/5 = 166**, Built + Partial **146**, denominator
> **161**. Recounted by script after the merge.

> **Recounted 2026-10-17 (per-household request limits)**. One row the design
> does not draw is added to §3, ✅: "Per-household request limits and time
> limits". Household settings goes 17 → 18 built. Totals
> **124/21/14/5 = 164**, Built + Partial **145**, denominator **159**.

> **Recounted 2026-10-16 (per-household limits)**. One row the design does
> not draw is added to §3, ✅: "Per-household limits on stored data".
> Household settings goes 16 → 17 built. §3's "Retention pruning" row, already
> ✅, now says spent API tokens and sessions are pruned too. Totals
> **123/21/14/5 = 163**, Built + Partial **144**, denominator **158**.

> **Recounted 2026-10-14 (the API prunes itself)**. No row is added and no
> row changes state, so every count is unchanged. §1's "Retention pruning"
> row, already ✅, now says the prune is scheduled inside the API and covers
> magic links and lapsed invites too. Recounted by script before and after
> the edit; both runs reproduced the table below exactly.

> **Recounted 2026-10-14 (a ceiling on password checks)**. One row the design
> does not draw is added to §1, ✅: "Password checks have a ceiling, and the
> attempt limit holds under a burst". The row above it ("Sign-in and
> magic-link request limited per client address") gains a note, because its
> "the rest waiting" is no longer the whole story. Entry & authentication
> goes 18 → 19 built. Recounted by script before and after the edit (the
> first symbol in each row's State cell, cells split on unescaped pipes only,
> header-less rows after a blank line included). Totals
> **122/21/14/5 = 162**, Built + Partial **143**, denominator **157**.

> **Recounted 2026-10-01 (QA fixes, ISSUE-007 to ISSUE-012)**. No row is
> added and no row changes state, so every count is unchanged. Four rows gain
> a note saying what now holds: §3's "Spaces list with audiences" (the label
> counts the kids who hold the capability), "Currency and region — primary
> currency" (an owner is told about the investment lock before Save) and
> "Currency and region — choose the second currency" (still 🟡: no switch is
> offered when the second currency is the primary one), and §5's "The primary
> currency is locked while the household holds investments". ISSUE-009, 010
> and 011 were wording inside rows that are already ✅ and change no note.
> Recounted by script before and after the edit (the first symbol in each
> row's State cell, cells split on unescaped pipes only, header-less rows
> after a blank line included); both runs reproduced the table below exactly.
> Totals **121/21/14/5 = 161**, Built + Partial **142**, denominator **156**.

> **Recounted 2026-10-01 (a holding's worth inside the amount ceiling)**. No
> row is added and no row changes state, so every count is unchanged. §5's
> "A ceiling on every amount a person enters" stays 🟡: the first of its
> three named gaps (quantity × unit price overflowing) is closed, and the
> other two remain and are restated in the row. The "Known gap" paragraph
> under Portfolio is corrected: it said a route deleting a price existed, and
> none does. Recounted by script before and after the edit (the first symbol
> in each row's State cell, cells split on unescaped pipes only, header-less
> rows after a blank line included); both runs reproduced the table below
> exactly. Totals **121/21/14/5 = 161**, Built + Partial **142**, denominator
> **156**.

> **Recounted 2026-10-01 (the three owner-decided calendar rules)**. The
> three ⬜ rows added by the recount below are built and move ⬜ → ✅: "Next
> retro card shows last month's still-open draft on the 1st" (§4), "Refuse a
> future-dated transaction, bill payment or goal contribution" (§5) and
> "Never offer a retro for a month before the household was created" (§6).
> No row is added. Overview goes 8/2/2/0 → **9/2/1/0**, Money 36/5/8/0 →
> **37/5/7/0**, Marriage 16/2/3/0 → **17/2/2/0**. Recounted by script (the
> first symbol in each row's State cell, cells split on unescaped pipes
> only, header-less rows after a blank line included); the script reproduced
> the table below exactly (118/21/17/5 = 161) before the three rows were
> changed. Totals **121/21/14/5 = 161**, Built + Partial **142**,
> denominator **156**.

> **Recounted 2026-10-01 (one calendar per household, QA ISSUE-002 to 006)**.
> Six rows the design does not draw are added. Three are ✅: "Sign-up captures
> the browser's time zone" (§1), and "Currency and region — time zone" and
> "One calendar per household" (§3). Three are ⬜, each an owner decision
> already made and not yet built: "Next retro card shows last month's
> still-open draft on the 1st" (§4), "Refuse a future-dated transaction, bill
> payment or goal contribution" (§5) and "Never offer a retro for a month
> before the household was created" (§6). Entry & authentication goes
> 17/2/1/0 → **18/2/1/0**, Household settings 14/8/2/0 → **16/8/2/0**,
> Overview 8/2/1/0 → **8/2/2/0**, Money 36/5/7/0 → **36/5/8/0**, Marriage
> 16/2/2/0 → **16/2/3/0**. Recounted by script (State column, split on
> unescaped pipes only); the script reproduced the previous table exactly
> (115/21/14/5 = 155) before the rows were added. Totals **118/21/17/5 =
> 161**, Built + Partial **139**, denominator **156**.

> **Recounted 2026-10-01 (QA fix, ISSUE-001)**. One row the design does not
> draw is added to §5's Finances table, 🟡: "A ceiling on every amount a
> person enters". Money goes 36/4/7/0 → **36/5/7/0**. Recounted by script
> (State column, split on unescaped pipes only); the script reproduced the
> previous table exactly (115/20/14/5 = 154) before the row was added, and
> every other section is unchanged after. Totals **115/21/14/5 = 155**, Built
> + Partial **136**, denominator **150**.

> **Recounted 2026-09-25 (security hardening)**, after the first "today" fixes
> from `docs/reviews/2026-09-25-security-review.md`. Three rows the design does
> not draw are added to §1, all ✅: per-IP limits on sign-in and the
> magic-link request, the login-CSRF refusal, and the browser security
> headers. Entry & authentication goes 14/2/1/0 → **17/2/1/0**, recounted by
> symbol over §1's twenty rows. Every other section recounted the same way and
> unchanged (§9 reads 7/1/0/1 by eye; a first scripted count said 6 and was
> wrong, not the table). Totals 112/20/14/5 → **115/20/14/5 = 154**, Built +
> Partial **135**, denominator **149**.

> **Recounted 2026-09-23 (browser walk)**, when Task 9 of the same
> milestone walked the household access list in a real browser, 14 of 14
> (`docs/superpowers/plans/2026-09-23-hearth-household-access-list-m3-verification.md`).
> Two section-10 rows move 🟡 → ✅: "Manage API tokens in Settings" and
> "Household access list — every member's tokens and chats (no mockup)".
> Section 10 goes 8/2/0/0 → **10/0/0/0**; totals 110/22/14/5 →
> **112/20/14/5 = 151** (Built +2, Partial −2). Built + Partial stays
> **132** (110+22 = 112+20), denominator stays **146** (151 − 5). **The
> summary table below had been left at the 2026-09-20 values** (Automation
> 8/0/1/0, total 110/20/15/5 = 150) when the recount under this one was
> written; it now matches a fresh count of the State column, split on
> unescaped pipes only.
>
> **Recounted 2026-09-23**, when Task 8 of the partner-invite lobby's
> milestone 3 (the household access list) landed its docs. Section 10 gains
> one new row for a capability the design never drew at all, "Household
> access list — every member's tokens and chats (no mockup)" — `GET
> /api/v1/household/access`, `docs/superpowers/specs/2026-09-23-hearth-household-access-list-design.md`
> — and "Manage API tokens in Settings" moves ⬜ → 🟡 now that the Access
> panel actually ships the token list, Revoke and the New token dialog. Both
> new/changed rows carry the same caveat: **built, not yet walked** — Task 9
> of the same milestone does that walk and is expected to flip them to ✅.
> Counted with the 2026-09-20 method (State column, split on unescaped pipes
> only). New section 10 total 8/2/0/0 (from 8/0/1/0: one row converted
> ⬜ → 🟡, one row added as 🟡). Every other section unchanged. New totals:
> 14/2/1/0, 7/1/1/0, 14/8/2/0, 8/2/1/0, 36/4/7/0, 16/2/2/0, 0/0/0/3, 0/0/0/1,
> 7/1/0/1, **8/2/0/0** — **110/22/14/5 = 151**, Built + Partial **132**,
> denominator **146**.
>
> **Recounted 2026-09-20**, when the partner-invite lobby's milestone 2 landed
> (`docs/adr/0011-joining-a-household-by-knock.md`). "Telegram invites — a
> shareable `t.me/…?start=inv_<token>` link" (section 1) moves ⬜ → ✅, its
> justification text replaced rather than re-flagged: the link, the knock and
> Let in are real now, not deferred. Three rows the design does not draw join
> the map under this file's own rule for work the design does not describe:
> "The bot answers only private chats" (section 1, closing security-review
> finding 2 — `docs/reviews/2026-09-19-security-review.md`), "Email invites
> behind a flag, off by default" and "The invite lobby: link in hand, a
> knock, Let in or Not them" (both section 3). "Invite a family member
> (modal)" (section 3) stays ✅ with its note rewritten: the modal now picks a
> channel rather than taking a bare optional email. Counted with the
> 2026-09-19 method (State column, split on unescaped pipes only, a row
> detached from its table by a blank line still reads that table's State
> column) — the script reproduced the previous totals exactly, 106/20/16/5 =
> 147, before these edits. New section 1 total 14/2/1/0 (from 12/2/2/0: two
> rows turned ✅, one of them a flip from ⬜, one newly added), new section 3
> total 14/8/2/0 (from 12/8/2/0: two rows added, both ✅). Every other section
> unchanged. New totals: 14/2/1/0, 7/1/1/0, **14/8/2/0**, 8/2/1/0, 36/4/7/0,
> 16/2/2/0, 0/0/0/3, 0/0/0/1, 7/1/0/1, 8/0/1/0 — **110/20/15/5 = 150**, Built
> + Partial **130**, denominator **145**. Three of the four new/changed ✅ rows
> (Telegram invites, the invite lobby, and email invites' UI half) say plainly
> that milestone 2's own browser walk (Task 15) has not run yet, the same
> exception to the legend this file already carries for the outbound message
> inspector's first day. The fourth, "the bot answers only private chats,"
> does not carry that caveat: its coverage is test-level
> (`chat_type_test.go`), because exercising the refusal in a browser walk
> would need a second bot added to a Telegram group, outside the scope of the
> usual owner-signed-in walk.
>
> **Recounted 2026-09-19**, when the partner-invite lobby's milestone 1 added
> one ✅ row to section 3, "Pending invites in Settings: list and withdraw".
> Overview's setup checklist gained its fourth step but stays one row, so
> section 4 does not move. Counted with the 2026-09-12 method (State column,
> split on unescaped pipes only), with one more rule that method needed: a
> row separated from its table by a blank line (section 1's "Link an existing
> account to a Telegram chat", section 5's "Period report") still uses its
> table's State column. Read as a header instead, each detached row was lost
> along with every row after it in its block — seven rows in all — and the
> count came out 99/19/16/5. With the rule, the script reproduced the old totals
> (105/20/16/5 = 146) exactly before the new row was added. New totals:
> 12/2/2/0, 7/1/1/0, **12/8/2/0**, 8/2/1/0, 36/4/7/0, 16/2/2/0, 0/0/0/3,
> 0/0/0/1, 7/1/0/1, 8/0/1/0 — **106/20/16/5 = 147**, Built + Partial
> **126**, denominator **142**. "Telegram invites" stays ⬜: that is
> milestone 2.
>
> **Recounted 2026-09-12**, when milestone 2 of the portfolio added six rows
> (the period report, dividends and fees, per-component blanking, the bar
> chart, both-currency figures, and the primary-currency lock). ✅ 99 → 105,
> total 140 → 146. Counted by walking every table row's state column with a
> split on UNESCAPED pipes only -- `/nudges on\|off` carries an escaped one,
> and a naive split shifts every column after it, which is how a previous
> count came out wrong. The method was checked against the old totals before
> the new rows were added, and reproduced 99/20/16/5 exactly.
>
> **Recounted 2026-09-02**, when the four unbuilt platform-administration
> features were given rows (section 9). The count of *built* work does not
> move — 77 ✅ and 17 🟡, unchanged — but the denominator does, because four
> features that existed only as prose are now on the map: 116 → 120, ⬜ 20 →
> 24. A number going up because the map got honest is the healthy direction.
>
> **The summary table itself was not changed with that recount** — it still
> read Platform administration 4/1/0/0 and Total ⬜ 20, summing to 116 under a
> headline that said 120. Corrected 2026-09-02 (same day) while answering
> "what's next": the row now reads 4/1/4/0 and the total ⬜ 24, from a fresh
> count of the symbols in §9, not a delta.
>
> **The audit screen, 2026-09-02, same day — built, walked, then descoped.**
> Section 9's `/admin/audit` row moves ⬜ → 🚫. The screen was built end to
> end on branch `admin-audit-screen`, every suite green, and walked in
> Chrome by the product owner and the agent together; the owner then
> decided the feature is not needed and asked for it to be removed rather
> than merged. The code is gone; the log stays readable through `psql`.
> 🚫 rather than a deleted row, because a feature that was specified,
> prioritised and then cut is a decision the map should still show — and
> the first 🚫 that is the owner's call rather than the design's, hence the
> legend's wording above. Recounting §9 gives 4/1/3/1; totals
> **77/17/23/3 = 120**, Built + Partial **94**, the same headline as before
> the day started.
>
> **Households and metrics, 2026-09-02, later the same day — built and
> walked.** Section 9's "Households and metrics" row moved ⬜ → ✅: an
> operator's household list with four counters and an explicit search over
> households *and* members, and a read-only drill-in behind it (members,
> channel, pending invites, the household's sign-in lockout). It has its own
> spec, `docs/superpowers/specs/2026-09-02-hearth-admin-households-design.md`,
> which expands the admin-surface spec's §6 and wins where the two differ. The
> one schema change is `sessions.last_seen_at`, stamped by `requireSession` at
> most once an hour, so "active in the last 7 days" means *used* rather than
> *signed in*. **The row's browser walk ran the same day, Task 11 of the same
> plan** (`docs/superpowers/plans/2026-09-02-hearth-admin-households-verification.md`):
> 15 of 15 criteria pass, with two caveats — criterion 7's caveat was a real
> defect (the "Nothing matches" message's own Clear button restored the list
> but left the search box showing the stale query), fixed in the same commit
> that recorded the walk; criterion 12 was confirmed against the drill-in's
> own lockout callout through the API, with the browser's admin session kept
> alive throughout, rather than against the sign-in screen's own local error
> state. This row now carries the "walked in a browser" bar every other ✅ in
> this file carries.
>
> **The recount was a count, not an addition.** Section 9's nine rows were
> counted by the first status symbol in each row's own cell —
> `awk '/^## 9/,/^## Suggested/'` over this file, one `grep -c` per symbol —
> giving **5 ✅ / 1 🟡 / 2 ⬜ / 1 🚫**, which is what the summary table's
> Platform administration row now reads. The Total row was then re-summed from
> the nine section rows as they stand rather than adjusted by delta:
> **78/17/22/3 = 120**, Built + Partial **95**. Only section 9 changed, so no
> other section was recounted. Reworded in the same section, without moving a
> symbol: the flags screen's first named gap used to rest on "there is no
> household list anywhere in the product". There is one now — what is missing
> is the control, not the list.
>
> **The outbound message inspector, 2026-09-04 — code-complete, browser walk
> not yet run.** Section 9's "Outbound message inspector" row moves ⬜ → ✅,
> the third of the four platform-administration features named on
> 2026-09-02 (after the audit screen, cut, and households and metrics,
> built). It reads Mailpit's HTTP API through a new `MailOutbox` port
> (package `usecase`) and its one implementation,
> `MailpitOutbox` (`api/internal/adapter/mail/mailpit_outbox.go`), which
> speaks to exactly two upstream paths — a test fails on any third — because
> Mailpit's own `link-check` endpoint visits every link it finds and would
> spend the very tokens this screen exists to hand out
> (`docs/LEARNING.md`). Link extraction is `domain.ExtractLinks`, stdlib
> only. Spec:
> `docs/superpowers/specs/2026-09-04-hearth-outbound-inspector-design.md`.
> **This ✅ is the exception to the legend's own definition, said plainly
> rather than left implicit:** every other ✅ row in this file carries a
> browser walk, and this row does not yet — that walk is Task 9 of
> `docs/superpowers/plans/2026-09-04-hearth-outbound-inspector.md` and has
> not run. Its own cell says so, and will name
> `docs/superpowers/plans/2026-09-04-hearth-outbound-inspector-verification.md`
> once that walk is recorded there. Recounting §9 by the same rule as
> before — `awk '/^## 9/,/^## Suggested/' docs/FEATURE_TRACKER.md | grep -c
> '| X |'` for each symbol — gives **6 ✅ / 1 🟡 / 1 ⬜ / 1 🚫**. The Total
> row is re-summed from the nine section rows, not adjusted by delta:
> **79/17/21/3 = 120**, Built + Partial **96**.
>
> **The outbound message inspector's browser walk ran 2026-09-04, later the
> same day — Task 9 of the same plan
> (`docs/superpowers/plans/2026-09-04-hearth-outbound-inspector-verification.md`):
> 15 of 15 criteria pass.** One real defect was found and fixed during the
> walk itself, not shipped: adding the `Mail` link to the shared operator
> header (`AdminShell.tsx`) pushed it 14px past a 305px viewport on every
> `/admin/*` route (the two links that header carried before this task fit
> at that width; a third did not) — fixed with `flex-wrap` on the nav and
> re-verified across four widths, on this feature's own two screens and the
> two sibling admin screens the same header serves. One caveat, on
> criterion 8: the exact hyphen/underscore trailing-token case
> `outbox_links.go`'s own comment names as the real risk could not be
> forced against a live link within the walk's own hour (the test
> account's magic-link rate limit was already spent), and was confirmed
> instead at the unit-test level, where it already has a dedicated case.
> The row's own symbol does not change — it was already ✅ — so this is not
> a recount, the same way "Households and metrics" carried no recount when
> its own walk landed the same way.
>
> **The read-only database browse, 2026-09-04 — code-complete and reviewed;
> browser walk not run, and switched off in production on purpose.**
> Section 9's last ⬜ moves ⬜ → **🟡**, and the section now has none. It is
> the fourth and last of the four platform-administration features named on
> 2026-09-02, so **the operator surface is complete** and "Suggested order"
> below moves on to the household product. What shipped: a second connection
> pool as a `SELECT`-only Postgres role, a `DatabaseBrowser` port with two
> implementations, two granted routes and one screen at `/admin/database`.
> Spec:
> `docs/superpowers/specs/2026-09-04-hearth-database-browse-design.md`.
>
> **Why 🟡 and not ✅, when the outbound message inspector above took ✅ under
> the same missing walk.** That row stated its exception plainly and
> earned it; this one has a *second* gap that row did not, and the two
> together are more than a caveat. Production ships with
> `DATABASE_READONLY_URL` unset, by the product owner's decision on
> 2026-09-04 — so this feature is built everywhere and running nowhere real
> until an operator runs `deploy/PROVISION.md` section 10. Combined with a
> walk that has not happened, on the one surface in this product that can
> read every household's finances, the conservative symbol is the honest
> one. The row names both gaps and says what closes each. It becomes ✅ when
> the walk passes and its record is cited there; whether production is
> switched on is the owner's call and does not gate the symbol.
>
> **The recount is a count, not an addition**, by this file's own rule — the
> first status symbol in each row's own State cell, over every section, not a
> delta applied to the previous table. Section 9 gives **6 ✅ / 2 🟡 / 0 ⬜ /
> 1 🚫** across its nine rows. Only section 9 changed, and the Total row is
> re-summed from all nine section rows as they now stand:
> **79/18/20/3 = 120**, Built + Partial **97**. The ✅ column does not move,
> because no row became verified today; a ⬜ became a named 🟡, which is the
> whole difference.
>
> **The read-only database browse's browser walk ran 2026-09-04, later the
> same day — Task 11 of the same plan
> (`docs/superpowers/plans/2026-09-04-hearth-database-browse-verification.md`):
> 15 of 15 criteria pass.** Section 9's "Read-only database browse" row moves
> 🟡 → ✅. That row carried a 🟡 for exactly one reason the walk could close —
> the walk had not run — and the second gap it named, production shipping with
> `DATABASE_READONLY_URL` unset, was always the owner's call and explicitly
> did not gate the symbol. Both 503 states were driven, the write refusal was
> run against the live `hearth_readonly` role (both guards proven
> independently — `default_transaction_read_only` refuses first, and `SET
> TRANSACTION READ WRITE` gets past that only to meet `permission denied for
> table households`), the audit delta was exactly one row naming the table and
> the offset, and all four viewport widths were measured on both screens —
> none of which had ever rendered in a browser, because task 9 could not: no
> vite service was running. **One defect found and fixed in the walk, and it
> was prose rather than behaviour** — two comments explained `«null»` with
> `users.password_hash`, a column that is NULL for exactly the members they
> describe and renders `«redacted»` for every one of them. No new test: the
> corrected claim was already asserted by `browse_repo_test.go:142`, so that
> assertion was mutation-checked instead and went red. **Five things were met
> by an interpreted rather than literal path — two substitutions the brief's
> own text forced, two methods and one setup step — and the record names each
> one where it occurs so the count is honest rather than flattering.**
>
> **The recount is a count, not an addition.** Section 9's nine rows,
> counted by the first status symbol in each row's own State cell, now give
> **7 ✅ / 1 🟡 / 0 ⬜ / 1 🚫**. Only section 9 changed, and the Total row is
> re-summed from all nine section rows as they now stand, not adjusted by
> delta: **80/17/20/3 = 120**, Built + Partial **97** — the headline does not
> move, because a 🟡 becoming a ✅ travels *within* "built or partly built".
> That is the whole difference, and it is the difference this file exists to
> record: the operator surface is now not merely complete but verified.
>
> **A row added 2026-09-05, before any code — Agreements' locked state.** The
> product owner settled the question Agreements' spec was blocked on (§6's
> prose carries it in full): a household with fewer than two owners does not
> see Agreements at all. What that household sees *instead* is a screen
> somebody has to design and build, and no row covered it, so section 6 gains
> **"Agreements locked until a second owner"** as ⬜. The design does not draw
> it — the design draws Agreements for a two-owner household only — which is
> the same reason Bills' "Undo a payment" and Goals' "Archive and restore"
> have rows: a thing that has to exist is on the map whether or not it was
> drawn. **Recounted rather than incremented**, by the first status symbol in
> each row's own State cell across all nine sections: 12/1/2/0, 7/1/1/0,
> 11/8/2/0, 8/2/1/0, 25/3/7/0, **10/0/7/0**, 0/1/1/1, 0/0/0/1, 7/1/0/1 —
> **80/17/21/3 = 121**, Built + Partial **97**. Only section 6 moved. The
> denominator goes up and the numerator does not, so "97 of 120" becomes "97
> of 121": the map got one square more honest, which is the direction it
> should move in.

> **Agreements, 2026-09-05 — code-complete and reviewed across eighteen
> tasks (`915edba`).** Section 6's five ⬜ rows named in the design
> (Agreements by section, its empty state, Propose, New section, Version
> history) and the locked-state row added 2026-09-05 all moved ⬜ → 🟡, and
> two rows the design never drew joined them as 🟡 — parking a proposal for
> the next retro, and restoring a removed one from version history — the
> same treatment Goals' contributions and Accounts' archive/restore rows
> already have. A ninth row, "'Popular starting points' — tapping a card,"
> was added as ⬜: the design draws the four cards but gives them no
> `onClick`, and every agreement has to arrive through propose → sign, so
> this is drawn-but-not-built like the ⌘K chip and the "45 min" retro
> duration, not a gap.
>
> **Corrected here, not appended to — the tracker's own rule for a symbol
> that moves without a further code change (see "Households and metrics"
> above): the feature's own fifteen-criterion browser walk, Task 18 of the
> same plan, has now run and passed, 15 of 15, on 2026-09-06** — recorded in
> `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`.
> **One product defect was found and fixed**, off the fifteen criteria's
> own literal path: a deeper investigation, run after the walk's first pass
> had already (wrongly) written the concern up as "investigated, not
> reproduced," found that `ProposeAgreementModal.tsx` computed
> `previousBody` — the wording an edit or a remove compares against, to
> know whether its target has moved — by reading the `sections` prop live
> at send time rather than snapshotting it when the target was chosen. An
> edit or a remove always retires its target's row and inserts a new one
> (decision 9), so the first background refetch reaching an open modal
> after any such change made that live read resolve to `""` — a shape the
> domain's own CHECK refuses outright, surfacing as a dead-end generic
> error rather than the conflict banner this exact situation should show.
> Fixed by snapshotting `previousBody` into its own state, the same
> pattern `body` and `targetId` already used; a mutation-checked regression
> test covers it (`docs/LEARNING.md` pattern 18 has the full account and
> the sibling sweep). A second, separate finding — a native `<dialog>`'s
> Tab order visits `document.body` for one keypress at its tail before
> self-correcting — was found and confirmed, via an isolated
> zero-Hearth-code repro, to be Chromium's own behaviour, not this
> feature's, and stays unfixed for that reason, recorded in the walk's own
> "Findings, not defects" rather than folded into any row. Criterion 10
> (two edit proposals racing the same target) was walked by two paths
> rather than one, since the brief's own wording could not tell in advance
> which the running code would take: an interpreted propose-time refusal
> (the code's actual conflict check, confirmed by reading
> `agreement_write_repo.go`) and a literal sign-time one (two proposals
> genuinely coexisting against one target, then one signed out from under
> the other) — both real, both pass, named separately in the walk record.
> All eight rows above now read ✅. **Recounted rather than
> incremented**, by the first status symbol in each row's own State cell
> across all nine sections: 12/1/2/0, 7/1/1/0, 11/8/2/0, 8/2/1/0, 25/3/7/0,
> **18/0/2/0**, 0/1/1/1, 0/0/0/1, 7/1/0/1 — **88/17/16/3 = 124**, Built +
> Partial **105**, unchanged from the moment before this walk ran, since
> moving eight rows from 🟡 to ✅ moves neither the denominator nor Built +
> Partial, only which of the two columns each sits in. "105 of 124" reads
> the same as it did before this correction — the number that changes here
> is the built-and-*verified* count, 80 → 88, not the headline above.

> **Corrected again, same day, from a review of the walk above.** The
> sibling sweep for the `previousBody` defect had grepped a syntactic shape
> (a `.find(...)` lookup inside a submit handler, in files named
> `*Modal*.tsx`) rather than the semantic one the bug actually is: a
> concurrency token read live at send time from a store that can move,
> under a draft snapshotted earlier. That token lives in the data hooks in
> two other shipped features, not in any modal file the sweep looked at —
> `useRetro.ts`'s and `useVision.ts`'s `saveMutation`s both read
> `query.data`'s version live, and `RetroModal.tsx`'s in-modal `addAction`
> is a real product path that moves that version while its own draft stays
> untouched, reachable without any conflict ever firing to latch against.
> **`Start retro (modal)` and `Edit vision (modal)` move ✅ → 🟡** in section
> 6 for this reason, each row naming the gap and dated 2026-09-06; neither
> is fixed here, since both are pre-existing code in already-shipped
> features and the right fix needs its own product decision, not a
> follow-on to the Agreements branch. Full account in `docs/LEARNING.md`
> pattern 18's correction and pattern 1's newest bullet. **Recounted, not
> adjusted by hand**, the same way as above: 12/1/2/0, 7/1/1/0, 11/8/2/0,
> 8/2/1/0, 25/3/7/0, **16/2/2/0**, 0/1/1/1, 0/0/0/1, 7/1/0/1 — **86/19/16/3
> = 124**, Built + Partial **105**, unchanged again: two rows moved from
> the built column to the partial column, and Built + Partial counts both,
> so only the split between ✅ and 🟡 changes, not the total nor the
> denominator.

> **In production since 2026-08-15**, at <https://oink.my.id> since 2026-11-29
> (`oink.mywire.org` before that; it now redirects). **No count
> below changes** — deployment is not a design feature, and this file's totals
> are a measure of the product against `design/Household Dashboard.dc.html`, not
> of the install. `docs/SYSTEM_DESIGN.md` §8 and `docs/HANDOVER.md` §1 carry the
> deployment's own state.
>
> **One caveat does change how some ✅ rows behave in production, without
> changing whether they are built.** Under
> [ADR 3](adr/0003-mail-stays-on-the-box.md) no mail leaves the box, so every
> feature whose flow runs through an email — sign-up, **inviting a member**,
> magic-link recovery, notification preferences — works exactly as built but
> reaches its recipient only if the owner opens Mailpit over an SSH tunnel and
> passes the link along by hand. Inviting a third person is therefore not
> self-service on the live install today. The rows stay ✅ because the code is
> built and verified; the constraint is the host's DNS, and the ADR's exit
> condition is the day someone who is not Andreas or Christine needs to receive
> an email.
>
> **Amended 2026-09-01, when Telegram sign-in was built.** Two of the four
> flows named above now have a second delivery channel that needs no DNS, no
> domain and no relay: **sign-up and magic-link recovery** can reach a stranger
> over a Telegram bot, once one is configured. **Inviting a member still
> cannot** — invites deliberately stay on email in this slice (see the ⬜ row
> in section 1), so "inviting a third person is not self-service" remains true
> word for word, and notification preferences still send nothing at all.
> The caveat above is narrowed, not lifted, and it is narrowed only where a bot
> is configured — the live install has none today. See
> [ADR 4](adr/0004-telegram-as-a-second-delivery-channel.md) and ADR 3's own
> amended exit condition.
>
> **Narrowed again, 2026-09-04, when the outbound message inspector shipped
> — this time on the operator's side, not the recipient's.** The SSH tunnel
> above was never how a message reached its recipient; mail still never
> leaves the box, so "inviting a third person is not self-service" remains
> true word for word. It was how the *operator* retrieved a link on the
> recipient's behalf. `/admin/mail` now does that same job over Mailpit's
> own HTTP API, audited, so the operator no longer has to open a tunnel for
> the common case — only when the API itself is what is broken (see
> `deploy/README.md`). See section 9's "Outbound message inspector" row.
>
> **Superseded 2026-11-30 for production.** Mail goes to Resend since the
> cut-over, so the caveat above (and the SSH tunnel and `/admin/mail` as ways
> to relay a link) describe the old setup. See the "Production mail delivery
> through Resend" row in section 1 and ADR 3's last amendment.

**The notifications correction, 2026-08-16 — four rows were ✅ for something no
household can actually receive.** All four `Notifications — …` rows in Household
settings move ✅ → 🟡, each with its gap named. The preferences are real end to
end — column, repository, `GET`/`PATCH`, the Settings panel, tests — but
`usecase.Mailer` has exactly three methods (magic link, invite, sign-up), no
caller anywhere reads `notification_preferences` in order to send anything, and
nothing in this codebase runs on a clock: the only cron that exists is the box's
nightly backup. The design's own copy promises delivery rather than a switch —
"Bill due reminders (3 days before)". This is the same shape as the Goals
archive row (see `docs/LEARNING.md` pattern 15): every layer built, and the thing
the row is named after still impossible for a household to experience. Found
while answering "what's next" for Marriage, whose own retro reminder is one of
the four. **Nothing was built or unbuilt here — only the record corrected.**
Recounting Household settings by this file's own rule (the first symbol in each
row's own cell) gives 11/8/2 where it read 15/4/2, taking the totals from
60/13/28/2 = 103 to 56/17/28/2 = 103 — no row added or removed, four moved from
Built to Partial. "73 of 103 built or partly built" is unchanged, which is the
point: a 🟡 and a ✅ count the same there, and that is exactly how four rows
stayed wrong without moving any headline number.

**The Bills update, recorded before the ones below it — Money's fifth and
last feature.** Every number below is a fresh count of the ✅/🟡/⬜/🚫 symbols
in the tables — the first symbol in each row's own cell, whichever comes
first whether the cell is bare or carries prose after it — never the
previous totals adjusted in place; this file records that adjusting by delta
instead of recounting has produced wrong numbers before (see the Budget
update below). Four rows move ⬜ → ✅ in the Bills table: the due-soon/paid
timeline, autopay status, the subscriptions summary and Add bill (modal).
Two new rows the design's own mockup never draws — **Undo a payment** and
**Archive and restore a bill** — are added at ✅, the same shape Accounts'
and Goals' own no-mockup rows already take. One more new row lands in
Budget: **Unattributed row on Spending by person**, also ✅, the gap Bills'
Task 8 closed before Bills itself existed to reach it. One row moves in
Overview: **Next bill card** reaches ✅, reading `useBills` the same way
`/money/bills` itself does; the **"+ Add" quick-create menu**'s own cell is
rewritten in place (still 🟡) to say four of six entries are now live
(Transaction, Account, Savings goal, Bill) rather than three. The
**Navigation shell**'s "Placeholder pages for unbuilt areas" row keeps its
✅ but its prose is corrected: it had named `/money/$` as one of two routes
still using the placeholder component, but Bills' own route replaced that
splat outright (commit `946630e`) rather than joining beside it, and `/`
had already stopped using the placeholder back when the interim Overview
shipped — so the row now says, correctly, that none are left rather than
naming two that were already down to zero. Recounting by this file's own
rule takes the totals from 52/12/33/2 = 99 to 60/12/28/2 = 102 — three rows
added (two Bills, one Budget), five moved from Not started to Built (four
in Bills, one in Overview).

**The Goals update, recorded before the ones below it.** Slice 2's fourth
feature shipped: savings targets whose progress is a contributions ledger,
not an account balance; the New/Edit goal modal; the contributions panel;
the Monthly contributions card; and the Budget page's own manual rollover
into a goal. As with every update recorded here, every number is a fresh
count of the ✅/🟡/⬜/🚫 symbols in the tables below — the first symbol in
each row's own cell — never the previous totals adjusted in place. Four
rows move and two are added in Money: "Savings goals with progress and
funding source" moves ⬜ → 🟡, its one named gap being the design's
funding-source account (dropped deliberately, spec decision 6); "Monthly
contributions summary" and "New goal (modal)" both move ⬜ → ✅; two new
rows the design's own mockup never draws — "Goal contributions — add,
delete, list by source" and "Archive and restore a goal" — are added at ✅;
and Budget's "Roll unspent into savings" moves ⬜ → 🟡, since the manual
move now ships even though the design's automatic month-end toggle does
not. One more row moves in Overview: "Goals on track card" reaches ✅,
reading the real `X of Y on track` figure. Recounting by this file's own
rule takes the totals from 47/10/38/2 = 97 to 52/12/33/2 = 99 — two rows
added (both Money), five moved from Not started to Partial or Built.

**The interim Overview (M2) update.** `/` stopped being a placeholder. Section
4 gains two rows the design does not draw — a setup checklist and the
limited-member "amounts are hidden" panel, both ✅ — and three of its existing
rows move ⬜ → 🟡 with their gaps named: the net worth card, the budget card
and the "+ Add" menu. The remaining five Overview cards stay ⬜; they need
Bills, Goals, Marriage and Family. Recounting by this file's own rule takes
the totals from 45/7/41/2 = 95 to 47/10/38/2 = 97 — two rows added, three
moved from Not started to Partial.

**The Budget update, recorded before it.** That earlier update
did three things to the tables below, and every number here is a fresh count
of the ✅/🟡/⬜/🚫 symbols in the tables — the first symbol in each row's own
cell, counted whether that cell holds a bare symbol or a symbol with prose
crammed in after it — not the previous total adjusted in place: it corrects
"Budget history (modal)" from the ✅ the Task 15 commit that built it had
already marked in this file back to 🟡, since that row's own gap — Export
CSV — was never actually closed; it adds one new row, "Roll unspent into
savings" (⬜, deferred whole to Goals); and counting by that rule surfaced a
third thing, present before this task touched anything: the Transactions
table's **"Full ledger with filters"** row, whose cell reads "✅ — a
transaction dated…", counts as ✅ same as every other built row, but its
cell holds a dash-note rather than a clean `| ✅ |`. Before this update the
stated summary table had Money's Built at 13 and Not started at 15; a fresh
count of the actual tables (every ✅/🟡/⬜/🚫 symbol, whether its cell is bare
or has prose after it) gives Built 14 and Not started 14 for that same
pre-edit state — the stated numbers were wrong in both directions by
exactly one, landing on the same row total by two errors that happened to
cancel rather than one correct count. Recounting by that rule — the first
symbol in the cell, not "does the cell contain nothing but the symbol" — is
what this update fixes, alongside its own two changes. Money
now has three features fully built —
Accounts (a household records what it owns and owes by hand and sees a net
worth built from it), the Transactions ledger (logging, editing and deleting
expenses, income and transfers, with filters and the five screen states the
design and spec both call for), and Budget (create from scratch, from a
template, or by importing last month's; edit an existing month end to end;
and review the last six months' spend-vs-budget in the History modal, save
for its own Export CSV) — plus the recent-transactions strip on Finances,
deferred by the accounts spec for having no data and now built with the
ledger to read from. Nothing else in Money is started yet, and nothing in
Marriage or Family has been started. Overview is no longer among them: see
the M2 note above.
Five of the rows below have no mockup of their own — the provisioning
transaction behind self-serve sign-up, the currency list endpoint, and
`adminctl prune` — because the design's own "Create household" screen (the
`authScreen` state, and the sign-in footer's "No household yet? Create one")
is what makes each of them necessary, and none has anywhere else to live in
this tracker. Accounts adds three more design-less rows, for a different
reason each: archive and restore, which the design never draws anywhere in
Money (see the Finances table below); and two ⬜ rows — custom account types
and a warning before a primary-currency change strands every account — for
work the accounts spec named and deliberately deferred rather than built.
Transactions adds two more under **Categories**: the list and its
first-use seeding (needed before Budget existed, for the transaction modal's
own dropdown), and — added by the Budget update — renaming, creating and
archiving a category, which the design's spec folds into the Edit-budget
modal (gone since 2026-12-25) rather than a dedicated screen the dc.html mockup never drew. Goals
adds two more of its own, under **Goals** below: contributions — add,
delete, list by source — and archive/restore, neither of which the design's
mockup draws beyond the cards and the contributions summary themselves.

**The mobile-responsive update, recorded before it.** Every existing screen —
not a new one — now reflows down to a 320px phone, on the product owner's
explicit "same UI, layout and structure" constraint. One row is added to
Navigation shell, the section `AppShell`, `NavDrawer`, `MobileTopBar` and
`Sidebar` all live under: **Mobile-responsive layout**, at 🟡 rather than ✅.
The round's own width-matrix walk (Task 10) found one real overflow —
`BudgetModal`'s category rows, invisible to a document-level check because a
native `<dialog>` sits outside normal document flow — and fixed it in the
same task; it also found, and deliberately kept, five touch targets under the
44px floor and one structural gap, all named in the row's own cell rather
than glossed over — a 🟡 with no explanation is worse than a ⬜. As with every
update recorded here, the new total is a fresh
count of the ✅/🟡/⬜/🚫 symbols in the tables below — the first symbol in each
row's own cell — not the previous totals adjusted in place: recounting all
eight sections leaves every column unchanged except Navigation shell's
Partial, which moves from 0 to 1 for the new row (7/0/1/0 → 7/1/1/0, nine rows
now, not eight), taking the stated totals from 60/12/28/2 = 102 to
60/13/28/2 = 103 — one row added, no row moved between states.

**The retro open-action-count fix.** Overview's "Next retro card with
carried-over actions" moves ⬜ → ✅ (Task 15 had shipped it at 🟡 in its
own report, but this file's row had never been updated to reflect that --
it still read ⬜). The gap was real either way: the card read
`actionCount`, the retro's total, so a retro whose every action was
already ticked still claimed outstanding work on the home page.
`GET /retros` now carries `openActionCount` alongside `actionCount` on
every row -- a correlated `done_at IS NULL` subquery through
`RetroSummary`, `retroSummaryDTO` and the zod schema -- and the card reads
that instead; `RetroHistoryList`'s own history row is untouched, since the
spec's formulas table is explicit that its own "K actions" figure counts
the total, ticked or not. No other row changes. Recounting by this file's
own rule (the first symbol in each row's own cell) takes Overview from
4/3/3/0 to 5/3/2/0 and the totals from 58/17/26/2 = 103 to
59/17/25/2 = 103 — no row added or removed, one row moved from Not started
to Built.

This also caught the top-line "Where things stand" figure sitting wrong
before this edit touched anything: it read "73 of 103", but the table it
is supposed to summarise (Built + Partial) already gave 58 + 17 = 75, not
73 -- two rows' worth of drift the Bills and Goals updates left behind
without correcting the headline they were adjusting by delta rather than
recounting (the same failure mode this file names for itself twice above).
With this update's own +1 Built, the honest figure is 59 + 17 = **76**, not
the 74 a delta off the stale 73 would have given -- corrected directly
rather than compounding the error a third time.

**The Retros reconciliation, 2026-08-17 — Marriage and Overview brought into
one true state, after two tasks nudged rows piecemeal.** Tasks 11 and 15 each
ticked what they had just shipped without touching the rows a sibling task
had already shipped and left unticked, so the file was internally consistent
but not true: the single retro view and the start-retro modal sat at ⬜
though both shipped in Tasks 12 and 13, and two features the design's mockup
never draws — carrying an action forward, deleting a draft — had no row at
all. Fixed in one pass rather than another nudge. **Two rows move ⬜ → ✅**:
"Single retro view — went well, was hard, actions, notes" (the actions list
is this row's own name, so it carries no separate row) and "Start retro
(modal) with mood, money check-in and actions," the latter noting the
design's "45 min" duration is drawn and not built (spec decision 8). **Two
rows are added, the shape Accounts' archive/restore and Goals' contributions
rows already take**: "Carry an unfinished action into the next retro" (✅ —
`RetroModal`'s carry-over control posts a real `addAction` for every action
the server offers under "Still open from July") and "Delete a draft retro,"
which lands at 🟡 rather than the ✅ the round set out to write. The backend
is real end to end — the migration, `RetroRepository.DeleteDraft` (`WHERE
completed_at IS NULL`, mutation-checked in Task 5), `DELETE /retros/{month}`
and `useRetro.discardDraft` (with its own passing test) — but **no
component anywhere calls it**: `grep -rl discardDraft web/src/features/marriage/`
returns only `useRetro.ts` and its own test file. That is the same "built and
tested at every layer, reachable from none of them" shape `docs/LEARNING.md`
pattern 15 already carries twice, found here by running the pattern's own
mechanical check (grep every hook mutation for a caller outside the hook and
its own tests) against `useRetro.ts` before writing the row rather than
trusting the round's own plan, which asked for ✅. The same check on
`removeAction` — the port's `DELETE /retros/{month}/actions/{id}`, no mockup
ever draws it and no task's brief ever assigned it a caller either — turns
up the identical shape with no tracker row to correct, since none was ever
promised; recorded in `docs/LEARNING.md` rather than here. Overview's "Next
retro card with carried-over actions" was already ✅ and already correct — no
change. Recounting by this file's own rule (the first symbol in each row's
own cell, across all eight section tables, never the previous totals
adjusted by delta) leaves every area unchanged except Marriage, which moves
from 2/0/11/0 (13 rows) to 5/1/9/0 (15 rows) — **two** existing rows move
Not started → Built (the single retro view, the start-retro modal; Not
started drops from 11 to 9, exactly those two, not three), and **two** new
rows are added: one direct to Built (carry an unfinished action forward)
and one direct to Partial (delete a draft retro, still gapped at this
point) — the Partial column's own +1 is a new row landing there, not a
second state transition out of Not started. Totals move from 59/17/25/2 =
103 to **62/18/23/2 = 105**. The "Where things stand" headline (Built +
Partial) moves from 76 of 103 to **80 of 105**.

**Delete a draft retro, 2026-08-17 — the row this same reconciliation had
just named 🟡 moves to ✅.** The gap was real when written: `useRetro.ts`
exposed `discardDraft`, backed by a real migration, a mutation-checked
`RetroRepository.DeleteDraft` (`WHERE completed_at IS NULL`), `DELETE
/retros/{month}` and the hook's own passing test, but no component called
any of it — `docs/LEARNING.md` pattern 15's fourth instance in this one
feature. `RetroModal.tsx` now offers a "Discard draft" control, shown only
while `completedAt` is null (a finished retro offers nothing, since the
server refuses one and an offer that always fails is worse than no offer),
confirmed in the page rather than with `window.confirm`
(`TransactionModal.tsx`'s own delete flow is the precedent this mirrors),
and `RetrosPage.tsx` reacts to a successful discard on both counts a
household would notice: the draft leaves the history list and the Start
button returns. A real browser walk against this exact flow found one more
thing the round's own plan had not named — closing the modal alone left the
page's `selectedMonth` still pointed at the just-deleted retro, so
`RetroDetail.tsx` rendered "Couldn't load this retro." the instant a delete
that had actually succeeded finished; fixed in the same round with a new
`onDiscarded` callback, not deferred. `removeAction`
(`DELETE /retros/{month}/actions/{id}`) has the identical shape — a real
endpoint, no caller — and stays deliberately unbuilt: no mockup draws a
delete control on an action and no task's brief ever named one, so building
it now would be invention, not the spec's own ask; `docs/LEARNING.md`
already records this as a decision, not an oversight. Recounting by this
file's own rule leaves every area unchanged except Marriage, which moves
from 5/1/9/0 to **6/0/9/0** (still 15 rows, one moved from Partial to
Built), taking the stated totals from 62/18/23/2 = 105 to
**63/17/23/2 = 105** — row count unchanged, Built + Partial still **80 of
105** (a Partial becoming Built moves neither side of that sum).

**The net worth trend, 2026-08-19 — a wrong constraint corrected, a real gap
found and closed the same day.** The 12-month trend (Money's own last gap) is
code-complete and walked in a real browser: the twelve-month series, the
newest-bar-equals-headline guarantee, the change badge, the day-one and
sparse-history states, and the archived-account exclusion all behave as
specced. The row's own prose used to claim the trend needed a
balance-snapshot table; it never did (see the rewritten paragraph above). The
browser walk also found one live gap the plan's own test suite could not have
caught by construction: the change badge's text wrapped mid-phrase on
Overview at mainstream mobile widths (360px, 320px), stranding "month" alone
in the danger colour — Task 7 had flagged this exact risk as unverified and
deferred it to the browser pass, and the browser pass is what found it real.
First recorded 🟡 with the gap named rather than the ✅ the round's own plan
asked for, because CLAUDE.md's tracker rule outranks a plan once a real gap
is confirmed. A same-day fix round closed it: the badge now renders as its
own line beneath the figure whenever the caller supplies a changeNote
(Overview), matching the design's own Overview tile, instead of inline beside
the 30px figure; Finances' bare `▼ 6.0%` (no changeNote) is untouched and
still renders inline, as the design's Finances screen draws it. Confirmed
clean at 360px and 320px in a real browser and pinned by a structural test
(`NetWorthCard.test.tsx`, five cases) that asserts the badge's own DOM
arrangement — parent element and tag name, not merely its words — so a
regression back to always-inline cannot pass silently. The row moves to ✅.
Recounting by this file's own rule (the first symbol in each row's own cell)
found exactly one symbol changed at the time: "Net worth with 12-month
trend" moved 🟡 → ✅; "Net worth card" was left 🟡 for a reason this file
believed was real (no assets/liabilities split on Overview) and stayed 🟡.
Money moved from 24/4/7/0 to **25/3/7/0** (24 rows unchanged, one Partial
becomes Built), taking the stated totals from 63/17/23/2 = 105 to
**64/16/23/2 = 105** — Built + Partial still **80 of 105** (a Partial
becoming Built moves neither side of that sum).

**Second correction, same day — the "Net worth card" gap this paragraph
just left standing was never real either.** A review round checked the
claim above against the design itself rather than trusting the sentence
this file had just rewritten, and found it false: the Overview net worth
tile (`design/Household Dashboard.dc.html:305`) draws three stacked
lines — label, figure, change — in every iteration of the file, and
nothing else. The only "Assets & liabilities" block the design contains
anywhere is a separate sibling card, drawn only inside the Finances
screen's own `is_finances` block, which this product already builds as
its own row in this same table. There is no version of the
Overview tile, on either screen, that was ever meant to carry a
breakdown — a fact the row's own next clause had already half-admitted
("was never meant to… stays Finances-only by design") without anyone
following that sentence to its conclusion. **This is the same habit
pattern 16 was written for, caught happening a second time while writing
up the first**: a claim about a design mockup, restated without anyone
opening the mockup to check it, in the very paragraph that exists to
correct an unchecked claim about a query. See pattern 16's own entry in
`docs/LEARNING.md` for the fuller lesson. "Net worth card" moves 🟡 → ✅.
Recounting again: Overview (home) moves from 5/3/2/0 to **6/2/2/0** (10
rows unchanged, one more Partial becomes Built), taking the stated
totals from 64/16/23/2 = 105 to **65/15/23/2 = 105** — Built + Partial
still **80 of 105**.

**The Vision reconnaissance, 2026-08-28 — one row added, nothing built.**
Answering "what's next" meant reading the design's own Vision screen
(`design/Household Dashboard.dc.html:590-615`) against this table's four Vision
rows, and the screen draws a fifth thing no row covers: the marriage-duration
block beside the theme hero — "Married · 14 years · Feb 14, 2012". It is not
part of the yearly theme (a theme is set every January; a wedding date is set
once), and nothing in this product holds it — no column on `households`, no
field in Settings, no mention anywhere in `api/internal`. Added as ⬜ rather
than folded silently into "Vision — yearly theme", because a row is the only
way the next implementer finds out the date has to be captured somewhere
before that block can render at all. The same read also confirmed what the
four existing Vision rows already say — no `vision` symbol exists in
`api/internal` or `web/src`, so nothing here is built and nothing moves state.
Recounting by this file's own rule (the first symbol in each row's own cell)
leaves every area unchanged except Marriage, which moves from 6/0/9/0 (15
rows) to **6/0/10/0** (16 rows) — one row added, no row moved between states —
taking the stated totals from 65/15/23/2 = 105 to **65/15/24/2 = 106**. The
"Where things stand" headline (Built + Partial) is unchanged at **80**, now of
**106** rather than 105: a new Not-started row moves the denominator only.

**The Vision page ships, 2026-08-29 — three rows move.** Vision spec's task
11 built `VisionPage.tsx`, `PillarCard.tsx` and `MilestoneGrid.tsx` (the
route, the sidebar entry and the `/marriage` index redirect landing in the
same change, `110ab0a`'s own condition, restated in section 6 above): the
theme hero, the pillar grid with its measures, and the longer-horizon
milestone panel all read real data off `useVision(year)` (Vision spec's task
10). Three of the five Vision rows the reconnaissance above found move from
Not-started to Built — yearly theme, pillars with measures, longer-horizon
milestones. The other two stay ⬜: the marriage-duration block is still
deliberately unbuilt (Vision spec decision 2), and Edit vision (modal) is
still a placeholder `onEdit` — Vision spec's task 12 replaces it wholesale
next, which is also why the "+ Add milestone" tile counts as shipped here
rather than held back: it is visible and wired to the same handler the
header's own Edit vision button is, matching the design's own two entry
points into one editor (`dc.html` draws `onClick="{{ openVision }}"` twice —
the header button and the milestone tile; the empty state's own call to
action, added later, is Hearth's own third, not the design's) — even though
neither does anything yet. Recounting by
this file's own rule leaves every area unchanged except Marriage, which
moves from 6/0/10/0 (16 rows) to **9/0/7/0** (16 rows) — three rows move from
Not-started to Built, none added or removed — taking the stated totals from
65/15/24/2 = 106 to **68/15/21/2 = 106**. The "Where things stand" headline
(Built + Partial) moves from 80 to **83**, still of **106**.

**The Edit-vision modal ships, 2026-08-29 — one row moves.** Vision spec's
task 12 built `VisionModal.tsx` and replaced `VisionPage.tsx`'s own `onEdit`
— a no-op placeholder since task 11, whose own comment said as much — with
the real editor task 11 deliberately left for it. It is the whole document
in one form: theme, a year select offering only the previous, current and
next calendar year (a household setting January's theme in December needs
next year; one writing up a year nobody recorded needs last year), the
description, every pillar's name, description and measures, and every
milestone, saved together in a single `PUT`. Two fields the design's own
modal never drew at all (spec decision 7) are new here rather than carried
over from the mockup — a pillar's own description and a measure editor per
pillar — because the page already rendered both (task 11) with nowhere to
edit either. All three of `onEdit`'s call sites now open it, including the
empty state's own call to action, which a review finding on task 11
deliberately left unproven until this task made the handler do something
observable. Edit vision (modal) moves from Not-started to Built; the
marriage-duration block stays the one deliberately-unbuilt row in this
section (decision 2, unchanged by this task). Recounting by this file's own
rule leaves every area unchanged except Marriage, which moves from 9/0/7/0
(16 rows) to **10/0/6/0** (16 rows) — one row moves from Not-started to
Built, none added or removed — taking the stated totals from 68/15/21/2 = 106
to **69/15/20/2 = 106**. The "Where things stand" headline (Built + Partial)
moves from 83 to **84**, still of **106**.

**Vision's two Overview surfaces ship, 2026-08-29 — one row added, one row
moves.** Vision spec's task 13 built `VisionCard.tsx` and the check-in strip
inside `NextRetroCard.tsx` — the last two pieces of Vision & goals living
outside `/marriage/vision` itself. The Overview (home) section's own row for
"Vision 2026 card" never existed even though that section's intro paragraph
had counted the card among the design's seven since the Vision
reconnaissance (2026-08-28) — added now as ✅ directly, the same
find-and-build-in-one-motion this file has taken before, rather than landing
as a bare ⬜ first. "Vision check-in strip" moves from Not-started to Built.
Both surfaces read `useVision(currentVisionYear())` independently (one call
in each component, not one lifted to `OverviewPage.tsx` and passed down) —
`useVision` takes no `enabled` option, so gating the request for a member
without `marriage` has to be OverviewPage choosing not to mount the
component at all, the same shape `NextRetroCard.tsx`'s own header comment
already gives for `useRetros`; the two calls share one TanStack Query cache
entry, so mounting both costs one network request, not two — proved in
`OverviewPage.test.tsx`, not merely assumed from how the library is
documented to behave. Recounting by this file's own rule leaves every area
unchanged except Overview (home), which moves from 6/2/2/0 (10 rows) to
**8/2/1/0** (11 rows) — one row added as Built, one row moves from
Not-started to Built — taking the stated totals from 69/15/20/2 = 106 to
**71/15/19/2 = 107**. The "Where things stand" headline (Built + Partial)
moves from 84 to **86**, now of **107**.

**Vision's doc pass, 2026-08-29 — no row moves; three things corrected or
added in prose, one thing checked and left alone.** Task 14 verified rather
than assumed what Tasks 9–13 had already written here. First, the claim it
was told to fix — that this file and `docs/SYSTEM_DESIGN.md` currently say
the Edit-vision modal has "both" entry points — does not hold *today*: every
row and every narrative paragraph above already names **three** (the
header's Edit vision button, the "+ Add milestone" tile, and the empty
state's own call to action). It did hold once: Vision spec's task 11
(`8f2ee81`) shipped this file with "`VisionPage.tsx`'s `onEdit` is a no-op
placeholder ... both entry points, the header's Edit vision button and
MilestoneGrid's '+ Add milestone' tile, already call it" — true at that
moment, since the modal and its empty-state CTA did not exist yet — and
task 12 (`8814e70`) correctly rewrote it to "All three of `onEdit`'s call
sites" the instant the modal shipped a third. So the git history does
contain "both entry points" text, but as an accurate description of a
transitional state that was correctly superseded, not a persisting error —
a claim worth checking against the actual commits rather than a single
`grep` on the working tree, which is what the first pass of this note got
wrong. Separately, the one sentence elsewhere that reads ambiguously at a
glance — "matching the design's own two entry points," in the 2026-08-29
Vision-page paragraph above — is correct as written for a different reason:
`design/Household Dashboard.dc.html` really does draw
`onClick="{{ openVision }}"` exactly twice (the header button and the
milestone tile, not the empty state, which the design does not draw);
Hearth's own third is an addition, not a miscount. Clarified in place so it
cannot be misread as an undercount of what was built. Second, **the "Vision
— yearly theme" row now says plainly that per-year history is real and
reachable**, not merely stored: the schema keeps one vision per
`(household_id, year)` forever, and the modal's year select is a real,
working affordance onto it, not a drawn-but-inert field — narrowed to the
previous, current and next year by the UI, not by the API. Third, **all
four Vision rows in this section read ✅ ahead of Vision's own browser
walk** — Vision spec's task 15, not yet run as of this pass. This file's own
legend defines ✅ as "Built **and verified**," and the Retros rows just
above only earned a plain ✅ once Retros' task 17 walk passed 15 of 15
(recorded in its own paragraph above); Vision's four rows were marked ✅ by
tasks 11–13 as each shipped, with no equivalent walk behind them yet. Left
at ✅ rather than downgraded, on this task's own instruction — the code is
built, reviewed and covered by `make test`, exactly the same standing Bills
and Goals held between their own last code task and their walk — but stated
here so nobody reads "the Marriage rows are ✅" as "the walk has run." The
same gap applies to the two Overview rows in section 4. Fourth, checked and
left alone: **the `/marriage` index redirect and the year select's own
reach into a past year were both considered for their own row and neither
got one.** The redirect is unreachable-by-design plumbing — the identical
shape `moneyIndexRoute` already has, and that route has never carried a row
of its own either, only the prose above and in section 6 — and the year
select is not "something the design never drew" the way Accounts'
archive/restore or Goals' contributions were: `modalVision`'s own mockup
draws a Year field, `▾` and all, so widening its own row's prose (done
above) is the honest-sized change, not a new line item for a control the
design already put in the picture. **No row moved, none was added or
removed, and recounting by this file's own rule confirms the table below is
still exactly 71/15/19/2 = 107** — unchanged from the state Task 13's own
paragraph above left it in.

**Vision's fifteen-criterion browser walk (Task 15) has now run and
passed, 15 of 15** (2026-08-29), the same bar Retros' Task 17 and every
Money feature were held to before their rows could read plain ✅ —
confirming the six Vision rows in this section and the two Overview rows
(`Vision 2026 card`, `Vision check-in strip`) that had been marked ✅ ahead
of this walk, on the product owner's own instruction, per the doc pass
above. Recorded in full, criterion by criterion, in
`docs/superpowers/plans/2026-08-28-hearth-vision-verification.md`, including
one criterion (8, deleting a goal a measure links to) met by a deliberate,
narrow substitute rather than its most literal path: Goals' own spec
(`2026-08-01-hearth-goals-design.md`) says plainly that a goal is never
deleted and has no `DELETE` endpoint — so "delete that goal from
`/money/goals`" was exercised with a direct SQL `DELETE` against the same
row a household can only ever archive through the product, the identical
shape Retros' own criterion 10 used for a state its product had no button
for. **No product defect needed a code fix, and no row here moves or
downgrades to 🟡.** One thing surfaced during the walk that the final
whole-branch review (2026-08-29) later re-classified: editing and saving a
vision that already contains a measure whose linked goal was deleted resets
that measure to a typed `0 of 1` placeholder unless the household
explicitly fixes it first. First recorded here as a documented, deliberate
trade-off; the review's own verdict is the opposite — **a latent defect,
not an accepted trade-off** — dormant only because Goals has no `DELETE`
route to reach `MeasureBroken` through the running product at all (this
walk needed a raw SQL `DELETE` to produce it), not because the state is
actually fine to ship. Still no code fix here and no row moves, because the
fix belongs to whoever builds Goals' delete, not to this merge: a third
seeded state in `VisionModal.tsx` that blocks Save until the household
picks a goal or types a number, not a relaxed domain. Recorded in full in
`docs/LEARNING.md` under Vision's own walk section, and noted at the
seeding effect in `VisionModal.tsx` itself. Recounting by this file's own
rule confirms the table below is still exactly 71/15/19/2 = 107 — a browser
walk confirms rows already marked Built; it does not add or move one on its
own.

**The Telegram sign-in update, 2026-09-01 — three rows added, none moved, and
two of the three are deliberately NOT ✅.** Telegram sign-in adds a second
delivery channel for the sign-in and sign-up links Hearth already mints
([ADR 4](adr/0004-telegram-as-a-second-delivery-channel.md)). Three rows join Entry and
authentication: **Telegram sign-up (create a household from a chat)** and
**Telegram sign-in (a returning member)**, both **🟡**, and **Telegram
invites**, **⬜**, which this slice deliberately does not build. The two 🟡
rows are the point of this entry. Both features are code-complete, reviewed
across nine tasks, and `make lint && make test` green — and **not one criterion
of a browser walk has been exercised**, because creating a bot needs a Telegram
account and a BotFather token nobody has made yet. This file's own "What
'built' means" bar requires the feature to work *and* be verified, and every
Money feature, Retros and Vision each earned ✅ only after a fifteen-criterion
walk. Marking these ✅ on a green suite would be claiming a bar the last five
features were held to and these two were not, and this file records elsewhere
(`docs/LEARNING.md` pattern 15, and the notifications correction above) exactly
what it costs when a row claims something no household can yet experience.
They move to ✅ the day the twelve-criterion walk in
`docs/superpowers/plans/2026-09-01-telegram-sign-in-verification.md` is run and
passes — it is written out step by step, including the four traps that produce
a false failure. Recounting by this file's own rule — the first symbol in each row's own
cell — takes Entry and authentication from 10/1/0/0 to **10/3/1/0** and the
totals from 71/15/19/2 = 107 to **71/17/20/2 = 110**: three rows added, none
moved. "88 of 110 built or partly built" is up from 86 of 107 because a 🟡 and
a ✅ count the same there — which is precisely why the gap has to be named in
the cell rather than trusted to the headline.

**Amended again, 2026-09-01, from the whole-branch fix wave.** The review that
gated this branch found the gap named in the Telegram sign-up row above was
worse than the row said: a Telegram-only account has no password an
operator can reset and no address a magic link can reach, so a fourth row —
**attach an email address to a Telegram-only account**, **⬜** — joins Entry
and authentication to put that gap on the map rather than in a reviewer's
notes. One row added, none moved: 71/17/20/2 = 110 becomes **71/17/21/2 =
111**.

**The Telegram sign-in walk, 2026-09-01 — two rows move, none added or
removed.** `docs/superpowers/plans/2026-09-01-telegram-sign-in-verification.md`'s
twelve numbered criteria and its unnumbered checks all passed against a real
BotFather bot, `HearthOinkBot`, so **Telegram sign-up** and **Telegram
sign-in** move 🟡 → ✅ in section 1 above, dated 2026-09-01. Recounting by
this file's own rule — the first symbol in each row's own cell, not delta
arithmetic — takes Entry and authentication from 10/3/2/0 to **12/1/2/0**
and the totals from 71/17/21/2 = 111 to **73/15/21/2 = 111**: two rows
moved, none added, none removed. **Attach an email address to a
Telegram-only account** stays ⬜ — a browser walk of the two channel rows
above does not close it; it still needs a settings-page flow, per its own
row. "88 of 111 built or partly built" is unchanged, because a 🟡 and a ✅
count the same there — precisely why the gap had to be named in the cell
rather than trusted to the headline.

**The admin surface, 2026-09-02 — a new section added, one existing row
moved, and this file's denominator grows for a reason none of the updates
above needed.** `docs/superpowers/specs/2026-09-01-hearth-admin-surface-design.md`
shipped code-complete, reviewed and walked 15 of 15 criteria against the dev
stack
(`docs/superpowers/plans/2026-09-02-hearth-admin-surface-verification.md`):
a re-authenticated `/admin` surface, feature flags with a global default and
a per-household override, an append-only audit log, and four new `adminctl`
commands. A new **§9 · Platform administration** holds five rows for it —
four ✅, one 🟡 (the flags screen itself, missing a control to create the
household override the whole model exists to support, and a near-invisible
toggle; see [ADR 5](adr/0005-platform-admin-authorization.md)). Section 7's
**Shared month calendar with per-person filters** moves ⬜ → 🟡: the branch
gave it an API route and a flag as a deliberate dark-shipping exercise, with
no events and no UI behind either. Recounting by this file's own rule — the
first symbol in each row's own cell, not delta arithmetic — takes the totals
from 73/15/21/2 = 111 to **77/17/20/2 = 116**: five rows added, one moved,
none removed. Unlike every earlier update in this table, the five new rows
are not measured against `design/Household Dashboard.dc.html` at all — §9's
own header says why they are counted anyway. "88 of 111 built or partly
built" becomes **"94 of 116"**; the gap this file exists to name for the
flags screen sits in its own cell above, not folded into that number.

**The Family calendar, 2026-09-07 — deferred out of this release by the
product owner, and the legend grew a third meaning for 🚫.** The whole of §7
that was still open — "Shared month calendar with per-person filters" (🟡, an
API stub and a flag behind it) and "New event (modal)" (⬜) — moves to 🚫.
Nothing about it proved unbuildable and its one dependency was satisfied a
month ago; it is a scope call, and the rows say so in those words.

**Why 🚫 rather than leaving the rows open with a note.** The headline this
file exists to give is "what is left" — and rows the owner has taken out of
the release are not left, they are elsewhere. Counting them as open work
makes every number here overstate the remaining job. The cost of the choice
is real and is why the legend changed in the same edit: every 🚫 in this file
until today meant *permanent* — the design's own "· not built" (Kids view,
custom space pages) or the audit screen the owner cut outright with its code
deleted. A reader meeting a third 🚫 would reasonably conclude the calendar
is dead. So the legend now names all three cases and says plainly that a 🚫
is not a promise something will never exist; each row carries which kind it
is and what would bring it back.

**"This week" agenda (§4) stays ⬜ on purpose.** It is Overview's seventh
card and it reads the calendar, so it is unstartable — but the owner deferred
the calendar, not this card, and a row moved by inference is the map making a
scope decision nobody made. Its cell now says the dependency is 🚫 and that
**Overview closes this release at six of seven cards**. Family's own
dependency on Bills was carried as a note rather than a status for the same
reason.

**What "this release" means is not defined anywhere in these documents** — the
phrase has no referent in `docs/`, and the product ships continuously to one
box. Read here as the first sold version, per the committed decision to sell.
If the owner means a different boundary, this entry is the line to correct.

**Recounted by symbol, not by delta**, this file's own rule: the first status
symbol in each row's own cell, counted per section and re-summed across all
nine. §7 becomes **0 ✅ / 0 🟡 / 0 ⬜ / 3 🚫** — the first section in this file
with no open row that is nevertheless not finished. Totals move from
86/19/16/3 to **86/18/15/5 = 124**; no row was added or removed, two moved.
Built + Partial falls from 105 to **104**, and the headline now also states
the figure that actually matters for planning: with five rows out of scope,
**119** is this release's denominator.

**2026-09-08 — §10 Automation added** (two rows, one ✅ and one ⬜) for the
`hearthctl` command-line client, which the design never drew. Totals move to
**87/18/16/5 = 126**; the release denominator becomes **121**. **Later the
same day**, two more ✅ rows (idempotent create, CSV import):
**89/18/16/5 = 128**, denominator **123**. Then personal API tokens moved
⬜ → ✅ and a ⬜ row for their Settings screen was added: **90/18/16/5 =
129**, denominator **124**. Then Telegram chat commands as 🟡 (built and
tested, not walked against the real bot): **90/19/16/5 = 130**, denominator
**125**. Then free text through Claude, also 🟡 (no key here): **90/20/16/5 =
131**, denominator **126**. Then, once a development bot existed, chat
commands were walked live and moved 🟡 → ✅: **91/19/16/5 = 131**,
denominator **126** (unchanged). Then free text, rebuilt on OpenRouter and
walked live, 🟡 → ✅: **92/18/16/5 = 131**, denominator **126**. Then the
daily digest and its `/nudges` opt-out, two new ✅ rows (stage 6):
**94/18/16/5 = 133**, denominator **128**.

**2026-09-09 — one ⬜ row added to §1**, "Link an existing account to a
Telegram chat", found while designing it: the binding is written only inside
`SignupRepository.Provision`, so no account that signed up by email can ever
connect a chat, and every Telegram feature built since is unreachable to
them. A gap the map did not show is now on it: **94/18/17/5 = 134**,
denominator **129**. **The headline above was also corrected in the same
edit** — it still read "104 of 124 … denominator 119", the figures from the
2026-09-07 recount above, while the running total here had reached 133. It now states
Built + Partial **112** of **134**, denominator **129**, which is what this
table sums to.

**2026-09-09, later the same day — the row's own browser half was walked,
and it moves ⬜ → 🟡, not ✅.** Nine of the design spec's twelve testing
criteria pass directly (Settings shows Connect, the deep link, the
household-count invariant, the panel naming and confirming the chat, the
already-linked and rate-limit refusals, the expired-link refusal), plus two
more the walk added on its own (unlink refused for an account with no
email; a link row belonging to nobody answers 404, not 403). **Three
criteria did not run** — the ones needing `/start` actually sent from the
owner's own phone (the confirm-instruction reply, `/balance` answering once
bound, and a fresh sign-up link offered again after disconnect) — because
the walk had a browser and a database but not the owner's Telegram account
at the keyboard. This project's bar is that ✅ means verified end to end, so
a feature genuinely blocked on the chat side for one third of its own test
plan is 🟡, named honestly, not ✅. Full record, including which test covers
each of the three not walked:
`docs/superpowers/plans/2026-09-09-telegram-account-linking-verification.md`.
Entry & authentication becomes **12/2/2/0** (recount by symbol, not delta:
the section's own sixteen rows counted directly, `awk`/`grep` over §1).
Totals **94/19/16/5 = 134**, denominator **129** — every other section
recounted the same way and unchanged, so only §1's row moved. The headline
above now states Built + Partial **113** of **134**, denominator **129**.

> **The portfolio update, 2026-09-12 — six rows the design does not draw.**
> `design/Household Dashboard.dc.html` shows "Investments & CPF" only as a
> slice of the net-worth breakdown; there is no portfolio screen in it
> anywhere. Milestone 1 of the investment PRD builds one, so the rows are
> added under this file's own rule for work the design does not describe.
> Five are ✅ and one is 🟡 — "Holdings are **not** in net worth", whose gap
> is deliberate and named, since folding them in is milestone 3 and needs a
> decision about uninvested cash first.
>
> **Recounted, not adjusted by hand** — and the recount found a second thing
> worth recording. A script counting the first status symbol in each row's
> own State cell disagreed with the stated totals by exactly one, in
> Automation. The stated total was **right** and the script was wrong: the
> `/nudges on\|off` row carries an ESCAPED PIPE in its feature name, and
> splitting a row on every `|` shifts each column after it, so that row's
> state was read out of the Notes cell and counted as nothing. Any future
> recount has to split on unescaped pipes only. This file already records
> that adjusting by delta produces wrong numbers; it can now also record
> that a naive recount does.
>
> With that fixed the script reproduces the previous totals exactly
> (94/19/16/5 = 134), which is what makes the new ones trustworthy:
> 12/2/2/0, 7/1/1/0, 11/8/2/0, 8/2/1/0, **30/4/7/0**, 16/2/2/0, 0/0/0/3,
> 0/0/0/1, 7/1/0/1, 8/0/1/0 — **99/20/16/5 = 140**, Built + Partial **119**,
> denominator **135**. Only Money moved.

| Area | Built | Partial | Not started | Out of scope |
|---|---|---|---|---|
| Entry & authentication | 25 | 2 | 0 | 0 |
| Navigation shell | 7 | 1 | 1 | 0 |
| Household settings | 18 | 8 | 2 | 0 |
| Overview (home) | 9 | 2 | 1 | 0 |
| Money | 44 | 12 | 8 | 0 |
| Marriage | 17 | 2 | 2 | 0 |
| Family | 0 | 0 | 0 | 3 |
| Household extras | 0 | 0 | 0 | 1 |
| Platform administration | 7 | 1 | 0 | 1 |
| Automation | 10 | 0 | 0 | 0 |
| **Total** | **137** | **28** | **14** | **5** |

---

## What "built" means

A row only becomes ✅ when the feature works **and** the code behind it meets the
standards below. A feature that works but nobody can safely change is not
finished — it is a debt with a tick next to it.

**Clean architecture.** Dependencies point inward. `internal/domain` holds the
rules and imports the standard library only; `internal/usecase` orchestrates
them through ports it declares itself; adapters implement those ports. Any
database, HTTP or third-party type stops at the adapter boundary. `make
lint-arch` enforces this mechanically, including in test files.

**SOLID, as it actually applies here.**

- **Single responsibility** — one file, one job. `auth.go` does sign-in;
  `invite.go` does invites. When a file starts needing "and" to describe it,
  split it.
- **Open/closed** — extend by adding an adapter, not by editing a service.
  `FXRateProvider` exists precisely so a real rate source can arrive without
  touching the code that uses it. `BankSyncProvider` does not exist:
  Accounts, Money's first feature, ships manual entry only, which needs no
  port at all — a port with one implementation and no second caller is the
  wrong shape. One arrives when CSV import gives it a second implementation
  to abstract over.
- **Liskov** — an adapter must honour its port's whole contract, including
  errors. A missing row surfaces as `domain.ErrNotFound`, never `pgx.ErrNoRows`.
  A caller must not need to know which implementation it has.
- **Interface segregation** — narrow ports for what a caller needs. Nine small
  repositories, not one object with forty methods.
- **Dependency inversion** — services depend on interfaces they declare, and
  `main.go` decides the implementations. That is the whole reason the services
  are testable against in-memory doubles.

**Readable by a junior engineer on their first week.** This is a real
requirement, not a nicety:

- Names say what a thing is. Comments say **why** — never what the line already
  says.
- Small, focused files beat clever ones. If understanding a function needs three
  other files open, the seam is wrong.
- Exported things carry their contract in a doc comment. The `usecase/ports*.go`
  files are the model: the `""` ⇄ SQL NULL convention and the transactional-accept warning
  live where the next implementer will actually read them.
- Every non-obvious decision is written down at the point someone would try to
  change it. Where a trade-off was accepted, the comment says so and why.
- Tests read as documentation. A test name states the behaviour; the body shows
  it.
- No cleverness in security-sensitive code. Obvious and boring wins.

**And the practical gate:** `make lint && make test` green, at least one new test
mutation-checked, and `docs/LEARNING.md` updated with anything the work taught.
The full checklist is at the end of `docs/LEARNING.md`.

---

## 1 · Entry and authentication

| Feature | State | Notes |
|---|---|---|
| Sign in with email and password | ✅ | No household details shown before authentication, per the design |
| Wrong-password state with attempts remaining | ✅ | "Two tries left", "One try left" — the design's copy verbatim |
| Household lockout after three failures | ✅ | Locks the household for 15 minutes, as the design's copy states |
| Magic link — request | ✅ | Always answers the same way whether or not the address exists |
| Magic link — sent panel | ✅ | Carries retry copy; the send is fire-and-forget so nothing else prompts it |
| Magic link — consume and sign in | ✅ | Works while the household is locked; that is the recovery path. Since 2026-09-25 opening the link shows "Continue signing in" and consumes the token only on that click, with a "Signed in as …" warning when this browser already has a session — see the login-CSRF row below. Walked 2026-09-25: link opened while signed in showed the warning and waited; the click landed on Overview |
| Create household (self-serve sign-up) | ✅ | `POST /auth/sign-up` answers `202 {"status":"accepted"}` identically for a fresh, already-registered or rate-limited address — the same enumeration-safe contract as magic link. The design's single create card is split across two screens (email only, then the rest) so the person who clicks the mailed link supplies their own details, never a stranger's |
| Household provisioning | ✅ | One transaction creates the household, the owner, their membership, the three builtin spaces and notification preferences, with the sign-up token consumed first so two completions of one link can never both succeed |
| Sign-up captures the browser's time zone (no mockup) | ✅ | 2026-10-01, [ADR 12](adr/0012-one-calendar-per-household.md). The create-household form sends the device's IANA zone beside the currency, with no field for it, and `NewSignupBlueprint` validates it with `domain.ParseTimezone`. A missing or unknown zone is `422 INVALID_TIMEZONE`, never replaced with UTC. Walked 2026-10-01: a sign-up from a browser set to `America/Sao_Paulo` produced a household on `America/Sao_Paulo`, and one from a Singapore browser a household on `Asia/Singapore`. **One path is covered by component tests only, not a browser walk:** the "Time zone" select the form shows when the browser cannot name its zone or the server refuses the one it named (`SignUpCompleteScreen.test.tsx`). Neither state can be produced in an ordinary browser |
| Invite acceptance | ✅ | Shows inviter, household and role; warns if you are already signed in as someone else. A limited member invited with all three capability toggles off read "Joining as Kid — no access only." here, and "Kid · no only" in the Settings members list, until 2026-09-01: `limitedAccessPhrase` returned the fragment "no" and each of its two callers completed it differently. It now returns the whole clause (`limitedAccessClause`, "calendar & chores only" / "no extra access"), covered by `features/auth/copy.test.ts` |
| Sign out | ✅ | From the sidebar footer, returns to sign-in |
| Change password (no mockup) | ✅ | 2026-10-18. Settings → Your sign-in: current password, new password (12–256 characters). On success every other device, every API token, unused sign-in links and the Telegram chat are cut off, and this browser stays signed in on a fresh session (`POST /auth/password`, `AccessResetService.ChangePassword`). A wrong current password answers `403 CURRENT_PASSWORD_WRONG`, never 401, so a typo does not sign the browser out; three wrong is `423`, counted per person in the admin re-auth ledger, not the household lockout. Hidden for an account with no email, whose password signs nothing in. Tests: `access_reset_test.go`, `access_reset_api_test.go`, `YourSignInPanel.test.tsx` |
| Sign out everywhere (no mockup) | ✅ | 2026-10-18. Settings → Your sign-in, with a confirm that says exactly what goes: every session including this one, every API token, and the Telegram chat, except for an account with no email, which keeps its chat because it is how that account signs in. No password asked. A browser session only: an API token cannot call it (`POST /auth/sign-out-everywhere`) |
| One cut-off for member removal and the operator's password reset (no mockup) | ✅ | 2026-10-18. Both go through `usecase.AccessRevoker`, one transaction: sessions, tokens, open sign-in links and the chat, all or nothing. `adminctl reset-password` says what it revoked. A role change still ends sessions and tokens only. `TestEveryWayInIsCoveredByRevokeAccess` fails when a table that names a person or holds a hash is not accounted for ([ADR 7](adr/0007-personal-api-tokens.md), amended) |
| Sign-in and magic-link request limited per client address (no mockup) | ✅ | Security review 2026-09-25, H1. Every sign-in runs a 64 MiB argon2id derivation, including the decoy for unknown addresses, and the route had no limit, so ~60 parallel requests could exhaust the 4 GB production box. Now: 20 sign-ins per 15 minutes and 10 magic-link requests per hour per IP (separate buckets, `router.go`); at most one argon2 derivation per CPU at once, the rest waiting (`crypto.Argon2Hasher`); and a `mem_limit` on every production container. Tests: `TestSignInPassesThroughThePerIPLimiter`, `TestMagicLinkRequestPassesThroughThePerIPLimiter`, `TestArgon2DerivationsAreBoundedInConcurrency`, each mutation-checked. Checked live 2026-09-25: repeated sign-ins against the running stack answered 429 once the bucket was spent. Since 2026-10-14 the callers waiting for a derivation are a bounded queue, not an open one: see the next row |
| Password checks have a ceiling, and the attempt limit holds under a burst (no mockup) | ✅ | Three things, one change. **(1) The hasher's queue is bounded.** `crypto.Argon2Hasher` still runs one derivation per CPU; now at most eight callers per slot may wait, a caller who leaves gives the place back, and anyone past that is answered `503 BUSY` ("Hearth is busy. Try again in a moment.") instead of joining a line with no end. `PasswordHasher.Hash` and `Verify` take the request's context and return an error for this, and "busy" is never counted as a wrong password: the service withdraws the failure it had reserved. A request that will be refused is refused before any lookup or write (`PasswordHasher.Full`), and the process starts with spare scheduler threads (`addSchedulerThreads`) so hashing cannot hold every thread the runtime has. **(2) The two public routes that set a password are limited per client address** — `POST /auth/sign-up/{token}/complete` and `POST /invites/{token}/accept`, 20 per 15 minutes each, own buckets. `TestHashRouteLimitsLeaveTheHasherRoomForEveryoneElse` checks the three hashing limits against the hasher's size (LEARNING pattern 11). **(3) "Three tries" is true however the tries arrive.** Sign-in and the admin password prompt write the attempt down first, under a short per-household (or per-address, or per-operator) lock, then decide; each attempt sees exactly the ones ahead of it, so only the first three get a real check. The lockout rule itself is unchanged: three tries, fifteen minutes, household-wide. No screen changed: the sign-in, sign-up and invite screens already show the server's message for a code they do not know. Tests: `TestABurstOfGuessesGetsOnlyTheAllowedNumberOfRealChecks`, `TestABurstAtTheAdminPromptGetsOnlyTheAllowedNumberOfRealChecks`, `TestABusyHasherIsNeverCountedAsAWrongPassword`, `TestReservationsMadeTogetherEachSeeTheOnesBeforeThem`, `TestArgon2RefusesACallerWhenTheQueueIsFull` and their siblings; twenty-four one-line mutations, each caught by the test meant to catch it. Checked on a built image limited to two CPUs, 2026-10-14. One address sending a burst of 150: a normal sign-in beside it took 7.8 s before and about 0.9 s after, with the surplus answered `429` or `503`. A steady stream from hundreds of addresses: a sign-in took 16 s before; after, it is answered `503` in about 12 ms for as long as the stream lasts, and a household that is already signed in loads a page in 4–27 ms where it took up to a second. **Known limit:** while the hasher's queue stays full, sign-in answers `503` until load drops; the queue bounds how long anyone waits, not how many can be served. **Not measured:** how long one derivation takes on the production box, which sets the longest wait (about eight derivations) |
| Login CSRF refused — another site cannot sign a visitor in (no mockup) | ✅ | Security review 2026-09-25, M1 (first reported 2026-09-19). Every JSON body must now be declared `application/json` (`415 UNSUPPORTED_MEDIA_TYPE` otherwise, `errors.go`), which an HTML form on another site cannot send; and the magic-link screen waits for a click (row above). Tests: `TestSignInRefusesABodyThatIsNotDeclaredJSON`, `MagicLinkConsumeScreen.test.tsx`, both mutation-checked. Walked 2026-09-25: a real auto-submitting `text/plain` form on `localhost` posting to the app on `127.0.0.1` was answered 415 with no cookie set |
| Browser security headers — HSTS, CSP, frame blocking (no mockup) | ✅ | Security review 2026-09-25, M2. `web/nginx.conf` now sends `Strict-Transport-Security`, a strict `Content-Security-Policy` (no inline script, no eval, `frame-ancestors 'none'`), `X-Frame-Options`, `nosniff`, `Referrer-Policy: no-referrer` and `Permissions-Policy`, and hides its version. Pinned by `web/src/nginxSecurityHeaders.test.ts`. Walked 2026-09-25 on the production nginx image: nine pages loaded with no CSP violation, an injected inline script was blocked, and the invite QR SVG rendered. **Not yet live on oink.mywire.org** until the next deploy |
| "Forgot?" password recovery | ✅ | 2026-11-30. "Forgot?" sends a sign-in link; opening it signs the person in and, because the link came by email, opens a 15-minute window in which they can set a new password without the old one (next row). That is the whole recovery path: there is no separate reset screen, and `make reset-password` remains the operator's break-glass. It works end to end only where the link is delivered, which on the production box needs the Resend cut-over (the mail row below). Before 2026-11-30 this row was 🟡: the link only signed in, and in production it never left the box, so a person who forgot their password could not recover |
| Set a new password after a sign-in link (no mockup) | ✅ | 2026-11-30. `AuthService.ConsumeMagicLink` writes `sessions.password_reset_until` (15 minutes, `usecase.PasswordResetWindow`; migration `00026`); only an **emailed** link opens it: each magic link records how it was delivered (`magic_links.delivered_by`, migration `00027`) and the consume grants the window only for exactly `email`, so a Telegram link signs in with no window and an old row (NULL) opens none (owner's decision 2026-11-30, after a security review found a stolen session could connect its own Telegram chat and use the window to replace the password). While it is open a banner (`PasswordResetBanner`) offers the change and the form hides "Current password"; `POST /auth/password` accepts an empty current password only in that window, and a wrong one is still refused. Other ways in (password sign-in, sign-up, invite) never open it. Same cut-off as any password change (every other way in, including a connected Telegram chat). `GET /auth/me` carries `passwordResetUntil`, null once the window has passed. The banner is hidden from an account with no email, like the password form. Tests across `auth_test.go`, `access_reset_api_test.go`, `magiclink_repo_test.go`, `PasswordResetBanner` and `ChangePasswordForm` tests |
| Production mail delivery through Resend (no mockup) | ✅ | 2026-11-30. Done and verified in production: the production Compose file has no Mailpit, `deploy/.env.example` points at `smtp.resend.com:587` with mandatory TLS, sign-up mail is capped at 49 a day and 2 requests per IP per hour inside Resend's free 100 a day, and `/admin/mail` is development-only (its not-configured copy says so). The cut-over happened on 2026-11-30: `oink.my.id` is Verified in Resend, the box's `deploy/.env` sends through it, the old `mailpit` container is gone, and a real sign-in email reached the owner's inbox ([ADR 3](adr/0003-mail-stays-on-the-box.md), amended; `deploy/PROVISION.md` section 8) |
| Telegram sign-up — a stranger creates a household from a chat | ✅ | Code-complete and reviewed across nine tasks: `POST /auth/telegram/start` mints a 10-minute nonce, the bot answers `/start` with a 24-hour sign-up link, and `SignupRepository.Provision` binds the chat inside the transaction that already creates the household, owner, membership, spaces and preferences — so an owner with **no email address at all** is a first-class user, the second kind after a child. **Since 2026-12-16 a Telegram sign-up asks for no password and stores none** (`SignupService.Complete` skips it; the form hides the field): the account has no email for one to be checked against, and adding an email later sets a password on the verify page, so the field only confused people. `make lint && make test` green. **Walked against a real BotFather bot (`HearthOinkBot`) and passed, 2026-09-01**: a stranger's `/start` produced a sign-up link, the create-household screen showed the Telegram sentence with no email box anywhere on it, provisioning landed the new owner signed in with `email` NULL and a bound `telegram_accounts` row, and an `INSERT` naming both an email and a chat id was refused by the database's own `signups_have_exactly_one_channel` CHECK. Full record: `docs/superpowers/plans/2026-09-01-telegram-sign-in-verification.md`. Off unless configured — an install with no bot answers `404` and the sign-in screen hides the control |
| Telegram sign-in — a returning member | ✅ | The bot resolves the chat to its bound user and sends the **existing** magic link, 15 minutes, single use — no new token type and no new session-issuing code anywhere. Three limits stack: 20/hour per IP on the start route (its own bucket, not sign-up's), 3 links/hour per chat, and the shared global daily sign-up ceiling. An unknown, expired, consumed, rate-limited or ceiling-blocked `/start` all get one identical refusal, word for word, so none of them can be told apart by probing. **Walked against the same real bot and passed, 2026-09-01**: a bound chat's `/start` sent a sign-in link rather than a second sign-up link — the discriminating result, since an unbound chat would have minted a second signup and could have created a second household, and the household count held at 6 throughout — tapping it signed the same user in (since 2026-09-25 the tap opens a "Continue signing in" page and the sign-in happens on that click, like every magic link — see the login-CSRF row), and the spent link and the fourth `/start` within the per-chat window were both refused with the identical wording. Full record: `docs/superpowers/plans/2026-09-01-telegram-sign-in-verification.md` |
| The bot answers only private chats | ✅ | Partner-invite lobby milestone 2, 2026-09-20, closing security-review finding 2 (`docs/reviews/2026-09-19-security-review.md`). A bound **group** chat used to make every member of the room the account holder: any member could run `/spend`, confirm another member's pending transaction, and a working sign-in link would be posted into the group. `Message.Chat` now carries Telegram's own `Type`, and `isPrivateChatWithItsOwner` (`adapter/telegram/update.go`) gates both `ParseStart` and `ParseCommand` on a `switch` whose `default` refuses (fail closed on a value this build did not construct, per `CLAUDE.md`) plus `From.ID == Chat.ID`, the arithmetic that only holds one-to-one. Covered by `chat_type_test.go` and updated `update_test.go`/`commands_test.go` cases — this row's own ✅ rests on that test coverage rather than a browser walk, since a walk would need a second bot added to a group chat to exercise the refusal at all, outside the scope of the usual owner-signed-in walk. **A second gate, `CHECK (chat_id > 0)` on `telegram_accounts` and `telegram_link_requests`, is deliberately not added this milestone** — those two tables hold real production rows and the ALTER needs a restored-dump run first (migration `00011`'s own rule), plus confirming against the Bot API that private chat ids are always positive. `invites.knock_chat_id` gets that CHECK for free (`invites_knock_chat_is_a_person`), because no row has ever had the column. The database-level gate on the two older tables stays a live, un-closed security-review item, not silently dropped |
| Telegram invites — a shareable `t.me/…?start=inv_<token>` link | ✅ | Partner-invite lobby milestone 2, 2026-09-20 (`docs/adr/0011-joining-a-household-by-knock.md`, closing [ADR 4](adr/0004-telegram-as-a-second-delivery-channel.md)'s "Invites over Telegram" out-of-scope item). An owner creates a Telegram-channel invite and gets a one-time `t.me/<bot>?start=inv_<token>` link (copy, QR, share), shown once. The partner's tap records a **knock** — one per link, drawn from `crypto/rand` as four display-only digits shown in both the partner's chat and the owner's browser — and puts nobody in the household by itself. The owner compares the digits by eye and clicks **Let in** (one transaction: user, membership, `telegram_accounts` row and acceptance stamp, sign-in link sent after the commit) or **Not them** (kills the link, issues a fresh one, tells the dead chat). Migration `00021_invite_channels.sql` adds the channel and four knock columns to `invites`, guarded by four CHECK constraints. See `docs/SYSTEM_DESIGN.md` §5 for the flow and §6 for the table. Not yet walked in a real browser — that is milestone 2's own Task 15, not run as of this doc update |
| Attach an email address to a Telegram-only account | 🟡 | **Built, reviewed, and walked in a real browser on 2026-12-15 against the local dev stack.** A Telegram sign-up leaves `users.email` NULL, so password sign-in, `POST /auth/magic-link` and `adminctl reset-password --email=` had nothing to match. Now Settings → Your sign-in shows an "Add an email" panel (`AddEmailPanel`) for an account with no email. The person types an address (no password), the bot sends an approve link to the account's chat, and then a mailed link opens a page that names the account and asks for the new password. The chat approves first so a stolen browser session cannot do this on its own, and the password is chosen only on the verify page so a stolen session cannot pick it either (moved there by the final review: a thief could otherwise ask for the owner's own address with the thief's password) ([ADR 15](adr/0015-adding-an-email-needs-the-chats-approval.md)). An address that is already taken looks exactly like a free one to anyone who has not proved they own the mailbox: same answer, same mail count, same status in the Settings poll for an hour. Finishing writes the email and password and revokes every session and API token in one transaction (so no session outlives the email), then ends old sign-in links, and keeps the chat. A refused password does not spend the link. Six routes under `/auth/email/` (SYSTEM_DESIGN §4 and §5), table `email_claims` (migration `00028`), claims pruned by retention and closed by `RevokeAccess`. Spec `docs/superpowers/specs/2026-12-15-add-email-to-telegram-account-design.md`. **Walked 2026-12-15, before the review moved the password to the verify page (headless browser, local colima stack):** Settings shows the form for a Telegram-only account; Start with an unreachable chat shows "We couldn't reach your Telegram chat. Try again in a minute." and closes the request with its password hash cleared. A taken address (an existing member's, typed in different case) behaves like a free one: the approve page changed nothing, said "Check … for a link to finish.", left the row approved with no verify token, and the Settings status answered `awaiting_email`; Mailpit got "This email already has a Hearth account". A free address got "Finish adding this email to Hearth" with the one-hour link, and Finish showed "Done…", set the email and password, completed the request with its hash cleared, revoked every browser session and kept the chat connected. The spent link shows the dead-link message, the old Settings tab lands on sign-in, and signing in with the new email works, after which Settings shows Change password and the email-account "Sign out everywhere" wording. **Walked again 2026-12-15, after the review's fixes:** the Settings form asks only for an email; the verify page names the account ("…to Walkuser's Hearth account?"), says "If you didn't ask for this, close this page. Nothing changes." and asks for a new password; a too-short password is refused by the page and by the server (`PASSWORD_TOO_SHORT`) without spending the link; a good one shows "Done…", sets the email, leaves no live session and keeps the chat; signing in with that password works. **Gap:** two things are not walked, because the dev test account has no real Telegram chat. (1) The bot delivering the approve link to a real Telegram chat. (2) The Settings panel's "approve in Telegram" then "check your email" states after a successful start. A walk with a real bot (`HearthOinkBot` or the dev bot) flips this to ✅ |

| Link an existing account to a Telegram chat | 🟡 | `telegram_accounts` rows used to be written in exactly one place, inside `SignupRepository.Provision`, so the binding existed only for accounts that were *born* in a chat. A member who signed up by email and then messaged the bot was an unbound chat, and `HandleStart` answered an unbound chat with a **sign-up** link — the person asking to connect their phone was offered a second household instead, and `/spend`, `/balance`, the free-text intents and the daily digest were all unreachable to every email account. Designed in `docs/superpowers/specs/2026-09-09-telegram-account-linking-design.md`: a Settings panel mints a nonce carrying the member's user id, `/start` records which chat redeemed it and writes nothing, and the binding is written only when the browser that minted it confirms — the second phase is load-bearing, because a one-phase bind would turn a leaked ten-minute deep link into account takeover. Disconnect ships with it, refusing when `users.email IS NULL` so a Telegram-only account cannot close its only door (see the row above, its sibling). Code-complete: migration `00018`, both repository ports, `TelegramLinkService`, the link-nonce branch in `HandleStart`, the five guarded routes and `TelegramPanel.tsx`, all reviewed and covered by usecase, HTTP and frontend tests, `docs/adr/0010-binding-a-chat-needs-a-confirm.md` written. **Walked in a browser 2026-09-09 — nine of twelve criteria pass, plus two more the walk found** (unlink refused for an account with no email; a foreign link row answers 404, not 403). **🟡, not ✅, because three criteria are not walked**: `/start` replying with the confirm instruction and no sign-up link, `/balance` answering once bound where it previously refused, and a fresh sign-up link being offered again after disconnect — all three need `/start` sent from the owner's own phone, which this walk's session did not have. Each is covered instead by a named unit or adapter test (`TestHandleStartWithALinkNonceLeavesTheBindingUnwritten` and its mutation for the first; `TestAnUnlinkedChatIsRefusedBeforeAnyServiceCall` + `TestBalanceFormatsEachAccountInItsCurrency` for the second; `TestUnlinkRemovesTheBinding` + `TestHandleStartSendsASignUpLinkToAnUnknownChat` for the third), not by a live chat. Full record: `docs/superpowers/plans/2026-09-09-telegram-account-linking-verification.md` |

## 2 · Navigation shell

| Feature | State | Notes |
|---|---|---|
| Sidebar grouped into spaces | ✅ | Which spaces appear, and in what order — rendered from the server's own filtered, ordered list, never re-sorted or re-filtered client-side. Grouping a space's own pages under its label is the row below |
| Sidebar's design 5a form — a space with several built pages renders as an uppercase group label plus one link per page | ✅ | `SPACE_PAGES` map in `Sidebar.tsx`; a space with one built page renders the identical group-label-plus-link shape, not a bare single link (the earlier single-link branch was deleted as unreachable once every remaining builtin space had two or more pages — task 10 exercised that generality for the first time when Marriage's own one-page entry (Retros) came back needing no new rendering code). Money took the grouped form once Transactions shipped a second page; Family still renders nothing at all, since the sidebar shows a builtin space only when `SPACE_PAGES` names at least one built page for it and Family's own entry has not come back since `110ab0a` (see section 7 below). A *custom* space from "+ New space" still renders as a single link — the rule keys off `isBuiltin`, not off the absence of a pages entry. Active state is computed per link via `useMatchRoute`, not `Link`'s `activeProps` — `activeProps` merges its class onto the base class rather than replacing it, which shipped an active link with both an ink and an accent color class present at once and the accent never winning the cascade (`docs/LEARNING.md` pattern 3) |
| Space visibility per member | ✅ | Money is capability-gated, Marriage is parents-only, Family is for everyone |
| Household footer with members and plan | ✅ | "Free plan" is static text, as specified |
| Modal primitive | ✅ | Native `<dialog>`; backdrop dismissal, Escape, focus trap. Slices 2–4 build on it |
| Placeholder pages for unbuilt areas | ✅ | None are left. `/` stopped using it when the interim Overview shipped (M2, before Bills); `/money/$` — the last route still pointing at it — was replaced outright by `/money/bills` when Bills shipped (commit `946630e`), not merely joined by a sibling. The component itself is unreferenced today, kept rather than deleted because Family will want it again the moment it grows a route with no page behind it yet (Marriage no longer needs it — task 10 replaced its placeholder with the real `RetrosPage`, not a stand-in). Marriage's and Family's own placeholders were both deleted with their routes in `110ab0a` — a placeholder is honest as the *inside* of a space a household already has, and dishonest as a whole navigation destination offering a page that does not exist |
| `⌘K` command palette | ⬜ | Shown in the sidebar header; no behaviour behind it |
| "+ New space" | ✅ | See Household settings below |
| Mobile-responsive layout | 🟡 | Every existing screen reflows down to 320px, same UI and structure, no redesign: `AppShell`'s sidebar becomes an off-canvas `NavDrawer` (reached through `MobileTopBar`'s hamburger) below `lg` (1024px), restoring the original two-column grid at `lg` and above via `lg:contents`; auth cards, page gutters (`PageContainer`) and modal field pairs (`FieldPair`) reflow at `sm`; full-height boxes (`Modal`, `NavDrawer`, every auth screen) use `dvh` rather than `vh` so iOS Safari's collapsing toolbar cannot hide content under it; interactive controls carry a 44px touch-target floor. Walked at 320/375/414/768/1024/1440 across every authenticated screen, sign-in, sign-up and one modal from each family (`docs/superpowers/plans/2026-08-15-mobile-responsive.md`, Task 10's own width matrix); the walk found one real failure — `BudgetModal`'s category rows overflowed their own dialog box at every width (a native `<dialog>` paints in the top layer, so `document.documentElement`'s check cannot see it; the dialog's own `scrollWidth` vs `clientWidth` can) — and it was fixed in the same task (`min-w-0` on the row's flexible name field, the same unshrinkable-flex-item class already on record for `<select>` and `BudgetStatCards`), not merely logged. Five gaps stayed under the 44px floor (four since 2026-12-25), each measured and deliberately left rather than missed: `MembersPanel`'s owner/limited role toggle (24.5px — raising it outgrows the 34px avatar beside it); the 16 `ToggleSwitch` instances across Settings and Money (23px — several sit 6–14px apart, and a larger target would make adjacent switches overlap, worse for hit accuracy than a small one); `BillRow`'s Mark paid/Archive/Restore/Undo controls (16.5px — raising them grows the stacked mobile cluster from ~89px to ~144px against a ~40px left block, and fixing it properly needs a row restructure the spec forbids); `BudgetRolloverCard`'s "Move into goal" link (genuinely inline mid-sentence, so `min-height` does not apply); and `BudgetPage`'s `‹`/`›` month arrows (raised on height only at the time; **a full 44px square since 2026-12-25**, when the Edit budget button they had to share a line with went away). One structural gap, separate from the floor: `AppShell` leaves `<main>` `inert` if the drawer is open when the viewport is resized past `lg` — hamburger and backdrop are both `lg:hidden` by then, but `<nav>` is a sibling of `<main>`, never inert, and renders normally at `lg` via `lg:contents`, so Escape or any sidebar navigation both clear it; reachable by tablet rotation. Two pre-existing `md:` breakpoints (a third, un-migrated size step) survive in `BudgetStatCards.tsx` and `FinancesPage.tsx`, left alone rather than folded into the two-breakpoint (`sm`/`lg`) convention the rest of the round follows. **Two escapes found and fixed on 2026-09-01, after the round:** the sign-up completion screen (`/sign-up/$token`), built later and never in the round's width matrix, held its auth card at the full desktop 428px inside a 375px phone and scrolled the page sideways — its currency `<select>`'s longest option is that card's wrapper's min-content width, and a grid item's `min-width: auto` floors the track it sits in; fixed with `min-w-0` on all seven auth-card wrappers (the same wrapper is copy-pasted across six files) plus `break-words` where an address or a household name is echoed back, which `min-w-0` alone does not cover. And `BudgetPage`'s month-chip/History/Edit-budget row was 9px over the viewport at 320px and flex-shrunk into two-line labels at 375px; it now wraps. And every icon that was a Unicode character became an inline SVG (`components/icons.tsx`): `⏻` on sign out rendered as an empty button on the product owner's Samsung Fold 7, which has no font covering U+23FB — `☰` and the five `✕` controls were the same bet on the same device and went with it. Re-walked at 320/375/884/1440. **A third escape, found by the product owner on an iPhone on 2026-12-12 and fixed the same day:** tapping any field, "+ Add transaction"'s amount first, zoomed the whole page in and left it zoomed after the dialog closed, so the Transactions list stayed cut off at both edges. iOS Safari does that to any focused field under 16px, and every one of the app's 61 text fields across 11 screens and dialogs measured 12.5–13.5px. One unlayered rule in `index.css` now sets `input`, `select` and `textarea` to 16px below `lg` and on any coarse pointer (an iPad in landscape is 1194px wide); a desktop with a mouse keeps the design's 13.5px. Measured in Chromium emulating an iPhone 13: 61 of 61 under 16px before, 61 of 61 at 16px after, no page wider than the screen either way. Guarded by `iosInputZoomRule.test.ts`, which also refuses `maximum-scale` in the viewport tag. Not yet confirmed on a real iPhone, because no tool here runs WebKit's zoom. The row stays 🟡: the four remaining 44px gaps and the `inert`-on-resize gap above are unchanged |

**A known fault in nine dialogs: a late save can close the wrong one.**
Someone presses Save, closes the dialog before the answer comes, and opens it
again, perhaps for another record. When the first save answers, it closes the
dialog that is now open and what was typed there is gone. It affects
`BillModal`, `GoalModal`, `HoldingModal`, `MarkPaidModal`, `TransactionModal`,
`ProposeAgreementModal`, `RetroModal`, `VisionModal` and `NewSectionModal`.
The last is the worst: its late answer opens the Propose dialog even when
nothing was reopened. The cause is `await save(); onClose()`, which runs after
the dialog has gone. `mutate(…, { onSuccess: onClose })` does not. Found
2026-12-25 while fixing the same fault in Templates. Reproduced in a test only
for `HoldingModal` (the test was not kept); the other eight are from reading the
code. None is fixed. This is a note and not a row
because it is a fault in features that already have rows, not a feature.

## 3 · Household settings

| Feature | State | Notes |
|---|---|---|
| Members list with roles | ✅ | Owner and limited, with the design's own role labels |
| Member access switches | ✅ | Calendar, Chores, Money, Marriage. Marriage is never offered to a child |
| "Off for kids by default" on Money | ✅ | A child can be granted Money access; the design's toggle is real |
| Email addresses hidden from non-owners | ✅ | Owners see them; a limited member sees the list without addresses |
| Last-owner protection | ✅ | Removing or demoting the last owner is refused inline |
| Invite a family member (modal) | ✅ | Name, role, access switches, and — since the partner-invite lobby's milestone 2 — a **channel** choice (Telegram link, email, or profile-only for a kid) instead of a bare optional email field. `availableChannelsFor` (`InviteMemberModal.tsx`) offers only what the household's flags actually allow: Telegram when `telegram_sign_in` is on, email when `email_invites` is on (see the flag's own row below), and profile-only always, since a kid's no-sign-in path writes no invite row and needs no flag. Picking Telegram submits no address at all; the modal then holds the 201 response's one-time link and hands off into the same waiting-card state the pending-invite list uses (see below), so the link is never shown a second time |
| Email invites behind a flag, off by default | ✅ | Partner-invite lobby milestone 2, 2026-09-20. New flag `email_invites` (`domain.FlagEmailInvites`), default **off**, enforced at the HTTP edge (`POST /household/members/invite` answers `409` with `EMAIL_INVITES_DISABLED` for an email-channel request while it is off) and in the UI (the invite modal never offers the option). Off because production mail cannot leave the box ([ADR 3](adr/0003-mail-stays-on-the-box.md)): an email invite would land in the operator's own Mailpit and the partner would never receive it, the same reasoning `notification_delivery` already follows — a flag that is on for something that cannot happen is a lie. The operator turns it on the day a real relay exists, with no code change. See [ADR 11](adr/0011-joining-a-household-by-knock.md). The UI half (the modal hiding the option) is not yet walked in a real browser, the same exception as the two rows above |
| Pending invites in Settings: list and withdraw (no mockup) | ✅ | Partner-invite lobby, milestone 1 (`docs/superpowers/plans/2026-09-19-hearth-partner-invite-lobby-m1.md`), walked 15 of 15 in a real browser on 2026-09-19 (`docs/superpowers/plans/2026-09-19-hearth-partner-invite-lobby-m1-verification.md`). Owners see a **Pending invites** list under Members: each invite nobody has accepted and that has not expired, as `Owner · email · Expires <date>`, with Withdraw. `GET /api/v1/household/invites` is owner-only, and a personal API token may read it. **Withdraw is `DELETE /api/v1/household/invites/{id}`: it needs a browser session (a token gets `403 SESSION_REQUIRED`) and it deletes the row**, so the emailed link then shows the invite-not-found screen. An accepted invite cannot be withdrawn (`409`). A failed withdraw (`404` or `409`) still refreshes the list, and a `409` also refreshes Members. A limited member sees no list and sends no request. At phone width only the address truncates, so the role and the expiry stay visible. **"+ Invite" opens the invite modal on Kid (the design's default); the two "Invite your partner" links (`/settings?invite=partner`, from Overview and Agreements) open it on Parent** — the final-review fix wave, re-walked 2026-09-19. Built on branch `partner-invite-lobby`; not merged or deployed yet. Milestone 2 (below) is what actually gets a partner in |
| The invite lobby: link in hand, a knock, Let in or Not them | ✅ | Partner-invite lobby milestone 2, 2026-09-20. The row above only lists an invite; this is what turns a Telegram invite into a member. Each pending row carries its `channel` and, once tapped, its `knock` (who tapped, as Telegram identifies them, and the four-digit code). `PendingInviteCard` renders the state the row itself carries — link in hand (Copy / QR / Share via `InviteLinkShare`), knocked (compare the code by eye, **Let in** or **Not them**), or admitted (a notice that outlives the row, since Admit's own refetch removes the row from the list before the mutation's `.data` would otherwise arrive — see `docs/LEARNING.md`). `usePendingInvites` polls `GET /household/invites` every 3 seconds **only while at least one Telegram invite has no knock yet**, not on every render of the list. **Get a new link** and **Not them** are the same route (`POST /household/invites/{id}/link`): both kill every earlier copy and clear any knock. **Let in** (`POST /household/invites/{id}/admit`) reports `signInSent: false`, named rather than hidden, when the member was created but the bot could not reach their chat. Not yet walked in a real browser — milestone 2's own Task 15, not run as of this doc update |
| Remove a member | ⬜ | No control in the design either; the backend supports it |
| Spaces list with audiences | ✅ | The audience is worked out, not stored: the space's visibility first, then who holds the capability it requires. Money reads "Parents" while only owners hold it and "Parents and 2 kids" once children are given Money, following the access switches in the Members card live (QA ISSUE-007, 2026-10-01: it read "Parents" whatever the switches said). A visibility the frontend does not know reads "Parents only", as the server treats it. The design's "· N pages" count is still not shown: no field backs it |
| New space (modal) | 🟡 | Everyone and Parents only work. **Custom is shown disabled** — per-space membership is not built, and the design marks custom space pages "not built" too |
| Space templates — Kids, Home, Travel, Blank | 🟡 | Offered; they set a suggested name and visibility. They create no pages, because custom space pages are out of scope |
| Currency list (`GET /api/v1/currencies`) | ✅ | One server-served ISO 4217 list — only two-minor-unit codes are offered, since `Money.String()` hard-codes two decimal places. The frontend stopped keeping its own `CURRENCY_SYMBOLS` table; this backs both this panel and the sign-up form's currency select |
| Currency and region — primary currency | ✅ | An owner edits it; a limited member sees it as text. Once the household holds investments it is locked (the Portfolio row "The primary currency is locked while the household holds investments"), and since 2026-10-01 an owner is told so **before** Save: the field is replaced by the currency as text and one line saying why, read from `primaryCurrencyLocked` on `GET /household` (QA ISSUE-012). The 422 stays for every other caller |
| Currency and region — show second currency | ✅ | The toggle only — whether the second currency is shown. What it *is* is the row below |
| Currency and region — choose the second currency | 🟡 | No control exists to pick *what* the second currency is. A household that enables the toggle cannot choose what to compare against. Self-serve sign-up sets a household's second currency equal to its primary and leaves the toggle off, which makes this gap reachable by any stranger who signs up, not only Andreas & Christine. Since 2026-10-01 (QA ISSUE-008) such a household is no longer offered "Show SGD equivalents" beside an SGD primary currency: when the second currency equals the primary, or is empty, the row reads "Second currency: None set" and has no switch. The chooser is still not built, and `PATCH /household` still accepts `showSecondaryCurrency: true` for such a household |
| Currency and region — FX rate | 🟡 | The mode is stored and editable, but the rate itself is a fixed table. A live provider drops in behind the existing port |
| Currency and region — time zone (no mockup) | ✅ | 2026-10-01. The last row of Settings' Currency & region card (`TimeZoneRow.tsx`): a select of the zones the browser knows, each with its current offset, and a Save; under it, today's date in the zone on screen. `PATCH /household` takes `timezone`; a limited member sees the zone as text. The list always contains UTC and the stored zone. Walked 2026-10-01 at 1280px and 375px: saved `Pacific/Pago_Pago`, watched every date on the Money and Marriage screens move to 30 September while the browser and the server were on 1 October, then saved `Asia/Singapore` and watched them move back |
| One calendar per household: the stored time zone decides "today" everywhere (no mockup) | ✅ | 2026-10-01, [ADR 12](adr/0012-one-calendar-per-household.md), fixing QA ISSUE-002 to ISSUE-006. `households.timezone` (migration `00022`; existing households set to `Asia/Singapore`, a row written without one gets `UTC`). `domain.TodayIn` turns the clock and the zone into the household's date, and is called in two places only: the HTTP auth middleware, which puts it on `Scope.Today` for a session and a token alike, and `TelegramCommandService` for `/spend`. Every "today" a handler passes is that day: holdings (purchase, price, income), the ledger's default month, Bills, Retros, Goals, Budget, the portfolio report, the net worth trend, an account's opening balance and Vision's year. The frontend computes the same day from `me.household.timezone` (`lib/householdDate.ts`), never from the browser's zone: seven date forms, Budget's and Overview's month, the ledger's "Today" heading, the Bills "All caught up" month, the next-retro card, the setup checklist and Vision's year. Walked 2026-10-01 with the household on `Pacific/Pago_Pago` (30 September) while the browser and the server were on 1 October. **Known limits, all deliberate:** the daily digest still uses the install-wide `NUDGES_TIMEZONE`; a household whose stored zone cannot be loaded gets a 500 on every request and needs a database edit; a member in another zone sees the household's date, not their own |
| Notifications — bill due reminders | 🟡 | The preference is stored, served and editable end to end; **nothing sends the reminder.** `usecase.Mailer` has three methods — magic link, invite, sign-up — and no caller reads `notification_preferences` to mail anything. Nothing in this codebase runs on a clock either: the only cron anywhere is the box's nightly backup. The design's own copy promises delivery, not a switch — "Bill due reminders (3 days before)" |
| Notifications — overspend alerts | 🟡 | Same gap as the row above: stored and editable, never sent |
| Notifications — monthly retro reminder | 🟡 | Same gap as the two rows above: stored and editable, never sent. Retros itself is built now (section 6), so this row has something real to remind a household of — the gap is only that nothing in this codebase runs on a clock |
| Notifications — weekly family digest | 🟡 | Same gap: stored and editable, never sent |
| Retention pruning (scheduled, and `adminctl prune` by hand) | ✅ | No UI. Since 2026-10-14 the API prunes itself once a day on every box, Telegram or not: `RetentionService` deletes `signups`, `telegram_link_requests` and `magic_links` that were used or lapsed more than 30 days ago, `login_attempts` older than 30 days, and invites nobody accepted that lapsed more than 30 days ago. Since 2026-10-16 it also deletes API tokens and sessions revoked or expired more than 30 days ago, except each person's most recently used session in a household, which the admin directory's "last active" reads. Accepted invites and `admin_audit_log` are kept. `cmd/adminctl prune --older-than=<days>` is the same service by hand, and anything under seven days is refused so a prune can never clear a live lockout. The unknown-address failure count is indexed (`login_attempts_email_at_idx`), and every failure list reads at most the newest ten. Checked on a built image with Telegram off: the start-up prune removed each old row and kept the recent, live, pending and accepted ones |
| Per-household limits on stored data (no mockup) | ✅ | 2026-10-16, [ADR 13](adr/0013-per-household-limits-on-stored-data.md). What one household can store is capped: 3,000 transactions in a month and 100,000 in total; 200 each of accounts, categories, goals, bills, holdings, spaces and agreement sections, archived ones included; 200 budget templates (since 2026-12-20, then called saved budgets), which are deleted rather than archived, so deleting one frees its place; 20,000 each of goal contributions, bill payments, holding buys and sells, valuations, income, retro actions and agreement proposals; 30 members, 20 pending invites, 20 active API tokens. Names are limited to 80 characters, a transaction description to 200, notes to 500, a holding unit to 20, each also held by a database `CHECK`. Budgets can be saved from January 2000 to two years ahead. A reached cap answers `409 LIMIT_REACHED` naming the thing and the number (the month, for the monthly cap), which every create form already shows; text inputs stop at their limit; the Telegram bot explains both instead of saying "try again". A keyed retry whose first attempt landed is still answered "already saved" at the cap. The checks run in the services, after every route guard, through the `HouseholdUsage` port. Tests: the domain numbers, each count against Postgres, each service at and one below its cap, `TestEveryCappedTextFieldAnswers422NotA500` over 28 field-and-route rows (the saved-budget name on POST, PUT and PATCH since 2026-12-21), `TestTheCapNeverAnswersBeforeTheGuards`, and the bot replies. Walked 2026-10-17 in a browser: at 200 accounts the account form shows "This household has reached Hearth's limit of 200 accounts. Archived accounts count towards it."; at 3,000 September transactions the transaction form shows "September 2026 already has 3,000 transactions, the most Hearth keeps for one month."; at 20 pending invites the invite form names that limit; the description box stops at 200 characters; and a normal session (every page, a transaction, a goal contribution, a bill payment) shows no limit message and no console error. **Not covered:** many households each within their own caps; the disk alarm in `deploy/PROVISION.md` §12 watches for that |
| Per-household request limits and time limits (no mockup) | ✅ | 2026-10-17, [ADR 14](adr/0014-per-household-request-limits-and-time-limits.md). Each household has a request allowance of 60, refilling at 10 a second, with at most 4 requests running at once and up to 56 more waiting their turn for up to 5 s; beyond that the API answers `429 RATE_LIMITED`, "This household is sending too many requests. Wait a few seconds and try again.", with `Retry-After`. The app shows that sentence, on its loading screen too. It runs right after the session check on every signed-in route, so `401` still comes first and `429` before every other guard. Every request has a 15-second deadline (`503 TIMEOUT`, "Hearth took too long to answer. Try again in a moment."), every query on the request pool 5 seconds, Go's write 20 s and nginx's wait 30 s, innermost first. nginx reuses up to 16 connections to the API, dropping idle ones at 60 s before Go's 90 s. The daily prune and `adminctl` run on their own 2-connection pool with 60 s per query. `hearthctl transaction import` sends 5 rows a second and waits out a `429`, resending the same keyed row. Tests: the limiter (refill, the line, a caller who leaves, the idle sweep, a clock stepping back, overlap under a barrier), `TestEverySignedInRouteIsHouseholdLimited` over 102 routes, `401` before `429` before `403`, the limits checked against the home screen's 11 calls and the pool, the timeout chain and the idle pairing read from `web/nginx.conf`, real-Postgres statement timeouts, and the import's pacing and retries. **Not covered:** many households at once, which the sign-up limits bound |
| Connected accounts | ⬜ | Belongs with Money. Note that automatic bank sync is not available to an app like this — see Money below |

## 4 · Overview (home)

`/` is a real page as of the interim Overview (M2), and now carries six of
the design's **seven** cards (counted directly off `design/Household
Dashboard.dc.html`'s own Overview screen — the money row of four, the
Marriage "Next retro" card, "This week" and "Vision 2026"; the header's own
"+ Add" button is not a card) — three from Money (net worth, budget, goals),
one more from Bills (next bill) and two from Marriage (next retro, Vision
2026) — plus a setup checklist and a limited-member panel the design does
not draw. The Vision check-in strip (design's own line inside the Next retro
card, not a card of its own, so it does not add to the seven) is built too.
The one remaining card ("This week" agenda) needs Family, which does not
exist yet — so this section is no longer mostly ⬜, and the page grows into
the designed Overview rather than being replaced.

| Feature | State |
|---|---|
| Net worth card | ✅ — the figure, the not-computable case, and the month-to-date change badge, by reusing Finances' own card. The design's own Overview tile (`design/Household Dashboard.dc.html:305`) draws exactly three stacked lines — label, figure, change — and nothing else, in every iteration of the file; the only "Assets & liabilities" block anywhere in the design is a separate sibling card on the Finances page, which this product already builds as its own row below. There is no version of the Overview tile that was ever meant to carry a breakdown, so there is no gap left to name here |
| July budget card — percentage used | 🟡 — percentage used plus the two figures behind it, and "No caps set yet" with a "Set a budget" link for a month with no caps, even when an income is typed. When every cap is 0 it shows the two figures without a percentage. No sparkline. Owner-only: `GET /budgets/{month}` is `requireCapability(money)` **and** `requireOwner` |
| Next bill card | ✅ — the next-due bill's name, amount and due date (or the overdue/autopay state in its place), reading `useBills`, the same hook and cache entry `/money/bills` itself uses |
| Goals on track card | ✅ — the real `X of Y on track` figure and the next dated goal beneath it, reading `useGoals`, the same hook and cache entry `/money/goals` itself uses. A household whose every live goal is achieved reads "All goals reached": an achieved goal is counted in neither `datedCount` nor `noDateCount` and is never `nextGoal`, so all three clauses were null at once and the card painted its heading over blank space (`docs/LEARNING.md`, the zero-render pattern) |
| Next retro card with carried-over actions | ✅ — shows the current month's retro (draft or finished), or the startable month as a prompt, plus its OPEN action count beneath. `GET /retros` carries both `actionCount` (the total) and `openActionCount` per row; the card reads the latter, the design's own "carried-over actions" figure. Shipped 🟡 first (Task 15, reading the total instead, which overstated outstanding work on a fully-ticked retro) — closed end to end (SQL subquery through the zod schema), leaving `RetroHistoryList`'s own "K actions, ticked or not" row reading the total it is supposed to |
| Next retro card shows last month's still-open draft on the 1st | ✅ — built 2026-10-01 (product-owner decision 4 of `docs/superpowers/specs/2026-10-01-hearth-household-calendar-design.md`). The card shows, in order: this month's retro; else last month's retro while it is still a draft; else the prompt to start the month the server offers. Read as "whenever this month has no retro and last month's is a draft", not only on the 1st. Only last month's draft is brought forward, never an older one. A draft on the card links to the Retros page ("Continue September retro"); before this, a retro shown on the card had no link at all. No API change: `GET /retros` already lists last month. The Retros page still offers "Start October retro" beside the open September draft: the card names what needs attention, the page offers everything that can be done. Walked in a real browser on a separate stack: September draft open on 1 October, card read "September retro · In progress · 1 action for October · Continue September retro", the link reached the page and the draft opened |
| Vision 2026 card | ✅ *(`VisionCard.tsx`, Vision spec's task 13 — a row this table never carried until now, though the section's own intro paragraph had already counted it among the seven cards since the Vision reconnaissance. Renders one line per pillar, in `position` order, each showing that pillar's FIRST measure with its live figures, not the design's own three flat commitment lines ("1 weekend away per quarter" etc.) — a third shape the design never says how to store (spec decision 3). A pillar with no measures falls back to its own name; a measure with `hasFigure: false` shows its label and no number. Omitted entirely — not an empty quotation — for a year with no vision yet (`version: 0`); Overview's setup checklist is the surface that names what is missing, not this card)* |
| Vision check-in strip | ✅ *(inside `NextRetroCard.tsx`, Vision spec's task 13 — "Vision check-in: 2026 theme — "…"", gated on the theme being non-empty, which a version-0 year always sends as `""`, so the strip and the card agree about when there is nothing to show without a second, separate check)* |
| "This week" agenda | ⬜ | **Stays ⬜, deliberately, though the thing it reads is now 🚫.** It is the seventh and last of the design's Overview cards, and it reads Family's calendar — deferred out of this release on 2026-09-07 (§7). The owner deferred the calendar, not this card, so moving this row by inference would be the map making a scope decision nobody made. Practically: **Overview closes this release at six of seven cards**, and this row is unstartable until §7 reopens |
| "+ Add" quick-create menu | 🟡 — four of six entries now live: Transaction, Account, Savings goal and Bill. Transaction and Bill are both disabled with their reason until an account exists — a bill needs a pay-from account the same way an expense needs a from-account; Savings goal has no such precondition (Goals decision 6 — there is no funding-source account to require). Calendar event and Marriage retro still join it in the change that builds each |
| Setup checklist (no mockup — see below) | ✅ — four steps since 2026-09-19, when "Invite your partner" joined (partner-invite lobby milestone 1, walked in its verification file) |
| Limited-member "amounts are hidden" panel (no mockup — see below) | ✅ |

The "+ Add" menu offers Transaction, Account, Bill, Savings goal, Calendar
event and Marriage retro — four of six are live (see the row above). Neither
remaining entry is still blocked on a missing space the way both once were:
`/marriage/retros` exists now, the same way `/money/bills` existed before its
own menu entry was wired in, so a Marriage retro entry is buildable today
without waiting on anything else. Calendar event is the one still waiting —
on Family.

Two rows above have no mockup of their own. The **setup checklist** has four
steps: create your household, add an account, set a budget for the current
month (done once the month has at least one cap; an income alone is not a
budget), and invite your partner. It is built from data the page already
fetches. It disappears at four of four, so an established household is not
shown a permanent chore list, and it never renders for a limited member, who
can do none of it. The partner step arrived with the partner-invite lobby's
milestone 1 (2026-09-19). Before that, an emailed invite wrote only to the
`invites` table, which nothing read back, so the step could only have ticked
after the partner accepted. `GET /household/invites` is what lets it say "sent":
with an owner-role invite pending the step reads "Invite sent — waiting for your
partner" with a **See invite** link to Settings. Without one it shows **Set
up**, which opens Settings with the invite modal already on **Parent**
(`?invite=partner`), so an owner who only types a name and an address invites
a co-owner, not a Kid. It ticks at two owners.
Limited members and limited invites never count toward it. The
**limited-member panel** exists because Overview is the only page every member
reaches: a limited member holding `money` gets no summary, no budget card and
no checklist, and without it saw a page with nothing on it at all (found in the
browser walk, `2026-07-31-hearth-interim-overview-verification.md` criterion 9).

## 5 · Money

All five features are built — Budget's own history modal is whole except for
Export CSV, and Goals is whole except for the funding-source account the
design draws and decision 6 deliberately drops. Bills is the last of the
five to ship: recurring bills on a one-off/monthly/quarterly/yearly cadence,
marked paid by writing a real expense transaction so Budget, Spending by
person and net worth all move, archive and restore, undo, and a
subscriptions rollup. This is still the largest area, and every task on it
is code-complete, reviewed clean, and walked — Task 18's own 15-criterion
browser walk ran 2026-08-10 and passed 15 of 15, so "built" here means the
code *and* a walk confirming it. All five Money features are now walked.

**Finances**

| Feature | State |
|---|---|
| Net worth with 12-month trend | ✅ — the twelve-month series, the newest-bar-equals-headline guarantee and the month-to-date change badge, walked in a real browser (Task 8, 2026-08-19). A fix round the same day closed the one gap the walk found: Overview's change badge (`▼ 6.0% this month`) wrapped mid-phrase at 360px and 320px because it rendered inline beside the 30px figure; it now renders as its own line underneath whenever the caller passes a changeNote (Overview), matching the design's own Overview tile, while Finances' bare `▼ 6.0%` (no changeNote) stays inline as it always did. Confirmed clean at both widths and pinned by a structural test (`NetWorthCard.test.tsx`) so it cannot silently regress to inline |
| Assets and liabilities breakdown | ✅ |
| Accounts by owner, with SGD/IDR split | ✅ |
| Recent transactions strip | ✅ |
| Link account — step 1, choose source | ⬜ |
| Link account — step 2, authorise | ⬜ |
| Link account — step 3, details and ownership | ⬜ |
| Manual account entry | ✅ |
| Archive and restore | ✅ |
| Custom account types | ⬜ |
| A ceiling on every amount a person enters (no mockup) | 🟡 — `domain.MaxAmountMinor` (1e14 minor units: S$1 trillion, Rp 1 trillion) and `domain.CheckAmountWithinLimit`. Every write path refuses more with 422 `AMOUNT_TOO_LARGE`: transactions (amount and amount received), account opening balance, bills (create, edit, mark paid), budget caps and expected income, goals (target, planned monthly, starting balance, contribution), holding events, prices and income; the web forms, `POST /transactions`, `hearthctl` CSV import and Telegram `/spend` all reach it. Walked in a real browser 2026-10-01. Built because one expense of int64 max was accepted and every money page of that household then answered 500 (QA ISSUE-001). **One gap closed 2026-10-01, two remain.** *Closed:* a holding's quantity × unit price could overflow with both figures inside the ceiling (100,000 units priced at S$1 trillion each); the price was stored, `POST …/valuations` answered 500 and `GET /holdings` answered 500 from then on. Now every write to a holding's events or prices is checked **before it is stored**, under the holding's row lock: the most the holding ever held × every recorded price (native and household-currency) must stay within `MaxAmountMinor`, or the write is refused with 422 `HOLDING_VALUE_TOO_LARGE` and nothing is written (`domain.CheckHoldingValueWithinLimit`, `HoldingService`'s `holdingRule`, `HoldingValuationRepository.UpsertWithFold`; design `docs/superpowers/specs/2026-10-01-hearth-holding-value-limit-design.md`). It is deliberately strict: it refuses some pairs no read multiplies (a large quantity sold long before a high price was recorded). Both orders walked in a real browser 2026-10-01 (quantity then price, price then quantity, and deleting a sale). *Still open, both named in the comment at the constant or in LEARNING:* (1) A row stored before either rule existed still breaks reads, and a holding already past the limit refuses every write except the repair (delete the purchase, or re-enter that day's price lower). Nothing here repairs old rows and **production has not been checked for one**: the read-only audit SQL in that design must return zero rows before this is deployed. The database CHECK constraints for the per-amount ceiling wait on that audit and are not built. (2) The ceiling is per amount: tens of thousands of rows at the ceiling in one account still overflow its balance, and the read then fails rather than showing a clamped total. |
| Refuse a future-dated transaction, bill payment or goal contribution (no mockup) | ✅ — built 2026-10-01 (product-owner decision 2 of `docs/superpowers/specs/2026-10-01-hearth-household-calendar-design.md`, point 6 of [ADR 12](adr/0012-one-calendar-per-household.md); closes the date half of QA ISSUE-013). A recorded fact may not be dated after the household's today; a plan may. `TransactionService.Create`/`CreateOrReplay`/`Update`, `BillService.MarkPaid` and `GoalService.AddContribution` each take the household's today and answer `422 INVALID_DATE`, "That date is in the future.", the answer holdings already gave (one error, `domain.ErrDateInFuture`, one helper, `usecase/fact_date.go`). Every channel goes through those services: the browser, `hearthctl add` and its CSV import, and Telegram, whose row is dated today by the server. Existing rows stay; an edit is checked only when it changes the stored day, so a row dated after today can still have its description corrected. Plans are untouched: a bill's next due date, a goal's target month, a budget month. The forms have no rule of their own and show the server's sentence. Walked in a real browser: each of the three refused dated tomorrow with nothing written, saved dated today, and followed the household's zone rather than the browser's when the zone was moved a day behind. **Not walked:** the real `hearthctl` binary against a running stack; the token path it uses is pinned by a Go test |
| Warning in Settings before a primary-currency change strands every account | ⬜ *(budget caps have one since 2026-12-25: "Budget caps keep their numbers. Check them after changing currency."; accounts still have none)* |

**Cashflow — is the household leaving money over?** Six rows the design does
not draw, from `docs/superpowers/specs/2026-10-25-hearth-cashflow-design.md`.
The owner's rule is "leftover money": money in minus money out, with a
quarterly or yearly bill spread over the months it covers. Walked in a real
browser on 2026-10-25 against a freshly seeded household.

| Feature | State |
|---|---|
| Cashflow — monthly view (no mockup) | ✅ — `/money/cashflow`: a chart and a table of money in, money out, left over, kept and the light for each month, with a yearly bill's share spread across the months it covers and a transfer into a loan counted as money out. Walked: numbers move on add, a S$2,100 yearly bill paid on 20 Sep shows S$175 in Sep and in Oct, and the ledger's "Spent in September" reconciles with Money out. At phone width (375px) the table drops its Money in and Money out columns so Left over, Kept and Light fit without scrolling sideways (closed by the 2026-10-25 design review; before it, those three columns started off-screen). |
| Cashflow — yearly view (no mockup) | ✅ — calendar years with a year picker back to the oldest year that has a transaction: "kept so far" beside the same months of last year, and "heading for" the full year. Read from `GET /cashflow?year=`. |
| Cashflow light with reasons (no mockup) | ✅ — green, yellow, red or grey, each with the reasons it is that colour, from `domain.JudgeCashflow`. It never goes above yellow on two data rules: `short_average` while fewer than three of the last three finished months can be counted, and `spending_not_checked` while the last finished month or any averaged month has not been through the "spending under half of usual" check (it needs three solid months before a month, unless the month was confirmed). In practice a new household can first reach green with six finished months. Found in the walk (one finished month of S$94.50 read "On track") and in the final review (three finished months with a sparse last one still read green). A bill with no exchange rate warns with its own sentence (`billUnconvertible`) instead of claiming it is larger than the usual left-over. |
| Not-enough-data rule with "Looks right, count it" (no mockup) | ✅ — a finished month with no income, spending under half of usual, or an amount that could not be converted goes grey and drops out of every average. "Looks right, count it" clears the first two for that month ("Counted by Andreas on 25 Oct 2026") and Undo reverses it; stored in `cashflow_month_confirmations` via `PUT`/`DELETE /cashflow/confirmations/{month}`, owner-only. |
| Cash cushion (no mockup) | ✅ — months of usual money out that the household's `cash` accounts would cover, to one decimal. Shown as "—" with a reason, never as 0, when there is no cash account, no solid month to average, or an account cannot be converted; the light cannot be green then. |
| Open the ledger at a month from a link (no mockup) | ✅ — `/money/transactions?month=2026-09`; a month in the Cashflow table links there, and the ledger's "Spent in September" reconciles with Money out before spread bills and loan transfers. |
| Cashflow — how money out adds up from the ledger (no mockup) | ✅ — click a month in the table and its detail opens a worked sum, built by the server beside the totals so the screen never re-adds: Spent in the month (the ledger's figure), minus a yearly bill paid that month, plus the month's share of each spread bill, plus loan repayments, equals Money out ("= Money out so far" for the current month, whose share note reads "Month 2 of 12 of the yearly bill paid 20 Sep 2026"). Every line has a plain-words note, and "See September's N transactions" links to the ledger at that month. A month with nothing to add up still shows "Spent in <Month>", then "= Money out", then "No yearly bills spread and no loan repayments in this month."; the sum is hidden only for one with an amount that could not be converted, rather than showing a total that disagrees with the row. A Go parity test asserts the sum's total equals the row's Money out. Walked 2026-10-25: September reads S\$5,194.50, −S\$2,100.00, +S\$175.00, +S\$800.00 = S\$4,069.50, and the ledger's "Spent in September 2026" shows the same S\$5,194.50. |

**Portfolio — investment holdings.** Twelve rows the design does not draw at
all: `design/Household Dashboard.dc.html` shows "Investments & CPF" only as a
slice of the net-worth breakdown, so there is no portfolio screen anywhere in
it. These are added under this file's own rule for work the design does not
describe. Milestones 1 and 2 of
`.claude/prds/investment-portfolio-tracking.prd.md`; net worth (milestone 3)
and the moomoo import (milestone 4) are **not** listed as ⬜ rows here, because
the PRD is a plan rather than the design this file measures against — they
arrive as rows when they are built.

| Feature | State |
|---|---|
| Portfolio page — holdings with position, cost and market value | ✅ — `/money/portfolio`, behind the same money+owner guard as the ledger (a table whose every figure is money reads as broken with all of them blanked, so a limited member is refused outright rather than served a page of holes). Walked 2026-09-12: 100.5g + 99.5g of gold read back as exactly `200 gram`, cost S$21,990.00, worth S$26,000.00 at S$130/g |
| Holdings in an investment account, with fractional quantities | ✅ — `domain.Quantity` is an int64 count of billionths, so 300.5 grams and half a share are both exact and `float64` never enters the path. Valuation multiplies through a 128-bit intermediate (`math/bits`), because the int64 version refuses an ordinary Indonesian position: 10,000 shares at Rp 10,000 is 1e19, past the int64 ceiling of 9.223e18 |
| Purchases and sales, with average-cost basis | ✅ — a disposal takes its cost out of the pool in exact proportion, so it never moves the average; an acquisition does. Realised gain uses the average **at the time of that sale**. Same-day events fold in the order they were recorded, fixed by `ListHoldingEvents`' `ORDER BY (occurred_on, created_at, id)` — on identical events, buy-then-sell realises 750 where sell-then-buy realises 1000, so that clause is a contract, not a preference. Overselling is refused inside the write's own transaction (`InsertWithFold`, `SELECT … FOR UPDATE`), and so is deleting a purchase a later sale was costed against |
| Dated valuations — one price per holding per day | ✅ — re-entering a day's price replaces it rather than joining it, so no report has to choose between two rows for one day. A future date is refused (`ErrHoldingDateInFuture`): latest-price lookups order by `as_of`, so one price mistyped as 2030 would outrank every real one forever — demonstrated live during the walk before the guard existed, as "Worth now S$49,450.50 as of 2030-01-01" |
| Archive and restore a holding | ✅ — a holding is never deleted: its events and valuations reference it, and a sold-out position is still part of the year's realised profit. An archived holding still reports what it held, rather than zeros |
| Holdings are **not** in net worth | 🟡 — deliberate, and the gap is the point. Milestone 1 keeps holdings out of net worth and the twelve-month trend; the page says so on its face, reading a `notInNetWorth` flag from the server rather than hardcoding the sentence. Folding them in is milestone 3 and needs its own decision about whether an investment account also carries uninvested cash (PRD open question 7). Walked: net worth read S$11,425.50 before and after S$26,000 of gold was recorded |

| Period report — profit per holding, per quarter / half-year / year | ✅ — `/money/portfolio/report`. Total return split three ways, each end of a period measured as (market value − cost of what is held), so **buying more can never read as profit**: a purchase adds the same amount to both sides and moves the figure by exactly zero. Walked 2026-09-12: gold up S$495 unrealised, S$1,000 realised, S$45 income, S$5 fees, total S$1,535 |
| Dividends and fees, recorded against a holding | ✅ — their own table, deliberately not a third `holding_events.kind`: income changes neither what is held nor what it cost, so folding it through the average-cost pool would make every disposal after a dividend realise the wrong number. Both kinds stored **positive**; the report subtracts fees. Brokerage on a trade needs no row — an acquisition already records the whole amount that left the bank |
| A period that cannot be valued blanks **per component**, with a reason | ✅ — unrealised and the total blank; realised and income still report, because no price is involved in either. A boundary price must be dated inside the period it closes (a March price is not what June was worth) and a boundary holding nothing needs no price at all. Walked: a holding with trades and no price showed "—" plus the sentence, and S$20.00 realised beside it |
| Bar chart comparing periods over time | ✅ — hand-built inline SVG, no charting dependency (the third in this codebase to make that call). Grouped by period, one bar per holding; losses below a zero baseline; a figure that cannot be known draws **no bar**, never a zero-height one. Q/H/Y toggle, and the window length is the server's (6/4/3) so the browser holds no second copy of the rule |
| Every figure in the household's own currency, with the native beside it | ✅ — the fold carries two cost pools rather than converting afterwards. Two lots of the same USD stock bought at different exchange rates blend to an SGD cost per unit that is neither rate, so no single rate applied to the USD figure reproduces it. A US stock flat in USD while SGD strengthened reports a loss, which is the figure that answers "did this make us richer" |
| The primary currency is locked while the household holds investments | ✅ — every holding event records its cost in the currency the household kept books in at the time, and nothing in the data can restate it. Changing it would strand every holding, making the portfolio page throw on load — the only screen that could fix it. Refused at the edit instead, archived holdings counted; a household holding nothing still chooses freely. Settings shows the lock up front since 2026-10-01 (§3, "Currency and region — primary currency") |

**Known gap, recorded rather than built:** a recorded price cannot be deleted.
There is no `DELETE /holdings/{id}/valuations/{id}` route (this paragraph used
to say there was; `router.go` registers none) and no screen for one; only the
repository method `HoldingValuationRepository.Delete` exists, with no caller.
Correcting a price for the *same* day works — that is the upsert — so the
common case is covered; a price recorded against the *wrong* day cannot be
removed at all.

**Known gap, found in the browser walk on 2026-09-12:** the chart puts every
holding on one linear axis, so a single holding of a wildly different size
flattens the rest. A test position costing S$123 billion beside a S$1,495 gold
bar left the gold's bars as a one-pixel sliver on the zero line — the chart was
arithmetically right and visually useless. Households whose holdings are within
an order of magnitude of each other are unaffected, which is most of them; the
fix when it is needed is a per-holding axis or a log scale, and both are a
design decision rather than a bug fix.

**The 12-month trend shipped 2026-08-19, and the note that used to sit here
was wrong.** It used to say the trend "needs balance snapshots: a second
table, and a separate decision about when a snapshot gets written." It never
did, and nobody had checked that claim against the code: balances in this
product have always been derived from the transactions ledger, the same way
`ListAccounts` computes today's balance on every read
(`api/internal/adapter/postgres/queries/account.sql`). The trend is the same
idea walked back twelve months — `ListAccountMonthlyMovements` sums each
account's transactions by calendar month, and
`AccountService.trend` (`api/internal/usecase/networth_trend.go`) subtracts
each month's delta from today's live balance to get that month's figure.
Every bar is recomputed on every `GET /accounts`; nothing is written or
scheduled. The trade-off this buys — history is not frozen, so an account's
past bars move if you edit an old transaction, and every month is converted
at today's FX rate rather than the rate that held at the time — is spec
decision 1 and decision 2 of
`docs/superpowers/sdd/2026-08-19-net-worth-trend/`, not a gap. The browser
walk that shipped this also found and closed a real, if narrow, defect: the
change badge wrapped mid-phrase on Overview at mainstream mobile widths —
see the row above for what broke and how it was fixed. `docs/LEARNING.md`
records the lesson behind the wrong constraint: a document that states an
implementation constraint without citing the code that imposes it is a claim
the next reader will believe rather than check.

**Archive and restore is not drawn anywhere in the design.** There is no
remove control on the design's own account form or accounts list. An account
is never deleted — archiving stamps a timestamp, and a "Show archived" view
lists archived accounts with a restore action, so a mistake is recoverable.

**Custom account types and the primary-currency-change warning are deferred,
not missing by accident.** Five fixed types (`cash`, `investment`, `property`,
`loan`, `credit_card`) cover the design's own breakdown bars; a household
that wants something more specific, like "Gold savings" or "Arisan", names it
in the free-text nickname on a `cash` account instead. Custom types would also
need to be seeded at household creation, which reaches into the self-serve
sign-up provisioning transaction for a feature nobody has asked for yet — the
wrong trade today. The currency-change warning belongs to the Settings
screen: an owner changing the household's primary currency can strand every
account with no exchange rate to the new one, and the design has no copy or
control for warning them first. The state it would prevent is visible and
reversible without the warning (the screen already says when no account can
be converted, and changing the currency back restores the figure), which is
why this is deferred rather than treated as a defect.

**Link account — steps 1 and 2 of the design's chooser will not be built as
drawn.** SGFinDex access to real bank data is restricted to licensed
financial institutions (see the bank-sync note below), so the design's
"Connect a Singapore bank" card can never turn on. A chooser with one
permanently dead branch teaches nothing, so `+ Add account` opens step 3's
own form directly — built and counted as *Manual account entry* above, not as
a separate "step 3" row, since it is the same shipped modal under a different
name.

**Automatic bank sync is not buildable here.** SGFinDex access is restricted to
licensed financial institutions. The design's Singpass flow will be shown
unavailable; accounts arrive by manual entry or file import, behind a port that
a real aggregator could later fill.

**Transactions**

| Feature | State |
|---|---|
| Full ledger with filters | ✅ — a transaction dated on its account's opening date now moves the balance and net worth: the opening balance is the figure at the *start* of its day, so the balance sum filters `occurred_on >= opening_balance_as_of` and the ledger's before-marker flips to strictly-before (`<`) to match. Was 🟡 from the Transactions merge until the finance-fixes round closed it; see `docs/superpowers/specs/2026-07-30-hearth-finance-fixes-design.md` decision 1 and `docs/LEARNING.md` pattern 13 |
| Inline category editing | ⬜ |
| Add transaction (modal) | ✅ |
| Export CSV | ⬜ |

**On a phone the ledger's filters fold behind a "Filters" button** that shows
how many are on (design review, 2026-10-01). Stacked full-width, the five of
them filled the first screen and pushed every transaction below it. From the
`sm` width up nothing changes: the button is gone and the filters always show.

**Full ledger with filters and Add transaction share one modal, add and edit
alike** — the same `TransactionModal` Task 15 built, opened blank for a new
row (its own test: blank fields, POSTs on save) and opened populated for an
existing one clicked from the ledger. That click-to-edit path is also the
only caller `PATCH /transactions/{id}` has, and its own Delete control
(behind an in-page confirmation, never `window.confirm`) is the only caller
`DELETE /transactions/{id}` has. The ledger itself covers all five screen
states the spec's section 7.1 names: first run, filters matching nothing
(deliberately different copy from first run, so a household that filtered to
nothing doesn't think its ledger was wiped), transactions excluded from the
month's spend for want of an exchange rate, a row dated before its account's
opening balance (naming the account, since a transfer can predate one side
and not the other), and a disabled Add button when the household has no
accounts yet to attach a transaction to. "Load older transactions" appends a
second page held in local state, separate from the reactive first page —
editing or deleting a row that lives on an appended page patches or removes
it there directly, so a correction made on an older page is not left showing
its stale, pre-edit value.

**The month the header names and the month the ledger lists are the same
month, and always were meant to be.** `handleListTransactions` says so in its
own doc comment — the ledger and the two figures above it "are one screen and
must describe the same month" — but `parseTransactionFilter` defaulted only the
summary's month and left `filter.Month` zero, which means every month, so the
screen read "0 in August 2026" above ten July rows. The default now applies to
both halves. `month=all` is the one deliberate way out and widens the **list**
only: the summary still answers for one calendar month by construction, so the
screen drops its count and names the month beside the spend figure rather than
printing either over rows they do not describe. The Month control opens on the
month the response named (it opened blank, which Chrome draws as a row of
dashes reading like a broken control), and an empty current month gets its own
state — naming the month, offering "Show every month" — instead of the
first-run panel, which only the widened view can honestly show.

**Inline category editing and Export CSV are the two pieces of the design's
Transactions screen still unbuilt, for different reasons.** Changing a
transaction's category today means opening the same edit modal used for
everything else, not clicking the category text directly in the ledger row —
a second control for the one field the modal already edits is more surface
for the same outcome, so it is deferred rather than missing by accident.
Export CSV is deferred for a structural reason (the transactions spec's
decision 7): `apiFetch` is the only way the frontend talks to the server and
throws on an ok response it cannot parse as JSON, so a CSV download needs its
own non-JSON response path out of the frontend, with its own guard and its
own test. Building the file client-side from what the ledger has already
fetched was rejected for the same decision: with keyset pagination, that would
silently omit every row past the first page and produce a file that looks
right but isn't.

**Categories**

| Feature | State |
|---|---|
| Category list, seeded on first use | ✅ |
| Rename, create and archive a category | ✅ |
| Create a category from any picker (no mockup — see below) | 🟡 *(not tried on a real phone or with a screen reader)* |

**The list, the seeding, and editing are all built.** The starter set of
thirteen categories (`domain.StarterCategories()`) is created the first time a
household's list is read **or a category is created**, whichever comes first,
and not when the household is made. Renaming, creating, archiving and restoring
happen in the rows of the Budget page, for expense and income categories alike.
There is no separate "Edit categories" screen. A name already in use is refused
whatever its capitals, archived and income categories included.

**A new category can also be made where one is needed (2026-12-25).** The
category field in the transaction form, the bill form and "Sort these" is one
that filters as you type (`CategoryPicker.tsx`). Text that matches nothing
offers "Create …"; the name of an archived category offers "Restore …". While
the list is open a line above it says "Type a new name to add a category.",
because testers who only opened the list did not find this. The
new category is real at once, even if the form is then cancelled. A form will
not save while the field holds text that names no category, so nothing is
quietly saved as uncategorised. Before this, a household looking for its own
category in the transaction form had to know to go to Budget, open Edit budget
and look at the end of a dropdown.

**Budget**

| Feature | State |
|---|---|
| Envelope per category with pace | ✅ |
| Start a month with no caps: copy an earlier month, use the usual spending, or a template | ✅ |
| Spending by person | ✅ |
| Unattributed row on Spending by person (no mockup — see below) | ✅ |
| Uncategorised row on the category list (no mockup — see below) | ✅ |
| Edit the budget on the page: caps, income and categories, saved as you go (replaces the design's modal) | 🟡 *(not tried in Firefox, in desktop Safari, on a real phone or with a screen reader; walked in Chromium at phone and desktop widths, and in part in WebKit, Safari's engine, at 320px)* |
| Suggested caps from what the household usually spends (no mockup — see below) | 🟡 *(in Safari, Tab skips "Use it" unless the Mac is set to tab to buttons, so someone using only the keyboard goes past it)* |
| Sort uncategorised spending, from the Uncategorised row (no mockup — see below) | 🟡 *(three known gaps: when two people sort the same expense the later choice wins, and neither is told; closing the dialog while a new category is still being created leaves that expense uncategorised; a save refused after the dialog was closed is not announced)* |
| Budget history (modal) | 🟡 *(Export CSV deferred — `apiFetch`'s JSON-only contract, transactions decision 7)* |
| Roll unspent into savings | 🟡 *(the manual move ships; the design's automatic month-end toggle does not)* |
| Templates — save a month's caps under a name and use them for any month; called "Saved budgets" until 2026-12-25 (no mockup — see below) | 🟡 *(the five gaps this row used to name are closed; a smaller one is left: a save refused after the dialog was closed is not announced)* |
| Edit a template, and add its new categories to the months ahead (no mockup — see below) | 🟡 *(not tried on a real phone or with a screen reader)* |

**The Budget page is the editor (2026-12-25).** Until then this area was marked
✅ while its owner said "I can't create my own budget" and "I can't add my own
category": both could be done, but only inside the Edit budget dialog, and a
new category only through the last choice of a dropdown there. The dialog is
gone, and with it the "Edit budget" and "Import last month" buttons.

- **Every expense category is a row and its cap is typed in the row.** Enter
  saves it and moves to the next cap; leaving the field saves it; Escape puts
  the old value back. Blank means "no cap" and `0` means "spend nothing here".
  A refused number keeps what was typed and says what is wrong under the field.
- **A new household finds its rows there.** The twelve starter categories are
  created by the first thing that needs them, and that can be this page: until
  2026-12-25 a household that pressed "Set a budget" straight after sign-up
  found no rows at all.
- **Expected income is typed at the top**, with "Left to budget" beside it, or
  how far the caps go over the income.
- **"+ New category" adds a row** and puts the cursor in its cap. The ⋯ menu
  renames or archives. Archived and income categories sit in two closed
  sections at the bottom.
- **Nothing typed is lost on the way out.** Changing month or leaving the page
  saves first. If a number cannot be saved the page says so, and asks "Leave
  this page?" when the person was going somewhere else. A save the server does
  not answer is given up after 30 seconds and says so, so it cannot hold up the
  rest.
- **The month is in the address** (`/money/budget?month=2027-01`), so Back, a
  reload and a shared link all work.
- **A month no budget can be set for says so as it opens** (before January
  2000, or more than two years ahead). Its amounts are grey and cannot be typed
  in, and Copy, "Use my usual spending", "Use it" and Templates are not
  offered. What was spent still shows, and categories can still be managed.

Two owners editing different caps at the same time both keep theirs, because
each save names only what changed. How it works is in
`docs/SYSTEM_DESIGN.md` §5, "Budget — typing a cap on the page". The four stat
cards (Budgeted, Spent, Remaining, Daily pace) show once a month has a cap, and
Spending by person is unchanged.

**A month with no caps offers three ways to start.** "Copy October" copies the
latest earlier month that has caps, however long ago; "Use my usual spending"
takes every suggestion; "Templates" opens the templates. Each is one press.
**A new month is never filled by itself**: the product owner decided that in
July and again on 2026-12-24. Copy and "Use my usual spending" only fill what
is still blank.

**Suggested caps have no mockup.** Under a row with no cap, and under a cap
being edited, the page says "You usually spend about S$75.00." with "Use it". The figure is the average of the
last three full months, leaving out months where nothing at all was logged,
rounded up to a whole dollar. Nothing is stored until it is pressed.

**Sorting uncategorised spending has no mockup either.** The Uncategorised row
has "Sort these". It lists that month's expenses with no category; picking one
saves it and the row goes.

**Budget history:** a "History" button next to
the ‹ › picker opens `BudgetHistoryModal.tsx`, fetching `GET
/budgets/history?months=6` only while open (`useBudgetHistory.ts`). Three summary cards (avg
monthly spend, avg saved/month, months under budget) are computed over
**closed, budgeted** months only — the current month (still "so far") and any
closed month with every cap removed are excluded from all three, not
zero-filled into the average. **Since 2026-12-20 History says which way
each figure went in words, with no `+` or `−`:** the second card reads "Avg
saved / month" in green when the average is zero or more, and "Avg over /
month" with a positive figure in red when it is below zero; each month row
reads "S$X over" in red, "S$X under" in green, or "On budget". Before that,
the same overspend showed as a green average and a red "+S$…" row, and a
persona tester read it as good news. Clicking a row switches the page's own month
state and closes the modal — the design's "full breakdown" is the Budget
screen itself, not a second view inside the modal. **Export CSV, drawn in the
design's mockup, is deferred and never implemented, not merely hidden** —
`apiFetch` is the only way the frontend talks to the server and throws on an
ok response it cannot parse as JSON, so a CSV download needs its own
non-JSON response path, its own guard and its own test (the transactions
spec's decision 7, restated for Budget by decision 10 of the Budget spec) —
which is why the row above is 🟡 rather than ✅ even though every other part
of History works end to end. **"Roll unspent into savings" ships as a manual button, not the design's
automatic toggle.** A closed month with `Remaining > 0` and no stamp shows
`BudgetRolloverCard.tsx`'s own offer — "S$1,780 unspent in July · Move it
into a goal" — opening a picker of the household's primary-currency,
unarchived goals; after the move the card names where the money went and the
button is gone (Goals spec decision 4). This is deliberately not the
design's toggle: a setting labelled "Roll unspent into savings" that acts
only when clicked would read as automatic, the exact dishonesty Budget spec
decision 1 already refused for this same feature — nothing here runs on a
clock. **The gap this row's 🟡 names is that automatic month-end rollover
specifically does not exist**, not the manual move, which is complete
end-to-end including its own owner-ruled edge case: `Remaining` excludes any
expense with no available exchange rate, so on a month with exclusions the
true unspent figure can be lower than what the button moves. The card names
the excluded count next to the button whenever it is non-zero (commit
`8a1114b`) rather than blocking the move — see `docs/SYSTEM_DESIGN.md` §5's
Goals flow for the ruling in full.

**The Unattributed row has no mockup of its own — the design's Spending by
person chart only ever draws named members.** It exists because a
transaction can be payer-less, and until Bills shipped that was rare enough
that the grouping (`usecase/budget.go:252`) silently dropped it rather than
showing a row for it. A bill's own `paid_by_membership_id` is optional the
same way, and autopay makes a payer-less expense the common case rather than
the exception — a household paying several bills by autopay would otherwise
watch its budget's by-person total quietly under-count the very spend the
screen exists to show. Bills' own Task 8 built the row before Bills itself
shipped, since the gap was reachable by hand-entering a payer-less
transaction even before any bill could create one.

**The Uncategorised row has no mockup either, and exists for the same
reason as Unattributed (2026-12-20).** An expense saved with no category
counted in Spent and in no category row, so on the seed household the rows
came to S$5,193.50 under a Spent of S$5,194.50. `BudgetService` now tallies
that spend on its own, `GET /budgets/{month}` carries it as
`uncategorisedSpentMinor`, and the page draws a last "Uncategorised" row: the
amount spent, no cap, no bar, never "over", and not part of Budgeted. **Since
2026-12-25 the row shows while any expense has no category**
(`uncategorisedCount`), not while the amount is above zero: an expense in a
currency with no exchange rate adds nothing to the amount and still needs
sorting. The frontend never works the figure out itself.
Walked 2026-12-20 on September 2026: the rows plus "Uncategorised S$1.00"
add up to Spent. See `docs/LEARNING.md`, "the same defect, a second time,
on the Categories card".

**Templates have no mockup: the product owner asked for them on
2026-12-20** (`docs/superpowers/specs/2026-12-20-saved-budgets-and-budget-fixes-design.md`),
under the name "saved budgets". Since 2026-12-25 a person sees one word,
Templates, for these and for the two built-in ones (Family of four, 50 / 30 /
20). The code and the tables still say "budget preset". *Making one:*
Templates, then "Save January as a template…", stores the month's income and
caps under a name; caps on archived categories are left out. A name already in
use, whatever its capitals, asks "Replace 'Normal month'?". *Using one:* "Use"
shows every cap and how many it replaces, and sends nothing; "Use for January
2027" saves exactly what is shown. A category the household lacks or has
archived is listed with "Add" or "Restore". A template with no income keeps the
month's income. *Managing them:* rename, or delete, which asks first and is
permanent. **Each month keeps its own copy,** so changing or deleting a
template never changes a month or History by itself. Owner-only, the same as budgets:
five routes under `/budget-presets` behind money + owner, writes behind CSRF,
200 per household (ADR 13). No `hearthctl` subcommand: `hearthctl api` reaches
the routes (`docs/CLI.md`).

**The five gaps this row named are closed, each checked in the code.** A
rename refused after Cancel no longer brings its message back
(`RenameTemplateForm` holds its own error and goes with the form). A delete
answered 404 says so and the row goes. A list that fails to load says so with
"Try again". Saving under a name in use asks "Replace?" at 200 templates too:
Save waits for the list, because only the list can say the name is taken when
the household is at the limit. The count and total on a card leave out archived
categories.

**Editing a template (2026-12-30) was asked for by the product owner**
(`docs/superpowers/specs/2026-12-30-edit-template-design.md`). Until then the
only way to change one was to set up a month and save it over the old name.
"Edit" opens the template's income and caps in the dialog; a category can be
added, created or removed, and nothing is sent until "Save template". If the
template gained a category, the dialog asks "Also add this cap to these months?" and lists
this month and each later one that has caps and lacks it, all ticked. A month
that caps the category already keeps its number; past and empty months are
never touched. Changed and removed caps are not offered to months. Leaving with
changes asks first. *Known and left:* the question about months cannot be
reopened after it is closed or the page is reloaded, and saving with nothing
changed says nothing.

**Goals**

| Feature | State |
|---|---|
| Savings goals with progress and funding source | 🟡 *(no funding-source account — dropped deliberately, spec decision 6)* |
| Monthly contributions summary | ✅ |
| New goal (modal) | ✅ |
| Goal contributions — add, delete, list by source | ✅ |
| Archive and restore a goal | ✅ |

**A household can set a goal, track it and move money into it end to end
now.** A goal carries a name, a target amount and currency, an optional
target date, and a planned-monthly figure; progress is a `goal_contributions`
ledger, not an account balance — a contribution moves no real money, and
nothing reconciles a goal's progress against any account
(`docs/SYSTEM_DESIGN.md` §5). The New/Edit goal modal (`GoalModal.tsx`,
Task 12) creates and edits a goal, with a live suggested-monthly figure
recomputed from whatever is currently typed; currency is settable only at
creation; the modal is wired into the Goals page at three entry points
(empty state, a card, "+ New goal"), closing a plan gap the Task 12 review
found where no task had actually mounted it. The contributions panel
(`GoalContributionsPanel.tsx`, Task 13) adds a manual contribution and lists
a goal's history by source (manual, starting balance, budget rollover), with
delete behind an in-page confirmation, never `window.confirm`. Archive hides
a goal behind a "Show archived" view with restore, the Accounts pattern; a
goal is never deleted, because contributions reference it and a rolled-over
budget month may name it.

**"Archive and restore a goal" was ticked ✅ before it was true, and this row
is the correction.** Every layer under archiving existed — column, repository,
service, `POST /goals/{id}/archive`, a `useGoals.archiveGoal` mutation with a
passing test — and **no screen ever called it**, so "Show archived" and every
card's Restore button led out of a state no household could enter. The Task 18
browser walk found the dead end at criterion 12 and fixed it with an Archive
button on every live card (`GoalCard.tsx`), mirroring `AccountRow`'s own
either/or. The row is ✅ now because a household can actually do it; the lesson
that a row describes what a household can do rather than what the stack can
serve is `docs/LEARNING.md` pattern 15.

**"Savings goals with progress and funding source" is 🟡 for one named
reason: the design's "Fund from" account select does not ship.** Under the
decision that a contribution moves no real money, an account link would
drive no figure and decorate a screen whose whole job is to be believed
(spec decision 6). A household with several goals across two accounts loses
the record of which pot funds which goal — the accepted cost, returned for
free only if contributions ever become real transfers. Everything else the
row promises — progress, target, status — is built.

**Two rows here have no mockup of their own**, the same shape Accounts' own
archive/restore and Transactions' own category rows take: the design's
Goals screen draws cards and a contributions summary, never the add/delete
controls or the archive view that make either one real, so both are counted
as their own rows rather than folded silently into the cards above them.

**Bills**

| Feature | State |
|---|---|
| Due-soon and paid-this-month timeline | ✅ |
| Autopay status | ✅ |
| Subscriptions summary | ✅ — since 2026-10-17 the "Of which subscriptions" section at the foot of the Recurring bills card, because every subscription is a bill and its total is a part of the recurring one |
| Add bill (modal) | ✅ |
| Undo a payment (no mockup — see below) | ✅ |
| Archive and restore a bill (no mockup — see below) | ✅ |
| Recurring bills total, by category (no mockup) | 🟡 — 2026-10-17. What every live bill that repeats costs a month and a year, subscription or not, so a household can see whether it has cut its fixed costs: archiving a cancelled bill makes the headline drop. One-offs are left out, since they do not repeat. A quarterly or yearly bill counts as its yearly cost divided by 12. Below the headline, one row per category, largest first, plus a "No category" row; a category holding only one-offs has no row. The rows add up exactly to the headline (`domain.MonthlySharesMinor`). A bill in a currency with no rate is left out, counted in the page's note, and its category row says so; a category with no convertible bill shows "—" rather than S$0.00, which would read as "costs nothing". The total is the card's 24px headline figure, the size the stat cards above it use. Worked out by `BillService.List` and sent in `summary` (`recurringMonthlyMinor`, `recurringAnnualMinor`, `recurringByCategory`); the browser does no sums. On a phone the card sits above the bill list. Deliberately a breakdown, not a category filter: a filter would either re-ask the server on every tap or narrow some figures on the page and not others. Walked 2026-10-17: a yearly S$1,200 bill raised the month by S$100.00, a one-off changed nothing, a S$19.98 subscription raised it by S$19.98, archiving the yearly bill dropped it by S$100.00, and at 375px the card came before the list. Then a quarterly S$90 bill added S$30.00 a month, a S$50 bill with no category appeared as a "No category" row, and a yearly bill paid from a USD account (no rate to SGD) left the headline unchanged, showed its category with no figure ("—", read out as "Not counted") and "1 bill not counted: no exchange rate", and raised the page note to 1. When no bill repeats, the card shows only its empty message and leaves the subscriptions section out: a ticked one-off is covered by "One-offs aren't counted". No bill, however large, stops the page loading: a bill whose yearly figure overflows when converted (one SGD bill near the S$1tn ceiling in an IDR household), or that would take a row or the total past 2^53 (`domain.MaxExactTotalMinor`, about S$90 trillion, the largest figure a browser shows exactly), is left out and its row says "1 bill too large to add up". **One known gap, an open decision on the pull request:** the "All caught up" panel is hidden whenever any repeating bill has no exchange rate, even one not due this month, because the page note's count now includes every such bill. Also open: when every repeating bill has no rate, the headline reads S$0.00 /mo |
| Paid on bills, last 6 months (no mockup) | ⬜ — the named follow-up to the row above, which shows the total today but not whether it has fallen. Can be worked out on each read from `bill_payments` (`due_on`, `amount_minor`) with nothing new stored. Two limits: it shows what was paid, so a yearly bill makes one month spike, and it only knows about bills someone marked paid. A history of what each bill was *set* to cost cannot be rebuilt today, because editing a bill overwrites `bills.amount_minor`; that would need a new table recording each change |

**A household can add a bill, see it come due, mark it paid and undo that if
it was a mistake — sixteen tasks deep, code-complete and reviewed clean, and
now walked in a browser too: Task 18's 15-criterion walk (2026-08-10) passed
15 of 15, after one real defect found at criterion 14, fixed, and swept for
the class rather than stopped at the one instance — `GET /bills` is
money-AND-owner-gated exactly like `GET /goals`, but `BillsPage.tsx` answered
every failure, a routine "you're not the owner" 403 included, with the same
red `bills-load-error` alert a genuine server error gets, where
`GoalsPage.tsx`'s own copy already distinguishes the two. Fixing it and
re-reading `router.go`'s own comment — which names the whole money-AND-owner
group in one sentence, not Bills alone — found the identical gap already
sitting in `BudgetPage.tsx` and `TransactionsPage.tsx`, neither of them a
Bills file. All three fixed to mirror `GoalsPage.tsx`'s `goals-owner-only`
branch exactly (`bills-owner-only`/`budget-owner-only`/
`transactions-owner-only`, each with its own copy), pinned by six tests in
`GoalsPage.test.tsx`'s own pair-shape (two per page) and mutation-checked
independently. See
`docs/superpowers/plans/2026-08-09-hearth-bills-verification.md` and
`docs/LEARNING.md` pattern 1.** The Bills page
(`/money/bills`) lists
live bills split into Due soon and Later (both server-computed, so the rule
lives in one place), a Paid this month list, and an Archived view; the
Add/Edit bill modal sets name, amount, cadence, due date, pay-from account,
optional category and payer, autopay and "counts as a subscription"; Mark
paid writes a real expense transaction into the ledger — the currency comes
from the pay-from account, the identical rule `TransactionService.Create`
applies, and a test pins the two agreeing — and its undo reverses the
expense, the payment record and the advanced due date together, refusing to
undo anything but a bill's most recent payment. The Subscriptions panel
totals what autopay-and-subscription bills cost monthly and annually,
converting like every other cross-currency sum and naming what could not
convert rather than dropping it. A bill due on the 31st survives every short
month: `next_due` clamps to the destination month's real length off a
stored anchor day, not the date it last advanced from, which is what stops a
one-way clamp walking the bill off the 31st for good (`docs/SYSTEM_DESIGN.md`
§5).

**Two rows here have no mockup of their own**, the same shape Accounts' and
Goals' own archive/restore rows take. **Undo a payment** is Bills'
equivalent of deleting a transaction or a goal contribution — the design
draws no such control because it draws no history of past payments at all,
only the current due date. **Archive and restore a bill** is the identical
"never delete, stamp instead" pattern every other Money entity already
uses; unlike Goals' own archive control, which shipped with every layer
built and no screen that could reach it (`docs/LEARNING.md` pattern 15),
Bills' Archive button is wired onto every live row from the same commit
that built the list, so there is no equivalent dead end to find here.

**Every derived figure the design shows anywhere in Money is now pinned and
built.** Net worth from assets minus liabilities (Accounts); `66% used`,
`S$137/day left` and `on pace to save S$1,780` — all Remaining-based rather
than a run-rate projection — in the formula table of
`docs/superpowers/specs/2026-07-30-hearth-budget-design.md` (decision 2);
`X of Y on track` plus the manual move of unspent budget into a nominated
goal, in the formula table of
`docs/superpowers/specs/2026-08-01-hearth-goals-design.md`; and Bills' own
three — the due-soon/later split, autopay's badge and copy, and the
subscriptions monthly/annual totals — in its own spec's formula table.
Nothing in Money is left where an implementer would be inventing a figure
with no decision recorded first.

## 6 · Marriage

Parents-only throughout. Reachable again as of task 10: `/marriage/retros`
exists, guarded by `requireCapability(marriage)` stacked on `requireOwner`
(spec decision 11 — redundant with `domain.ValidateMembershipChange` today,
kept so the route does not lean on an invariant enforced only one layer
down), with its own `SPACE_PAGES` entry in `Sidebar.tsx` and a real page
(`RetrosPage.tsx`) behind it — the route, the sidebar entry and the page all
landed in the same change, `110ab0a`'s own condition for adding any of the
three back (splitting them across tasks would leave a route with no way to
reach it, or a sidebar link to a route that 404s).

**Retros is now whole, its own last two rows shipped in Tasks 12–14.**
`RetroDetail.tsx` (Task 12) is the selected month's full detail — went well
and was hard as the design's own one-bullet-per-line cards, notes, and the
actions list with each row's real, keyboard-focusable checkbox (not an
`sr-only` stand-in — `docs/LEARNING.md` pattern 3 is the reason given in the
component's own header comment) and per-assignee initial circles. The tick
writes through `useRetro`'s `setActionDone`, which sends `{ done }` alone and
never the retro's own `version`, precisely so one partner ticking an action
any time in the month can never collide with the other's open editor
(decision 6). `RetroModal.tsx` (Task 13) is the Start/Edit modal — mood,
the two textareas, `MoneyCheckInPanel`'s live budget-and-goals read (decision
3, stored nowhere), and a "+ Add an action" composer plus a "Still open from
July" carry-over offer (Task 14; the composer closed a plan gap — see
`docs/LEARNING.md` pattern 15's third instance) — reachable through the
`retro-detail-mount` `RetrosPage.tsx` names. Each task drove its own change
in a real browser before calling it done — Task 12's own Tab-only keyboard
walk over the action row's real checkbox, Task 13's walk, which is what
*found* the last-write-wins conflict defect `docs/LEARNING.md` pattern 3
records, and its reviewer independently clearing the mood picker's focus
ring — and **the feature's own fifteen-criterion browser walk (Task 17) has
now run and passed, 15 of 15** (2026-08-18), the same bar every Money
feature was held to before its rows could read plain ✅ — confirming the
rows above, three of them (criteria 2, 10 and 13) by an interpreted path
named in the record rather than the criterion's most literal reading, the
same way Bills' walk did for Bills, recorded in
`docs/superpowers/plans/2026-08-16-hearth-retros-verification.md`.

**No product defect needed a code fix. Two divergences from the design
spec's own prose came out of it, both judged, after review, not to need
one.** **A finished retro's delete is refused with a generic `404`,
`"That could not be found."`, not the design spec's own named copy**
("That retro is finished and cannot be deleted") — the refusal itself is
real and correctly wired (`RetroRepository.DeleteDraft`'s `WHERE
completed_at IS NULL` answers the identical `ErrNotFound` a genuinely
missing retro gets, on purpose, so "there is no draft here" reads the same
either way — `retro_handlers.go:351-360`'s own comment explains why). And
**a limited member who types `/marriage/retros` never actually reaches
`RetrosPage.tsx`'s own owner-only branch** — `RequireCapability.tsx`
redirects them to `/` before the page ever mounts, and since a limited
member can never hold `marriage` at all — `limited_members_have_no_marriage`,
a database `CHECK` constraint, `docs/LEARNING.md`'s Task 7 entry — anyone
who *does* pass that guard is already an owner, so the branch is
unreachable through the app today. Both stay shipped as built: the branch
is defence in depth, not dead code (`router.go:292-299`'s own comment on
the group), and the delete refusal's own contract (its port's doc comment) would need a
new domain error to carry the distinction the spec's copy wants — a
cross-layer change on the strength of a walk's own disagreement with a
decision the code already explains, not a three-line fix. The same shape
Bills' own walk accepted for its own third member state, Noor.

**`110ab0a` deleted `/marriage` and `/marriage/$` along with the placeholder
page they rendered**, because a navigation row whose only content was the
sentence "Arriving in slice 3" reads as a broken product rather than an
honest one — worth keeping on record here since it explains why Marriage had
no route at all between that commit and task 10, not because the feature
regressed. One known minor gap task 10 left rather than fixing speculatively:
`marriageGuardRoute` had one child (`retros`) and no index route, so a caller
who typed bare `/marriage` by hand matched a real route (unlike before, when
it 404'd) and saw the sidebar shell with a blank content area instead of a
page. **The Vision spec's task 11 closed that gap** the moment Marriage grew
a second page to redirect to: `marriageIndexRoute` (path `"/"`, `beforeLoad`
throwing `redirect({ to: "/marriage/retros" })`) now sends bare `/marriage`
to Retros, the same "first page wins" choice `moneyIndexRoute` already made
for Money.

| Feature | State |
|---|---|
| Retro history with mood | ✅ |
| Mood chart over 12 months | ✅ |
| Single retro view — went well, was hard, actions, notes | ✅ |
| Start retro (modal) with mood, money check-in and actions | 🟡 *(the design's own "45 min" duration is drawn, not built — spec decision 8. **Gap found 2026-09-06, during Agreements' Task 18 walk, sweeping for a sibling of that walk's own `previousBody` live-read defect**: `useRetro.ts`'s `saveMutation` reads `query.data.retro.version` live at send time (lines 144-161), while `RetroModal.tsx` seeds its own mood/wentWell/wasHard/notes draft once and never re-seeds it. `addAction`, callable from inside the still-open modal (lines 242, 281), succeeds and invalidates the retro query, forcing a refetch that pulls in whatever version a partner's own concurrent write already committed, landing under the untouched draft — the next Save then sends stale text with a version that now matches, a silent last-write-wins with no error either side can see (window focus after `staleTime`'s 30 seconds is a second, wider trigger for the identical refetch — `main.tsx:11`). Not the same route Retros Task 13 already fixed (that closed the post-conflict Reload button only); this route never reaches a conflict at all. **Not fixed here** — pre-existing code in an already-shipped feature, out of scope for an Agreements branch. The open question is narrower than "needs its own product decision" implies: the product already answers concurrent edits with `RETRO_CHANGED`/`VISION_CHANGED` and a one-way `hadConflict` latch, and snapshotting the version at modal-open (the same shape as this branch's own `1325197`) is what makes that existing answer fire on the first stale Save. **What still needs deciding**: what a *second* Save from the same still-open modal should do after the *first* one already succeeded — refresh the snapshot from that write's own response, or leave it as first taken. Drafted, not filed, at `docs/superpowers/plans/2026-09-06-retro-vision-stale-version-issue.md`. `docs/LEARNING.md` pattern 18 and pattern 1's newest bullet)* |
| Never offer a retro for a month before the household was created (no mockup) | ✅ — built 2026-10-01 (product-owner decision 3 of `docs/superpowers/specs/2026-10-01-hearth-household-calendar-design.md`). The startable month is still the earlier of {last month, this month} with no retro, both the household's months, but a month before the one the household was created in is skipped. A household created on 1 October is offered October, then nothing until November. The floor is in `domain.StartableMonth`, which `GET /retros` and `POST /retros` both use, so the API refuses it too (`409 RETRO_NOTHING_TO_START`), not only the page. The creation month is the creation instant (`households.created_at`, now on `domain.Household`) read in the zone the household keeps today; the zone at sign-up is not stored, so a household that changes zone within hours of a month boundary can move its floor by a month. Retros that already exist for earlier months are untouched. Walked in a real browser: a household signed up on 1 October was offered only "Start October retro", and a direct `POST /retros` after that answered 409 |
| Carry an unfinished action into the next retro (no mockup — see below) | ✅ |
| Delete a draft retro (no mockup — see below) | ✅ |
| Vision — yearly theme | ✅ *(`VisionPage.tsx`'s theme hero, Vision spec's task 11 — the year label, the theme in literal quotes, and its description; an empty description renders nothing, not an empty block. **Per-year history is real, not merely stored**: `visions` keeps one row per `(household_id, year)` forever (spec decision 4), and a household genuinely can reach a past year — the modal's own year select (`vision-modal-year`) is the only affordance that changes which year this page renders, and it writes back to `VisionPage`'s own `year` state, so the same mounted `useVision(year)` call reloads on the SAME page rather than the modal alone. The select offers only the previous, current and next calendar year, anchored on today, so 2025 or 2027 is reachable through the UI today but 2019 is not — the server accepts any year in `MinVisionYear`–`MaxVisionYear`, so that narrowing is a UI choice, not an API limit, and a page-level year picker of its own would be a small, real addition rather than a gap in what already exists)* |
| Vision — marriage duration beside the theme ("Married · 14 years · Feb 14, 2012") | ⬜ *(drawn, deliberately not built — Vision spec decision 2. Nothing in this product stores a wedding date, no feature would read one, and the only derived figure is today minus the date; building it costs a column, a modal field the design itself never draws, a null state, a visibility decision and a leap-day edge, for no behaviour. The theme hero renders full width instead. Same treatment as the design's drawn-but-unbuilt "45 min" retro duration, Retros decision 8)* |
| Vision — pillars with measures | ✅ *(`PillarCard.tsx`, Vision spec's task 11 — numbered "Pillar 1", "Pillar 2"…, name, description and every measure. A measure with `hasFigure: false` (a linked goal deleted, a link that failed to resolve, or an unrecognised kind) renders its label and no number at all, never "0 of 0" or "0%" — the same "blank the figure and say why" rule Accounts applies when a primary-currency change leaves net worth uncomputable)* |
| Vision — longer-horizon milestones | ✅ *(`MilestoneGrid.tsx`, Vision spec's task 11 — one card per milestone, in order, with year, title and note; an empty note renders nothing. The dashed "+ Add milestone" tile opens the Edit-vision modal (Vision spec's task 12), the same as the header's own Edit vision button)* |
| Edit vision (modal) | 🟡 *(`VisionModal.tsx`, Vision spec's task 12 — the whole-document editor: theme, a year select offering only the previous/current/next calendar year, description, every pillar's name, description and measures, and every milestone, saved together in one `PUT`. Adds the two fields the design's own modal never drew at all (spec decision 7) — a pillar's own description and a measure editor per pillar (a label, then either a typed current/target pair or a linked-goal picker, never both; switching modes clears the other's inputs rather than leaving a hidden stale value that would still submit). All three of `onEdit`'s call sites open it — the header's Edit vision button, the "+ Add milestone" tile, and the empty state's own call to action, the one every household with no vision yet sees first. A stale `version` (409) latches a one-way conflict banner decided from the response's own error code (RetroModal.tsx's precedent, for the same staleness reason); its only action reloads the year and discards the local draft outright, rather than trying to resume editing in place. **Gap found 2026-09-06, same sweep as Retros above**: `useVision.ts`'s `saveMutation` reads `query.data.version` live at send time (lines 101-113) exactly like `useRetro.ts` does; this modal has no in-modal secondary write of its own to force a refetch the way Retros' `addAction` does — Retros has a reachable in-modal trigger, Vision does not, and *neither* trigger has been reproduced live, only read (see `docs/LEARNING.md` pattern 18's own methodology paragraph). Vision's only route in is the wider one: `staleTime: 30_000` plus TanStack Query v5's default `refetchOnWindowFocus` (`main.tsx:11`) refetches this query on plain window focus with no in-modal write needed at all, read off the library's own default rather than watched firing. The live-read shape itself is identical to Retros' and equally unguarded by the 409 latch, which only ever covers a save that already failed once. **Not fixed here, same reasoning as Retros — and the same narrower open question**: the fix is snapshotting `version` at modal-open (`1325197`'s own shape); what remains undecided is what a second Save from the same still-open modal should do after the first already succeeded. Drafted, not filed, at `docs/superpowers/plans/2026-09-06-retro-vision-stale-version-issue.md`. `docs/LEARNING.md` pattern 18 and pattern 1's newest bullet)* |
| Agreements by section | ✅ *(`AgreementSectionCard.tsx` renders each section's name, live count and the `01..N` numbering that runs continuously across sections; an empty section is invisible in the document (decision 8). Every Agreements date label — the proposal card's timestamp, the header's "updated" clause, and Version history's entries — uses `toLocaleDateString`, which renders in the **viewer's** timezone rather than the ISO string's own offset, so a change stamped late at night in Singapore can read as one date to one partner and the next day to another in Indonesia; cosmetic, does not touch signing, recorded rather than fixed — `docs/HANDOVER.md`, "Worth doing when convenient", and demonstrated with real before/after strings in the walk below. **Code-complete and reviewed across Tasks 1–16** (`915edba`); **the feature's own fifteen-criterion browser walk (Task 18) has now run and passed, 15 of 15** (2026-09-06), recorded in `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md` — criterion 7 read this row's own numbering, count and header `v{n}` together in one script and confirmed all three move in step. **Found by the whole-branch review, recorded rather than fixed**: because numbers are derived at render (decision 11) and an accepted edit is remove-then-add with the replacement's `CreatedAt` stamped at acceptance time (decision 9; `agreement_write_repo.go:132`), and `ListLiveAgreements` orders by `created_at, id`, an edited agreement moves to the END of its section — editing Money 02 of four makes it Money 04, and old 03/04 shift up to 02/03. Deliberate, not a bug; `docs/LEARNING.md`'s "Agreements' fifteen-criterion browser walk" catalogue has the full account and `agreement_test.go:273-277` the original test-comment record)* |
| Agreements empty state with starter sets | ✅ *("Use starter set" seeds the four section labels — Money, Conflict, Home & kids, Us — and **no agreements** (spec decision 17). Every agreement without exception arrives through propose → sign, so "everything on this page is here because you both agreed" stays literally true, with no bulk-signed exception to explain. An empty section is invisible in the document (decision 8), so the screen names the four it just created rather than showing four empty headings. Code-complete and reviewed; **the feature's own fifteen-criterion browser walk (Task 18) has now run and passed, 15 of 15** (2026-09-06) — criterion 4 confirmed the screen genuinely changes on click and the propose picker offers all four, in `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`)* |
| Propose a change — add, edit, remove (modal) | ✅ *(`ProposeAgreementModal.tsx`, three shapes behind one submit — add needs a section, edit and remove need a target and its current wording, pre-filled. A target that has moved since the modal opened answers `409 AGREEMENT_CHANGED` without losing what was typed, and the send control stays disabled after the refetch rather than inviting a second identical failure. Code-complete and reviewed; **the feature's own fifteen-criterion browser walk (Task 18) has now run and passed, 15 of 15** (2026-09-06) — criterion 10 walked the conflict two ways, an interpreted propose-time race and a literal sign-time one, both against a real second signed-in owner. **One defect surfaced in the same walk, off the criteria's own literal path**: `previousBody` was read live off the `sections` prop at send time rather than snapshotted when the target was chosen, so the first background refetch reaching an open modal after ANY edit landed on its target (an edit or a remove always retires the row's id, decision 9) made that read resolve to `""` — a shape the domain's own CHECK refuses, surfacing as a dead-end generic error instead of the conflict banner this exact situation should show. Fixed: `previousBody` is now its own snapshot, never re-read from the prop; a mutation-checked regression test covers it. Full account and the sibling sweep in `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md` and `docs/LEARNING.md` pattern 18. **A second, separate finding from the whole-branch review, also recorded rather than fixed**: an accepted edit's replacement is stamped with the acceptance time, not the target's original time, so it sorts to the end of its section and renumbers whatever came after — the "Agreements by section" row above has the full account, and `agreementCopy.ts:40`'s `"Money 02"` in this row's own pending-card summary (and the identical numbering in `targetOption`'s picker label, `agreementCopy.ts:251`) is exactly the sentence that number can outlive)* |
| New agreement section (modal) | ✅ *(`NewSectionModal.tsx` — a name field plus five suggestion chips (In-laws & family, Faith & values, Health, Careers, Screens & tech, distinct from the starter set's own four) that **fill** the field rather than submit it — a chip that created the section directly would turn one click into a write nobody got to rename; a duplicate name is refused under the field by the unique-constraint mapping (decision 19), with the typed text kept and the modal still open. Code-complete and reviewed; **the feature's own fifteen-criterion browser walk (Task 18) has now run and passed, 15 of 15** (2026-09-06) — criterion 13 confirmed the duplicate-name refusal and surviving typed text, and the walk separately confirmed a successful creation hands off cleanly into Propose with no stacked dialog, in `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`)* |
| Version history (modal) | ✅ *(`VersionHistoryModal.tsx` reads the accepted-proposal log already carried on the document the page already fetched — no second request — newest first, exactly the design's "Added #12 …. Agreed by Andreas & Christine."; a signer who no longer resolves is omitted from the name list rather than joined as blank. Each removal's entry offers Restore (decision 18). Code-complete and reviewed; **the feature's own fifteen-criterion browser walk (Task 18) has now run and passed, 15 of 15** (2026-09-06) — criterion 11 read a real removed entry and its Restore handoff into Propose, in `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`)* |
| Agreements locked until a second owner | ✅ *(both halves built: a household that has **never** had two owners gets the explanation and an "Invite your partner" deep link into the existing Settings invite flow, and one that **had** two owners keeps its whole document, read-only, with the proposals still listed and named as waiting (decision 3). The write controls are hidden, not disabled — a disabled control that cannot say why is the defect the admin flags screen already carries. Code-complete and reviewed; **the feature's own fifteen-criterion browser walk (Task 18) has now run and passed, 15 of 15** (2026-09-06) — criteria 1-3 walked the never-had-two-owners half (including the `?invite=maybe` deep-link guard) and criterion 12 walked the had-two-owners half (proposals still listed, zero buttons on the card, not merely disabled), both against a real database wiped clean first so criterion 1's own fixture was genuine, in `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`)* |
| Park a proposal for the next retro (no mockup — see below) | ✅ *(Discuss moves a proposal to `parked`, where it stays open and answerable, and it appears in a read-only "To discuss" block on the Retros page — decision 7. **No writes into retro tables and no foreign key to a retro row**: the next retro usually does not exist yet, and the block is frontend composition off the same `GET /marriage/agreements` document, sharing one query key so agreeing in either place refreshes both. The block lists parked proposals only, and offers Agree but neither Discuss nor Withdraw — a reminder of what the retro should cover, not a second editing surface. Code-complete and reviewed; **the feature's own fifteen-criterion browser walk (Task 18) has now run and passed, 15 of 15** (2026-09-06) — criteria 8 and 9 walked this live, together, on a household that genuinely had never started a retro yet, with a real park note typed rather than left blank, and confirmed both Agreements and Retros reflect an Agree with no manual reload, in `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`)* |
| Restore a removed agreement from version history (no mockup — see below) | ✅ *(the history entry for a removal offers Restore, which opens Propose in add mode pre-filled with the removed wording — an ordinary proposal every owner still has to agree, decision 18. Anything else would let one owner put back alone what two owners agreed to take out. It works because nothing is ever deleted: a removal is a stamp on the row, decision 9. Code-complete and reviewed; **the feature's own fifteen-criterion browser walk (Task 18) has now run and passed, 15 of 15** (2026-09-06) — criterion 11 proposed a remove, agreed it, opened Version history, and clicked Restore: exactly one dialog was open at any time, seeded correctly, focus moved inside it, and the now-empty section was genuinely offered by the picker, in `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`)* |
| "Popular starting points" — tapping a card | ⬜ *(drawn, deliberately not built. The four cards ship as read-only illustration on the first empty state: the design draws hover styling, gives them no `onClick`, and nothing says what tapping one would propose — and every agreement has to arrive through propose → sign, so a card that added one silently would be the one exception to the promise this page makes. Same treatment as the ⌘K chip and the "45 min" retro duration)* |

**The first two rows landed in task 11**, both reading off the one `GET
/retros` fetch `RetrosPage.tsx` already makes — neither adds a request of its
own. `RetroHistoryList.tsx` groups by year, current year expanded, older
years collapsed behind the design's own "Show 2025 (7 more)" disclosure; each
row renders only the clauses its retro actually has, mood, action count and
quote each independently omitted rather than shown as "0" or empty quotes
(task 10's own stand-in got the action-count guard wrong — `docs/LEARNING.md`
pattern 2 has that entry). `MoodChart.tsx` is inline SVG, no charting
dependency: a month with no finished retro, or a finished one with no mood,
breaks the line rather than drawing a zero, verified in a real browser
against three simultaneous gap sources at once (a month with no retro row at
all, a finished retro with `mood: null`, and the current month's own
in-progress draft).

**Two rows here have no mockup of their own**, the same shape Accounts'
archive/restore and Goals' contributions rows already take. **Carry an
unfinished action into the next retro** is `RetroModal`'s "Still open from
July" offer (decision 4): clicking one of the previous month's unticked
actions posts a fresh `addAction` with `carried_from` pointing at the
original, July's own row untouched and still unticked; only the immediately
previous month is ever offered, and the label "Carried from {month}" is true
for every path the product can produce, since the offer only ever lists
`OpenInMonth`'s own server-side answer. **Delete a draft retro** was, as of
this same round's own first pass, the one row on this page that was not
simply true — `docs/LEARNING.md` pattern 15's shape a fourth time in the
same feature, every layer below the screen real and the screen never asking
for it — and moved to ✅ in the round's own fix pass: `RetroModal.tsx` now
offers a "Discard draft" control, shown only for a draft (`completedAt ===
null`; a finished retro offers nothing, since the server refuses one and
an offer that always fails is worse than no offer), confirmed in the page
rather than with `window.confirm`. `removeAction`
(`DELETE /retros/{month}/actions/{id}`) has the identical shape and stays
deliberately unbuilt — no mockup draws a delete control on an action and no
task's brief ever named one, so this is a decision, recorded in
`docs/LEARNING.md`, not an oversight left for the next reader to rediscover.

Agreements are the unusual one: every change goes through **propose → both
sign**, and history is preserved so a removed agreement can still be seen and
restored. That is append-only and versioned, not ordinary CRUD.

**Settled 2026-09-05 by the product owner, before Agreements' spec is
written: a household with fewer than two owners does not see Agreements at
all.** The signing set is exactly the household's owners —
`domain.ValidateMembershipChange` refuses `CapMarriage` to a limited member,
and self-serve sign-up provisions one owner, with a partner arriving later, if
at all, through an accepted invite. Three answers were put to the owner: let a
single owner's own signature complete a proposal, let proposals pend until a
second owner exists, or hide the section until there are two. The third was
chosen, so **"both sign" means two and never one** — no self-signing path, and
no proposal can be created that nothing can ever complete. The costs are
accepted rather than discovered: the designed empty state with starter sets is
unreachable for a one-owner household, so the four Agreements rows below are
only reachable once a second owner accepts an invite, and Marriage shows a
locked section — which the spec must design, because a blank screen with no
explanation is the failure mode this choice invites. The locked state is not
one of the rows below and needs one; it is added as ⬜ in the same table.

**The spec was written 2026-09-05** (`docs/superpowers/specs/2026-09-05-hearth-agreements-design.md`,
22 numbered decisions) and the feature is **code-complete and reviewed across
eighteen tasks** (`915edba`): the four tables above, the port, the service,
the seven routes and both screens, including the two rows the design never
drew — parking a proposal for the next retro and restoring a removed one from
history. The locked-state row above and every other Agreements row now name
both of their halves, where the design has more than one to name. **The
feature's own fifteen-criterion browser walk has now run and passed, 15 of
15** (2026-09-06), the same bar every other feature in this file is held to
before its rows read ✅ rather than 🟡 — this file's legend makes ✅ mean
built **and** verified, not built alone, and all eight Agreements rows now
read ✅ on that basis. `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`
has the full record, including two criteria (2 and 3) walked out of their
brief's own numeric order for a dependency reason named there, and criterion
10 walked by two separate paths since the code's own conflict check could
answer either way. One real defect surfaced, not on any criterion's own
literal path but in a deeper investigation the walk ran after it — the
Propose modal's `previousBody` was read live off a prop that can move
under an open draft — and was fixed and re-verified in the same task, with
a mutation-checked regression test; the Propose row above names it. A
second finding, Chromium's own native `<dialog>` focus-cycling behaviour,
is not application code and stays unfixed, named in that file's own
"Findings, not defects."

**A second-order review of that same walk found the sibling sweep for the
`previousBody` defect had searched the wrong layer, and moved two rows
back out of Marriage's own ✅ set.** The sweep grepped for a syntactic
shape (`.find(...)` inside a submit handler, scoped to `*Modal*.tsx`
files); the bug is a semantic shape one layer down — a concurrency token
read live from a data hook at send time under a draft snapshotted earlier
— and that shape is live in `useRetro.ts` and `useVision.ts`, reachable in
`RetroModal.tsx` through the in-modal `addAction` composer with no conflict
ever needing to fire first. **`Start retro (modal)` and `Edit vision
(modal)` move back to 🟡**, each naming the gap; neither is fixed here, as
both are pre-existing code in already-shipped features and the fix needs
its own product decision. Full account in `docs/LEARNING.md` pattern 18's
correction and pattern 1's newest bullet; the recount is in the summary
table's own amendment above.

## 7 · Family

| Feature | State | Notes |
|---|---|---|
| Shared month calendar with per-person filters | 🚫 | **Deferred out of the current release by the product owner, 2026-09-07 — not cut.** Nothing about it turned out to be unbuildable, and its one dependency (Bills, for bill dates on the grid) has been satisfied since 2026-08-10; it is simply not this release's work. **What already exists stays and is deliberately untouched**: `GET /api/v1/family/calendar` is mounted in `api/internal/adapter/http/router.go:208-209` behind `requireFeature(deps, domain.FlagFamilyCalendar)`, default off, answering `200 {"events":[]}` when the flag is on. That stub is the flags spec's own dark-shipping exercise rather than calendar work — deleting it would undo the proof, not the feature. Nothing writes an event and no page reads the endpoint. **What brings this row back:** the product owner saying so. Whoever picks it up should start from the four questions this deferral did not answer — bill amounts on a capability-less page (a limited member without `money` must not read `Netflix S$19.98`; Accounts' wire-level redaction is the precedent), projecting a month of bill dates from a single stored `NextDue` plus `Cadence`, the product's first clock time (`account.go:165` records that no household stores a timezone), and event recurrence |
| New event (modal) | 🚫 | Deferred with the calendar row above, 2026-09-07, and for the same reason — a modal that writes an event to a grid nobody is building this release has nothing to write to. Not cut |
| Kids view | 🚫 | The design marks it "· not built" |

**Every row in this section is 🚫 as of 2026-09-07, and only one of the three
is permanent.** Kids view is the design's own "· not built"; the calendar and
its New-event modal are the product owner's deferral out of this release, and
both rows say what would bring them back. This is the first section with no
open work that is nevertheless not finished — read the rows, not the symbols.

**Family has no routes any more, and no sidebar entry**, for the same reason
Marriage does not (`110ab0a`): `/family/calendar` and its "Arriving in slice
4" placeholder were deleted together. Whoever builds the calendar adds the
route back and the `SPACE_PAGES` entry in the same change. One difference
from Marriage: Family carries **no** required capability — `domain.BuiltinSpaces`
makes it unconditional — so its route sits directly under the shell with no
`RequireCapability` wrapper, exactly as it did before. Settings still lists
Family as a space for everyone. The new API stub above has no route mounted
in the frontend at all — reaching it today needs a raw request against the
running API, not a click anywhere in the product.

## 8 · Household extras

| Feature | State | Notes |
|---|---|---|
| Custom space page — landing and "Add page" | 🚫 | The design marks it "· not built". Creating a space today adds the sidebar entry only |

## 9 · Platform administration

**Not in `design/Household Dashboard.dc.html` at all**, and never will be — this
is the operator's own surface for running the install, not a household
feature. Counted here anyway, the same way Bills' "Undo a payment" and Goals'
"Archive and restore a goal" are counted without a mockup behind them: a row
that exists and works is on the map whether or not the design ever drew it.
See [ADR 5](adr/0005-platform-admin-authorization.md) for why the surface is
shaped the way it is, and
`docs/superpowers/plans/2026-09-02-hearth-admin-surface-verification.md` for
the browser walk the ✅ and 🟡 rows of that first slice cite. **One ✅ below
cites a different walk**: "Households and metrics", built later on
2026-09-02, names
`docs/superpowers/plans/2026-09-02-hearth-admin-households-verification.md`
in its own cell as the file its walk was recorded in — 15 of 15 criteria pass,
with two caveats (see that row). **A second ✅ below now cites its own walk
too**: "Outbound message inspector", built 2026-09-04, was walked the same
day, Task 9 of `docs/superpowers/plans/2026-09-04-hearth-outbound-inspector.md`
— 15 of 15 criteria pass, one defect found and fixed in the same walk (not
shipped), one caveat (see that row).

**There is no ⬜ left in this section.** The four features that were
deliberately out of scope for the slice that built the rest have all been
settled: the audit screen was descoped by the owner on 2026-09-02, households
and metrics was built the same day, the outbound message inspector on
2026-09-04, and the read-only database browse the same day — the last of the
four, and ✅ since its own fifteen-criterion browser walk ran later that same
day and passed 15 of 15. **The operator surface is complete and verified, and
"Suggested order" below has moved on to the household product.** One 🟡
remains in this section, and it is the flags screen, not the browse.
They were described in prose here rather than given rows until 2026-09-02, on
the reasoning that unbuilt-and-unplanned work is not on the map. That
reasoning expired the moment they were prioritised: a feature nobody has a row
for is a feature the tracker cannot be asked about. Each cites the section of
`docs/superpowers/specs/2026-09-01-hearth-admin-surface-design.md` that already
specifies it in full — none of these needs a fresh design, only a plan
(the outbound message inspector's own spec, cited in its row, is the one
exception: it expands §5 far enough that it needed its own document, the way
households and metrics needed one for §6).

| Feature | State | Notes |
|---|---|---|
| Platform admin identity and re-authentication | ✅ | `adminctl grant-platform-admin` / `revoke-platform-admin` are the only way a `platform_admins` row is created or removed — verified by grep, not assumed: `PlatformAdminRepository.Grant` has exactly one call site outside test code, `runGrantPlatformAdmin` in `api/cmd/adminctl/main.go`. There is no HTTP route and no self-promotion path. Entering `/admin` costs the password again regardless of session age; a correct re-entry stamps `sessions.admin_grant_expires_at` thirty minutes out and is cleared by sign-out for free — not extended by activity, unlike the session itself. Failed attempts count against their own ledger, `admin_reauth_attempts`, never the household-scoped `login_attempts`: three wrong admin passwords lock the admin surface with `423` while the same browser's household sign-in keeps answering `200`, walked directly (criterion 6). **Two rough edges found on the walk, neither a criterion failure:** the wrong-password screen shows sign-in's own copy, "That email or password is incorrect.", on a screen with no email field; and a locked surface still shows the ordinary password prompt on reload rather than a lockout message — the lock is discoverable only by submitting, and a submission made while still locked extends it (ADR 5's accepted limits) |
| Admin audit log | ✅ | Every request that reaches `auditAdmin` writes one `admin_audit_log` row before the handler runs, reads included — middleware, not a per-handler call, so a handler that forgets is not a failure mode that can happen. `auditAdmin` sits behind `requirePlatformAdmin` in the chain, so a non-admin's or an unauthenticated request never reaches it and is never logged; the log is complete for the surface it can see, not for every request the path `/admin/*` receives. Append-only: no delete route anywhere in the product, and `adminctl prune` does not touch it. Walked directly (criterion 14): the row count grew by exactly one for a single page view |
| Feature flags — registry, resolution and enforcement | ✅ | Four flags at launch (`signups_open`, `telegram_sign_in`, `notification_delivery`, `family_calendar`); a household override beats a global override beats the compile-time default, resolved fresh on every authenticated request rather than cached. `requireFeature` answers `404`, not `403`, for a disabled route — on pre-auth paths too, where it resolves the global set only, so a household override can never apply before a household is known. Walked directly (criteria 9–12): turning `family_calendar` on globally opened `GET /api/v1/family/calendar`; a household override closed it for that household alone; deleting the override reopened it, proving "no opinion" differs from "explicitly off"; turning `signups_open` off answered `404` on both the public sign-up form and its token-completion route together, and restored both when turned back on |
| Admin flags screen (`/admin/flags`) | 🟡 | Lists every flag with its description, compile-time default and current global state, and toggles the global value. **Two gaps found on the browser walk; the final fix wave (2026-09-02) closed the accessible-state half of the second, the rest remain open:** there is still no control to *create* a household override — the per-household state the flags model exists to support (a global default with a per-household exception) is reachable only by a hand-written `PUT`, never by a click. **The household list a picker needs now exists (`/admin/households`, 2026-09-02); the control itself does not** — the product owner chose to build support lookup and metrics first (households spec §1), so what was "there is no list to pick from" is now only "nobody has wired the picker to the list". The screen's only interactive control — a segmented On/Off toggle — is still 12px muted-grey text on a transparent ground, right-aligned roughly 1900px from its own label, and did not register on a first read of the screen at all, confirmed only through the accessibility tree; placement, not contrast, is the problem (a contrast check on the same text measured roughly 5.4:1, passing WCAG AA), and placement is out of scope for this wave. What the wave did fix: the "Default" segment (no override at all) used to carry its current-ness in background colour alone, with neither it nor a screen reader having any way to say which of the three states — Default, On, Off — was current, since it is a status span rather than a button and so never carried `aria-pressed` the way On and Off do. It now carries `aria-current="true"` whenever it is the flag's current state, so the three states are distinguishable to assistive tech even though the toggle is still hard to find. A green suite proved the underlying toggle worked; it could not have shown that nobody could find it |
| `adminctl` — `grant-platform-admin`, `revoke-platform-admin`, `list-platform-admins`, `unlock-admin` | ✅ | Four new commands, no UI — the same shape `Retention pruning (adminctl prune)` already has in Household settings, above. `unlock-admin` clears `admin_reauth_attempts` for one user, the admin surface's equivalent of a magic link; walked directly (criterion 7) |
| Admin audit screen (`/admin/audit`) | 🚫 | **Descoped by the product owner on 2026-09-02 — not the design's marking, the owner's decision.** It was built first: `GET /admin/audit?limit=N` in the granted group, `RecentAdminAudit` joined to `users` so rows named their actor, an `AdminAuditPage` with limit-only "Show more" to the service's 500 cap, and a Flags · Audit nav in `AdminShell`; every suite green, three mutation checks red, and a browser walk that found and fixed one defect (the active nav link was indistinguishable — see `docs/LEARNING.md`, Frontend). The owner then judged the screen unnecessary and asked for it to be removed rather than merged. The code is gone from the tree; the log is read through `psql` as before. `AdminService.RecentAudit`, kept at the time for the tests that used it, was deleted on 2026-09-13 together with `AdminAuditRepository.Recent` and its query: nothing in production reached any of it, and a test that exists only to test unreachable code protects nothing (`docs/reviews/2026-09-13-codebase-review.md` §4.2). The one thing kept is unrelated to the screen: `useAdminFlags` no longer refetches on window focus, because every refetch of an audited route is itself an audit row. A patch of the removed work was saved outside the repository at the time, but the honest statement is that reinstating it means rebuilding from the spec (§2.4, §7) |
| Read-only database browse | ✅ | Design spec §4, expanded in `docs/superpowers/specs/2026-09-04-hearth-database-browse-design.md` (which wins where the two differ). **The piece originally asked for, and the last of the four.** **Walked 2026-09-04, Task 11 of the plan — 15 of 15 criteria pass** (`docs/superpowers/plans/2026-09-04-hearth-database-browse-verification.md`), which is what moved this row from 🟡 to ✅: the row carried a 🟡 for the sole reason that the walk had not run. Everything was exercised against the real stack — both 503 states, the write refusal against the live `hearth_readonly` role, the audit delta, and all four viewport widths on both screens, none of which had ever rendered in a browser before (task 9 could not; nothing was serving the frontend). **One defect found and fixed in the walk, and it was prose, not behaviour:** the comments on `domain.NullCell` and on the screen's `Legend()` both explained `«null»` with `users.password_hash`, which is indeed NULL for a magic-link-only member — and renders `«redacted»`, never `«null»`, because redaction is substituted into the `SELECT` list unconditionally and wins over NULL. The one example offered for what the marker is *for* was the one column where it cannot appear. Both now name `users.email` and `goal_contributions` and warn the reader off `password_hash`; no new test, because the corrected claim was already asserted by `browse_repo_test.go:142`, which was mutation-checked instead (it went red with `a NULL in a redacted column rendered as "«null»", want "«redacted»"`). The uncomfortable half is that the test beside the comment had the truth the whole time. **Five things were met by an interpreted path and the record labels each one**: criterion 7 on `goal_contributions` and `users.email` rather than the brief's unobservable column; criterion 9's no-repeat proof on a static `categories?limit=5` because the only table over one page is `admin_audit_log`, which grows on every view of itself (the write-between-pages case a browser cannot stage is cited to `browse_repo_test.go:160`, which covers it); criteria 2 and 6 read through the Performance Timeline and `fetch(...).text()` rather than devtools' Network tab; and the stack brought up with `docker compose up -d --build` rather than a foreground `make dev`. **The walk also made one wrong claim of its own, caught in review and retracted in the file**: it said the brief's criterion 13 SQL omitted a `NOT NULL` column and so could not prove anything: running it shows `cannot execute INSERT in a read-only transaction`, because both of the role's guards fire in `ExecutorStart` and `NOT NULL` is checked in `ExecutorRun` — the brief was right. **The remaining gap is a deployment decision, not a missing capability:** production ships with it switched off — the product owner's decision on 2026-09-04 to ship dark: merged and deployed with `DATABASE_READONLY_URL` unset, so the live box shows the not-configured panel until an operator runs `deploy/PROVISION.md` section 10. Built everywhere, on nowhere real. **What it is:** two granted routes, `GET /admin/db/tables` and `GET /admin/db/tables/{table}?limit=&offset=`, and one screen at `/admin/database` (a fourth operator nav link) — a table list with row and column counts, then one page of one table. No filters, no sorting, no joins, no export and no SQL box; `psql` over SSH stays the tool for anything more (`deploy/README.md`'s Break-glass now starts here instead). **The guard is Postgres's, not this codebase's.** It reads through a *second* connection pool as `hearth_readonly`, a role granted `SELECT` on `public` and nothing else, with `default_transaction_read_only` and a 3-second `statement_timeout` set on the role itself. Only the timeout is *also* set on the pool (`readonly_pool.go`), as a connection runtime parameter, so that a box provisioned from an older `readonly-role.sql` is still bounded — the read-only setting is role-side only, and the pool's own contribution to the write guard is the check below rather than a second copy of that setting. `postgres.OpenReadOnly` runs a write-privilege check in `AfterConnect`, so it holds for *every* connection the pool ever opens rather than only the first, and the API refuses to boot when that check finds the role **can** write; `NewBrowseRepo` takes a `*ReadOnlyDB`, a distinct type, so the adapter cannot be built over the read-write pool by mistake. A table name is matched against `information_schema` through that same pool first — which makes it a privilege check as well as an existence check — and quoted with `pgx.Identifier` second, never concatenated. Redaction fails closed by column *type* (`bytea` and `bytea[]`) as well as by name (`_hash`, `_secret`, anything containing `password`, case-insensitively), and is emitted as a literal **inside the `SELECT` list**, so a secret column is never fetched at all: `«redacted»` on screen, and its bytes never leave Postgres. The type rule reads `udt_name` as well as `data_type`, because `data_type` reports a *category* rather than a type name for arrays (`ARRAY`) and for domains and extension types (`USER-DEFINED`) — six columns of this schema already do; the one shape it still cannot reach is a **domain** over `bytea`, which is stated as a limit rather than glossed, and is held by `browse_repo_test.go`'s schema sweep (added in the final fix wave — the test the design spec named as the one that would be easy to omit, and which the plan then omitted). `«null»` is a separate marker, because "you may not see this" and "there is nothing here" are different facts and a `[][]string` merges them. Paging is `ORDER BY` the primary key, `ctid` when a table has none — `OFFSET` without `ORDER BY` repeats and skips rows the moment anything writes between two pages, silently. The audit log needed no change at all: `auditAdmin` already records the path and the query string, which is where the table name and the offset live — which is also why paging goes through the URL rather than component state. **Two things beyond the parent spec §4 are worth knowing because both are invisible until long after the change that caused them.** `ALTER DEFAULT PRIVILEGES FOR ROLE hearth` is in the role script: without it, `GRANT SELECT ON ALL TABLES` covers only the tables that existed when it ran, and the next migration's table is missing from the browse with no error anywhere. And unconfigured, misconfigured and unavailable are **three** answers, not one: unset gives `503 DB_BROWSE_NOT_CONFIGURED` naming the variable (never a fallback to the read-write pool, and never an empty table list, which would read as "this database has no tables"); an unparseable DSN or one that can write **refuses the boot**; but a database that is merely unreachable **does not** — it answers `503 DB_BROWSE_UNAVAILABLE` from a stand-in browser that carries the boot failure so the log can say why. That last distinction is the restore-day case: the day a set variable meets a missing role is the day someone is rebuilding the box, and taking the household product down over an operator panel would invert the whole promise. **The infrastructure dependency the row always warned about is real**: `hearth_readonly` is cluster-level, so it is created by `deploy/readonly-role.sql` during provisioning rather than by a migration — and, for the same reason, it is in **no backup** (`backup.sh` dumps one database with `--no-privileges`), so a restore re-runs that script. It is idempotent, so "after every restore" is the whole instruction. See [ADR 5](adr/0005-platform-admin-authorization.md), amended 2026-09-04 for what this feature proved about its own narrowing |
| Outbound message inspector | ✅ | Design spec `docs/superpowers/specs/2026-09-04-hearth-outbound-inspector-design.md`, expanding §5 of the admin-surface spec. Proxies Mailpit's HTTP API rather than storing links: every token in this schema is stored hashed, and inventing a raw-link store to solve a convenience problem is the wrong trade. `domain.ExtractLinks` (stdlib only) pulls URLs out of a body already fetched; `usecase.MailOutbox`/`AdminOutboxService` keep the HTML part from ever reaching the HTTP layer; `adapter/mail/mailpit_outbox.go` speaks to exactly two upstream paths — `GET /api/v1/messages` and `GET /api/v1/message/{id}` — proven by a test that fails on any third, because Mailpit's own `link-check` endpoint issues a real request to every link it finds and would spend the very tokens this screen exists to hand out (see `docs/LEARNING.md`). Two granted routes, `GET /api/v1/admin/mail` and `GET /api/v1/admin/mail/{id}`, answer `503 MAIL_INSPECTOR_NOT_CONFIGURED` when `MAILPIT_API_URL` is unset, `502 MAIL_UPSTREAM_UNAVAILABLE` when Mailpit itself cannot be reached, `404` for a message Mailpit no longer holds (its store has no volume — a container restart loses it), and `400 INVALID_ID` for anything that is not Mailpit's own 22-character id shape. The list carries no body or snippet, so seeing a live link stays a deliberate second click with its own audit row. **Closes a live operational pain rather than adding a capability** — under [ADR 3](adr/0003-mail-stays-on-the-box.md) no mail leaves the box, so handing someone an invite used to mean opening an SSH tunnel to Mailpit and copying the link out by hand (`deploy/README.md`); the tunnel is now the fallback for when the API itself is what is broken, not the only way. **Walked 2026-09-04, Task 9 of the plan — 15 of 15 criteria pass, one caveat** (`docs/superpowers/plans/2026-09-04-hearth-outbound-inspector-verification.md`): a real defect was found and fixed during the walk itself, not shipped — adding the `Mail` link to the shared operator header (`AdminShell.tsx`) pushed it 14px past a 305px viewport on every `/admin/*` route, fixed with `flex-wrap` on the nav and re-verified across four widths on both screens, plus the two sibling admin screens the same header serves. Criterion 8's caveat: the exact hyphen/underscore trailing-character case the domain code's own comment names as the real risk could not be forced against a live link within the walk's own hour (the account's magic-link rate limit was already spent by then) and was instead confirmed at the unit-test level, where it already has a dedicated case |
| Households and metrics | ✅ | Design spec §6, expanded in `docs/superpowers/specs/2026-09-02-hearth-admin-households-design.md`. Four tiles, explicit search over households and members (Telegram-only members by name, since they have no email the operator could know), most-recently-active ordering from a throttled `sessions.last_seen_at`, and a read-only drill-in with members, channel, pending invites and the household's sign-in lockout. No money on either screen, asserted by exact key sets rather than by reading the handler — financial data stays behind the database browse, so reading a customer's finances costs a deliberate second step and a second audit row. Reads tables that already exist; no analytics table, because a counter that can drift from the rows it counts is worse than a query. **Walked 2026-09-02, Task 11 of the plan — 15 of 15 criteria pass, with two caveats** (`docs/superpowers/plans/2026-09-02-hearth-admin-households-verification.md`): criterion 7's caveat was a real defect — the "Nothing matches" message's own Clear button restored the list but left the search box showing the stale query — fixed in the same commit that recorded the walk; criterion 12 was confirmed against the drill-in's own lockout callout through the API, with the browser's admin session kept alive throughout, rather than against the sign-in screen's own local error state. **Named gap, not a criterion failure:** an expired, unaccepted invite is invisible on this screen by the spec's own "pending only" rule (both the metrics tile and the drill-in's "Pending invites" list filter on `expires_at > now()`) — an operator troubleshooting a stale invite still needs `psql` |

---

## 10 · Automation

**Not in `design/Household Dashboard.dc.html` at all.** Added 2026-09-08 when
the product owner asked for a way to let an AI agent drive the product. Counted
here the way §9 is: a row that exists and works is on the map whether or not
the design drew it. Decision and shape in
[ADR 6](adr/0006-a-cli-as-the-automation-surface.md); manual in
`docs/CLI.md`; spec in
`docs/superpowers/specs/2026-09-08-hearth-cli-design.md`.

| Feature | State | Notes |
|---|---|---|
| `hearthctl` — a command-line client of the API | ✅ | `api/cmd/hearthctl`, built by `make hearthctl`. Signs in with `POST /auth/sign-in`, stores the session and CSRF cookies in `~/.config/hearth/<host>.json` (0600, one file per host), sends `X-CSRF-Token` on every write. `login`/`logout`/`whoami`, `list <kind>`, `api <METHOD> <path> [--data]` for any route, five typed inserts (`transaction`, `account`, `bill`, `goal`, `category` `add`), and `routes` — a hand-kept table a test diffs against `router.go` both ways. Goes **through** every guard, never around them (ADR 6). **Walked against the dev stack 2026-09-08**: account, expense, income, bill, goal and category all inserted from the shell; the ledger showed both rows with the right signs and the account balance read 500000 + 650000 − 8450 = 1141550 in `list accounts` and S$11,415.50 on the Overview. Three mutations (drop the CSRF header, rename a route in the table, stop mapping 401) each turned a test red. **Known gaps, deliberate:** amounts are minor units only (no `12.34` parsing); sign-up, magic link, Telegram and invite acceptance are not wrapped |
| Idempotent `POST /transactions` (`Idempotency-Key` header) | ✅ | Migration `00015`: nullable `transactions.idempotency_key` with a partial unique index per household. `TransactionService.CreateOrReplay` inserts first and looks up second, so two racing retries are settled by the index; a replay compares every caller-controlled field (`domain.Transaction.SameCreate`) and answers the stored row with 200, a mismatch `409 IDEMPOTENCY_KEY_REUSED`, a malformed key `422`. No header means the old behaviour exactly; the web app sends none. **Verified live 2026-09-08**: same key twice → one row, 200 second time; same key different amount → 409 with the body shown. Three mutations (fake repository stops enforcing the key, service stops comparing fields, adapter stops translating the constraint) each turned a test red — the last one surfacing as `409 ALREADY_EXISTS` from the real database, which is how the translate case was proven load-bearing. Only transactions carry a key; other creates do not (spec decision 7) |
| `hearthctl transaction import <file.csv>` | ✅ | Client-side loop of keyed `POST /transactions`, no bulk route. Names or ids for accounts, categories and members; every row resolved before anything is sent, one bad row blocks the file; default key is a content hash plus `#n` for identical rows, so the same file run twice is all replays. **Verified live 2026-09-08**: a four-row file with one unknown account sent nothing and named line 5; the three-row file created 3 then replayed 3; the ledger in a real browser showed six rows for two runs plus one keyed add, no duplicates. The first live run created 3 twice — the dev `api` container's `air` had not rebuilt on the mounted volume, so the old binary answered; `docker compose restart api` fixed it and LEARNING carries the note |
| Personal API tokens for headless callers | ✅ | [ADR 7](adr/0007-personal-api-tokens.md), migration `00016`. `Authorization: Bearer hearth_…` resolves to the member's own Scope; Bearer wins and never falls back to the cookie; CSRF is skipped for a resolved token only; a token cannot mint, revoke, sign out or reach `/admin`; expiry required (90 days default, 365 max); membership update and removal revoke tokens beside sessions. `hearthctl token create|list|revoke` from a browser session, `hearthctl login --token` / `HEARTH_TOKEN` on the headless side. **Walked live 2026-09-08**: minted, listed (prefix only), signed in with it in a second config dir, `whoami` as the owner, a category written with no CSRF header, `token create` and a raw `POST /auth/tokens` through the token both refused (`SESSION_REQUIRED`), `/admin/flags` through the token 404, revoked from the browser session, next call exit 2. Three mutations (cookie fallback, CSRF skip removed, member removal no longer revoking tokens) each turned a test red. **Gap, closed 2026-09-23:** Settings' Access panel (the next row) now lists, creates and revokes a member's own tokens |
| Manage API tokens in Settings | ✅ | Settings' **Access panel** (`AccessPanel.tsx`) lists a member's own live API tokens — name, prefix, created, last used, expiry — with **Revoke** on their own rows only (in-page confirm, not `window.confirm`), and a **New token** dialog (`NewApiTokenModal.tsx`) offering 30 / 90 (default) / 365-day expiry that shows the raw `hearth_…` secret exactly once, Copy only, and drops it from memory on close. `ApiTokenList.tsx`, `useHouseholdAccess.ts`. Spec: `docs/superpowers/specs/2026-09-23-hearth-household-access-list-design.md` (decision 11). **Walked 2026-09-23 — 14 of 14**, in real Chromium with owner, partner and limited-member sessions: `docs/superpowers/plans/2026-09-23-hearth-household-access-list-m3-verification.md` |
| Household access list — every member's tokens and chats (no mockup) | ✅ | Not in the design at all: previously an owner could not answer "who and what can get into our household right now?" without a terminal, and could not see a partner's token or chat at all. New route `GET /api/v1/household/access`, **browser session only** (`requireCookieSession` — a leaked API token must never be able to enumerate every member's token prefixes and chat usernames). The handler reads the caller's role and picks the scope itself: an **owner** gets `AccessListService.ForHousehold` (every member's tokens and chats); a **limited member** gets `ForMember` (their own only) — the frontend never decides this. `telegramEnabled` is true only when a bot is configured **and** the household's `telegram_sign_in` flag is on; false hides the Linked chats group and withholds chat data entirely. `AccessPanel.tsx` renders both groups plus a one-line pointer to the pending-invites list already in Members (not repeated here, spec decision 2). Spec: `docs/superpowers/specs/2026-09-23-hearth-household-access-list-design.md`. **Walked 2026-09-23 — 14 of 14**, in real Chromium with owner, partner and limited-member sessions: `docs/superpowers/plans/2026-09-23-hearth-household-access-list-m3-verification.md` |
| Telegram chat commands — `/spend`, `/income`, `/balance`, `/recent`, `/help` | ✅ | [ADR 8](adr/0008-authorisation-at-each-channels-inbound-edge.md), spec `docs/superpowers/specs/2026-09-08-hearth-telegram-commands-design.md`. A fixed grammar with quoted names; amounts parsed in the account's currency with integer arithmetic (`domain.ParseAmount`, JPY 0 places, BHD 3); account defaults to the household's only cash account or is refused with the list; categories offered by kind; dated today, paid by the sender; the update id is the idempotency key so Telegram's redelivery replays. The guard — owner **and** money, chat resolved to a membership first — is the adapter's `Commander`, the channel's edge, not a service. Nineteen tests across domain, usecase and adapter, including the poller dispatching only with `WithCommands`. **Walked live on 2026-09-08** against a development bot (`@HearthOinkDevBot`) once the owner created one — the shared production token had made the dev poller lose every update to the other consumer (`terminated by other getUpdates request`). The owner sent `/balance`, `/spend 4.50 coffee` and `/recent` from their already-linked chat; the ledger holds `expense 450 coffee` with idempotency key `telegram-update-172668165`. Not walked by hand: the unlinked-chat refusal and the limited-member refusal (both need a second Telegram account; covered by adapter tests) |
| Telegram free text — "spent 84.50 on groceries", read by a language model, written on `/yes` | ✅ | Stage 5b of the same spec. `usecase.IntentParser` port; `adapter/anthropic` implements it with `claude-opus-5` at effort low, one strict `log_transaction` tool, the household's names in the prompt, and a fail-closed read (no tool call, a refusal, or an unknown kind is "none"). **Never a write on its own**: the Commander shows the reading back and holds it five minutes; `/yes` writes it keyed by the sentence's update id, `/no` discards, a stale or second `/yes` writes nothing. The guard runs before the parser, so a stranger's sentence never reaches the API. Off unless `ANTHROPIC_API_KEY` is set — the bot says "commands only". Tested against a fake Messages API that pins the request shape, plus the confirm flow end to end with mutations for "write before /yes" and "/yes after expiry". **Now OpenRouter only:** an open-weight model through `adapter/openrouter` (plain `net/http`, forced tool call, `OPENROUTER_API_KEY` + up to three `OPENROUTER_MODEL` ids tried in order), with prompt, schema and the fail-closed reader in `adapter/intent`; every parser call capped at 30 s by the Commander. Built first on Claude; the owner's first call was refused for lack of credits, they chose free models, and the Claude adapter was removed (04c4da9 holds it). **Walked live on 2026-09-08** from the owner's chat on `@HearthOinkDevBot` with the three-model free list: "spent 12.30 on lunch" read back and written on `/yes` — the ledger holds `expense 1230 lunch` keyed `telegram-update-172668172`, once; "hello there" answered "could not read that as an expense or income" and wrote nothing. Two earlier attempts failed on a single model's `429` and on a four-id list (OpenRouter caps it at three), both now refused or routed around at boot. **Known, accepted:** no per-chat ceiling on parser calls for an authorised owner yet (a stranger's or limited member's sentence never reaches the API, and is not even answered); on free models that costs nothing, so it waits for a paid one |
| Daily digest — the bot speaks first: bills due within three days, budget lines past 80% | ✅ | Stage 6, spec `docs/superpowers/specs/2026-09-08-hearth-nudges-design.md`, [ADR 9](adr/0009-scheduled-work-runs-inside-the-api.md). Rules, not a model; one message per linked owner-with-Money per household per day; autopay bills excluded; nothing to say means no message. At-most-once by a claimed `nudge_deliveries` row (migration `00017`), released on a failed send. Scheduler in-process on a 15-minute tick; `NUDGES_AT` + `NUDGES_TIMEZONE`, both or neither, refused without Telegram. The recipients query is ADR 8's outbound half (owner **and** Money). **Walked live 2026-09-08**: a bill due in two days, `nudge sent` in the log (Telegram accepted the send), one ledger row, and a restart that sent nothing; the rendered message and a live `/nudges off` → `on` are still to be seen by the owner. **Known gaps:** one time zone for the whole install; the column belongs on `households` when a second zone signs up. And it says nothing about spending against a cap of 0, although the Budget page shows that as over: there is no percentage of 0 to be past 80% of |
| `/nudges on\|off` — stop or resume the digest for this chat | ✅ | Same guard as `/spend`; stored on `telegram_accounts.nudges_enabled` (per phone, not per household). Says "not configured on this install" when the digest is off rather than saving a choice nothing reads. Tested: the toggle, usage on anything else, a limited member never reaches it; the postgres recipients test proves an opted-out owner is skipped |

## Suggested order

**Reprioritised 2026-09-02 by the product owner: the four remaining
platform-administration features come before any further household work** —
**none, now.** All four are settled: the audit screen was built, walked and
then descoped the same day (its row in section 9 says why), households and
metrics was built later that same day, and the outbound message inspector
and the read-only database browse were both built 2026-09-04. That was a
preference, not a dependency, and it is worth naming as one — see "what this
costs" below. The order *within* each group is still dependency.

**First — finish the operator surface (section 9). Done, 2026-09-04.**
Items 1–4 below are all struck through and section 9 has no ⬜ left. The
numbering is kept so earlier references to "item 2" and "item 4" still point
at the same things. One piece of unfinished business survives the group and
is deliberately *not* an item of its own: the flags screen's named 🟡 gap —
there is still no control to create a per-household override, and the
household list a picker would need has existed since 2026-09-02. It is a
small addition to a built screen, not a slice.

**So the next work is item 6, Marriage's remaining ⬜ — and Agreements is
the interesting one:** it is append-only and versioned rather than CRUD,
which makes it a design question before it is an implementation one. Items 5,
7 and 8 follow it in the same dependency order they always had.

**Item 6 is done, 2026-09-06 — built, reviewed and walked.**
Agreements turned out to be exactly the design question this section
predicted: its own spec
(`docs/superpowers/specs/2026-09-05-hearth-agreements-design.md`) settled it
in 22 numbered decisions, eighteen tasks later the four tables, the
service, the seven routes and both screens were built and reviewed
(`915edba`), and Task 18's own fifteen-criterion browser walk then ran and
passed, 15 of 15, on 2026-09-06 — every row above now reads ✅. Item 6 will
never reach "every row ✅ in the whole section" the way section 9's items
did, though: its two remaining ⬜ rows (Vision's marriage-duration row and
"Popular starting points") are permanent, drawn-but-not-built decisions,
not open work. ~~**So item 7, Family, is where the next spec opens.**~~

**Item 7 is out of this release — the product owner deferred the Family
calendar on 2026-09-07**, so §7 is now three 🚫 rows and the next spec does
*not* open there. See §7 for what was deferred and what brings it back.

**With Family out, no ⬜ row anywhere is a slice of its own any more.** The
four remaining household areas are all built; what is left across §§1–6 is
eighteen 🟡 gaps and fifteen ⬜ rows, and they do not share a shape. The
recommended next work is the one group of them with a **single root cause**:

**Next — Notifications delivery (§3, four 🟡 rows).** "Bill due reminders",
"Overspend alerts", "Monthly retro reminder" and "Weekly family digest" are
each stored, served and editable end to end, and **not one of them is ever
sent**. Today a household toggles a switch the design's own copy promises
will deliver something, and nothing happens — the only 🟡 group in this file
where the product actively tells the user something untrue. Four rows, one
cause, no dependency on anything unbuilt.

Two things it must settle before code, both of which are existing decisions
it would contradict — and `CLAUDE.md` requires saying so rather than
overriding them silently:

- **Nothing in this codebase runs on a clock.** The only cron anywhere is the
  box's nightly backup. Budget decision 1 and Goals decision 4 each refused
  outright to invent this product's first scheduler inside their own feature,
  and Bills decision 3 records the consequence in the product's own copy —
  "nothing pays itself, because nothing in this product runs on a clock". A
  reminder needs that scheduler, so the spec has to make the argument for it
  openly rather than quietly reversing three decisions.

  **The Bills spec already says this group is one piece, not several gaps.**
  Its own "Out of scope" section names bill reminders, automatic goal
  contributions and automatic month-end rollover and calls them "one missing
  piece, not three gaps". So the work closes more than the four notification
  rows: §5's **"Roll unspent into savings"** is 🟡 for exactly this reason —
  the manual move ships, the design's automatic month-end toggle does not —
  which makes it **five 🟡 rows across two sections behind one cause.**
- **Mail does not leave the box** ([ADR 3](adr/0003-mail-stays-on-the-box.md)),
  so a reminder that goes by email reaches nobody in production. Telegram is
  the channel that works ([ADR 4](adr/0004-telegram-as-a-second-delivery-channel.md)),
  which makes a household with no bot linked the case to design for, not the
  edge case. This is also where ADR 4's deferred `Notifier` port earns its
  existence on the terms ADR 4 itself set: a second implementation **and** a
  second caller. A scheduled reminder is that second caller — the first code
  in this product that must *choose* a channel.

The `notification_delivery` flag already exists in the registry, so this ships
dark the same way the calendar stub did.

**Two honesty items, neither of them work, both the owner's call.** The three
**Link account** rows (§5, ⬜) describe the SGFinDex flow that is restricted to
licensed financial institutions — this product cannot build them, so ⬜
overstates them and 🚫 with the reason is the truthful symbol; not moved
here, because "unbuildable" is a judgement to confirm rather than assume. And
the **flags screen's** named 🟡 gap (§9) is unchanged: still no control to
create a per-household override, still a small addition to a built screen
rather than a slice.

1. ~~**Admin audit screen**~~ — **removed from the roadmap 2026-09-02.**
   Built and walked that day, then descoped by the product owner as not
   needed; the log stays readable through `psql`. Not deferred — cut. The
   numbering below is kept so earlier references to "item 2" still point
   at the same thing.
2. ~~**Households and metrics**~~ (§6) — **built 2026-09-02**, on branch
   `admin-households` and to its own spec,
   `docs/superpowers/specs/2026-09-02-hearth-admin-households-design.md`,
   which expands §6 of the admin-surface spec. Its browser walk ran the same
   day, Task 11 of the plan — 15 of 15 criteria pass, with two caveats;
   section 9's row carries them. It read tables that already existed, as
   predicted, plus one new column
   (`sessions.last_seen_at`). The flags screen's named 🟡 gap is *closer*
   rather than closed: the household list a per-household override picker
   needs now exists, the picker does not. Numbering kept, as for item 1.
3. ~~**Outbound message inspector**~~ (§5) — **built 2026-09-04**, to its own
   spec, `docs/superpowers/specs/2026-09-04-hearth-outbound-inspector-design.md`,
   which expands §5 of the admin-surface spec. Needed `MAILPIT_API_URL` and
   nothing else. Closed a *live* operational pain rather than adding a
   capability: under ADR 3, handing someone an invite used to mean an SSH
   tunnel to Mailpit; `/admin/mail` now does the same job over Mailpit's own
   HTTP API, audited. **Walked 2026-09-04, later the same day, Task 9 of the
   plan — 15 of 15 criteria pass**, one defect found and fixed in the walk
   itself (the shared operator header's nav overflowed at 305px once this
   task's `Mail` link was added; fixed with `flex-wrap`), one caveat on
   criterion 8 (confirmed at the unit-test level instead of live, once the
   test account's own magic-link rate limit was spent); section 9's row
   names the verification file. Numbering kept, as for items 1 and 2.
4. ~~**Read-only database browse**~~ (§4) — **built 2026-09-04**, to its own
   spec, `docs/superpowers/specs/2026-09-04-hearth-database-browse-design.md`,
   which expands §4 of the admin-surface spec. Last of the four despite being
   the one originally asked for, and the sequencing was right on both counts:
   it was the only one with an infrastructure dependency — `hearth_readonly`
   is cluster-level, so it is provisioned rather than migrated, and
   `deploy/PROVISION.md` gained a section for it — and it had much the
   largest security surface. It was also the piece the other three de-risked:
   each of them exercised the re-auth grant and the audit log under real use
   before the surface that can read every household's finances arrived, and
   this one needed no audit change at all as a result. **Section 9's row is
   ✅**: its fifteen-criterion browser walk ran the same day and passed 15 of
   15 (`docs/superpowers/plans/2026-09-04-hearth-database-browse-verification.md`),
   which was the one of that row's two stated reasons for 🟡 that a walk could
   close. The other stands and is not a verification gap: production ships
   with the feature switched off by the owner's decision, so it is verified
   everywhere and running nowhere real until an operator runs
   `deploy/PROVISION.md` section 10. Numbering kept, as for items 1–3.

**Then — the household product**, dependencies as before. **As of 2026-09-04
this group is no longer "then": it is next**, and item 6 is where it starts.

5. **Money's remaining 7 ⬜** — 25 of 35 rows are ✅; what is left is the tail,
   not the slice
6. ~~**Marriage's remaining ⬜**~~ — **built, reviewed and walked, 2026-09-06**
   (`915edba`, eighteen tasks, walk in
   `docs/superpowers/plans/2026-09-05-hearth-agreements-verification.md`,
   15 of 15): Agreements' four tables, service, seven routes and both
   screens, to its own spec. Of Marriage's now twenty rows, 18 are ✅. The
   2 remaining ⬜ (Vision's marriage-duration row, "Popular starting
   points") are permanent design decisions, not open work, unlike items
   1–4 above this item never reaches "every row ✅." Numbering kept, as for
   items 1–4.
7. ~~**Family**~~ — **out of this release, 2026-09-07.** It was never blocked:
   the calendar's dependency on Bills for bill dates on the month grid was
   satisfied on 2026-08-10, and nothing about it proved unbuildable. The
   product owner deferred it. All three of §7's rows are 🚫 and the two
   deferred ones say what would bring them back. Numbering kept, as for items
   1–4.
8. ~~**Overview**~~ — **closed for this release at six of seven cards**, for
   item 7's reason and no other. The one card left, "This week" agenda, reads
   the calendar; its row stays ⬜ rather than 🚫 because the owner deferred the
   calendar and not the card. Everything else on that screen only aggregates
   the areas above, and those are built.

**What this cost.** Sections 1–8 are the household product — what a customer
buys. Section 9 is the surface the operator uses to run the install; no
household member can see any of it. Prioritising it meant the thing being sold
stood still while the thing that runs it improved. The case for doing it
anyway was real and is why the reprioritisation was made: the install is
live, sign-up is self-serve and ungated, and three of these four exist to make
a real install operable by someone who is not sitting at its database. Family
is the household work most visibly delayed by this choice — it is the one area
with nothing built at all, and it is item 7, still behind Marriage.

**That bill is now paid, and it is worth writing down what it bought and what
it did not.** Section 9's ⬜ column is zero. Every update that got it there —
the audit screen cut, households and metrics, the outbound message inspector,
the database browse — moved a row inside section 9 and nowhere else, and the
✅ column of the household product did not move at all. The operator surface
went from nothing to complete; what a customer buys is where it was. The next
update to this file should be a household row, and if it is not, this
paragraph is the one to re-read.

Each area gets its own spec → plan → implementation cycle. See `docs/HANDOVER.md`
for what to settle before the first task of the next one.
