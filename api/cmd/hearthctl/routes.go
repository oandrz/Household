package main

import (
	"encoding/json"
	"fmt"
	"io"
	"text/tabwriter"
)

// route is one line the `routes` command prints. guard is who may call it,
// in the server's vocabulary: session (any signed-in member), owner, money
// / marriage (a capability), or csrf (a write; the CLI adds that header).
// body is the request shape, or "-" for none.
type route struct {
	method, path, guard, body string
}

// routeJSON is the shape `routes --json` prints: the same four fields with
// stable names, so an agent parses the table rather than the tabwriter
// layout.
type routeJSON struct {
	Method string `json:"method"`
	Path   string `json:"path"`
	Guard  string `json:"guard"`
	Body   string `json:"body"`
}

// routeTable is hand-maintained and checked against
// internal/adapter/http/router.go by routes_test.go, so a route that is
// renamed or removed fails the build instead of misleading the agent that
// reads this. Add a line here when a route is added.
var routeTable = []route{
	{"POST", "/auth/sign-in", "public", `{"email","password"}`},
	{"POST", "/auth/sign-out", "session+csrf", "-"},
	{"GET", "/auth/me", "session", "-"},
	{"GET", "/auth/tokens", "session", "-"},
	{"POST", "/auth/tokens", "browser session+csrf (a token cannot mint a token)", `{"name","expiresInDays"?}` + " -> the raw token, shown once"},
	{"DELETE", "/auth/tokens/{id}", "browser session+csrf", "-"},
	{"POST", "/auth/password", "browser session+csrf (a token cannot change a password)", `{"currentPassword","newPassword"}` + " -> me; every other session, every token and the Telegram chat are revoked"},
	{"POST", "/auth/sign-out-everywhere", "browser session+csrf", "-"},
	{"GET", "/currencies", "public", "-"},
	{"GET", "/household", "session", "-"},
	{"PATCH", "/household", "owner+csrf", `{"name"?,"familyName"?,"primaryCurrency"?,"showSecondaryCurrency"?,"secondaryCurrency"?,"fxRateMode"?,"timezone"?}`},
	{"GET", "/household/members", "session", "-"},
	{"POST", "/household/members/invite", "owner+browser session+csrf", `{"name","role","capabilities":[...],"channel":"profile"|"email"|"telegram","email"?}` + " -> {id?,expiresAt?,link?}"},
	{"PATCH", "/household/members/{id}", "owner+browser session+csrf", `{"role"?,"capabilities"?}`},
	{"DELETE", "/household/members/{id}", "owner+browser session+csrf", "-"},
	{"GET", "/household/invites", "owner", "-"},
	{"GET", "/household/access", "browser session (a token cannot read it)", "-> {telegramEnabled,tokens,chats}; an owner sees every member, a limited member only themselves"},
	{"DELETE", "/household/invites/{id}", "owner+browser session+csrf", "-"},
	{"POST", "/household/invites/{id}/link", "owner+browser session+csrf", "-> {link,expiresAt}; telegram invites only"},
	{"POST", "/household/invites/{id}/admit", "owner+browser session+csrf", "-> {member,signInSent}; no request body"},
	{"GET", "/spaces", "session", "-"},
	{"POST", "/spaces", "owner+csrf", `{"name","visibility","template"?}`},
	{"GET", "/notification-preferences", "session", "-"},
	{"PATCH", "/notification-preferences", "owner+csrf", `{"billReminders"?,"overspendAlerts"?,"retroReminder"?,"weeklyDigest"?}`},

	{"GET", "/auth/telegram", "browser session", "-"},
	{"DELETE", "/auth/telegram", "browser session+csrf", "-"},
	{"POST", "/auth/telegram/link", "browser session+csrf", "-"},
	{"GET", "/auth/telegram/link/{id}", "browser session", "-"},
	{"POST", "/auth/telegram/link/{id}/confirm", "browser session+csrf", "-"},

	{"GET", "/accounts", "money", "?include_archived=true"},
	{"POST", "/accounts", "money+owner+csrf", `{"nickname","type","ownerMembershipId"?,"openingBalanceMinor","openingBalanceCurrency","openingBalanceAsOf","countTowardNetWorth"?,"visibleToLimitedMembers"?}`},
	{"PATCH", "/accounts/{id}", "money+owner+csrf", `same fields, all optional`},
	{"POST", "/accounts/{id}/archive", "money+owner+csrf", "-"},
	{"POST", "/accounts/{id}/restore", "money+owner+csrf", "-"},

	{"GET", "/transactions", "money+owner", `?month=YYYY-MM&kind=&account_id=&category_id=&paid_by=&cursor=&limit=`},
	{"POST", "/transactions", "money+owner+csrf", `{"kind","occurredOn","description","amountMinor","fromAccountId"?,"toAccountId"?,"categoryId"?,"paidByMembershipId"?,"receivedAmountMinor"?} + header Idempotency-Key? (200 on replay, 409 on reuse)`},
	{"PATCH", "/transactions/{id}", "money+owner+csrf", `same fields, all optional`},
	{"DELETE", "/transactions/{id}", "money+owner+csrf", "-"},
	{"GET", "/categories", "money+owner", "?includeArchived=true"},
	{"POST", "/categories", "money+owner+csrf", `{"name","kind"?}; kind is expense (default) or income`},
	{"PATCH", "/categories/{id}", "money+owner+csrf", `{"name"}`},
	{"POST", "/categories/{id}/archive", "money+owner+csrf", "-"},
	{"POST", "/categories/{id}/restore", "money+owner+csrf", "-"},
	{"GET", "/budgets/{month}", "money+owner", "month is YYYY-MM"},
	{"GET", "/budgets/{month}/suggestions", "money+owner", `{"suggestions":[{"categoryId","capMinor"}]}; usual monthly spend, empty for a past month`},
	{"PUT", "/budgets/{month}", "money+owner+csrf", `{"expectedIncomeMinor"?,"lines":[{"categoryId","capMinor"}]}`},
	{"PATCH", "/budgets/{month}", "money+owner+csrf", `{"expectedIncomeMinor"?,"clearExpectedIncome"?,"caps"?:[{"categoryId","capMinor"}],"clearCaps"?:[categoryId]}; changes only what is named`},
	{"POST", "/budgets/{month}/rollover", "money+owner+csrf", `{"goalId"}`},
	{"GET", "/budgets/history", "money+owner", "?months=6"},
	{"GET", "/budgets/upcoming", "money+owner", "-"},
	{"POST", "/budgets/missing-caps", "money+owner+csrf", `{"months":["YYYY-MM"],"caps":[{"categoryId","capMinor"}]}`},
	{"GET", "/budget-presets", "money+owner", "-"},
	{"POST", "/budget-presets", "money+owner+csrf", `{"name","expectedIncomeMinor"?,"lines":[{"categoryId","capMinor"}]}`},
	{"PUT", "/budget-presets/{id}", "money+owner+csrf", `{"name","expectedIncomeMinor"?,"lines":[{"categoryId","capMinor"}]}`},
	{"PATCH", "/budget-presets/{id}", "money+owner+csrf", `{"name"}`},
	{"DELETE", "/budget-presets/{id}", "money+owner+csrf", "-"},
	{"GET", "/cashflow", "money+owner", "?year=2026 (omit for this year); the page, light and per-month figures"},
	{"PUT", "/cashflow/confirmations/{month}", "money+owner+csrf", "month is YYYY-MM, a finished month; no body"},
	{"DELETE", "/cashflow/confirmations/{month}", "money+owner+csrf", "month is YYYY-MM; answers 204"},
	{"GET", "/goals", "money+owner", "?include_archived=true"},
	{"POST", "/goals", "money+owner+csrf", `{"name","targetMinor","currency","targetMonth"?,"plannedMonthlyMinor","startingBalanceMinor"}`},
	{"PATCH", "/goals/{id}", "money+owner+csrf", `same fields, all optional`},
	{"POST", "/goals/{id}/archive", "money+owner+csrf", "-"},
	{"POST", "/goals/{id}/restore", "money+owner+csrf", "-"},
	{"GET", "/goals/{id}/contributions", "money+owner", "-"},
	{"POST", "/goals/{id}/contributions", "money+owner+csrf", `{"amountMinor","occurredOn","note"?,"currency"?}`},
	{"DELETE", "/goals/{id}/contributions/{contributionId}", "money+owner+csrf", "-"},

	// Holdings: the portfolio. Quantities cross as strings ("300.5"), not
	// nano integers to divide in a browser; amounts are minor units like
	// every other money field. A valuation POSTs but upserts -- one price
	// per holding per day -- so it answers 200, not 201.
	{"GET", "/holdings", "money+owner", "-"},
	{"GET", "/holdings/report", "money+owner", `?kind=quarter|half|year&count=N (default 6|4|3, max 12)`},
	{"POST", "/holdings", "money+owner+csrf", `{"accountId","name","instrument","unit","currency"?}`},
	{"PATCH", "/holdings/{id}", "money+owner+csrf", `{"name","instrument","unit"}`},
	{"POST", "/holdings/{id}/archive", "money+owner+csrf", "-"},
	{"POST", "/holdings/{id}/restore", "money+owner+csrf", "-"},
	{"GET", "/holdings/{id}/events", "money+owner", "-"},
	{"POST", "/holdings/{id}/events", "money+owner+csrf", `{"kind","quantity","amountMinor","primaryAmountMinor"?,"occurredOn","note"?}`},
	{"DELETE", "/holdings/{id}/events/{eventId}", "money+owner+csrf", "-"},
	{"GET", "/holdings/{id}/valuations", "money+owner", "-"},
	{"POST", "/holdings/{id}/valuations", "money+owner+csrf", `{"unitPriceMinor","primaryUnitPriceMinor"?,"asOf","note"?} -> 200, upsert`},
	{"GET", "/holdings/{id}/income", "money+owner", "-"},
	{"POST", "/holdings/{id}/income", "money+owner+csrf", `{"kind":"income"|"fee","amountMinor","primaryAmountMinor"?,"receivedOn","note"?}`},
	{"DELETE", "/holdings/{id}/income/{incomeId}", "money+owner+csrf", "-"},
	{"GET", "/bills", "money+owner", "?include_archived=true"},
	{"POST", "/bills", "money+owner+csrf", `{"name","amountMinor","cadence","nextDue","categoryId","payFromAccountId","paidByMembershipId","autopay","isSubscription"}`},
	{"PATCH", "/bills/{id}", "money+owner+csrf", `same fields, all optional`},
	{"POST", "/bills/{id}/archive", "money+owner+csrf", "-"},
	{"POST", "/bills/{id}/restore", "money+owner+csrf", "-"},
	{"POST", "/bills/{id}/pay", "money+owner+csrf", `{"paidOn","amountMinor"?}`},
	{"DELETE", "/bills/{id}/payments/{paymentId}", "money+owner+csrf", "-"},

	{"GET", "/retros", "marriage+owner", "-"},
	{"POST", "/retros", "marriage+owner+csrf", "- (the server picks the month)"},
	{"GET", "/retros/{month}", "marriage+owner", "-"},
	{"PATCH", "/retros/{month}", "marriage+owner+csrf", `{"mood"?,"wentWell","wasHard","notes","version"}`},
	{"POST", "/retros/{month}/complete", "marriage+owner+csrf", "-"},
	{"DELETE", "/retros/{month}", "marriage+owner+csrf", "-"},
	{"POST", "/retros/{month}/actions", "marriage+owner+csrf", `{"body","assigneeMembershipIds":[...],"carriedFrom"?}`},
	{"PATCH", "/retros/{month}/actions/{id}", "marriage+owner+csrf", `{"done"}`},
	{"DELETE", "/retros/{month}/actions/{id}", "marriage+owner+csrf", "-"},
	{"GET", "/marriage/vision", "marriage+owner", "-"},
	{"PUT", "/marriage/vision/{year}", "marriage+owner+csrf", `{"version","theme","description","pillars":[{"name","description","measures":[{"label","kind","current","target","goalId"?}]}],"milestones":[{"year","title","note"}]}`},
	{"GET", "/marriage/agreements", "marriage+owner", "-"},
	{"POST", "/marriage/agreements/sections", "marriage+owner+csrf", `{"name"}`},
	{"POST", "/marriage/agreements/starter-set", "marriage+owner+csrf", "-"},
	{"POST", "/marriage/agreements/proposals", "marriage+owner+csrf", `{"kind":"add|edit|remove","sectionId"(add),"targetAgreementId"(edit/remove),"body"(add/edit),"previousBody"(edit/remove),"note"?}`},
	{"POST", "/marriage/agreements/proposals/{id}/agree", "marriage+owner+csrf", "-"},
	{"POST", "/marriage/agreements/proposals/{id}/park", "marriage+owner+csrf", `{"note"?}`},
	{"POST", "/marriage/agreements/proposals/{id}/withdraw", "marriage+owner+csrf", "-"},
}

