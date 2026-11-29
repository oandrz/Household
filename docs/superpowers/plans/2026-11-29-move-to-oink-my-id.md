# Move production to `oink.my.id` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve Hearth at `https://oink.my.id`, with `oink.mywire.org` permanently redirecting to it, so it leaves the dynamic-DNS category Singtel Mobile Protect blocks.

**Architecture:** No application code changes. Caddy gets a second site block for the old name that answers with a redirect; the server's `deploy/.env` names the new domain. The app already builds every link from `APP_BASE_URL`, so changing that value is the whole application side.

**Tech Stack:** Caddy 2.11.7 (pinned by digest in `deploy/docker-compose.prod.yml`), Docker Compose, Niagahoster DNS, Hetzner box reached as `ssh hearth`.

**Spec:** `docs/superpowers/specs/2026-11-29-move-to-oink-my-id-design.md`

## Global Constraints

- New name: `oink.my.id`. Old name: `oink.mywire.org`. Server IP: `5.75.239.188`.
- Domain registered 2026-11-29 at Niagahoster (PT Web Media Technology Indonesia); expires **2029-11-29**.
- The redirect keeps path and query: `https://oink.my.id{uri}`, status **308** (keeps the method, unlike `permanent`, which is 301).
- The server's `.env` takes effect only through `up -d` (here, `./deploy.sh`), never `restart`.
- Comments state the rule, never a plan or task number (`make lint-comments`).
- Real outbound mail is **out of scope**; `SMTP_ADDR` stays `mailpit:1025`.
- Production DNS, merging and the cut-over are approved by the owner ("let's switch now", 2026-11-29).

## Review Focus

1. **A sign-in or invite link mailed before the switch** (`https://oink.mywire.org/<path>?token=…`) must land on the same path and query on the new name. Pinned in Task 1 Step 2 and Task 3 Step 6.
2. **A browser that already visited the old name has HSTS for it** (`web/nginx.conf` sets it for a year). The old name must keep a valid certificate, or those browsers get an error they can't click past. Pinned in Task 3 Step 6, which checks the certificate on the old name.
3. **`OLD_DOMAIN` left blank**, e.g. a rebuild from `.env.example` with the line deleted: Caddy refuses to start with `server block without any key is global configuration`. That's the intended fail-closed behaviour, and it must be written next to the variable. Pinned in Task 1 Step 2.
4. **`OLD_DOMAIN` set in `.env` but not passed to the container**: Compose only passes the variables listed under `environment:`. Pinned in Task 1 Step 4.
5. **Links the app sends after the switch** must carry the new name, both email (Mailpit) and Telegram. Pinned in Task 3 Step 7.

---

### Task 1: Caddy redirects the old name

**Files:**
- Modify: `deploy/Caddyfile` (add a site block after the `{$DOMAIN}` block)
- Modify: `deploy/docker-compose.prod.yml` (`caddy.environment`, add `OLD_DOMAIN`)
- Modify: `deploy/.env.example` (the `--- the box ---` section, `APP_BASE_URL`, `SMTP_FROM`)

**Interfaces:**
- Produces: env var `OLD_DOMAIN`, read by Caddy as `{$OLD_DOMAIN}`; Task 3 sets it on the server.

- [ ] **Step 1: Add the redirect block to `deploy/Caddyfile`**

```
{$OLD_DOMAIN} {
	redir https://{$DOMAIN}{uri} 308
}
```

Above it, a comment with three points: the old name is kept only so mailed links and bookmarks keep working; it needs its own certificate because browsers hold HSTS for it; a blank `OLD_DOMAIN` stops Caddy from starting, deliberately.

- [ ] **Step 2: Verify the adapted config**

```bash
IMG=caddy:2-alpine@sha256:d8542f48d34a9cf4e4c11a478865229840e87e4c96ea3f439101f31a5d35f75f
run(){ docker run --rm -i "$@" $IMG sh -c 'cat > /tmp/C && caddy adapt --config /tmp/C' < deploy/Caddyfile; }
run -e DOMAIN=oink.my.id -e OLD_DOMAIN=oink.mywire.org -e ACME_EMAIL=a@b.c 2>/dev/null | grep -o '"Location":\["[^]]*\]' ; run -e DOMAIN=oink.my.id -e OLD_DOMAIN=oink.mywire.org -e ACME_EMAIL=a@b.c 2>/dev/null | grep -o '"status_code":[0-9]*'
run -e DOMAIN=oink.my.id -e ACME_EMAIL=a@b.c 2>&1 | grep -c "server block without any key"
```

