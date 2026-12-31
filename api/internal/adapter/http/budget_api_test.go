package httpadapter_test

import (
	"context"
	"encoding/json"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
)

// --- Budget month, save and history routes ---------------------------------

// monthPath formats t as the "budgets/{month}" wire form: "2006-01".
func monthPath(t time.Time) string {
	return "/api/v1/budgets/" + t.Format("2006-01")
}

// firstExpenseCategory reads GET /categories -- seeding the starter set on
// first call, same as CategoryService.List -- and returns the id and name
// of the first expense-kind category, the real id every route under test
// needs (the same list PUT /budgets' modal would offer).
func (env *testEnv) firstExpenseCategory(t *testing.T, session *http.Cookie) (id, name string) {
	t.Helper()
	return env.firstCategoryOfKind(t, session, "expense")
}

// firstIncomeCategory is firstExpenseCategory's counterpart, for a test
// that needs a category of the WRONG kind (e.g. BillService refuses an
// income category) -- the only way to try that is a real income id.
func (env *testEnv) firstIncomeCategory(t *testing.T, session *http.Cookie) string {
	t.Helper()
	id, _ := env.firstCategoryOfKind(t, session, "income")
	return id
}

func (env *testEnv) firstCategoryOfKind(t *testing.T, session *http.Cookie, kind string) (id, name string) {
	t.Helper()
	rec := env.authedGet(t, "/api/v1/categories", session)
	if rec.Code != http.StatusOK {
		t.Fatalf("list categories: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Categories []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
			Kind string `json:"kind"`
		} `json:"categories"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode categories: %v", err)
	}
	for _, c := range body.Categories {
		if c.Kind == kind {
			return c.ID, c.Name
		}
	}
	t.Fatalf("no %s category in the starter set", kind)
	return "", ""
}

// mustCreateAccountID is mustCreateAccount plus recovering the id the
// create response carries -- every expense fixture below needs a real
// fromAccountId.
func (env *testEnv) mustCreateAccountID(t *testing.T, session, csrf *http.Cookie) string {
	t.Helper()
	rec := env.authed(t, http.MethodPost, "/api/v1/accounts", map[string]any{
		"nickname": "Everyday spending", "type": "cash",
		"openingBalanceMinor": 500_000, "openingBalanceCurrency": "SGD",
		"openingBalanceAsOf": "2026-01-01",
	}, session, csrf)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create account: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var body struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode created account: %v", err)
	}
	return body.ID
}

// mustCreateExpense logs one expense transaction dated occurredOn against
// categoryID/accountID, failing the test immediately if the write itself
// did not succeed -- setup, not the assertion under test.
func (env *testEnv) mustCreateExpense(t *testing.T, session, csrf *http.Cookie, occurredOn, categoryID, accountID string, amountMinor int64) {
	t.Helper()
	rec := env.authed(t, http.MethodPost, "/api/v1/transactions", map[string]any{
		"kind": "expense", "occurredOn": occurredOn, "description": "Weekly shop",
		"categoryId": categoryID, "fromAccountId": accountID, "amountMinor": amountMinor,
	}, session, csrf)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create expense: status = %d, body = %s", rec.Code, rec.Body.String())
	}
}

// mustArchiveCategory archives categoryID through the API, the way the Budget
// page's one-click archive does.
func (env *testEnv) mustArchiveCategory(t *testing.T, session, csrf *http.Cookie, categoryID string) {
	t.Helper()
	rec := env.authed(t, http.MethodPost, "/api/v1/categories/"+categoryID+"/archive", nil, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("archive category: status = %d, body = %s", rec.Code, rec.Body.String())
	}
}

// mustCreateArchivedExpenseCategory makes a new expense category and archives
// it at once: a category nobody uses yet, which must still be refused as a
// choice.
func (env *testEnv) mustCreateArchivedExpenseCategory(t *testing.T, session, csrf *http.Cookie, name string) string {
	t.Helper()
	rec := env.authed(t, http.MethodPost, "/api/v1/categories", map[string]any{"name": name}, session, csrf)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create category: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	id := decodeCategoryBody(t, rec).Category.ID
	env.mustArchiveCategory(t, session, csrf, id)
	return id
}

// mustPutBudget PUTs body to path and fails the test if the save itself did
// not succeed.
func (env *testEnv) mustPutBudget(t *testing.T, session, csrf *http.Cookie, path string, body map[string]any) {
	t.Helper()
	rec := env.authed(t, http.MethodPut, path, body, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("PUT %s: status = %d, body = %s", path, rec.Code, rec.Body.String())
	}
}

// TestBudgetRoutesRequireMoneyAndOwner applies
// TestTransactionRoutesRequireMoneyAndOwner's shape to the budget
// routes: reads and writes sit behind CapMoney AND requireOwner, same as
// transactions and categories -- a half-redacted Budget screen would be as
// broken as a half-redacted ledger (router.go's txn-group comment).
//
// wantOwner pins the exact status an owner receives, not merely "not
// 401/403": a route wired with a nil deps.Budgets would pass both guards
// and panic into a 500, which a looser check would miss. PUT's and PATCH's
// owner cases are bare, bodyless requests that fail to decode -- 400 INVALID_BODY --
// proof the guards passed without needing a valid payload (the round-trip
// tests below cover that).
func TestBudgetRoutesRequireMoneyAndOwner(t *testing.T) {
	env := newTestEnv(t)
	month := monthPath(time.Now().UTC())

	routes := []struct {
		method, path string
		wantOwner    int
	}{
		{http.MethodGet, month, http.StatusOK},
		{http.MethodGet, "/api/v1/budgets/history", http.StatusOK},
		{http.MethodGet, month + "/suggestions", http.StatusOK},
		{http.MethodGet, "/api/v1/budgets/upcoming", http.StatusOK},
		{http.MethodPost, "/api/v1/budgets/missing-caps", http.StatusBadRequest},
		{http.MethodPut, month, http.StatusBadRequest},
		{http.MethodPatch, month, http.StatusBadRequest},
		// A bare POST fails at the same decodeJSONBody step the bare PUT above
		// does, proving the guards passed and the route is wired -- no real
		// goalId or closed month needed (the dedicated rollover tests below
		// cover that).
		{http.MethodPost, month + "/rollover", http.StatusBadRequest},
	}

	for _, route := range routes {
		t.Run(route.method+" "+route.path, func(t *testing.T) {
			rec := env.do(route.method, route.path, nil)
			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("no session = %d, want 401 (body = %s)", rec.Code, rec.Body.String())
			}

			session, csrf := env.signIn(t, env.limitedEmail, env.limitedPassword)
			rec = requestRouteAs(t, env, route.method, route.path, session, csrf)
			if rec.Code != http.StatusForbidden {
				t.Fatalf("no money capability = %d, want 403 (body = %s)", rec.Code, rec.Body.String())
			}

			session, csrf = env.signIn(t, env.moneyLimitedEmail, env.moneyLimitedPassword)
			rec = requestRouteAs(t, env, route.method, route.path, session, csrf)
			if rec.Code != http.StatusForbidden {
				t.Fatalf("limited member holding money = %d, want 403 (body = %s)", rec.Code, rec.Body.String())
			}

			session, csrf = env.signIn(t, env.ownerEmail, env.ownerPassword)
			rec = requestRouteAs(t, env, route.method, route.path, session, csrf)
			if rec.Code != route.wantOwner {
				t.Fatalf("owner = %d, want %d (body = %s)", rec.Code, route.wantOwner, rec.Body.String())
			}
		})
	}
}

// TestBudgetWriteRouteRequiresCSRF mirrors
// TestTransactionWriteRoutesRequireCSRF for the mutating budget routes --
// PUT, PATCH and POST .../rollover, one CSRF group in router.go. No
// token, and a token that doesn't match the cookie, must both refuse with
// CSRF_INVALID specifically, not merely the 403 that requireOwner above it
// would also produce.
func TestBudgetWriteRouteRequiresCSRF(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	path := monthPath(time.Now().UTC())

	routes := []struct{ method, path string }{
		{http.MethodPut, path},
		{http.MethodPatch, path},
		{http.MethodPost, path + "/rollover"},
		{http.MethodPost, "/api/v1/budgets/missing-caps"},
	}

	for _, route := range routes {
		t.Run(route.method+" "+route.path, func(t *testing.T) {
			req := httptest.NewRequest(route.method, route.path, nil)
			req.AddCookie(session)
			req.AddCookie(csrf)
			rec := httptest.NewRecorder()
			env.router.ServeHTTP(rec, req)
			assertErrorResponse(t, rec, http.StatusForbidden, "CSRF_INVALID")

			req2 := httptest.NewRequest(route.method, route.path, nil)
			req2.AddCookie(session)
			req2.AddCookie(csrf)
			req2.Header.Set("X-CSRF-Token", "definitely-the-wrong-value")
			rec2 := httptest.NewRecorder()
			env.router.ServeHTTP(rec2, req2)
			assertErrorResponse(t, rec2, http.StatusForbidden, "CSRF_INVALID")
		})
	}
}

// TestBudgetMalformedMonthIs400 pins the INVALID_MONTH/400 shape --
// deliberately different from the 422 the transactions month filter answers
// for the same case (transaction_handlers.go's parseTransactionFilter). GET,
// PUT, PATCH and POST .../rollover all parse {month} through the same
// parseBudgetMonth helper, so all must answer identically; it runs
// before decodeJSONBody, so the rollover case needs no valid goalId here.
func TestBudgetMalformedMonthIs400(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	rec := env.authedGet(t, "/api/v1/budgets/2026-7", session)
	assertErrorResponse(t, rec, http.StatusBadRequest, "INVALID_MONTH")

	rec = env.authed(t, http.MethodPut, "/api/v1/budgets/2026-7", map[string]any{"lines": []any{}}, session, csrf)
	assertErrorResponse(t, rec, http.StatusBadRequest, "INVALID_MONTH")

	rec = env.authed(t, http.MethodPatch, "/api/v1/budgets/2026-7",
		map[string]any{"clearExpectedIncome": true}, session, csrf)
	assertErrorResponse(t, rec, http.StatusBadRequest, "INVALID_MONTH")

	rec = env.authed(t, http.MethodPost, "/api/v1/budgets/2026-7/rollover",
		map[string]any{"goalId": "00000000-0000-0000-0000-000000000000"}, session, csrf)
	assertErrorResponse(t, rec, http.StatusBadRequest, "INVALID_MONTH")
}

// TestBudgetMonthUnbudgetedStillReportsRealSpend is the wire-level pin of
// BudgetService.Month's empty-state contract: a month with no budget row
// answers 200 with "budget": null, while Categories and the top-level
// spend figures stay real. It also proves on the wire that a category
// with no cap line can never read as over: it shows capMinor: 0 and
// over: false despite real spend.
func TestBudgetMonthUnbudgetedStillReportsRealSpend(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	accountID := env.mustCreateAccountID(t, session, csrf)
	categoryID, _ := env.firstExpenseCategory(t, session)

	today := time.Now().UTC()
	env.mustCreateExpense(t, session, csrf, today.Format("2006-01-02"), categoryID, accountID, 12_000)

	rec := env.authedGet(t, monthPath(today), session)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body = %s)", rec.Code, rec.Body.String())
	}

	var body struct {
		Budget     any   `json:"budget"`
		SpentMinor int64 `json:"spentMinor"`
		Categories []struct {
			CategoryID string `json:"categoryId"`
			CapMinor   int64  `json:"capMinor"`
			SpentMinor int64  `json:"spentMinor"`
			Over       bool   `json:"over"`
		} `json:"categories"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v (body = %s)", err, rec.Body.String())
	}

	if body.Budget != nil {
		t.Fatalf("budget = %v, want null (the empty state)", body.Budget)
	}
	if body.SpentMinor != 12_000 {
		t.Fatalf("spentMinor = %d, want 12000", body.SpentMinor)
	}

	var found bool
	for _, c := range body.Categories {
		if c.CategoryID != categoryID {
			continue
		}
		found = true
		if c.CapMinor != 0 {
			t.Fatalf("category cap = %d, want 0 (no line was ever saved)", c.CapMinor)
		}
		if c.SpentMinor != 12_000 {
			t.Fatalf("category spent = %d, want 12000", c.SpentMinor)
		}
		if c.Over {
			t.Fatal("category over = true, want false: a category with no cap line can never be over " +
				"(Over requires an actual cap line)")
		}
	}
	if !found {
		t.Fatalf("category %s missing from categories: %+v", categoryID, body.Categories)
	}
}

