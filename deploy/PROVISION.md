# Building the box from nothing

This rebuilds a Hearth production host from an empty account. It is written
because **everything here was once configured by hand and existed only on the
box** — a host that cannot be rebuilt from this repository is a host you have
already half-lost.

`README.md` is the day-to-day runbook. This file is for the day the box is
gone, or a second one is needed.

It supersedes Task 7 of
`docs/superpowers/plans/2026-08-10-hearth-production-deployment.md`, which still
names a machine Hetzner has renamed out of existence and a mail setup
[ADR 3](../docs/adr/0003-mail-stays-on-the-box.md) changed (Mailpit on the
box, then Resend from 2026-11-30). Where they disagree,
this file is what was actually done.

Accounts and costs are in [`../docs/INFRASTRUCTURE.md`](../docs/INFRASTRUCTURE.md).

---

## Before you start

You need: a Hetzner Cloud account, a Cloudflare account with R2 enabled, DNS
control for the hostname, a healthchecks.io account, an UptimeRobot account, and
the **`age` private key** for the existing backups — see the escrow section of
`../docs/INFRASTRUCTURE.md`. Without that key the old backups are unreadable and
this is a fresh install rather than a recovery.

## 1 · The server

Hetzner Cloud → **CX23, Falkenstein, Ubuntu 26.04 LTS**, SSH key attached at
creation. Do not tick Backups (a paid Hetzner add-on; `backup.sh` is the real
backup and lives off-provider).

**Attaching a key at creation is not the same as disabling password auth** —
Hetzner's image ships `PasswordAuthentication yes` in a cloud-init drop-in.
Step 4 fixes that.

## 2 · Firewall — cloud-side, not on the host

Hetzner Cloud firewall, applied to the server:

```
inbound:  tcp/22  tcp/80  tcp/443
outbound: all
```

Outside the box, so a misconfigured host cannot open itself. Verify from your
laptop — a success here means Postgres is exposed and something is very wrong:

```bash
nc -z -G 4 <ip> 5432    # expected: refused/timeout
```

## 3 · Base packages and Docker

```bash
ssh root@<ip>
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl age git unzip

install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update -qq
apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

The codename comes from `$VERSION_CODENAME` rather than being hardcoded, so this
survives the next Ubuntu. Docker publishes for `resolute` (26.04) — verified
before choosing that release.

**Do not `apt-get install rclone`.** See step 5.

## 4 · The `deploy` user, and closing password auth

```bash
id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy

install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
cp /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

