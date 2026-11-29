# Move production to `oink.my.id`

Short design, approved 2026-11-29.

## Why

Two people in the household cannot open Hearth on Singtel mobile data.
**Singtel Mobile Protect** (a paid or plan-bundled add-on, filtered by Palo
Alto Networks) blocks the name `oink.mywire.org`:

- On `http://` it redirects to a "Potential security risks ahead" block page.
- On `https://` it swaps in its own expired, self-signed `CN=singtel.com`
  certificate, so the browser shows a certificate error instead.

The block is on the name, not on the server: `www.dynu.com` is blocked too,
while other Hetzner-hosted sites load. Free Dynu hostnames are filed as
dynamic DNS, a category security filters block on purpose. Nothing in this
repository can fix that; only a different name can.

## Evidence (measured 2026-11-29, from Singtel mobile, AS45143)

- Singtel's resolvers return the right address (`5.75.239.188`). DNS is fine.
- `oink.my.id` (registered 2026-11-29 via Niagahoster, expires 2029-11-29) is
  blocked too: it is a newly registered domain.
- Older `.my.id` domains are **not** blocked — `eko.my.id` (2012),
  `adi.my.id` (2015), `andi.my.id` (2019), and `putra.my.id` / `dewi.my.id`
  (May 2026). So `.my.id` as a class is fine; the new name's block should lift
  once it ages out of "newly registered", or sooner on a re-categorisation.
- Bare IP addresses are blocked for every site, so the IP block is not ours.

## Goals

- Production serves at `https://oink.my.id`.
- `oink.mywire.org` keeps working for anyone off Singtel, by redirecting to
  the same path on the new name.
- Palo Alto sees the real app on `oink.my.id`, not a parking page, and gets a
  re-categorisation request for it.

## Non-goals

- Real outbound mail (Resend + DKIM). Now possible, since the new name takes
  `TXT` records, but separate work under ADR 3.
- Changing hosts. Hetzner stays (ADR 2).

## Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| Turn Mobile Protect off on both lines | Instant, but both phones lose filtering; bundled plans may not allow it | Fallback only |
| Ask Palo Alto to re-categorise `oink.mywire.org` | Free, but it asks for an exception inside a category blocked by design | Not relied on |
| Change to a host that bundles a free domain | Free only for year one (Hostinger VPS: `.cloud` only), dearer server, a full rebuild, and the new name is still "newly registered" | Rejected |
| **A real domain on the current server** | ~S$2/yr for `.my.id`; one sign-in each; ~a month of possible blocking while new | **Chosen** |

**Switch now rather than after the month:** on Singtel both names are blocked
during that month anyway, so switching costs nothing there, and it means Palo
Alto files the name on the real site.

## Design

1. **DNS (owner, Niagahoster panel):** `A oink.my.id → 5.75.239.188`,
   replacing the parking record.
2. **`deploy/Caddyfile`:** keep the app on `{$DOMAIN}`; add a site block for
   the old name that permanently redirects to `https://{$DOMAIN}{uri}`. Caddy
   keeps a certificate for the old name so the redirect works over HTTPS.
3. **Server `deploy/.env`:** `DOMAIN=oink.my.id`,
   `APP_BASE_URL=https://oink.my.id`, plus a variable naming the old host for
   the redirect. Mirror in `deploy/.env.example`. Restart Caddy and the API.
4. **Verify off Singtel:** from the server and through `/browse`, the app
   loads on the new name with a valid certificate, and the old name redirects
   with path and query kept. Then file the Palo Alto request for `oink.my.id`.
5. **Docs:** `INFRASTRUCTURE.md` (Niagahoster replaces Dynu as the domain;
   renewal 2029-11-29), `LEARNING.md` (this finding), an ADR 3 note that the
   real-domain condition is met, and the hostname in `SYSTEM_DESIGN.md`,
   `HANDOVER.md` and the `hearth-cli` skill.

## Known effects

- Everyone signs in once more: session cookies belong to the old name.
- `hearthctl` must log in again against the new URL: Go's HTTP client drops
  the `Authorization` header when a redirect crosses to another host.
- Links mailed before the switch still work through the redirect.

## Left to the builder

The variable name for the old host, the redirect status code, and the exact
order of the cut-over steps.