// cmdRoutes prints the table: a manual for whoever drives the CLI, human or
// agent, and the one place to read the whole API without opening router.go.
// `?` marks an optional field; `{...}` means "see the handler" (the shape
// doesn't fit on a line) -- `hearthctl api` passes any JSON through as-is.
func cmdRoutes(args []string, stdout io.Writer) error {
	if len(args) == 1 && args[0] == "--json" {
		out := make([]routeJSON, 0, len(routeTable))
		for _, r := range routeTable {
			out = append(out, routeJSON{r.method, r.path, r.guard, r.body})
		}
		enc := json.NewEncoder(stdout)
		return enc.Encode(out)
	}
	if len(args) != 0 {
		return fail(exitUsage, "usage: hearthctl routes [--json]")
	}
	tw := tabwriter.NewWriter(stdout, 0, 4, 2, ' ', 0)
	fmt.Fprintln(tw, "METHOD\tPATH\tWHO MAY CALL\tBODY")
	for _, r := range routeTable {
		fmt.Fprintf(tw, "%s\t%s\t%s\t%s\n", r.method, r.path, r.guard, r.body)
	}
	fmt.Fprintln(tw, "")
	fmt.Fprintln(tw, "Paths are relative to /api/v1. 'csrf' means a write: hearthctl adds the header.")
	fmt.Fprintln(tw, "'money'/'marriage' is a capability; 'owner' is the role. Amounts are minor units.")
	return tw.Flush()
}