// TestBudgetMonthReportsUncategorisedSpend: an expense saved with no
// category reaches the wire as uncategorisedSpentMinor, so the Budget
// screen's rows can add up to spentMinor.
func TestBudgetMonthReportsUncategorisedSpend(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	accountID := env.mustCreateAccountID(t, session, csrf)
	today := time.Now().UTC()
	// No categoryId key at all: the same request a transaction saved
	// without a category sends.
	rec := env.authed(t, http.MethodPost, "/api/v1/transactions", map[string]any{
		"kind": "expense", "occurredOn": today.Format("2006-01-02"), "description": "Parking",
		"fromAccountId": accountID, "amountMinor": 100,
	}, session, csrf)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create expense: status = %d, body = %s", rec.Code, rec.Body.String())
	}

	rec = env.authedGet(t, monthPath(today), session)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body = %s)", rec.Code, rec.Body.String())
	}
	var body struct {
		SpentMinor              int64  `json:"spentMinor"`
		UncategorisedSpentMinor *int64 `json:"uncategorisedSpentMinor"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v (body = %s)", err, rec.Body.String())
	}
	if body.UncategorisedSpentMinor == nil {
		t.Fatalf("uncategorisedSpentMinor missing from the body: %s", rec.Body.String())
	}
	if *body.UncategorisedSpentMinor != 100 || body.SpentMinor != 100 {
		t.Fatalf("uncategorisedSpentMinor = %d, spentMinor = %d; want both 100", *body.UncategorisedSpentMinor, body.SpentMinor)
	}
}

// TestBudgetMonthSaysWhetherItCanBeChanged: a pointer, so that a field missing
// from the body is not read as false. The months are two either side of the
// limit, so the test cannot fail at midnight on the last day of a month.
func TestBudgetMonthSaysWhetherItCanBeChanged(t *testing.T) {
	env := newTestEnv(t)
	session, _ := env.signIn(t, env.ownerEmail, env.ownerPassword)
	now := time.Now().UTC()
	thisMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)

	for _, c := range []struct {
		month time.Time
		want  bool
	}{
		{thisMonth.AddDate(0, domain.BudgetMonthsAhead-2, 0), true},
		{thisMonth.AddDate(0, domain.BudgetMonthsAhead+2, 0), false},
		{time.Date(1999, 12, 1, 0, 0, 0, 0, time.UTC), false},
	} {
		rec := env.authedGet(t, monthPath(c.month), session)
		var body struct {
			Editable *bool `json:"editable"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("%s: decode: %v (body = %s)", monthPath(c.month), err, rec.Body.String())
		}
		if body.Editable == nil || *body.Editable != c.want {
			t.Errorf("%s: editable = %v, want %t (body = %s)", monthPath(c.month), body.Editable, c.want, rec.Body.String())
		}
	}
}

