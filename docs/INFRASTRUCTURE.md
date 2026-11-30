# Infrastructure — every external thing Hearth depends on

What exists outside this repository, what it costs, and **what breaks if it goes
away**. Written 2026-08-15, when the first production install went live.

`deploy/PROVISION.md` rebuilds the box. This file is the map of everything the
box depends on that is not the box.

No secrets are in this file, or in this repository. Where a credential is
needed, this says where it lives.

---

## The services

| Service | What it does | Cost | If it disappears |
|---|---|---|---|
| **Hetzner Cloud** | The server. CX23, Falkenstein, Ubuntu 26.04, `5.75.239.188` | ~$7.07/mo + ~$0.60 IPv4 | The site is down. Rebuild elsewhere with `deploy/PROVISION.md` and restore the newest backup. Data loss is bounded by the last nightly dump |
| **Cloudflare R2** | Backup storage, bucket `hearth-backups` | $0 — 10 GB free tier | **No new backups, and the existing ones are gone.** The most serious entry here. Point `RCLONE_REMOTE` at any other S3-compatible store; nothing else changes |
| **Niagahoster** (PT Web Media Technology Indonesia) | Registrar and DNS for `oink.my.id`, the production domain since 2026-11-29. Registered for three years | Rp16.900 the first year, ~Rp27.900/yr after (~S$2.30) | **The site is unreachable by name, TLS renewal fails, and every link already mailed points nowhere.** Expires **2029-11-29**: renew before then. A lapsed domain can be re-registered by someone else, who then receives every old link's traffic. The domain accepts `TXT` records, which is what let mail move to Resend (below). Resend's records are published here since 2026-11-30 (a DKIM `TXT` at `resend._domainkey.oink.my.id`; `send.oink.my.id` as a `CNAME` to `send.forge.rmta.net`, which supplies the bounce MX and SPF; a DMARC `TXT` `v=DMARC1; p=none;` at `_dmarc.oink.my.id`), so losing the DNS host also stops mail from verifying |
| **Dynu** | DNS for `oink.mywire.org`, the previous production name (free DDNS hostname). Since 2026-11-29 Caddy only redirects it to `oink.my.id` | $0 | Old bookmarks and links mailed before 2026-11-29 stop working; nothing else. **Why it was replaced:** carrier security filters block the whole dynamic-DNS category. On Singtel mobile with Mobile Protect, `https://` showed an expired self-signed `CN=singtel.com` certificate, and `http://` showed a block page |
| **Resend** (SMTP relay) | Sends every email Hearth sends: sign-in links, sign-up links, invites. The API talks SMTP to `smtp.resend.com:587` over mandatory TLS (`SMTP_ADDR`, `SMTP_USERNAME=resend`, `SMTP_PASSWORD` = the API key, `SMTP_FROM="Hearth <noreply@oink.my.id>"`). The sending domain `oink.my.id` is **Verified** in Resend, with these records at Niagahoster: DKIM `TXT` at `resend._domainkey.oink.my.id`; `send.oink.my.id` `CNAME` to `send.forge.rmta.net` (it supplies the bounce MX and SPF); DMARC `TXT` `v=DMARC1; p=none;` at `_dmarc.oink.my.id`. Replaced Mailpit in production on **2026-11-30**: the owner typed the key into the box's `deploy/.env`, the API logs `sending mail smtp_addr=smtp.resend.com:587 tls_mode=mandatory`, and a real sign-in email reached the owner's inbox ([ADR 3](adr/0003-mail-stays-on-the-box.md), amended) | $0 on the free plan: **100 emails a day and 3,000 a month**. Sign-up mail is capped at 49 a day and 2 requests per IP per hour, which leaves room for sign-in links but does not guarantee it: one network knowing one member's address can cause about 120 emails a day (48 sign-ups plus 72 sign-in links at 3 an hour), over the 100. Accepted at one household (the real-email spec's "Known risks") | **No email leaves: every sign-in and sign-up link stops arriving**, and email is the only way back into an account for a person without Telegram. Nothing errors loudly: the send is fire-and-forget, so check Resend's dashboard, not `/readyz`. The key lives only in the box's `deploy/.env` (below); a revoked key is replaced by creating a new one. Any SMTP relay works in its place by changing the four `SMTP_*` values, with no code change |
| **Telegram** (Bot API) | The second delivery channel for sign-in and sign-up links, when a bot is configured — and, since 2026-09-08, chat commands (`/spend`, `/balance`…) on the same poller and the daily digest going the other way (one `sendMessage` per owner-with-Money chat per household per day, when `NUDGES_AT` is set). **One token, one poller:** Telegram gives each update to exactly one `getUpdates` caller, so a dev stack sharing the production token loses every message to the other consumer (`terminated by other getUpdates request`, seen 2026-09-08). Since then there are two bots: the production one, whose token lives only in `deploy/.env`, and `@HearthOinkDevBot`, whose token lives only in the developer's local `.env`. Changing `.env` needs `docker compose up -d api`; `restart` keeps the old environment. Outbound only — the API long-polls `api.telegram.org`; there is no webhook and nothing new faces the internet | $0 — free, with no per-message charge and no domain, DNS record, business verification or legal entity required. That is the whole reason it was chosen over WhatsApp and SMS ([ADR 4](adr/0004-telegram-as-a-second-delivery-channel.md)) | **Telegram sign-in stops. Email sign-in is unaffected, and sessions already issued are unaffected** — no session depends on Telegram once it exists, because Telegram only ever carried the link. `POST /api/v1/auth/telegram/start` answers `404` and the sign-in screen hides the control, so the degradation is a missing button rather than a broken one. **Was not on the box on 2026-09-01**; by 2026-09-08 the local `deploy/.env` copy sets both values and something else polls the token, so this may no longer be true — verify on the box before relying on either reading |
| **OpenRouter** (OpenAI-dialect chat API) | Reads a plain sentence sent to the Telegram bot into an expense or income the person then confirms with `/yes` (`api/internal/adapter/openrouter`, ADR 8 stage 5b), through a gateway to open-weight models. **Optional and off by default**: built only when `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` are both set. Plain `net/http`, no SDK; one forced tool call per sentence; up to three model ids tried in order; 30 s timeout. (Claude through the Anthropic API was the first implementation, for one day on 2026-09-08; the owner's first call was refused for lack of credits and they chose free models instead, so that adapter and its SDK are gone) | $0 on a model whose id ends `:free` (rate-limited, and the free list changes month to month — hence the model is configuration, not code); otherwise cents per thousand sentences on the cheap paid ones. Configured on the owner's machine on 2026-09-08 with a free model; not on the box | Same as the Anthropic row: free text stops, everything else is untouched. A free model that is withdrawn answers with an error the log names (`openrouter chat.completions: 404 …`), and the fix is a new `OPENROUTER_MODEL` in `.env` |
| **Let's Encrypt** | TLS certificates, via Caddy's ACME HTTP-01 | $0 | Certificates stop renewing after ~90 days. Caddy can point at another ACME CA |
| **GitHub + GHCR** | Source, CI, and the three container images. CI (`.github/workflows/ci.yml`) runs `make lint` and `make test` on every pull request and builds the three images there without pushing them; on `main` it builds and pushes them only after lint and tests pass | $0 — public repo, so Actions minutes are unlimited. Private, the free allowance is 2,000 minutes a month; a pull request run uses about 16 and a run on `main`, which also builds the images, about 21 | No new deploys. The running box is unaffected; images already pulled keep serving |
| **healthchecks.io** | Two checks: "did the backup run?" and "is the disk filling up?" (`deploy/disk-check.sh`) | $0 | Backups could stop silently, and a filling disk would go unnoticed until Postgres stops |
| **UptimeRobot** | "Is the site up?" — keyword check on `/readyz` | $0 | Outages go unnoticed until someone opens the site |

**Two GitHub settings guard the path to production, and neither is a file in
this repository**, so a fresh fork or a recreated repository starts without
them:

- **`main` is protected** (since 2026-10-11): every change arrives by pull
  request, including the owner's, and nobody can force-push or delete the
  branch. Since 2026-10-13 a pull request also cannot merge until its `lint`,
  `test` and `images` checks are green. Those three names are job ids in
  `ci.yml`; the setting lists them by name, so renaming a job there without
  changing the setting blocks every merge. Read it back with
  `gh api repos/oandrz/Household/branches/main/protection`.
- **Dependabot** reads `.github/dependabot.yml`, which *is* in the repository,
  and opens a weekly pull request per ecosystem. Its security alerts are a
  separate switch under Settings → Code security.

Everything the build pulls in is pinned to an exact version on purpose, and
Dependabot is what moves the pins: every action in `ci.yml` (to a commit);
Caddy and Postgres in `deploy/docker-compose.prod.yml` (to a digest);
and every base image on a `FROM` line in `api/Dockerfile` and `web/Dockerfile`
(to an exact version and its digest). A pin changes nothing on the box until
the next `deploy.sh` run.

The Go version is decided in one place, the `go` line of `api/go.mod`. The
`Makefile` reads it from there; `api/Dockerfile` has to name the same version
by hand. `make lint` also runs `govulncheck`, so a known vulnerability that
the Go code can reach fails the `lint` check and blocks the merge until the
module or the Go version is raised.

**Total ≈ $7.70/month, unchanged by Telegram.** Everything except the server is
free tier, and at this data volume will remain so for years. Telegram is the
only row here with no free-tier *ceiling* to eventually cross — there is no
per-message price to grow into, which is exactly the property WhatsApp lost on
1 October 2026 and SMS never had.

## The credentials, and where they live

**Nothing in this table is in this repository.**

| Secret | Lives | Recoverable? |
|---|---|---|
| **`age` private key** | The operator's laptop at `~/.config/age/hearth.key`, and **on paper** in the escrow envelope | **No. Never. There is no reset.** Lose both copies and every backup is permanently unreadable |
| R2 access key + secret | `~/.config/rclone/rclone.conf` on the box, mode 600 | Yes — delete the token in Cloudflare and issue a new one |
| `POSTGRES_PASSWORD` | `deploy/.env` on the box, mode 600 | Yes, sort of — it is only needed to talk to the *existing* database. A restore into a fresh Postgres uses a new one |
| healthchecks.io ping URLs (`HC_PING_URL`, `HC_DISK_PING_URL`) | `/home/deploy/hearth-backup.env` on the box, mode 600 | Yes — create a new check |
| SSH private key | The operator's laptop, `~/.ssh/hearth_prod` | Yes — replace it through Hetzner's console |
| `SMTP_PASSWORD` (the Resend API key; `SMTP_USERNAME` is the literal `resend`) | `deploy/.env` on the box, mode 600, typed in by the owner. Never in the repo | Yes — create a new key in Resend and replace the line; `docker compose up -d api` to apply it |
| `TELEGRAM_BOT_TOKEN` | `deploy/.env` on the box, mode 600, beside `POSTGRES_PASSWORD` (and `.env` locally — gitignored, never committed). Placeholder lines only in `.env.example` and `deploy/.env.example` | Yes — in Telegram, `@BotFather` → `/mybots` → the bot → **API Token** → **Revoke current token** issues a new one. It travels with `TELEGRAM_BOT_USERNAME`, which is not a secret; `config.Load` refuses to boot if exactly one of the two is set |
| `OPENROUTER_API_KEY` (travels with `OPENROUTER_MODEL`, which is not a secret) | `.env` on the owner's machine (gitignored) since 2026-09-08; not on the box. When it is: `deploy/.env`, mode 600, beside the other secrets. Placeholder lines in both `.env.example` files. **Passed into the dev `api` container by name in `docker-compose.yml`** — production's `env_file` reads `.env` whole, the dev file does not (LEARNING j). `config.Load` refuses a key without a model and a model without a key | Yes — revoke at openrouter.ai/settings/keys and issue a new one. **What it can do if it leaks:** spend whatever credit the OpenRouter account holds (nothing, on free models) until revoked; it grants nothing in Hearth. The adapter never logs it, and its errors carry the status and the provider's message only — no URL, no request id | Yes — revoke in the Anthropic console and issue a new one. **What it can do if it leaks:** spend money on the leaker's requests until revoked; it grants nothing in Hearth. The adapter never logs it and its errors carry no URL |
| `hearth_readonly` password (inside `DATABASE_READONLY_URL`) | `deploy/.env` on the box, mode 600, beside `POSTGRES_PASSWORD`. **Not set on the box today** — the browse ships dark; the line is commented out in `deploy/.env.example` until an operator runs `PROVISION.md` section 10 | Yes, easily — it only talks to the *existing* database, and `ALTER ROLE hearth_readonly PASSWORD '<new>'` sets a new one in one statement; losing it costs one admin panel and nothing else. **What it can do if it leaks:** `SELECT` every table in `public` — every household's accounts, balances and transactions. **What it cannot:** write anything at all, and reach the database from off the box, since Postgres is never published (the Hetzner firewall allows 22/80/443 only, and the container publishes no port). So the exposure is bounded by already having a shell here, at which point `DATABASE_URL` in the same file is the larger problem |
| Hetzner / Cloudflare / Niagahoster / Dynu / GitHub logins | The operator's password manager | Yes — all send password resets to the operator's email |
| Resend account login | The operator's password manager, with two-factor sign-in turned on | Yes — Resend sends a password reset to the operator's email. **Why it matters more than it looks:** Resend's dashboard (Emails) can show each sent message, including sign-in links that are still valid for up to 15 minutes, so this login is a way into any account whose link was just sent. Keep **click tracking and open tracking off** in Resend: click tracking rewrites every link to go through Resend first, which would break the one-time links and put each one through a third party |

**There are two ways to turn Telegram off, and they degrade differently.**
Reach for the second unless you are actually responding to a leaked token.

1. **Revoke the token** (above). Immediate, needs no deploy, and stops the bot
   answering anyone — but it leaves the product *looking* like the feature
   works: `POST /auth/telegram/start` still answers `200`, the **Continue with
   Telegram** button is still on the sign-in screen, and a person who presses it
   gets a `t.me` link, presses Start, and is met with silence. The poller also
   logs a warning every backoff cycle, indefinitely.
2. **Remove both `.env` values and restart.** This is the clean switch: the
   route answers `404`, the frontend hides the control on that response, and
   nothing is offered that cannot work. Slower — it needs a restart — but it is
   the one that leaves the product honest.

**The hierarchy that matters:** every row above except the first can be
recovered by someone who can read the operator's email. The `age` key cannot be
recovered by anyone, ever. That asymmetry is why it, and nothing else, is the
thing printed on paper.

## The escrow envelope

A printed page held outside this machine, for the case where the operator is
unavailable. It carries the `age` private key, an explanation a non-technical
person can act on, the list of services above, and restore instructions for
whichever technical person they hand it to.

**It has been tested** (2026-08-15): the key was typed out fresh from the paper
and used to restore a real backup, reproducing all eleven tables and every
monetary value from live production. An escrow nobody has ever decrypted with is
a hope, not an escrow.

Regenerate it with the procedure in
`docs/superpowers/plans/2026-08-10-hearth-production-verification.md`, criterion
12. **Reprint and re-test it whenever the `age` key changes.**

## The two R2 rules, and why the numbers are not arbitrary

| Rule | Setting | Purpose |
|---|---|---|
| Object lifecycle | delete after **90 days** | Keeps the bucket inside the free 10 GB forever |
| Bucket lock | retention **30 days** | Objects immutable for a month — a compromised box cannot erase backup history |

**30 must stay below 90.** Locks take precedence over lifecycle rules, so a lock
longer than the expiry would block pruning permanently and leave a bucket that
can never be emptied. Never set indefinite retention here.

**Why a lock at all:** R2 has no write-without-delete token (Backblaze B2 does —
that was the main argument for it). The credential on the box therefore *can*
delete objects, so a server-side lock is the only floor under the backup history.

**Verified on the box on 2026-08-15, not read off the dashboard.** A delete of
an existing backup was refused (`failed to delete 1 files`, object still
present) and a fresh `backup.sh` run uploaded normally in the same minute. The
second half matters as much as the first: a lock that blocked *writes* would
have killed the nightly cron silently, with a missing heartbeat as the only
symptom.

This is also why `backup.sh` timestamps objects to the second rather than the
day — bucket locks refuse overwrites as well as deletes, so two runs on one day
would collide against a locked object.

## What runs on a schedule

| When | What | Where |
|---|---|---|
| **19:17 UTC** nightly (= 03:17 Asia/Singapore) | `backup.sh` — dump, gzip, `age`, upload to R2, then ping the heartbeat | `deploy` user's crontab; see `deploy/crontab.example` |
| Every 5 minutes | UptimeRobot polls `/readyz` for the keyword `ready` | UptimeRobot |
| ~Every 60 days | Caddy renews the TLS certificates (`oink.my.id`, and `oink.mywire.org` for the redirect) | Inside the `caddy` container |
| **Before 2029-11-29** | Renew `oink.my.id` at Niagahoster | A human; turn auto-renew on if the account allows it |
| Never automatically | **Deploys.** The box does not update itself | `deploy/deploy.sh`, run by a human |

**The schedule is written in UTC, deliberately.** Ubuntu's cron (vixie 3.0pl1)
**ignores `CRON_TZ`** — proven on this box on 2026-08-16 by scheduling a probe
in Singapore time under `CRON_TZ` and watching it not fire, then repeating it in
plain UTC and watching it fire. An earlier crontab set `CRON_TZ=Asia/Singapore`
and carried a comment claiming the schedule read as local time. It did not: the
backup was really scheduled for 11:17 in the morning, and had not run once.

Singapore observes no daylight saving, so a fixed UTC time always means the same
local time. **A timezone with DST would drift by an hour twice a year** and would
need `systemd` timers, which do honour `OnCalendar` with a timezone.

## Data flows leaving the box

Worth knowing exactly, because the answer is short:

1. **Nightly to Cloudflare R2** — the whole database, `age`-encrypted. Cloudflare
   holds ciphertext and cannot read it.
2. **A heartbeat ping to healthchecks.io** — a URL fetch, no content.
3. **Certificate requests to Let's Encrypt** — the hostname only.
4. **Image pulls from GHCR**, on deploy.
5. **Email to Resend, since 2026-11-30** — every
   sign-in, sign-up and invite message, each carrying a working link. Like
   Telegram below, this one carries links that grant an account.
6. **Telegram, if and only if a bot is configured** — and this one, like email,
   is different in kind from the four above it, so it is worth stating flatly:
   **Telegram sees every sign-in and sign-up link sent over it.** The first four
   leak ciphertext, a hostname, or nothing. This one puts a third party on the
   authentication and recovery path, in the same way Resend and the recipient's
   mail provider are on it for email — every link that travels this way grants an
   account. It is accepted for the same reason: the alternative is no delivery
   at all. What bounds it is that the links
   are short-lived and single-use (15 minutes for a magic link, 24 hours for a
   sign-up), that nothing else about the household ever crosses this channel —
   no balances, no names, no household id, only a URL — and that the chat is
   bound to one user, so a link Telegram delivers is one the account's own
   owner asked for. **Nothing flows this way on the live box today** — the
   change is not deployed there and no bot is configured — so this line
   describes a capability rather than traffic.

**Email now leaves the box, to Resend** ([ADR 3](adr/0003-mail-stays-on-the-box.md),
amended 2026-11-30). Sign-up links, invites and magic links go over SMTP with
mandatory TLS to `smtp.resend.com`, and each carries a working sign-in or
sign-up URL, so Resend and the recipient's mail provider can see (and Resend
logs) links that grant an account. That is the price of delivery. What bounds
it: links are single-use and time-limited, and nothing else about the household
(no balances, no names) is in the mail. Mailpit is development only. The
cut-over was done on 2026-11-30 and the old `mailpit` container was removed
(nothing listens on 8025), so there is no inbox on the box and the box sends
through Resend.

