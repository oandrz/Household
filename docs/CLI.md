# `hearthctl` — driving Hearth from a terminal or an agent

`hearthctl` is a command-line client for the Hearth API. It exists so a
script, a cron job or an AI agent can put data into the product (and read it
back) without a browser. It talks to the same routes the web app uses, with
the same guards, so nothing it can do is something the signed-in member
could not do by clicking.

## Build

```bash
cd api && go build -o ../bin/hearthctl ./cmd/hearthctl     # or: make hearthctl
```

## Sign in once

```bash
export HEARTH_URL=http://localhost:8080        # the Go API, not Vite's 5173
hearthctl login --email=andreas@example.com    # prompts for the password
# non-interactive:
HEARTH_PASSWORD='…' hearthctl login --email=andreas@example.com
```

The session lasts 30 days and is stored in `~/.config/hearth/<host>.json`
(mode 0600, one file per host so a dev session never mixes with production).

### Or with a personal API token (headless machines, agents)

A token is your own long-lived credential: it does exactly what you can do,
and nothing a browser session cannot. Mint it from a password login, use it
anywhere:

```bash
hearthctl login --email=you@example.com          # a browser-style session
hearthctl token create --name="laptop cron" --days=90   # prints the token ONCE
hearthctl token list                              # names and prefixes, never secrets
hearthctl token revoke <id>

# on the headless machine:
HEARTH_TOKEN='hearth_…' hearthctl login --token   # proves it, then stores it
hearthctl whoami                                  # Authorization: Bearer from here on
```

Rules to know: a token cannot create or revoke tokens, cannot sign out, and
cannot reach `/admin` — those need a password login. It expires (90 days by
default, 365 at most) and dies when the member is removed. `logout` on a
token only forgets the file; revoke it from a password login to kill it.
Set `HEARTH_CONFIG_DIR` to put it somewhere else. `hearthctl logout` revokes
it. `hearthctl whoami` prints who you are — including your **membership id**,
which the transaction and bill inserts take as `--paid-by`.

**`GET /household/access`** — the Settings Access panel's list of every
member's live tokens and linked Telegram chats, not just your own — also
needs a browser session, the same restriction `token create` and
`token revoke` carry above and stricter than `token list`'s own
`GET /auth/tokens` (cookie **or** token): what it discloses, every member's
token prefixes and chat usernames, is more than a self-only read should hand
a leaked token. Reach it with `hearthctl api GET /household/access` from a
password login (`hearthctl routes` shows it too); a token session gets
`403 SESSION_REQUIRED`.

**`POST /auth/password`** (change password) and
**`POST /auth/sign-out-everywhere`** need a browser session too, for the
same reason as `token create`: each ends with every token revoked, so a
token must not be able to call them. From a password login,
`hearthctl api POST /auth/password --data='{"currentPassword":"…","newPassword":"…"}'`
answers with fresh session cookies, which the CLI keeps; every other
session, every token and the linked Telegram chat are cut off.

**Do not loop on login.** Five wrong passwords lock the whole household out.
The CLI itself never retries.

## Insert data

Amounts are **minor units**, exactly as on the wire: `--amount-minor=1234`
is 12.34 in the account's currency. Dates are `YYYY-MM-DD`, months
`YYYY-MM`. Ids come from `hearthctl list …`.

```bash
hearthctl list accounts        # → account ids
hearthctl list categories      # → category ids
hearthctl list members         # → membership ids

hearthctl transaction add --kind=expense --date=2026-09-08 \
  --description="Groceries" --amount-minor=8450 \
  --from-account=<account-id> --category=<category-id> --paid-by=<membership-id>

hearthctl transaction add --kind=income   --date=2026-09-01 --description="Salary" \
  --amount-minor=650000 --to-account=<account-id>
hearthctl transaction add --kind=transfer --date=2026-09-02 --description="To savings" \
  --amount-minor=100000 --from-account=<id> --to-account=<id>

hearthctl account add --nickname="DBS Savings" --type=cash --currency=SGD \
  --as-of=2026-01-01 --opening-balance-minor=500000
hearthctl bill add --name=Rent --amount-minor=250000 --cadence=monthly \
  --next-due=2026-10-01 --category=<id> --pay-from-account=<id> --paid-by=<id> --autopay
hearthctl goal add --name="Japan trip" --target-minor=800000 --currency=SGD --target-month=2027-03
hearthctl category add --name=Groceries
```