// TestBudgetMonthCountsAnUncategorisedExpenseWithNoRate: the test env's rate
// provider knows SGD and IDR only, so a USD expense adds nothing to
// uncategorisedSpentMinor. uncategorisedCount is how the screen still learns
// of it, from both routes that answer with the whole month.
func TestBudgetMonthCountsAnUncategorisedExpenseWithNoRate(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	today := time.Now().UTC()

	check := func(when string, rec *httptest.ResponseRecorder, wantCount int) {
		t.Helper()
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: status = %d, want 200 (body = %s)", when, rec.Code, rec.Body.String())
		}
		var body struct {
			UncategorisedCount      *int  `json:"uncategorisedCount"`
			UncategorisedSpentMinor int64 `json:"uncategorisedSpentMinor"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("%s: decode: %v (body = %s)", when, err, rec.Body.String())
		}
		if body.UncategorisedCount == nil {
			t.Fatalf("%s: uncategorisedCount missing from the body: %s", when, rec.Body.String())
		}
		if *body.UncategorisedCount != wantCount || body.UncategorisedSpentMinor != 0 {
			t.Fatalf("%s: uncategorisedCount = %d, uncategorisedSpentMinor = %d; want %d and 0",
				when, *body.UncategorisedCount, body.UncategorisedSpentMinor, wantCount)
		}
	}

	check("before", env.authedGet(t, monthPath(today), session), 0)

	usdAccount := env.mustCreateAccountWithCurrency(t, session, csrf, "USD")
	rec := env.authed(t, http.MethodPost, "/api/v1/transactions", map[string]any{
		"kind": "expense", "occurredOn": today.Format("2006-01-02"), "description": "Hotel",
		"fromAccountId": usdAccount, "amountMinor": 12050,
	}, session, csrf)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create expense: status = %d, body = %s", rec.Code, rec.Body.String())
	}

	check("GET", env.authedGet(t, monthPath(today), session), 1)
	check("PATCH", env.authed(t, http.MethodPatch, monthPath(today),
		map[string]any{"expectedIncomeMinor": 500_000}, session, csrf), 1)
}

// budgetBody is the shared decode shape for both GET and PUT budget
// responses -- toBudgetDTO in budget_handlers.go produces the same
// "budget": {...} shape from either endpoint, so one struct reads both.
type budgetBody struct {
	Budget struct {
		ExpectedIncomeMinor *int64 `json:"expectedIncomeMinor"`
		Lines               []struct {
			CategoryID string `json:"categoryId"`
			CapMinor   int64  `json:"capMinor"`
		} `json:"lines"`
	} `json:"budget"`
}

func decodeBudgetBody(t *testing.T, rec *httptest.ResponseRecorder) budgetBody {
	t.Helper()
	var body budgetBody
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode budget body: %v (body = %s)", err, rec.Body.String())
	}
	return body
}

// TestBudgetSuggestionsOfferLastMonthsSpendAndStoreNothing: spending last
// month gives this month a suggestion in the documented wire shape, and
// asking for it writes no budget. A month before this one gets [] and never
// null.
func TestBudgetSuggestionsOfferLastMonthsSpendAndStoreNothing(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	categoryID, _ := env.firstExpenseCategory(t, session)
	accountID := env.mustCreateAccountID(t, session, csrf)
	thisMonth := time.Now().UTC()
	lastMonth := time.Date(thisMonth.Year(), thisMonth.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -1, 0)
	env.mustCreateExpense(t, session, csrf, lastMonth.Format("2006-01-02"), categoryID, accountID, 7_450)

	rec := env.authedGet(t, monthPath(thisMonth)+"/suggestions", session)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var got struct {
		Suggestions []struct {
			CategoryID string `json:"categoryId"`
			CapMinor   int64  `json:"capMinor"`
		} `json:"suggestions"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode: %v (body = %s)", err, rec.Body.String())
	}
	if len(got.Suggestions) != 1 || got.Suggestions[0].CategoryID != categoryID || got.Suggestions[0].CapMinor != 7_500 {
		t.Fatalf("suggestions = %+v, want one: %s at 7500", got.Suggestions, categoryID)
	}

	if month := decodeBudgetBody(t, env.authedGet(t, monthPath(thisMonth), session)); len(month.Budget.Lines) != 0 {
		t.Fatalf("budget = %+v after asking for suggestions, want none stored", month.Budget)
	}

	rec = env.authedGet(t, monthPath(lastMonth)+"/suggestions", session)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"suggestions":[]`) {
		t.Fatalf("past month: status = %d, body = %s, want an empty list, not null", rec.Code, rec.Body.String())
	}
}

// TestBudgetPutRoundTripsThroughGet pins "PUT round-trips": a save's own
// response and a follow-up GET must both echo exactly what was sent,
// expected income included.
func TestBudgetPutRoundTripsThroughGet(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	categoryID, _ := env.firstExpenseCategory(t, session)
	path := monthPath(time.Now().UTC())

	rec := env.authed(t, http.MethodPut, path, map[string]any{
		"expectedIncomeMinor": 910_000,
		"lines":               []map[string]any{{"categoryId": categoryID, "capMinor": 80_000}},
	}, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("save: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	assertBudgetRoundTrip(t, decodeBudgetBody(t, rec), categoryID)

	getRec := env.authedGet(t, path, session)
	if getRec.Code != http.StatusOK {
		t.Fatalf("get: status = %d, body = %s", getRec.Code, getRec.Body.String())
	}
	assertBudgetRoundTrip(t, decodeBudgetBody(t, getRec), categoryID)
}

func assertBudgetRoundTrip(t *testing.T, body budgetBody, categoryID string) {
	t.Helper()
	if body.Budget.ExpectedIncomeMinor == nil || *body.Budget.ExpectedIncomeMinor != 910_000 {
		t.Fatalf("expectedIncomeMinor = %v, want 910000", body.Budget.ExpectedIncomeMinor)
	}
	if len(body.Budget.Lines) != 1 || body.Budget.Lines[0].CategoryID != categoryID || body.Budget.Lines[0].CapMinor != 80_000 {
		t.Fatalf("lines = %+v, want exactly one {%s, 80000}", body.Budget.Lines, categoryID)
	}
}

// TestBudgetPutWithNoExpectedIncomeKeepsCardsHidden pins
// "expectedIncomeMinor: null preserved": omitting the field must
// round-trip as nil, not a stored zero, on both the save response and a
// follow-up GET. Omission and JSON null are the same wire shape here
// (BudgetService.Save's pointer-nil convention).
func TestBudgetPutWithNoExpectedIncomeKeepsCardsHidden(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	categoryID, _ := env.firstExpenseCategory(t, session)
	path := monthPath(time.Now().UTC())

	rec := env.authed(t, http.MethodPut, path, map[string]any{
		"lines": []map[string]any{{"categoryId": categoryID, "capMinor": 50_000}},
	}, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("save: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if got := decodeBudgetBody(t, rec).Budget.ExpectedIncomeMinor; got != nil {
		t.Fatalf("save response expectedIncomeMinor = %v, want nil", *got)
	}

	getRec := env.authedGet(t, path, session)
	if got := decodeBudgetBody(t, getRec).Budget.ExpectedIncomeMinor; got != nil {
		t.Fatalf("get expectedIncomeMinor = %v, want nil", *got)
	}
}

// TestBudgetPutDuplicateCategoryDoesNotChangeTheSavedBudget pins "PUT
// duplicate-category 422s and a follow-up GET shows nothing written". The
// pre-save step makes "shows nothing written" a real assertion, not the
// trivially true "budget: null" an unbudgeted month always answers.
func TestBudgetPutDuplicateCategoryDoesNotChangeTheSavedBudget(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	categoryID, _ := env.firstExpenseCategory(t, session)
	path := monthPath(time.Now().UTC())

	env.mustPutBudget(t, session, csrf, path, map[string]any{
		"expectedIncomeMinor": 910_000,
		"lines":               []map[string]any{{"categoryId": categoryID, "capMinor": 80_000}},
	})

	rec := env.authed(t, http.MethodPut, path, map[string]any{
		"lines": []map[string]any{
			{"categoryId": categoryID, "capMinor": 10_000},
			{"categoryId": categoryID, "capMinor": 20_000},
		},
	}, session, csrf)
	assertErrorResponse(t, rec, http.StatusUnprocessableEntity, "DUPLICATE_BUDGET_LINE")

	getRec := env.authedGet(t, path, session)
	if getRec.Code != http.StatusOK {
		t.Fatalf("get: status = %d, body = %s", getRec.Code, getRec.Body.String())
	}
	assertBudgetRoundTrip(t, decodeBudgetBody(t, getRec), categoryID)
}

// TestBudgetSaveValidationErrors covers the remaining three per-field save
// guards -- negative cap, negative expected income, and a category id
// outside this household -- against one shared month. None should write
// anything, so one follow-up GET after all three proves that once.
//
// The unknown-category id doubles as this route's foreign-household check:
// a budget month carries no household-scoped id of its own in the URL
// (unlike transactions/{id} or accounts/{id}), so a categoryId in the PUT
// body naming a category this household doesn't own is the only place
// another household's data could leak in. validateLineCategories
// (postgres/budget_repo.go) can't tell "made up" from "someone else's" --
// both fail the same ownership check and answer the same 422 -- so one
// well-formed-but-unowned UUID is enough, without a second household in
// testEnv.
func TestBudgetSaveValidationErrors(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	categoryID, _ := env.firstExpenseCategory(t, session)
	path := monthPath(time.Now().UTC())
	unknownCategoryID := "00000000-0000-0000-0000-000000000000"

	cases := []struct {
		name                string
		lines               []map[string]any
		expectedIncomeMinor *int64
		code                string
	}{
		{
			name:  "negative cap",
			lines: []map[string]any{{"categoryId": categoryID, "capMinor": -100}},
			code:  "NEGATIVE_BUDGET_CAP",
		},
		{
			name:                "negative expected income",
			lines:               []map[string]any{},
			expectedIncomeMinor: int64Ptr(-500_000),
			code:                "NEGATIVE_BUDGET_INCOME",
		},
		{
			name:  "unknown category",
			lines: []map[string]any{{"categoryId": unknownCategoryID, "capMinor": 10_000}},
			code:  "UNKNOWN_BUDGET_CATEGORY",
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			body := map[string]any{"lines": c.lines}
			if c.expectedIncomeMinor != nil {
				body["expectedIncomeMinor"] = *c.expectedIncomeMinor
			}
			rec := env.authed(t, http.MethodPut, path, body, session, csrf)
			assertErrorResponse(t, rec, http.StatusUnprocessableEntity, c.code)
		})
	}

	// None of the three cases above wrote anything, so this one follow-up
	// GET is enough to prove the month is still unbudgeted -- including for
	// the negative-income case, whose request carried no line of its own.
	getRec := env.authedGet(t, path, session)
	if getRec.Code != http.StatusOK {
		t.Fatalf("get: status = %d, body = %s", getRec.Code, getRec.Body.String())
	}
	got := decodeBudgetBody(t, getRec)
	if got.Budget.ExpectedIncomeMinor != nil {
		t.Fatalf("get expectedIncomeMinor = %v, want nil -- nothing should have been saved", *got.Budget.ExpectedIncomeMinor)
	}
	if len(got.Budget.Lines) != 0 {
		t.Fatalf("get lines = %+v, want none -- nothing should have been saved", got.Budget.Lines)
	}
}

// int64Ptr is a small literal-to-pointer helper for table-driven cases
// that need to distinguish "field omitted" from "field sent as zero" --
// the same distinction BudgetService.Save's nil-round-trip comment documents.
func int64Ptr(v int64) *int64 { return &v }

// TestBudgetHistoryMonthsIsClamped proves both ends of the [1, 24] clamp
// against one fixture: budgets one, twenty-three and thirty months back.
// months=0 must still surface the one-month-back row, which an unclamped 0
// (a [today, today] window) would exclude; months=999 must surface the
// one- and twenty-three-month-back rows but never the thirty-month-back
// one, which an unclamped 999 would wrongly include.
func TestBudgetHistoryMonthsIsClamped(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	categoryID, _ := env.firstExpenseCategory(t, session)

	now := time.Now().UTC()
	base := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	monthsBack := map[string]time.Time{
		"back1":  base.AddDate(0, -1, 0),
		"back23": base.AddDate(0, -23, 0),
		"back30": base.AddDate(0, -30, 0),
	}
	for _, m := range monthsBack {
		env.mustPutBudget(t, session, csrf, monthPath(m), map[string]any{
			"lines": []map[string]any{{"categoryId": categoryID, "capMinor": 10_000}},
		})
	}

	// Lower clamp: months=0 must behave like months=1, not like a literal
	// zero-width window.
	rec := env.authedGet(t, "/api/v1/budgets/history?months=0", session)
	if rec.Code != http.StatusOK {
		t.Fatalf("months=0: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	got := decodeBudgetHistoryMonths(t, rec)
	if len(got) != 1 || got[0] != monthsBack["back1"].Format("2006-01") {
		t.Fatalf("months=0: months = %v, want exactly [%s]", got, monthsBack["back1"].Format("2006-01"))
	}

	// Upper clamp: months=999 must behave like months=24, excluding the
	// thirty-month-back row.
	rec = env.authedGet(t, "/api/v1/budgets/history?months=999", session)
	if rec.Code != http.StatusOK {
		t.Fatalf("months=999: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	got = decodeBudgetHistoryMonths(t, rec)
	wantBack1, wantBack23 := monthsBack["back1"].Format("2006-01"), monthsBack["back23"].Format("2006-01")
	wantBack30 := monthsBack["back30"].Format("2006-01")
	if len(got) != 2 {
		t.Fatalf("months=999: months = %v, want exactly 2 rows (back1 and back23, never back30)", got)
	}
	for _, m := range got {
		if m == wantBack30 {
			t.Fatalf("months=999: months = %v includes %s, which is 30 months back -- "+
				"the clamp at 24 must have excluded it", got, wantBack30)
		}
	}
	if got[0] != wantBack1 || got[1] != wantBack23 {
		t.Fatalf("months=999: months = %v, want [%s, %s] newest first", got, wantBack1, wantBack23)
	}
}

func decodeBudgetHistoryMonths(t *testing.T, rec *httptest.ResponseRecorder) []string {
	t.Helper()
	var body struct {
		Months []struct {
			Month string `json:"month"`
		} `json:"months"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode history: %v (body = %s)", err, rec.Body.String())
	}
	out := make([]string, 0, len(body.Months))
	for _, m := range body.Months {
		out = append(out, m.Month)
	}
	return out
}