## Known gaps

- **The install is two-person, and Telegram narrows that without closing it.**
  Before the Resend cut-over (2026-11-30), nobody outside could sign up or recover an account
  without the operator relaying a link out of Mailpit by hand. Since the cut-over, email reaches real inboxes and that gap is closed
  (a Telegram bot, which is not configured on this box, was the other way). Configuring one (two `.env` values, a restart of a
  build carrying migration `00011`) makes **sign-up and magic-link recovery**
  self-service for a stranger with a Telegram account. It does **not** make
  **invites** self-service: invites deliberately stay on email in this slice,
  and notification preferences still send nothing at all
  ([ADR 4](adr/0004-telegram-as-a-second-delivery-channel.md)). ADR 3's exit
  condition was amended on 2026-09-01 for exactly this reason — "a third person
  needs an email" stopped being the trigger once a third person could arrive
  without one. That fix is now built: the domain exists and mail goes through Resend
  (see the Resend row).
- **Telegram sign-in was walked on 2026-09-01 and passed**, against a real
  BotFather bot on a developer machine — both the stranger path (a household
  created from a chat, with a NULL-email owner and a bound `chat_id`) and the
  returning path (a bound chat receiving a magic link rather than a second
  sign-up). `docs/FEATURE_TRACKER.md` moved both rows to ✅ on that basis, and
  `docs/superpowers/plans/2026-09-01-telegram-sign-in-verification.md` records
  the result per criterion. **It has not been exercised against the production
  install**, which has no bot configured — the two `TELEGRAM_*` values in
  `deploy/.env` are what turn it on there.