Expected: `"Location":["https://oink.my.id{http.request.uri}"]`, `"status_code":308`, and `1` for the blank case. (Colima must be running; the VM cannot see the scratchpad, hence stdin.)

- [ ] **Step 3: Pass `OLD_DOMAIN: ${OLD_DOMAIN}` to the `caddy` service** in `deploy/docker-compose.prod.yml`, next to `DOMAIN`.

- [ ] **Step 4: Verify Compose passes it**

```bash
cd deploy && printf 'DOMAIN=oink.my.id\nOLD_DOMAIN=oink.mywire.org\nACME_EMAIL=a@b.c\nIMAGE_TAG=x\n' > /tmp/hearth-env-check && docker compose --env-file /tmp/hearth-env-check -f docker-compose.prod.yml config caddy 2>/dev/null | grep OLD_DOMAIN; rm /tmp/hearth-env-check
```

Expected: `OLD_DOMAIN: oink.mywire.org`. If `config` complains about other unset variables, add them to the throwaway file; the check is only the `OLD_DOMAIN` line.

- [ ] **Step 5: Update `deploy/.env.example`**

Set `DOMAIN=oink.my.id`, add `OLD_DOMAIN=oink.mywire.org` with a one-line comment (redirect-only; a blank value stops Caddy), set `APP_BASE_URL=https://oink.my.id` and `SMTP_FROM="Hearth <noreply@oink.my.id>"`. Rewrite the comments that say this install's hostname refuses `TXT` records: the new domain accepts them, and mail stays on the box only until the ADR 3 switch is done. Leave the "WHEN A REAL DOMAIN ARRIVES" block as the instructions for that switch, retitled to say the domain has arrived.

- [ ] **Step 6: Commit**

```bash
git add deploy/Caddyfile deploy/docker-compose.prod.yml deploy/.env.example
git commit -m "Redirect oink.mywire.org to oink.my.id at the edge"
```

### Task 2: Docs say the new name