// --- Budget rollover route ---------------------------------------------------

// mustBudgetClosedMonth PUTs a single-category budget for the calendar
// month immediately before the real one -- always closed, whatever day this
// suite runs on -- and returns its wire path plus the amount RollOver
// should move (the cap in full, since nothing is ever spent against it).
// It is the shared fixture for every rollover test below that needs a
// real closed, budgeted, unspent month, so a fixture mismatch between
// those tests can never look like a mismatch in RollOver's own behaviour.
func (env *testEnv) mustBudgetClosedMonth(t *testing.T, session, csrf *http.Cookie, capMinor int64) (path string, remainingMinor int64) {
	t.Helper()
	categoryID, _ := env.firstExpenseCategory(t, session)
	now := time.Now().UTC()
	lastMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -1, 0)
	path = monthPath(lastMonth)
	env.mustPutBudget(t, session, csrf, path, map[string]any{
		"lines": []map[string]any{{"categoryId": categoryID, "capMinor": capMinor}},
	})
	return path, capMinor
}

// assertRolloverFieldsNull confirms budgetMonthResponse's two rollover
// fields read as literal JSON null, not merely absent from the body. A Go
// struct field at its zero value can't tell "sent null" from "sent
// nothing" -- decoding `{}` and `{"rolledOverAt":null}` both give nil --
// so this reads the raw message, the same technique TestGoalListEmptyState
// uses for "goals": [].
func assertRolloverFieldsNull(t *testing.T, rec *httptest.ResponseRecorder) {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("get: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatalf("decode raw: %v (body = %s)", err, rec.Body.String())
	}
	rolledOverAt, ok := raw["rolledOverAt"]
	if !ok {
		t.Fatalf(`response has no "rolledOverAt" key at all: %s`, rec.Body.String())
	}
	if string(rolledOverAt) != "null" {
		t.Fatalf(`"rolledOverAt" = %s, want literal null`, rolledOverAt)
	}
	rolloverGoalID, ok := raw["rolloverGoalId"]
	if !ok {
		t.Fatalf(`response has no "rolloverGoalId" key at all: %s`, rec.Body.String())
	}
	if string(rolloverGoalID) != "null" {
		t.Fatalf(`"rolloverGoalId" = %s, want literal null`, rolloverGoalID)
	}
}