- **One box, no redundancy** — accepted; see [ADR 2](adr/0002-first-production-host.md).
  An hour of downtime is an inconvenience, not an incident.
- **The platform admin surface (2026-09-02) adds no new external service, and
  this line exists so the next reader knows that was checked rather than
  forgotten.** `platform_admins`, `feature_flags`, `household_feature_flags`,
  `admin_audit_log` and `admin_reauth_attempts` are five tables in the same
  Postgres this box already runs; `adminctl`'s four new commands are the same
  binary this box already deploys. Nothing in "The services" table above
  changes, and nothing new leaves the box. **Not on the box today** — the
  change is not deployed there, the same caveat the Telegram row above
  carries, for the same reason. This bullet used to end by promising that one
  unbuilt panel "will cost one new value here when it ships". **It has
  shipped, and this is that value.** The read-only database browse
  (`admin-db-browse`, open as
  [PR #18](https://github.com/oandrz/Household/pull/18) and not merged,
  2026-09-04 — code-complete, reviewed, and walked 15 of
  15, including the write refusal run against the real role rather than a stub:
  `docs/superpowers/plans/2026-09-04-hearth-database-browse-verification.md`)
  needs `DATABASE_READONLY_URL`: a second, `SELECT`-only
  Postgres role, `hearth_readonly`, reached over the connection already open
  to this same database. **No new service, no new cost** — the total above is
  unchanged. What it does add is this product's first genuinely
  *infrastructural* dependency, and four facts worth knowing before touching
  it:
  - **Unset, the browse says so and names the variable.** There is
    deliberately no fallback to `DATABASE_URL`: a half-provisioned box
    degrades to "you cannot use this panel", never to "you are using it
    through the read-write connection".
  - **A value that cannot be parsed, or one that connects as a role which
    may write, refuses the boot** — the same shape `MAILPIT_API_URL` and the
    Telegram pair already have, so a typo cannot present later as an
    unexplained `503` on one admin screen.
  - **A database that is merely *unreachable* does not refuse the boot.**
    That is the difference from the two above and it is the deliberate one:
    the day a set variable meets a missing role is the day someone is
    restoring onto a fresh box, and taking the household product down over
    an operator panel would be exactly backwards. The API starts, logs that
    it could not open the read-only database *naming the variable*, and the
    browse answers `503`.
  - **The role is in no backup.** Roles are cluster-level; `backup.sh` dumps
    one database with `--no-privileges`, which drops the grants as well. So
    a restore that looks complete leaves the browse broken. Re-run
    `deploy/readonly-role.sql` after restoring — it is idempotent, so that
    is the whole instruction (`deploy/README.md`'s Restoring).

  **Not on the box today either, and that one is a decision rather than a
  schedule.** The product owner chose on 2026-09-04 to ship this dark:
  merged and deployed with `DATABASE_READONLY_URL` unset, so production
  shows the not-configured panel until they run `deploy/PROVISION.md`
  section 10 themselves. See
  [ADR 5](adr/0005-platform-admin-authorization.md), amended the same day for
  what this feature proved about its own narrowing.
- **The outbound message inspector merged on 2026-09-04 (`3eddbe2`, PR #17)
  and adds no new external service either.** `MAILPIT_API_URL` points the operator's
  `/admin/mail` screen at Mailpit's own HTTP API. *(Historical, 2026-09-04:
  Mailpit then ran on the box. From 2026-11-30 production has no Mailpit, so
  this variable stays unset there and the screen says it is not configured;
  it works in development only.)* It reads the same store rather than opening
  anything new; nothing new leaves the box. **Unset**, `config.OutboxEnabled()`
  is false, `Deps.AdminOutbox` is nil, and both admin routes answer
  `503 MAIL_INSPECTOR_NOT_CONFIGURED` naming the variable — never a silent
  empty list, which would read as "Hearth has sent no mail" rather than as
  "this panel is off". **A value that is set but unusable refuses the boot**,
  the same as a half-set Telegram pair, so a typo cannot present later as an
  unexplained `502` on one admin screen. **Not on the box today** — the
  branch is not deployed there yet; when it is, `deploy/.env.example`'s
  `MAILPIT_API_URL=http://mailpit:8025` needed no Compose change (this is no
  longer true: the `mailpit` service has since been removed from production).