cp sshd-hardening.conf /etc/ssh/sshd_config.d/00-hearth-hardening.conf
sshd -t && systemctl reload ssh
```

**The `00-` prefix is load-bearing, not tidiness.** Ubuntu includes
`sshd_config.d/*.conf` at the *top* of `sshd_config` and sshd takes the **first**
value it sees for a keyword, so this must sort ahead of `50-cloud-init.conf`.

Verify both directions before you log out:

```bash
ssh -o BatchMode=yes -i ~/.ssh/hearth_prod root@<ip> 'echo key auth ok'
ssh -o PreferredAuthentications=password -o PubkeyAuthentication=no root@<ip> true
#   expected: Permission denied (publickey).
```

## 5 · `rclone` from upstream, and remove the distro copy

Ubuntu ships a four-year-old `rclone`. Backups are the one system where a silent
failure is unacceptable, so take the current release and verify its checksum:

```bash
cd /tmp
V=v1.75.0        # check https://github.com/rclone/rclone/releases for current
BASE="https://github.com/rclone/rclone/releases/download/${V}"
curl -fsSLO "${BASE}/rclone-${V}-linux-amd64.zip"
curl -fsSLO "${BASE}/SHA256SUMS"
grep "rclone-${V}-linux-amd64.zip" SHA256SUMS | sha256sum -c -     # must print OK
unzip -oq "rclone-${V}-linux-amd64.zip"
install -m 0755 "rclone-${V}-linux-amd64/rclone" /usr/local/bin/rclone
apt-get remove -y -qq rclone 2>/dev/null || true
```

**Removing the apt copy matters.** `backup.sh` calls `rclone` bare, and cron's
default `PATH` is `/usr/bin:/bin` — which excludes `/usr/local/bin`. Leave both
installed and cron silently runs the 2022 binary while every check you type by
hand shows the new one. With one binary, a `PATH` mistake fails loudly with
`command not found` instead.

## 6 · DNS

An `A` record for the hostname → the box's IPv4, short TTL (120). Today that
is `oink.my.id`, at Niagahoster.

**`OLD_DOMAIN` needs one too.** `.env.example` sets it to `oink.mywire.org`
(Dynu), which Caddy redirects to the hostname. Point it at the new box as
well, or Caddy's certificate request for it fails. If this install has no
previous name, delete the `{$OLD_DOMAIN}` block from the `Caddyfile`. A blank
value stops Caddy from starting.

**Don't pick a free dynamic-DNS hostname for the main name.** Carrier security
filters block that whole category: Singtel Mobile Protect did in 2026-11, and
that is why the install moved. If one is used anyway, **make sure its record is
static** and not driven by the provider's update client, or it drifts back and
takes the TLS certificate with it.

Confirm before step 9 — Caddy requests a certificate the moment it starts, and
failed ACME validations count against a per-hostname limit:

```bash
dig +short <hostname> @1.1.1.1     # must be the box's IP
```

## 7 · The sparse checkout

```bash
su - deploy
git clone --depth=1 --filter=blob:none --sparse https://github.com/oandrz/Household.git
cd Household && git sparse-checkout set deploy && cd deploy
ls -A     # .env.example Caddyfile PROVISION.md README.md backup.sh
          # crontab.example deploy.sh disk-check.sh docker-compose.prod.yml
          # hearth-backup.env.example readonly-role.sql restore.sh
          # sshd-hardening.conf
```

That is every tracked file in `deploy/` — `git ls-files deploy/` is the check
if this list ever looks wrong. It goes stale the moment a file is added here,
and a stale list is how someone concludes their sparse checkout is broken.

The application source is deliberately absent. If `api/` or `web/` appear, the
sparse checkout did not take.

**No registry login is needed** — the repository is public, so its GHCR images
pull anonymously. Verified, not assumed. If it is ever made private this becomes
`echo <token> | docker login ghcr.io -u <user> --password-stdin`.

## 8 · `.env`

```bash
cp .env.example .env && chmod 600 .env
```

Fill in `IMAGE_TAG`, `ACME_EMAIL`, a generated `POSTGRES_PASSWORD` — the same
value in `DATABASE_URL` and `GOOSE_DBSTRING` too — and the Resend API key as
`SMTP_PASSWORD`. `README.md`'s "First install" has the details and the traps.

**Resend setup (once per account, before the first bring-up):**

1. Create a Resend account (free plan: 100 emails a day, 3,000 a month).
   Store the login in the operator's password manager and turn on two-factor
   sign-in: the dashboard can show sent emails, still-valid sign-in links
   included. Leave click tracking and open tracking off; click tracking
   rewrites every link.
2. Add the sending domain (`oink.my.id`) in Resend and publish the DNS
   records it shows (SPF and DKIM `TXT`/`MX` records) at the domain's DNS
   host. Wait until Resend shows the domain as Verified.
3. Create an API key limited to sending, and type it into the box's `.env` as
   `SMTP_PASSWORD`. The other lines (`SMTP_ADDR=smtp.resend.com:587`,
   `SMTP_USERNAME=resend`, `SMTP_FROM`) are already right in `.env.example`.
   Never put the key in the repo.
4. There is no `SMTP_TLS_MODE` line and no Mailpit; do not add either.
5. After editing, prove it: `grep -c -E "^(SMTP_TLS_MODE|MAILPIT_API_URL)=" .env` must print `0`. A key can appear twice in a hand-edited file, and a leftover `SMTP_TLS_MODE=none` would send the Resend key with TLS off.

**Generate the password as hex, not base64**: it is substituted into two
`postgres://` DSNs, and base64's `/`, `+` and `=` are all significant inside a
URL userinfo field. `openssl rand -hex 24`.

Leave `DATABASE_READONLY_URL` commented out for now. It is the optional
operator database browse, and it wants a role that does not exist yet — see
section 10, after the first bring-up.

Two more optional pairs, both off when left commented out, both explained in
`docs/INFRASTRUCTURE.md`: `TELEGRAM_BOT_TOKEN` + `TELEGRAM_BOT_USERNAME`
turn on Telegram sign-in and chat commands (**one token, one poller** — the
production bot's token belongs on this box only; a developer machine uses a
separate bot), and `OPENROUTER_API_KEY` + `OPENROUTER_MODEL` let the bot read
a plain sentence into an expense (up to three comma-separated model ids;
free ones cost nothing). A third pair, `NUDGES_AT` + `NUDGES_TIMEZONE`
(a local `HH:MM` and an IANA zone), turns on the daily Telegram digest and
needs the Telegram pair. Each pair is both-or-neither; `config.Load` refuses
one alone.

`TRUSTED_PROXY_CIDRS` needs nothing from you: `docker-compose.prod.yml` sets
it on `api` to the `hearth` network's subnet, the only place nginx reaches the
API from. It is what lets the API believe nginx's `X-Real-IP` and nobody
else's. Change the network's subnet and this value, and `web/nginx.conf`'s
`set_real_ip_from`, change with it.

## 9 · First bring-up

```bash
./deploy.sh <git sha of a build the ci workflow finished>
```

`deploy.sh` refuses `latest`, refuses a tag absent from the registry before it
touches `.env`, and verifies `migrate` exited `0` and `/readyz` answers.

## 10 · The read-only role

**Optional — the product itself does not depend on it.** Everything above
gets you a working Hearth. This gets you the operator's
database browse at `/admin/database` — a read-only look at the tables from
the admin surface, instead of `docker compose exec postgres psql` as the
application role. Skip it and the panel says it is not configured and names
the variable; nothing else changes. **The production box ships this way
deliberately** — the product owner's decision on 2026-09-04.

**This section is here, after the first bring-up, because the commands below
need a running `postgres` container to `exec` into.** Nothing is up until
section 9, so there is no earlier point in this file at which they could be
typed. That is the whole reason for the position, and it is worth being
precise about, because there is a plausible-sounding second reason that is
**not** true here: `GRANT SELECT ON ALL TABLES` does only cover the tables
that exist when it runs, but the script's `ALTER DEFAULT PRIVILEGES FOR ROLE
hearth` line covers everything `hearth` creates afterwards — and every table
in this schema is created by goose running as `hearth`. So running the script
before the migrations would still be *correct*; it just cannot be run before
there is a database to run it against.

Generate a password. **Hex, not base64**, for the reason section 8 already
gives: it goes into a `postgres://` userinfo field, where `/`, `+` and `=`
are all significant.

```bash
openssl rand -hex 24
```

Create the role and set that password:

```bash
C="docker compose -f docker-compose.prod.yml"

$C exec -T postgres psql -U hearth -d hearth -v ON_ERROR_STOP=1 < readonly-role.sql
$C exec -T postgres psql -U hearth -d hearth -c "ALTER ROLE hearth_readonly PASSWORD '<the generated password>'"
```

**Both are deliberately on one line each.** An earlier draft wrapped them with
a trailing `\`, and the first operator to follow it pasted the two lines into
an SSH session as one: the backslash and the newline collapsed into an escaped
space, so `psql` received a literal `" -c"` as a positional argument, warned
`extra command-line argument " -c" ignored`, and did nothing. The `ALTER` looked
like it had run. Do not reintroduce the wrap.

Check the second one took, because a silent failure here is the shape above:

```bash
$C exec -T postgres psql -U hearth_readonly -d hearth -c "select count(*) from households"
```

`readonly-role.sql` creates the role with `LOGIN` and no password, so this
command is the one that proves the `ALTER` landed — without it the role exists
and cannot authenticate. A row count means you are ready for `.env`.

`readonly-role.sql` sets no password itself, deliberately: `psql`'s `:'var'`
interpolation is a client-side feature, and a file that used it could not
also be run by the Go test suite through `pgx`. Every consumer of that file
sets the password in its own second statement, exactly as above.

The script is **idempotent** — it is written to be run repeatedly, and the
same file provisions every test container and the development stack. Run it
again whenever you are unsure, and **run it after every restore**: roles are
cluster-level and `backup.sh` dumps one database with `--no-privileges`, so
neither the role nor its grants are in any backup this product takes
(`README.md`'s Restoring).

Then uncomment `DATABASE_READONLY_URL` in `.env`, put the generated password
in it, and restart the API:

```bash
$C up -d --force-recreate api
```

**`--force-recreate`, not a bare `up -d`.** The image tag has not changed —
only a value inside `.env`, which reaches the container through `env_file`.
Compose decides whether to recreate a service by comparing its configuration,
and the surest way to be certain a new `.env` line is actually in the
process's environment is to say so. `config.Load` reads the variable once, at
startup; nothing re-reads it.

**The role must exist before `DATABASE_READONLY_URL` is set** — otherwise the
API logs that the read-only database could not be opened and the browse
answers `503` until it does. That is deliberately **not fatal**: the day a
set variable meets a missing role is the day someone is restoring onto a
fresh box, and refusing the boot there would take the whole household product
down over an operator panel. So the order here is a convenience, not a
requirement. Two things *are* fatal, and both are things a human typed: a
value the DSN parser cannot read, and a value that connects as a role which
may write. The API refuses to start on either, rather than serve a
"read-only" browse through a connection that is not.

Check it before you trust it — as `hearth_readonly`, a `SELECT` must work and
an `INSERT` must not:

```bash
$C exec -T postgres env PGPASSWORD='<the generated password>' \
  psql -U hearth_readonly -d hearth -c "select count(*) from households"
#   expected: a number

$C exec -T postgres env PGPASSWORD='<the generated password>' \
  psql -U hearth_readonly -d hearth -c "insert into households (name) values ('x')"
#   expected: ERROR, and WHICH error tells you something -- see below
```

**Either refusal is a pass, and they mean different things.** The role is
read-only twice over, by two guards that fail independently, and whichever
one Postgres reaches first is the one you see:

- `ERROR: cannot execute INSERT in a read-only transaction` — the expected
  message, and the better one. Postgres checks the transaction's read-only
  setting before it checks table privileges, so this is
  `default_transaction_read_only = on` firing. It tells you the `ALTER ROLE`
  lines ran; the grants are what the `SELECT` above already proved.
- `ERROR: permission denied for table households` — also a pass, but a
  *narrower* one. It means the second guard is the only one there:
  `default_transaction_read_only` is not set on this role, so a box
  provisioned from an older copy of this file is still safe, but has one
  guard where it should have two. Re-run `readonly-role.sql` — it is
  idempotent, and the two `ALTER ROLE` lines are what you are missing.

Anything that is **not** an error — a row inserted, or a complaint about
`family_name` being NULL — means the role can write and the browse must not
be pointed at it.

## 11 · Backups

Create the R2 bucket and a **scoped Account API token** (see
`../docs/INFRASTRUCTURE.md`), then, **as `deploy`** — `rclone` reads
`$HOME/.config/rclone/rclone.conf` and the cron runs as `deploy`, so a remote
configured as root is invisible to it and fails silently at 3am:

```bash
rclone config create r2 s3 \
  provider=Cloudflare region=auto \
  access_key_id='...' secret_access_key='...' \
  endpoint='https://<account-id>.r2.cloudflarestorage.com' \
  acl=private no_check_bucket=true

rclone ls r2:hearth-backups     # the correct check
```

**`rclone lsd r2:` will always fail with `403 AccessDenied`** and that is
correct — a bucket-scoped token is not permitted to enumerate every bucket in
the account. Do not debug a working setup with it.

Then the environment file and the schedule:

```bash
cp hearth-backup.env.example ~/hearth-backup.env
chmod 600 ~/hearth-backup.env
# fill in AGE_RECIPIENT, HC_PING_URL and HC_DISK_PING_URL

crontab crontab.example         # read it first; the PATH and CRON_TZ lines matter
touch ~/hearth-backup.log && chmod 600 ~/hearth-backup.log
touch ~/hearth-disk.log && chmod 600 ~/hearth-disk.log
```

Prove it as *cron* will run it, not as you will:

```bash
env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/home/deploy SHELL=/bin/sh \
  /bin/sh -c 'set -a; . /home/deploy/hearth-backup.env; set +a; /home/deploy/Household/deploy/backup.sh'
```

## 12 · Monitors

- **healthchecks.io** — period 1 day, grace 3 hours. Answers *did the backup
  run*. Its URL goes in `hearth-backup.env`.
- **healthchecks.io, a second check** — period 15 minutes, grace 30 minutes.
  Answers *is the disk filling up*. `disk-check.sh` pings it as healthy while
  the disk is under `DISK_ALARM_PERCENT` (80) and fails it once it is over,
  so the owner is mailed while there is still room to act; a full disk stops
  Postgres. Hearth caps what one household can store (ADR 13), but many new
  households together are bounded only by the sign-up limits, which is what
  this alarm watches for. Prove it as cron runs it, then once with
  `DISK_ALARM_PERCENT=1` to see the failure mail arrive:

  ```bash
  env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/home/deploy SHELL=/bin/sh \
    /bin/sh -c 'set -a; . /home/deploy/hearth-backup.env; set +a; DISK_ALARM_PERCENT=1 /home/deploy/Household/deploy/disk-check.sh'
  ```

- **UptimeRobot** — **Keyword** monitor on `https://<hostname>/readyz`, keyword
  `ready`, 5-minute interval. Answers *is the site up*. Keyword rather than
  plain HTTP so a `200` carrying an error body still trips it.

**All three, not one.** Only having the backup heartbeat is a gap that survived an entire
twelve-criterion walk.

## 13 · Prove it, do not assume it

Work through
`docs/superpowers/plans/2026-08-10-hearth-production-verification.md`. At
minimum: TLS valid from outside, a sign-up completing, `migrate` exited `0`, a
reboot recovering unattended, a restore from a real backup, and **both alarms
fired on purpose**.

When testing a deliberate outage, schedule the recovery *first* so a dead
session cannot leave production down:

```bash
systemd-run --on-active=8min --unit=hearth-api-failsafe \
  runuser -u deploy -- sh -c 'cd /home/deploy/Household/deploy && docker compose -f docker-compose.prod.yml start api'
```