// assertRolloverFieldsSet is assertRolloverFieldsNull's after-the-fact
// counterpart: both fields populated, naming the exact goal the rollover
// named. The two move together by contract (budgetMonthResponse's doc) --
// this proves it on the wire, not just in domain.Budget.
func assertRolloverFieldsSet(t *testing.T, rec *httptest.ResponseRecorder, wantGoalID string) {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("get: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var body struct {
		RolledOverAt   *time.Time `json:"rolledOverAt"`
		RolloverGoalID *string    `json:"rolloverGoalId"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v (body = %s)", err, rec.Body.String())
	}
	if body.RolledOverAt == nil {
		t.Fatal("rolledOverAt = nil, want set after a rollover")
	}
	if body.RolloverGoalID == nil || *body.RolloverGoalID != wantGoalID {
		t.Fatalf("rolloverGoalId = %v, want %q", body.RolloverGoalID, wantGoalID)
	}
}

// TestBudgetRolloverMovesUnspentIntoGoalAndStampsTheMonth pins the central
// round trip: a closed, budgeted month with unspent money answers
// 200 with the written contribution; GET /budgets/{month} reads
// rolledOverAt: null before and both fields populated after; and GET
// /goals shows the goal's contributedMinor risen by exactly the month's
// remainingMinor -- one state change seen from three reads, combined here
// rather than split into three tests.
func TestBudgetRolloverMovesUnspentIntoGoalAndStampsTheMonth(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	path, remaining := env.mustBudgetClosedMonth(t, session, csrf, 200_000)
	goal := env.mustCreateGoal(t, session, csrf, map[string]any{
		"name": "Rollover target", "targetMinor": 1_000_000, "plannedMonthlyMinor": 50_000,
	})

	assertRolloverFieldsNull(t, env.authedGet(t, path, session))

	rec := env.authed(t, http.MethodPost, path+"/rollover", map[string]any{"goalId": goal.Goal.ID}, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("rollover: status = %d, want 200 (body = %s)", rec.Code, rec.Body.String())
	}
	var body contributionResponseBody
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode rollover response: %v (body = %s)", err, rec.Body.String())
	}
	if body.Contribution.AmountMinor != remaining {
		t.Fatalf("contribution amountMinor = %d, want %d (the month's full remaining -- nothing was ever spent)",
			body.Contribution.AmountMinor, remaining)
	}
	if body.Contribution.Source != "budget_rollover" {
		t.Fatalf("contribution source = %q, want budget_rollover", body.Contribution.Source)
	}

	assertRolloverFieldsSet(t, env.authedGet(t, path, session), goal.Goal.ID)

	goalsRec := env.authedGet(t, "/api/v1/goals", session)
	list := decodeGoalsList(t, goalsRec)
	var got *goalDTOBody
	for i := range list.Goals {
		if list.Goals[i].ID == goal.Goal.ID {
			got = &list.Goals[i]
		}
	}
	if got == nil {
		t.Fatalf("goal %s missing from the list after rollover", goal.Goal.ID)
	}
	if got.ContributedMinor != remaining {
		t.Fatalf("goal contributedMinor = %d, want exactly %d (the rolled-over month's remaining)",
			got.ContributedMinor, remaining)
	}
}

// TestBudgetRolloverAmountSurvivesALaterTransactionInThatMonth pins, on
// the real route and database, that the amount a rollover moved never
// drifts: remainingMinor is recomputed on every GET from the month's
// current transactions, so a late expense in an already-rolled-over month
// moves it, and the "moved into X" sentence must not move with it. The
// test also asserts remainingMinor DID move, so the fixture provably
// exercises the case rather than passing by accident.
func TestBudgetRolloverAmountSurvivesALaterTransactionInThatMonth(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	path, remaining := env.mustBudgetClosedMonth(t, session, csrf, 200_000)
	goal := env.mustCreateGoal(t, session, csrf, map[string]any{
		"name": "Late receipt", "targetMinor": 1_000_000, "plannedMonthlyMinor": 50_000,
	})

	rec := env.authed(t, http.MethodPost, path+"/rollover", map[string]any{"goalId": goal.Goal.ID}, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("rollover: status = %d, body = %s", rec.Code, rec.Body.String())
	}

	before := decodeBudgetMonthRollover(t, env.authedGet(t, path, session))
	if before.RolloverAmountMinor == nil || *before.RolloverAmountMinor != remaining {
		t.Fatalf("rolloverAmountMinor right after rollover = %v, want %d", before.RolloverAmountMinor, remaining)
	}

	// A late receipt landing in the rolled-over month -- duplicating
	// mustBudgetClosedMonth's "month before this one" logic here rather than
	// importing it, the same way budget_repo_test.go's firstOfMonth
	// duplicates the repository's own normalisation, so this date lands in
	// that closed month regardless of which day the suite runs on.
	now := time.Now().UTC()
	lastMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -1, 0)
	categoryID, _ := env.firstExpenseCategory(t, session)
	accountID := env.mustCreateAccountID(t, session, csrf)
	env.mustCreateExpense(t, session, csrf, lastMonth.AddDate(0, 0, 5).Format("2006-01-02"), categoryID, accountID, 15_000)

	after := decodeBudgetMonthRollover(t, env.authedGet(t, path, session))
	if after.RemainingMinor == remaining {
		t.Fatal("remainingMinor did not move after the late expense -- fixture is not exercising the defect")
	}
	if after.RolloverAmountMinor == nil || *after.RolloverAmountMinor != remaining {
		t.Fatalf("rolloverAmountMinor after the late expense = %v, want unchanged %d -- "+
			"a live remainingMinor must never leak into the record of what a past rollover moved",
			after.RolloverAmountMinor, remaining)
	}
}

func decodeBudgetMonthRollover(t *testing.T, rec *httptest.ResponseRecorder) struct {
	RemainingMinor      int64  `json:"remainingMinor"`
	RolloverAmountMinor *int64 `json:"rolloverAmountMinor"`
} {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("get: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var body struct {
		RemainingMinor      int64  `json:"remainingMinor"`
		RolloverAmountMinor *int64 `json:"rolloverAmountMinor"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v (body = %s)", err, rec.Body.String())
	}
	return body
}

// TestBudgetRolloverCurrentMonthIsOpen pins "current month -> 422
// ROLLOVER_MONTH_OPEN": RollOver refuses before checking whether the
// month is budgeted or has anything unspent (usecase/budget.go's ordering
// comment), so this needs no budget at all to prove.
func TestBudgetRolloverCurrentMonthIsOpen(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	goal := env.mustCreateGoal(t, session, csrf, map[string]any{
		"name": "Too soon", "targetMinor": 500_000, "plannedMonthlyMinor": 20_000,
	})

	rec := env.authed(t, http.MethodPost, monthPath(time.Now().UTC())+"/rollover",
		map[string]any{"goalId": goal.Goal.ID}, session, csrf)
	assertErrorResponse(t, rec, http.StatusUnprocessableEntity, "ROLLOVER_MONTH_OPEN")
}

// TestBudgetRolloverTwiceIsAlreadyDone pins "a second call -> 409
// ROLLOVER_ALREADY_DONE": StampBudgetRollover's conditional update
// finds nothing left to update the second time, and
// GetBudgetRolloverStamp tells "already stamped" from "never budgeted"
// (budget_repo.go's diagnoseUnstampedRollover).
func TestBudgetRolloverTwiceIsAlreadyDone(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	path, _ := env.mustBudgetClosedMonth(t, session, csrf, 100_000)
	goal := env.mustCreateGoal(t, session, csrf, map[string]any{
		"name": "First come first served", "targetMinor": 500_000, "plannedMonthlyMinor": 20_000,
	})

	first := env.authed(t, http.MethodPost, path+"/rollover", map[string]any{"goalId": goal.Goal.ID}, session, csrf)
	if first.Code != http.StatusOK {
		t.Fatalf("first rollover: status = %d, body = %s", first.Code, first.Body.String())
	}

	second := env.authed(t, http.MethodPost, path+"/rollover", map[string]any{"goalId": goal.Goal.ID}, session, csrf)
	assertErrorResponse(t, second, http.StatusConflict, "ROLLOVER_ALREADY_DONE")
}