Every command prints `-h` for its flags.

## Import many transactions

```bash
hearthctl transaction import statement.csv --dry-run   # resolves every row, sends nothing
hearthctl transaction import statement.csv
```

Header row required, columns in any order; unknown columns are refused:

```
date,kind,description,amount_minor,from_account,to_account,category,paid_by,key,received_minor
2026-09-03,expense,Coffee,450,DBS Savings,,Dining out,Andreas,,
2026-09-04,income,Refund,2000,,DBS Savings,,,,
```

`from_account`, `to_account`, `category` and `paid_by` take an id **or a
name** (case-insensitive, must match exactly one; members match display
name or email). Every row is resolved before the first request; one bad row
means nothing is sent, and the summary names its line.

Each row is posted with an idempotency key: the `key` column if given,
otherwise a hash of the row's content plus `#2`, `#3`… for identical rows in
the same file. So **running the same file twice creates nothing new**, two
genuine identical coffees stay two rows, and adding a row above does not
re-key the ones below. Output is `{"created":n,"replayed":n,"failed":[…]}`;
exit 3 if any row was refused. A network failure stops the run — re-run the
file, the rows already sent replay.

**An import sends about 5 rows a second**: half the household's request
allowance, so people using the app at the same time are not held up. 500 rows
take about two minutes. If the server still answers "too many
requests" (`429`), the import waits as long as its `Retry-After` says (at
most 30 s) and sends the same row again, which its key makes safe. After 10
tries the row is listed under `failed` and the import carries on.

## Reach anything else

`hearthctl routes` prints every route, who may call it, and its body shape.
`hearthctl api` calls one:

```bash
hearthctl api GET  '/transactions?month=2026-09&kind=expense'
hearthctl api PATCH /transactions/<id> --data='{"description":"Coffee beans"}'
hearthctl api DELETE /transactions/<id>
hearthctl api PUT /budgets/2026-09 --data=@budget.json
hearthctl api GET /budget-presets          # the household's own budget templates
```

A budget month has two writes. `PATCH` changes only what it names, so it is the
one to use for a single cap. `PUT` replaces the whole month: a category missing
from the file loses its cap. Amounts are in minor units, so `80000` is
S$800.00.

```bash
# set one cap and leave the rest of September alone; 0 is a cap of zero
hearthctl api PATCH /budgets/2026-09 --data='{"caps":[{"categoryId":"<id>","capMinor":80000}]}'
# take a cap away
hearthctl api PATCH /budgets/2026-09 --data='{"clearCaps":["<id>"]}'
# what the household usually spends per category, as caps to consider
hearthctl api GET /budgets/2026-09/suggestions
```

To give several months the same new cap, use `missing-caps`. It only fills
gaps: a month that already caps the category keeps its number, and a month with
no caps stays empty. Past months are refused.

```bash
# this month and later ones that have caps, and the categories each one caps
hearthctl api GET /budgets/upcoming
hearthctl api POST /budgets/missing-caps --data='{"months":["2027-01","2027-02"],"caps":[{"categoryId":"<id>","capMinor":8000}]}'
```

The portfolio has no typed commands of its own -- it is driven entirely through
`api`, which is why every one of its routes carries its body shape in
`hearthctl routes`:

```bash
# what each holding earned, per quarter, ending with the one in progress
hearthctl api GET '/holdings/report?kind=quarter'
hearthctl api GET '/holdings/report?kind=year&count=3'

# a dividend, and a custody charge -- both stored positive; the report
# subtracts the fees
hearthctl api POST /holdings/<id>/income \
  --data='{"kind":"income","amountMinor":4500,"receivedOn":"2026-09-30"}'
hearthctl api POST /holdings/<id>/income \
  --data='{"kind":"fee","amountMinor":500,"receivedOn":"2026-09-30"}'
```

A period whose `unrealised` is `null` carries a `reason` instead: the price
that would have measured that end was never recorded. `realised` and `income`
are still there -- no price is involved in either.

Cashflow is also driven through `api`. The read returns the light with its
reasons, the average, the cash cushion, the last twelve months and the chosen
year; a grey month can be confirmed ("Looks right, count it") and un-confirmed:

```bash
hearthctl api GET '/cashflow'                      # this year
hearthctl api GET '/cashflow?year=2025'            # an older year
hearthctl api PUT    /cashflow/confirmations/2026-09   # no body
hearthctl api DELETE /cashflow/confirmations/2026-09   # undo; answers 204
```