**Files:**
- Modify: `docs/INFRASTRUCTURE.md` (the Dynu row and anything else naming it)
- Modify: `docs/adr/0003-mail-stays-on-the-box.md` (append a dated amendment)
- Modify: `docs/LEARNING.md` (one entry, in a matching pattern if one fits)
- Modify: `docs/SYSTEM_DESIGN.md`, `docs/HANDOVER.md`, `docs/FEATURE_TRACKER.md` (the production-URL note near "In production since"), `.claude/skills/hearth-cli/SKILL.md`, `web/nginx.conf` (the HSTS comment's example hostname)

- [ ] **Step 1: `INFRASTRUCTURE.md`.** Replace the Dynu row with a **Niagahoster** row: domain `oink.my.id`, ~Rp27.900/yr after the first year, expires 2029-11-29 (registered for three years), and what breaks without it: the site by name, TLS renewal, and every mailed link. Keep a short Dynu row: `oink.mywire.org` now only redirects; if it lapses, old bookmarks and pre-switch links break, nothing else. Add the renewal date to the recurring-tasks list. Note that the login lives in the operator's password manager.

- [ ] **Step 2: ADR 3 amendment, "2026-11-29: a real domain exists".** Production moved to `oink.my.id` because Singtel Mobile Protect blocks Dynu's free names. The new domain takes `TXT` records, so this ADR's exit condition is met; the mail switch is still separate, undone work. Do not edit the original text above it.

- [ ] **Step 3: `LEARNING.md` entry.**
  - **What broke:** the site looked healthy from everywhere it was tested, but on a carrier's network-side filter it showed an expired `CN=singtel.com` certificate (https) or a block page (http).
  - **Why:** free DDNS names are categorised as dynamic DNS. Bare IPs are blocked for every site, so testing by IP proves nothing. A new domain is also blocked for about 30 days as "newly registered".
  - **What would have caught it sooner:** test from the networks users are actually on, and read the certificate issuer (`openssl s_client`), not only the status code.

  Search the patterns section for one about "verified in a different environment than users run in" first, and add this there as evidence if it fits.

- [ ] **Step 4: Hostname sweep.** In the remaining files, change present-tense statements of the production address to `oink.my.id`. Leave dated history as it was (e.g. "issued first try on 2026-08-15 for `oink.mywire.org`"). In `hearth-cli/SKILL.md`, the example becomes `--url=https://oink.my.id`.

- [ ] **Step 5: Verify**

```bash
grep -rn "mywire" --exclude-dir=node_modules --exclude-dir=graft --exclude-dir=.git --exclude-dir=worktrees --exclude-dir=superpowers . | grep -v test
```

Expected: only the redirect lines (Caddyfile comment, `.env.example`, the INFRASTRUCTURE Dynu row) and dated history. Then:

```bash
export PATH=/Volumes/Oink_Machine/.local/opt/go-v1.24.2/bin:$PATH DOCKER_HOST=unix:///Volumes/Oink_Machine/.colima/default/docker.sock TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock
make lint && make test
```

Expected: both green. No code changed, so a failure here belongs to `main`. Report it rather than fixing it in this branch.

- [ ] **Step 6: Commit**

```bash
git add docs .claude/skills/hearth-cli/SKILL.md web/nginx.conf
git commit -m "Docs: production lives at oink.my.id; record why Singtel blocked the Dynu name"
```

### Task 3: Cut over production

**Interfaces:**
- Consumes: Task 1's `OLD_DOMAIN` and the merged Caddyfile on `main`.

- [ ] **Step 1: DNS is live (owner action, checked here).** The owner sets `A oink.my.id → 5.75.239.188` in Niagahoster and removes the parking `A 2.57.91.91`.

```bash
dig +short oink.my.id A @1.1.1.1; dig +short oink.my.id A @8.8.8.8; ssh hearth 'getent hosts oink.my.id'
dig +short oink.my.id AAAA @1.1.1.1; dig +short oink.my.id CAA @1.1.1.1
```

Expected: `5.75.239.188` from all three `A` lookups. **`AAAA` must be empty**: a parking `AAAA` left behind makes Let's Encrypt validate over IPv6 against the parking server, and each failure counts against the per-name limit. `CAA` must be empty or name `letsencrypt.org`. **Do not continue until all of this holds.**

- [ ] **Step 2: PR and merge.** Push the branch and open a PR with superpowers:finishing-a-development-branch, linking the spec. Wait for `ci` to go green, then squash-merge. Note the merge SHA, and wait for the `main` run that pushes images tagged with it. The PR also carries the `otel` v1.47.0 bump (GO-2026-6974), which `main`'s CI needs anyway; say in the PR body that it ships in the same deploy.

- [ ] **Step 3: Pull the new Caddyfile on the box**

```bash
ssh hearth 'cd Household/deploy && git pull --ff-only && grep -c OLD_DOMAIN Caddyfile docker-compose.prod.yml'
```

Expected: a count of at least 1 for each file.

- [ ] **Step 4: Edit the server's `.env`.** Back it up first, then change four lines, then show the result.

```bash
ssh hearth 'cd Household/deploy && cp .env .env.before-oink-my-id && chmod 600 .env.before-oink-my-id && sed -i -e "s|^DOMAIN=.*|DOMAIN=oink.my.id|" -e "s|^APP_BASE_URL=.*|APP_BASE_URL=https://oink.my.id|" -e "s|^SMTP_FROM=.*|SMTP_FROM=\"Hearth <noreply@oink.my.id>\"|" .env && (grep -q "^OLD_DOMAIN=" .env || sed -i "/^DOMAIN=/a OLD_DOMAIN=oink.mywire.org" .env) && grep -E "^(DOMAIN|OLD_DOMAIN|APP_BASE_URL|SMTP_FROM)=" .env'
```

Expected: the four new values exactly.

- [ ] **Step 5: Deploy**

```bash
ssh hearth 'cd Household/deploy && ./deploy.sh <merge sha>'
```

Expected: ends with `ok  https://oink.my.id/readyz -> …`.

**On a `/readyz` timeout, read before acting.** The 30-second window includes Caddy getting the first certificate for `oink.my.id`, so a timeout may mean "still issuing":

```bash
ssh hearth 'cd Household/deploy && docker compose -f docker-compose.prod.yml logs --since 5m caddy | grep -iE "obtain|certificate|error" | tail -20; curl -sS -o /dev/null -w "%{http_code}\n" https://oink.my.id/readyz'
```

Wait a minute and repeat the curl. Roll back only on a real ACME or config error.

**Rollback = swap the names. Never restore the old `.env`.** The pulled Caddyfile has the `{$OLD_DOMAIN}` block, so the old `.env` (no `OLD_DOMAIN`) stops Caddy and takes both names down. Instead, make the old name the app and the new one the redirect, then recreate:

```bash
ssh hearth 'cd Household/deploy && sed -i -e "s|^DOMAIN=.*|DOMAIN=oink.mywire.org|" -e "s|^OLD_DOMAIN=.*|OLD_DOMAIN=oink.my.id|" -e "s|^APP_BASE_URL=.*|APP_BASE_URL=https://oink.mywire.org|" -e "s|^SMTP_FROM=.*|SMTP_FROM=\"Hearth <noreply@oink.mywire.org>\"|" .env && docker compose -f docker-compose.prod.yml up -d && grep -E "^(DOMAIN|OLD_DOMAIN|APP_BASE_URL|SMTP_FROM)=" .env'
```

(Checked with `caddy adapt`: it gives an app route on `oink.mywire.org` and a 308 from `oink.my.id`.) No image rollback is needed for the domain; the only app change in this PR is the `otel` bump.

- [ ] **Step 6: Verify the edge from outside Singtel.** Run these from the box; this Mac is on Singtel and would see the block page.

```bash
ssh hearth 'curl -sS -o /dev/null -w "%{http_code} %{ssl_verify_result}\n" https://oink.my.id/money; curl -sS -o /dev/null -D - "https://oink.mywire.org/sign-in/magic?token=abc&x=1" | grep -iE "^(HTTP|location)"; curl -sS -o /dev/null -X POST -w "%{http_code}\n" https://oink.mywire.org/api/v1/auth/me; echo | openssl s_client -connect oink.mywire.org:443 -servername oink.mywire.org 2>/dev/null | openssl x509 -noout -issuer -enddate'
```

Expected:
- `200 0` for the new name.
- `308` with `location: https://oink.my.id/sign-in/magic?token=abc&x=1` for the old name (the real magic-link path).
- `308` for the POST.
- A Let's Encrypt issuer with a future end date on the old name.

- [ ] **Step 7: Walk it in a real browser (`/browse`).** Open `https://oink.my.id` and sign in. Expect one fresh sign-in, because the old session cookie belongs to the old name. Open `/money` and check the numbers render. Then request a sign-in link and read it in Mailpit (SSH tunnel per `deploy/README.md`), and check it starts with `https://oink.my.id/`. If a Telegram bot is configured, do the same through Telegram. If this browser's egress is Singtel, use the box tunnel or a non-Singtel network, and say which was used.

- [ ] **Step 8: Re-point `hearthctl`.** `hearthctl --url=https://oink.my.id login --email=<owner email>` (the owner types the password; `--url` placement per `docs/CLI.md`), then `hearthctl --url=https://oink.my.id whoami` answers. The token stored for the old URL is a different file and can be deleted. Against the old URL, `hearthctl` exits 2 (401): Go drops `Authorization` on a cross-host redirect, so exit 2 there means a stale URL, not a revoked token.

- [ ] **Step 8b: Re-point UptimeRobot** to `https://oink.my.id/readyz`, keyword `ready`. Its current monitor watches the old name, which now answers 308. Then delete the server's `.env.before-oink-my-id`, a second copy of the production secrets.

- [ ] **Step 9: Singtel re-test and Palo Alto request.** From this Mac on Singtel, run `curl -s -i http://oink.my.id/ | head -2`. A block here is expected, since the domain is newly registered; record the date. The owner submits `oink.my.id` at https://urlfiltering.paloaltonetworks.com with a suggested category such as "personal-sites-and-blogs", stating it is a household dashboard. Add a dated line to `docs/HANDOVER.md` open items: re-test on Singtel after **2026-12-31** (32 days past registration). This line is already in `HANDOVER.md` §5.

- [ ] **Step 10: Keep the docs true.** The merged docs say "at `oink.my.id` since 2026-11-29". If the switch slips past that date, or is rolled back, correct the date or the claim in `HANDOVER.md`, `SYSTEM_DESIGN.md`, `FEATURE_TRACKER.md`, `INFRASTRUCTURE.md` and ADR 3 in a follow-up PR.