// TestBudgetRolloverNoBudgetRowIsNotFound pins "a month with no
// budget row -> 404": a real, closed month nothing ever PUT a budget
// for. BudgetService.Month's empty state (Budget == nil) is what RollOver
// reads as domain.ErrNotFound, before it ever checks Remaining or the goal
// -- so a real goal is enough here; its id is never consulted.
//
// The message is asserted, not just the status and code: chi's catch-all
// 404 (router.go's r.NotFound) answers the identical {404, "NOT_FOUND"}
// shape for a route that plain doesn't exist, so a mistyped or deleted
// route would leave this test green for the wrong reason. "That could not
// be found." (errors.go's domain.ErrNotFound case) is the one signal that
// tells a real refusal apart from the router never matching anything.
func TestBudgetRolloverNoBudgetRowIsNotFound(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	goal := env.mustCreateGoal(t, session, csrf, map[string]any{
		"name": "Never budgeted", "targetMinor": 500_000, "plannedMonthlyMinor": 20_000,
	})

	now := time.Now().UTC()
	unbudgeted := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -2, 0)
	rec := env.authed(t, http.MethodPost, monthPath(unbudgeted)+"/rollover",
		map[string]any{"goalId": goal.Goal.ID}, session, csrf)
	body := assertErrorResponse(t, rec, http.StatusNotFound, "NOT_FOUND")
	if body.Error.Message != "That could not be found." {
		t.Fatalf("message = %q, want %q -- a mismatch here means the 404 came from chi's own "+
			"route-not-found catch-all (router.go), not a real BudgetService.RollOver refusal",
			body.Error.Message, "That could not be found.")
	}
}

// TestBudgetRolloverCurrencyMismatchIs422 pins "an IDR goal in an
// SGD household -> 422 ROLLOVER_CURRENCY_MISMATCH". The seeded
// household's primary is SGD (api_test.go's newTestEnv); budgets carry no
// currency column of their own and are implicitly the household's primary,
// so rolling into an IDR goal would store a rate nobody can audit.
func TestBudgetRolloverCurrencyMismatchIs422(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	path, _ := env.mustBudgetClosedMonth(t, session, csrf, 100_000)
	idrGoal := env.mustCreateGoal(t, session, csrf, map[string]any{
		"name": "IDR goal", "currency": "IDR", "targetMinor": 5_000_000, "plannedMonthlyMinor": 200_000,
	})

	rec := env.authed(t, http.MethodPost, path+"/rollover", map[string]any{"goalId": idrGoal.Goal.ID}, session, csrf)
	assertErrorResponse(t, rec, http.StatusUnprocessableEntity, "ROLLOVER_CURRENCY_MISMATCH")
}

// The malformed-month case for this route lives in TestBudgetMalformedMonthIs400
// above, alongside GET and PUT's own, since all three share parseBudgetMonth
// and that test's own reasoning for covering them together applies here too.

// TestBudgetRolloverUnknownGoalIsNotFound is this route's "another
// household's member" matrix row (goals_api_test.go's convention for this
// suite): zeroUUID stands in for a goal belonging to another household,
// since GoalRepository.Get scopes by household id and can't tell "made up"
// from "someone else's" -- both simply match no row. The fixture is a
// real closed, budgeted, unspent month, not merely "no budget row"
// (TestBudgetRolloverNoBudgetRowIsNotFound already covers that), so this
// 404 can only come from Goals.Get's own scoping.
//
// The message is asserted for the same reason
// TestBudgetRolloverNoBudgetRowIsNotFound's comment gives: {404,
// "NOT_FOUND"} alone doesn't distinguish a real Goals.Get refusal from
// chi's route-not-found catch-all, which would answer identically if the
// route were ever deleted or mistyped.
func TestBudgetRolloverUnknownGoalIsNotFound(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	path, _ := env.mustBudgetClosedMonth(t, session, csrf, 100_000)
	zeroUUID := "00000000-0000-0000-0000-000000000000"

	rec := env.authed(t, http.MethodPost, path+"/rollover", map[string]any{"goalId": zeroUUID}, session, csrf)
	body := assertErrorResponse(t, rec, http.StatusNotFound, "NOT_FOUND")
	if body.Error.Message != "That could not be found." {
		t.Fatalf("message = %q, want %q -- a mismatch here means the 404 came from chi's own "+
			"route-not-found catch-all (router.go), not a real GoalRepository.Get refusal",
			body.Error.Message, "That could not be found.")
	}
}

// --- Category create, rename, archive and restore routes --------------------

// TestCategoryWriteRoutesRequireMoneyAndOwner applies
// TestTransactionRoutesRequireMoneyAndOwner's matrix (transactions_api_test.go)
// to the four category write routes, which sit in the same money+owner
// group. wantOwner pins the exact status, not merely "not 401/403": a
// route wired with a nil deps.Categories would pass both guards and panic
// into a 500, which a looser check would miss.
//
// POST and PATCH answer 400 for the owner case: requestRouteAs sends a nil
// body, refused by decodeJSONBody before either handler reaches the
// service. Archive and restore need no body, so a guard pass against a
// made-up id reaches the service and returns 404 -- proof of wiring
// without an existing category.
func TestCategoryWriteRoutesRequireMoneyAndOwner(t *testing.T) {
	env := newTestEnv(t)
	zeroUUID := "00000000-0000-0000-0000-000000000000"

	routes := []struct {
		method, path string
		wantOwner    int
	}{
		{http.MethodPost, "/api/v1/categories", http.StatusBadRequest},
		{http.MethodPatch, "/api/v1/categories/" + zeroUUID, http.StatusBadRequest},
		{http.MethodPost, "/api/v1/categories/" + zeroUUID + "/archive", http.StatusNotFound},
		{http.MethodPost, "/api/v1/categories/" + zeroUUID + "/restore", http.StatusNotFound},
	}

	for _, route := range routes {
		t.Run(route.method+" "+route.path, func(t *testing.T) {
			rec := env.do(route.method, route.path, nil)
			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("no session = %d, want 401 (body = %s)", rec.Code, rec.Body.String())
			}

			session, csrf := env.signIn(t, env.limitedEmail, env.limitedPassword)
			rec = requestRouteAs(t, env, route.method, route.path, session, csrf)
			if rec.Code != http.StatusForbidden {
				t.Fatalf("no money capability = %d, want 403 (body = %s)", rec.Code, rec.Body.String())
			}

			session, csrf = env.signIn(t, env.moneyLimitedEmail, env.moneyLimitedPassword)
			rec = requestRouteAs(t, env, route.method, route.path, session, csrf)
			if rec.Code != http.StatusForbidden {
				t.Fatalf("limited member holding money = %d, want 403 (body = %s)", rec.Code, rec.Body.String())
			}

			session, csrf = env.signIn(t, env.ownerEmail, env.ownerPassword)
			rec = requestRouteAs(t, env, route.method, route.path, session, csrf)
			if rec.Code != route.wantOwner {
				t.Fatalf("owner = %d, want %d (body = %s)", rec.Code, route.wantOwner, rec.Body.String())
			}
		})
	}
}

// TestCategoryWriteRoutesRequireCSRF mirrors TestBudgetWriteRouteRequiresCSRF
// and TestTransactionWriteRoutesRequireCSRF for the four category write
// routes: no token, and a token that doesn't match the cookie, both refused
// by CSRF_INVALID specifically.
func TestCategoryWriteRoutesRequireCSRF(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	zeroUUID := "00000000-0000-0000-0000-000000000000"

	routes := []struct{ method, path string }{
		{http.MethodPost, "/api/v1/categories"},
		{http.MethodPatch, "/api/v1/categories/" + zeroUUID},
		{http.MethodPost, "/api/v1/categories/" + zeroUUID + "/archive"},
		{http.MethodPost, "/api/v1/categories/" + zeroUUID + "/restore"},
	}

	for _, route := range routes {
		t.Run(route.method+" "+route.path, func(t *testing.T) {
			req := httptest.NewRequest(route.method, route.path, nil)
			req.AddCookie(session)
			req.AddCookie(csrf)
			rec := httptest.NewRecorder()
			env.router.ServeHTTP(rec, req)
			assertErrorResponse(t, rec, http.StatusForbidden, "CSRF_INVALID")

			req2 := httptest.NewRequest(route.method, route.path, nil)
			req2.AddCookie(session)
			req2.AddCookie(csrf)
			req2.Header.Set("X-CSRF-Token", "definitely-the-wrong-value")
			rec2 := httptest.NewRecorder()
			env.router.ServeHTTP(rec2, req2)
			assertErrorResponse(t, rec2, http.StatusForbidden, "CSRF_INVALID")
		})
	}
}

// categoryBody decodes the {"category": {...}} shape every category write
// route answers.
type categoryBody struct {
	Category struct {
		ID       string `json:"id"`
		Name     string `json:"name"`
		Kind     string `json:"kind"`
		Archived bool   `json:"archived"`
	} `json:"category"`
}