Every month that has figures also carries a `reconciliation`: the worked sum
from the Transactions page's `spentMinor` to the month's `outMinor`. It is
`null` for a `future` or `none` month, and its `lines` are empty unless `status`
is `shown` (the other values are `no_rate` and `mismatch`):

```json
"reconciliation": {
  "status": "shown", "spentMinor": 150000,
  "lines": [{"kind": "bill_in_full", "name": "Car insurance", "amountMinor": -120000,
             "paidOn": "2026-09-12", "shareIndex": 0, "spread": 12},
            {"kind": "bill_share", "name": "Car insurance", "amountMinor": 10000,
             "paidOn": "2026-09-12", "shareIndex": 1, "spread": 12},
            {"kind": "loan", "name": "Car loan", "amountMinor": 40000,
             "paidOn": "2026-09-20", "shareIndex": 0, "spread": 0}],
  "unratedCount": 0, "unratedEarlierBill": false, "unratedCurrencies": []
}
```

The lines add up to the month's `outMinor`: 150000 − 120000 + 10000 + 40000 = 80000.

The month must be finished (not the current one) and from 2000-01 on.
Like every owner-gated money route it needs the money capability and an
owner.

Paths are relative to `/api/v1`. The CLI adds the CSRF header on every
non-GET; you never handle it.

## Output and exit codes

The API's JSON goes to **stdout** untouched (pipe it to `jq`); anything for a
person goes to stderr. A 204 prints nothing.

| Exit | Meaning |
|---|---|
| 0 | success |
| 1 | usage error (bad flag, missing value, invalid JSON) |
| 2 | sign in again — the API answered 401, or there is no stored session. From `login` itself it means the sign-in was **refused** (wrong password or a locked household): the body on stdout carries `attemptsRemaining`, and the right move is to stop, not retry |
| 3 | the API refused (any other 4xx/5xx); its own error body is on stdout |
| 4 | could not reach the server |

## Limits to know

- **Every signed-in call shares the household's request allowance** with the
  app and the household's other tokens. Over it, the API answers `429` with
  `Retry-After`; `api` and `add` report that as exit 3, like any refusal.
- **Writes need an owner.** A limited member's session gets 403 on every
  insert, the same as in the app.
- **Retrying a write is safe only with a key.** `transaction add --key=<k>`
  (or `api POST /transactions --idempotency-key=<k>`) makes the same call
  repeatable: same key and same fields answer the stored row with 200; same
  key and different fields are refused with `409 IDEMPOTENCY_KEY_REUSED`.
  Without a key, a write whose exit code is 4 may or may not have landed —
  `list` before trying again. Accounts, bills, goals and categories have no
  key yet.
- **Money-capability routes are gated per member.** `routes` shows the guard
  for each.
- Sign-up, magic link, Telegram and invite acceptance are browser flows and
  are not wrapped; `api` can still reach them.
- **"Today" is the household's, not this machine's and not the server's.**
  Every command still takes its `--date` explicitly, so nothing here guesses
  one. But the server judges a date against the household's own calendar day,
  worked out from its time zone, for a token exactly as for a browser. A
  transaction, a bill payment's `paidOn`, a goal contribution, a holding
  event, price or income row, or an account's opening balance, dated after
  that day is refused with 422 (`INVALID_DATE`; `INVALID_AS_OF` for the
  opening balance). A plan may be dated ahead: a bill's `nextDue`, a goal's
  `targetMonth`, a budget month. A `PATCH /transactions/<id>` is checked only
  when it changes the date, so a row stored with a later date can still have
  its other fields corrected. In `transaction import`, a row dated after
  today is not caught by `--dry-run` (the CLI does not know the household's
  day): the server refuses that row, it is listed under `failed`, the other
  rows are still created, and the exit code is 3. A
  request that names no month (`api GET /transactions`) gets the household's
  current month. Read the zone with `hearthctl api GET /household`; an owner
  changes it with
  `hearthctl api PATCH /household --data='{"timezone":"Asia/Singapore"}'`.

## For an agent

The shortest reliable loop is: `whoami` (checks the session, yields the
membership id) → `list accounts` and `list categories` (ids) → the insert →
read back with `list transactions` or `api GET`. Treat exit 2 as "stop and
ask the person to run `hearthctl login`", never as "try the password again".