func decodeCategoryBody(t *testing.T, rec *httptest.ResponseRecorder) categoryBody {
	t.Helper()
	var body categoryBody
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode category body: %v (body = %s)", err, rec.Body.String())
	}
	return body
}

// categoriesListBody decodes GET /categories' list shape, archived field
// included -- the shape handleListCategories now answers either with or
// without ?includeArchived=true.
type categoriesListBody struct {
	Categories []struct {
		ID       string `json:"id"`
		Name     string `json:"name"`
		Kind     string `json:"kind"`
		Archived bool   `json:"archived"`
	} `json:"categories"`
}

// listHasCategory GETs path and reports whether categoryID appears anywhere
// in the response -- the shared assertion both halves of
// TestCategoryArchiveOmitsFromListRestoreUndoes need.
func listHasCategory(t *testing.T, env *testEnv, session *http.Cookie, path, categoryID string) bool {
	t.Helper()
	rec := env.authedGet(t, path, session)
	if rec.Code != http.StatusOK {
		t.Fatalf("list %s: status = %d, body = %s", path, rec.Code, rec.Body.String())
	}
	var body categoriesListBody
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v (body = %s)", err, rec.Body.String())
	}
	for _, c := range body.Categories {
		if c.ID == categoryID {
			return true
		}
	}
	return false
}

// TestCategoryCreateRenameRoundTrip pins the create-then-rename case:
// Create trims the name and, with no kind sent, answers CategoryExpense, and Rename
// changes the name on the same row without disturbing its id or kind.
func TestCategoryCreateRenameRoundTrip(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	rec := env.authed(t, http.MethodPost, "/api/v1/categories",
		map[string]any{"name": "  Helper's salary  "}, session, csrf)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	created := decodeCategoryBody(t, rec)
	if created.Category.Name != "Helper's salary" {
		t.Fatalf("create name = %q, want trimmed %q", created.Category.Name, "Helper's salary")
	}
	if created.Category.Kind != "expense" {
		t.Fatalf("create kind = %q, want expense", created.Category.Kind)
	}
	if created.Category.Archived {
		t.Fatal("newly created category archived = true, want false")
	}

	rec = env.authed(t, http.MethodPatch, "/api/v1/categories/"+created.Category.ID,
		map[string]any{"name": "Nanny's salary"}, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("rename: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	renamed := decodeCategoryBody(t, rec)
	if renamed.Category.ID != created.Category.ID {
		t.Fatalf("rename id = %q, want %q (same row)", renamed.Category.ID, created.Category.ID)
	}
	if renamed.Category.Name != "Nanny's salary" {
		t.Fatalf("rename name = %q, want %q", renamed.Category.Name, "Nanny's salary")
	}
}

// TestCategoryCreateTakesAKindAndRefusesAnUnknownOne pins the wire rule: an
// absent kind means expense, "income" is honoured, and anything else is
// a 422 rather than a silent default.
func TestCategoryCreateTakesAKindAndRefusesAnUnknownOne(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	for _, tc := range []struct {
		name string
		body map[string]any
		want string
	}{
		{"Kind omitted", map[string]any{"name": "Kind omitted"}, "expense"},
		{"Kind income", map[string]any{"name": "Kind income", "kind": "income"}, "income"},
		{"Kind expense", map[string]any{"name": "Kind expense", "kind": "expense"}, "expense"},
	} {
		rec := env.authed(t, http.MethodPost, "/api/v1/categories", tc.body, session, csrf)
		if rec.Code != http.StatusCreated {
			t.Fatalf("create %q: status = %d, body = %s", tc.name, rec.Code, rec.Body.String())
		}
		if got := decodeCategoryBody(t, rec).Category.Kind; got != tc.want {
			t.Fatalf("create %q: kind = %q, want %q", tc.name, got, tc.want)
		}
	}

	rec := env.authed(t, http.MethodPost, "/api/v1/categories",
		map[string]any{"name": "Kind spending", "kind": "spending"}, session, csrf)
	refused := assertErrorResponse(t, rec, http.StatusUnprocessableEntity, "INVALID_CATEGORY")
	// Someone creating a category has no transaction in hand.
	if got, want := refused.Error.Message, "A category's kind must be expense or income."; got != want {
		t.Fatalf("unknown kind: message = %q, want %q", got, want)
	}
}

// TestCategoryCreateDifferingOnlyInCapitalsIs409 pins the same collision at
// the wire, against a starter-set name.
func TestCategoryCreateDifferingOnlyInCapitalsIs409(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	_, existingName := env.firstExpenseCategory(t, session)

	rec := env.authed(t, http.MethodPost, "/api/v1/categories",
		map[string]any{"name": strings.ToUpper(existingName)}, session, csrf)
	assertErrorResponse(t, rec, http.StatusConflict, "CATEGORY_NAME_TAKEN")
}

// TestCategoryCreateRenameDuplicateNameIs409 pins "duplicate
// name -> 409 CATEGORY_NAME_TAKEN" for both routes that can collide:
// Create against an existing starter-set name, and Rename onto another
// category's name.
func TestCategoryCreateRenameDuplicateNameIs409(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	_, existingName := env.firstExpenseCategory(t, session)

	rec := env.authed(t, http.MethodPost, "/api/v1/categories",
		map[string]any{"name": existingName}, session, csrf)
	assertErrorResponse(t, rec, http.StatusConflict, "CATEGORY_NAME_TAKEN")

	rec = env.authed(t, http.MethodPost, "/api/v1/categories",
		map[string]any{"name": "A brand new category"}, session, csrf)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	created := decodeCategoryBody(t, rec)

	rec = env.authed(t, http.MethodPatch, "/api/v1/categories/"+created.Category.ID,
		map[string]any{"name": existingName}, session, csrf)
	assertErrorResponse(t, rec, http.StatusConflict, "CATEGORY_NAME_TAKEN")
}

// TestCategoryArchiveOmitsFromListRestoreUndoes pins
// "archive->list omits/includes correctly; restore undoes": the
// default list (the modal's dropdown) stops offering an archived category,
// ?includeArchived=true (the Budget page's list) keeps showing
// it with archived: true, and Restore puts it back in the default list.
func TestCategoryArchiveOmitsFromListRestoreUndoes(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	categoryID, categoryName := env.firstExpenseCategory(t, session)

	rec := env.authed(t, http.MethodPost, "/api/v1/categories/"+categoryID+"/archive", nil, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("archive: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if archived := decodeCategoryBody(t, rec); !archived.Category.Archived {
		t.Fatal("archive response archived = false, want true")
	}

	if listHasCategory(t, env, session, "/api/v1/categories", categoryID) {
		t.Fatalf("default list still has %s after archiving", categoryID)
	}

	rec = env.authedGet(t, "/api/v1/categories?includeArchived=true", session)
	if rec.Code != http.StatusOK {
		t.Fatalf("list includeArchived: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var listBody categoriesListBody
	if err := json.Unmarshal(rec.Body.Bytes(), &listBody); err != nil {
		t.Fatalf("decode: %v (body = %s)", err, rec.Body.String())
	}
	var found bool
	for _, c := range listBody.Categories {
		if c.ID != categoryID {
			continue
		}
		found = true
		if !c.Archived {
			t.Fatal("includeArchived list shows archived = false, want true")
		}
		if c.Name != categoryName {
			t.Fatalf("archived category name = %q, want %q", c.Name, categoryName)
		}
	}
	if !found {
		t.Fatalf("includeArchived=true list is missing %s entirely", categoryID)
	}

	rec = env.authed(t, http.MethodPost, "/api/v1/categories/"+categoryID+"/restore", nil, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("restore: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if restored := decodeCategoryBody(t, rec); restored.Category.Archived {
		t.Fatal("restore response archived = true, want false")
	}
	if !listHasCategory(t, env, session, "/api/v1/categories", categoryID) {
		t.Fatalf("default list still missing %s after restoring", categoryID)
	}
}

// TestCategoryRenameUnknownIDIsNotFound is the matrix's not-found
// precedent (TestAccountErrorCodesMatchTheSpecTable,
// TestTransactionRoutesRequireMoneyAndOwner's zeroUUID case) applied to
// Rename: an id that isn't this household's -- here, one that simply
// doesn't exist, since this suite has no second-household fixture --
// surfaces domain.ErrNotFound's 404 untranslated.
func TestCategoryRenameUnknownIDIsNotFound(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	zeroUUID := "00000000-0000-0000-0000-000000000000"

	rec := env.authed(t, http.MethodPatch, "/api/v1/categories/"+zeroUUID,
		map[string]any{"name": "Anything"}, session, csrf)
	assertErrorResponse(t, rec, http.StatusNotFound, "NOT_FOUND")
}

// TestANewHouseholdsFirstMonthHasTheStarterCategories: Overview reads the
// month before any page reads /categories. The month must already have the
// categories a cap can be typed for, and still start no budget.
func TestANewHouseholdsFirstMonthHasTheStarterCategories(t *testing.T) {
	env := newTestEnv(t)
	session, _ := env.signIn(t, env.ownerEmail, env.ownerPassword)

	rec := env.authedGet(t, monthPath(time.Now().UTC()), session)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Budget     any `json:"budget"`
		Categories []struct {
			Name   string `json:"name"`
			HasCap bool   `json:"hasCap"`
		} `json:"categories"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(body.Categories) != 12 || body.Categories[0].Name != "Groceries" || body.Categories[0].HasCap {
		t.Fatalf("categories = %+v, want the 12 starter expenses, Groceries first, with no caps", body.Categories)
	}
	if body.Budget != nil {
		t.Fatalf("budget = %v, want null", body.Budget)
	}
	var budgets int
	if err := env.db.Pool().QueryRow(context.Background(), `SELECT count(*) FROM budgets`).Scan(&budgets); err != nil {
		t.Fatalf("count budgets: %v", err)
	}
	if budgets != 0 {
		t.Fatalf("budgets rows = %d, want 0: a read must store no budget", budgets)
	}
}

// TestReadingABudgetMonthStoresNothing: opening a month, past, current or
// future, never writes a budget. The owner copies caps by pressing a button,
// so the read only names the month that could be copied.
func TestReadingABudgetMonthStoresNothing(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	categoryID, _ := env.firstExpenseCategory(t, session)

	thisMonth := time.Date(time.Now().UTC().Year(), time.Now().UTC().Month(), 1, 0, 0, 0, 0, time.UTC)
	budgeted := thisMonth.AddDate(0, -1, 0)
	env.mustPutBudget(t, session, csrf, monthPath(budgeted), map[string]any{
		"lines": []map[string]any{{"categoryId": categoryID, "capMinor": 80_000}},
	})

	countBudgets := func() int {
		t.Helper()
		var n int
		if err := env.db.Pool().QueryRow(context.Background(), `SELECT count(*) FROM budgets`).Scan(&n); err != nil {
			t.Fatalf("count budgets: %v", err)
		}
		return n
	}
	before := countBudgets()

	cases := []struct {
		name       string
		month      time.Time
		wantCopyOf string // "" = null
	}{
		{"current month", thisMonth, budgeted.Format("2006-01")},
		{"next month", thisMonth.AddDate(0, 1, 0), budgeted.Format("2006-01")},
		{"past unbudgeted month", budgeted.AddDate(0, -3, 0), ""},
	}
	for _, c := range cases {
		rec := env.authedGet(t, monthPath(c.month), session)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: status = %d, body = %s", c.name, rec.Code, rec.Body.String())
		}
		var body struct {
			Budget        any     `json:"budget"`
			CopyableMonth *string `json:"copyableMonth"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("%s: decode: %v", c.name, err)
		}
		if body.Budget != nil {
			t.Fatalf("%s: budget = %v, want null", c.name, body.Budget)
		}
		switch {
		case c.wantCopyOf == "" && body.CopyableMonth != nil:
			t.Fatalf("%s: copyableMonth = %q, want null", c.name, *body.CopyableMonth)
		case c.wantCopyOf != "" && (body.CopyableMonth == nil || *body.CopyableMonth != c.wantCopyOf):
			t.Fatalf("%s: copyableMonth = %v, want %q", c.name, body.CopyableMonth, c.wantCopyOf)
		}
		if got := countBudgets(); got != before {
			t.Fatalf("%s: budgets rows = %d, want %d: a read must store nothing", c.name, got, before)
		}
	}
}

// TestBudgetPatchAnswersTheMonthWithOnlyTheNamedCapChanged: PATCH answers
// with the same body GET gives, holding the new cap and everything the
// request did not name.
func TestBudgetPatchAnswersTheMonthWithOnlyTheNamedCapChanged(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	path := monthPath(time.Now().UTC())
	categoryIDs := env.expenseCategoryIDs(t, session)
	groceries, transport := categoryIDs[0], categoryIDs[1]
	env.mustPutBudget(t, session, csrf, path, map[string]any{
		"expectedIncomeMinor": 650_000,
		"lines": []map[string]any{
			{"categoryId": groceries, "capMinor": 80_000},
			{"categoryId": transport, "capMinor": 30_000},
		},
	})

	// patch sends one change, and checks its answer is what a GET says too.
	patch := func(body map[string]any) (caps map[string]int64, incomeMinor *int64) {
		t.Helper()
		rec := env.authed(t, http.MethodPatch, path, body, session, csrf)
		if rec.Code != http.StatusOK {
			t.Fatalf("PATCH %v: status = %d, body = %s", body, rec.Code, rec.Body.String())
		}
		if get := env.authedGet(t, path, session); get.Body.String() != rec.Body.String() {
			t.Fatalf("PATCH %v answered\n%s\nbut GET says\n%s", body, rec.Body.String(), get.Body.String())
		}
		got := decodeBudgetBody(t, rec)
		caps = map[string]int64{}
		for _, line := range got.Budget.Lines {
			caps[line.CategoryID] = line.CapMinor
		}
		return caps, got.Budget.ExpectedIncomeMinor
	}

	caps, income := patch(map[string]any{
		"caps": []map[string]any{{"categoryId": groceries, "capMinor": 90_000}},
	})
	if want := map[string]int64{groceries: 90_000, transport: 30_000}; !maps.Equal(caps, want) {
		t.Fatalf("caps after setting one = %v, want %v", caps, want)
	}
	if income == nil || *income != 650_000 {
		t.Fatalf("expectedIncomeMinor = %v, want the 650000 the request never named", income)
	}

	caps, income = patch(map[string]any{"clearCaps": []string{transport}, "clearExpectedIncome": true})
	if want := map[string]int64{groceries: 90_000}; !maps.Equal(caps, want) {
		t.Fatalf("caps after clearing one = %v, want %v", caps, want)
	}
	if income != nil {
		t.Fatalf("expectedIncomeMinor = %d, want null after clearing it", *income)
	}

	rec := env.authed(t, http.MethodPatch, path, map[string]any{}, session, csrf)
	assertErrorResponse(t, rec, http.StatusUnprocessableEntity, "INVALID_BUDGET_CHANGE")
}

// TestBudgetPatchKeepsTheRolloverRecord: changing a cap in a month already
// rolled over must not touch the record of what was moved.
func TestBudgetPatchKeepsTheRolloverRecord(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	path, moved := env.mustBudgetClosedMonth(t, session, csrf, 200_000)
	categoryID, _ := env.firstExpenseCategory(t, session)
	goal := env.mustCreateGoal(t, session, csrf, map[string]any{
		"name": "Rollover target", "targetMinor": 1_000_000, "plannedMonthlyMinor": 50_000,
	})
	rec := env.authed(t, http.MethodPost, path+"/rollover", map[string]any{"goalId": goal.Goal.ID}, session, csrf)
	if rec.Code != http.StatusOK {
		t.Fatalf("rollover: status = %d, body = %s", rec.Code, rec.Body.String())
	}

	rec = env.authed(t, http.MethodPatch, path, map[string]any{
		"caps": []map[string]any{{"categoryId": categoryID, "capMinor": 120_000}},
	}, session, csrf)

	assertRolloverFieldsSet(t, rec, goal.Goal.ID)
	got := decodeBudgetMonthRollover(t, rec)
	if got.RemainingMinor != 120_000 {
		t.Fatalf("remainingMinor = %d, want 120000: the cap did not change", got.RemainingMinor)
	}
	if got.RolloverAmountMinor == nil || *got.RolloverAmountMinor != moved {
		t.Fatalf("rolloverAmountMinor = %v, want the %d that was moved", got.RolloverAmountMinor, moved)
	}
}
