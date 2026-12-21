package httpadapter_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// --- Saved budget routes ---------------------------------------------------

const budgetPresetsPath = "/api/v1/budget-presets"

// zeroPresetID is a well-formed id no preset has: enough to get past every
// guard and reach the handler.
const zeroPresetID = "00000000-0000-0000-0000-000000000000"

// notFoundMessage is MapDomainError's sentence for domain.ErrNotFound. chi's
// own catch-all for an unregistered route answers the same 404 NOT_FOUND code
// with "That endpoint does not exist.", so a test that checks only the code
// would pass for a route that was never wired.
const notFoundMessage = "That could not be found."

// budgetPresetWire is budgetPresetDTO as a client reads it.
type budgetPresetWire struct {
	ID                  string `json:"id"`
	Name                string `json:"name"`
	ExpectedIncomeMinor *int64 `json:"expectedIncomeMinor"`
	Lines               []struct {
		CategoryID string `json:"categoryId"`
		CapMinor   int64  `json:"capMinor"`
	} `json:"lines"`
	CategoryCount int       `json:"categoryCount"`
	TotalMinor    int64     `json:"totalMinor"`
	CreatedAt     time.Time `json:"createdAt"`
	UpdatedAt     time.Time `json:"updatedAt"`
}

func presetPath(id string) string {
	return budgetPresetsPath + "/" + id
}

func decodePreset(t *testing.T, rec *httptest.ResponseRecorder) budgetPresetWire {
	t.Helper()
	var body struct {
		Preset budgetPresetWire `json:"preset"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode preset: %v (body = %s)", err, rec.Body.String())
	}
	return body.Preset
}

func decodePresetList(t *testing.T, rec *httptest.ResponseRecorder) []budgetPresetWire {
	t.Helper()
	var body struct {
		Presets []budgetPresetWire `json:"presets"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode preset list: %v (body = %s)", err, rec.Body.String())
	}
	return body.Presets
}

// expenseCategoryIDs returns the ids of the starter set's expense
// categories, so a test can put caps on more than one of them.
func (env *testEnv) expenseCategoryIDs(t *testing.T, session *http.Cookie) []string {
	t.Helper()
	rec := env.authedGet(t, "/api/v1/categories", session)
	if rec.Code != http.StatusOK {
		t.Fatalf("list categories: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Categories []struct {
			ID   string `json:"id"`
			Kind string `json:"kind"`
		} `json:"categories"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode categories: %v", err)
	}
	var ids []string
	for _, c := range body.Categories {
		if c.Kind == "expense" {
			ids = append(ids, c.ID)
		}
	}
	if len(ids) < 2 {
		t.Fatalf("the starter set has %d expense categories, want at least 2", len(ids))
	}
	return ids
}

// mustCreatePreset POSTs body and fails the test unless it was created.
func (env *testEnv) mustCreatePreset(t *testing.T, session, csrf *http.Cookie, body map[string]any) budgetPresetWire {
	t.Helper()
	rec := env.authed(t, http.MethodPost, budgetPresetsPath, body, session, csrf)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create preset: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	return decodePreset(t, rec)
}

// signUpSecondHousehold creates a second, unrelated household through the
// real sign-up flow and returns its owner's cookies. It is the only way this
// suite has to ask "what does another household's owner see?".
func (env *testEnv) signUpSecondHousehold(t *testing.T) (session, csrf *http.Cookie) {
	t.Helper()
	rec := env.do(http.MethodPost, "/api/v1/auth/sign-up", map[string]string{"email": "neighbour@example.test"})
	if rec.Code != http.StatusAccepted {
		t.Fatalf("sign-up request: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	token := env.lastSignupToken(t)
	rec = env.do(http.MethodPost, "/api/v1/auth/sign-up/"+token+"/complete", map[string]string{
		"householdName": "The neighbours", "displayName": "Nia", "primaryCurrency": "SGD",
		"timezone": "Asia/Singapore", "password": "a-long-enough-password",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("sign-up complete: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	for _, c := range rec.Result().Cookies() {
		switch c.Name {
		case "hearth_session":
			session = c
		case "csrf_token":
			csrf = c
		}
	}
	if session == nil || csrf == nil {
		t.Fatalf("sign-up did not set both cookies: %+v", rec.Result().Cookies())
	}
	return session, csrf
}

func assertNotFoundFromHandler(t *testing.T, rec *httptest.ResponseRecorder) {
	t.Helper()
	body := assertErrorResponse(t, rec, http.StatusNotFound, "NOT_FOUND")
	if body.Error.Message != notFoundMessage {
		t.Fatalf("message = %q, want %q: this 404 came from chi's route-not-found catch-all, not the handler",
			body.Error.Message, notFoundMessage)
	}
}

// TestBudgetPresetRoutesRequireMoneyAndOwner: all five routes sit behind
// CapMoney AND requireOwner, reads included, the same as the budget routes.
// A saved budget is a household's whole spending plan.
//
// wantOwner pins the exact status an owner gets, so a route that passed both
// guards and then panicked on a nil service would fail here. The writes are
// sent with no body: 400 INVALID_BODY proves the guards let the owner through
// without needing a valid payload. DELETE has no body, so it reaches the
// repository and answers the handler's own 404 for an id nobody has.
func TestBudgetPresetRoutesRequireMoneyAndOwner(t *testing.T) {
	env := newTestEnv(t)

	routes := []struct {
		method, path string
		wantOwner    int
	}{
		{http.MethodGet, budgetPresetsPath, http.StatusOK},
		{http.MethodPost, budgetPresetsPath, http.StatusBadRequest},
		{http.MethodPut, presetPath(zeroPresetID), http.StatusBadRequest},
		{http.MethodPatch, presetPath(zeroPresetID), http.StatusBadRequest},
		{http.MethodDelete, presetPath(zeroPresetID), http.StatusNotFound},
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
			if route.wantOwner == http.StatusNotFound {
				assertNotFoundFromHandler(t, rec)
			}
		})
	}
}

// TestBudgetPresetWritesRequireCSRF: no token, and a token that does not
// match the cookie, both refuse with CSRF_INVALID specifically -- not merely
// the 403 requireOwner would also give.
func TestBudgetPresetWritesRequireCSRF(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	routes := []struct{ method, path string }{
		{http.MethodPost, budgetPresetsPath},
		{http.MethodPut, presetPath(zeroPresetID)},
		{http.MethodPatch, presetPath(zeroPresetID)},
		{http.MethodDelete, presetPath(zeroPresetID)},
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

// TestBudgetPresetRoundTrip walks one saved budget through its whole life:
// created, listed, replaced, renamed, deleted. categoryCount and totalMinor
// are checked after every write, because the handler computes them and a
// stale figure would show in the list.
func TestBudgetPresetRoundTrip(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	cats := env.expenseCategoryIDs(t, session)

	created := env.mustCreatePreset(t, session, csrf, map[string]any{
		"name":                "Normal month",
		"expectedIncomeMinor": 900_000,
		"lines": []map[string]any{
			{"categoryId": cats[0], "capMinor": 50_000},
			{"categoryId": cats[1], "capMinor": 20_000},
		},
	})
	if created.ID == "" || created.Name != "Normal month" {
		t.Fatalf("created = %+v, want an id and the name Normal month", created)
	}
	if created.ExpectedIncomeMinor == nil || *created.ExpectedIncomeMinor != 900_000 {
		t.Fatalf("expectedIncomeMinor = %v, want 900000", created.ExpectedIncomeMinor)
	}
	if len(created.Lines) != 2 || created.CategoryCount != 2 || created.TotalMinor != 70_000 {
		t.Fatalf("lines = %+v, categoryCount = %d, totalMinor = %d; want 2 lines, 2, 70000",
			created.Lines, created.CategoryCount, created.TotalMinor)
	}
	if created.CreatedAt.IsZero() || created.UpdatedAt.IsZero() {
		t.Fatalf("createdAt = %v, updatedAt = %v; want both set", created.CreatedAt, created.UpdatedAt)
	}

	listRec := env.authedGet(t, budgetPresetsPath, session)
	if listRec.Code != http.StatusOK {
		t.Fatalf("list: status = %d, body = %s", listRec.Code, listRec.Body.String())
	}
	listed := decodePresetList(t, listRec)
	if len(listed) != 1 || listed[0].ID != created.ID || listed[0].CategoryCount != 2 || listed[0].TotalMinor != 70_000 {
		t.Fatalf("list = %+v, want exactly the created preset with 2 categories totalling 70000", listed)
	}

	// Every field PUT accepts changes, so a field the handler dropped would
	// still read its old value here.
	putRec := env.authed(t, http.MethodPut, presetPath(created.ID), map[string]any{
		"name":                "Lean month",
		"expectedIncomeMinor": 800_000,
		"lines":               []map[string]any{{"categoryId": cats[1], "capMinor": 30_000}},
	}, session, csrf)
	if putRec.Code != http.StatusOK {
		t.Fatalf("replace: status = %d, body = %s", putRec.Code, putRec.Body.String())
	}
	replaced := decodePreset(t, putRec)
	if replaced.ID != created.ID || replaced.Name != "Lean month" {
		t.Fatalf("replaced = %+v, want the same id renamed Lean month", replaced)
	}
	if replaced.ExpectedIncomeMinor == nil || *replaced.ExpectedIncomeMinor != 800_000 {
		t.Fatalf("expectedIncomeMinor = %v, want 800000", replaced.ExpectedIncomeMinor)
	}
	if len(replaced.Lines) != 1 || replaced.Lines[0].CategoryID != cats[1] || replaced.Lines[0].CapMinor != 30_000 ||
		replaced.CategoryCount != 1 || replaced.TotalMinor != 30_000 {
		t.Fatalf("lines = %+v, categoryCount = %d, totalMinor = %d; want exactly {%s, 30000}, 1, 30000",
			replaced.Lines, replaced.CategoryCount, replaced.TotalMinor, cats[1])
	}

	// PATCH sends only a name: the income and lines PUT stored must survive.
	patchRec := env.authed(t, http.MethodPatch, presetPath(created.ID), map[string]any{"name": "Tight month"}, session, csrf)
	if patchRec.Code != http.StatusOK {
		t.Fatalf("rename: status = %d, body = %s", patchRec.Code, patchRec.Body.String())
	}
	renamed := decodePreset(t, patchRec)
	if renamed.Name != "Tight month" {
		t.Fatalf("name = %q, want Tight month", renamed.Name)
	}
	if renamed.ExpectedIncomeMinor == nil || *renamed.ExpectedIncomeMinor != 800_000 ||
		len(renamed.Lines) != 1 || renamed.Lines[0].CapMinor != 30_000 || renamed.TotalMinor != 30_000 {
		t.Fatalf("renamed = %+v, want income 800000 and the one 30000 line kept", renamed)
	}

	delRec := env.authed(t, http.MethodDelete, presetPath(created.ID), nil, session, csrf)
	if delRec.Code != http.StatusNoContent {
		t.Fatalf("delete: status = %d, body = %s", delRec.Code, delRec.Body.String())
	}
	if delRec.Body.Len() != 0 {
		t.Fatalf("delete body = %q, want empty", delRec.Body.String())
	}

	// Checked on the raw body: decoding cannot tell null from [] apart, and
	// the web client reads .length on it.
	emptyRec := env.authedGet(t, budgetPresetsPath, session)
	if emptyRec.Code != http.StatusOK || !strings.Contains(emptyRec.Body.String(), `"presets":[]`) {
		t.Fatalf("list after delete: status = %d, body = %s; want \"presets\":[]", emptyRec.Code, emptyRec.Body.String())
	}
}

// TestBudgetPresetWithNoLinesOrIncome: a preset with nothing in it still
// answers every field, with an empty array and a null income, never a
// missing or null list.
func TestBudgetPresetWithNoLinesOrIncome(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	rec := env.authed(t, http.MethodPost, budgetPresetsPath, map[string]any{"name": "Blank slate"}, session, csrf)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create: status = %d, body = %s", rec.Code, rec.Body.String())
	}
	raw := rec.Body.String()
	for _, want := range []string{`"lines":[]`, `"expectedIncomeMinor":null`, `"categoryCount":0`, `"totalMinor":0`} {
		if !strings.Contains(raw, want) {
			t.Errorf("body = %s, want it to contain %s", raw, want)
		}
	}
}

// TestBudgetPresetDuplicateNameIs409: names collide ignoring case, because
// "Normal month" and "normal month" would look like the same budget in a list.
func TestBudgetPresetDuplicateNameIs409(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	env.mustCreatePreset(t, session, csrf, map[string]any{"name": "Normal month"})

	rec := env.authed(t, http.MethodPost, budgetPresetsPath, map[string]any{"name": "normal month"}, session, csrf)
	body := assertErrorResponse(t, rec, http.StatusConflict, "BUDGET_PRESET_NAME_TAKEN")
	if want := "A saved budget with that name already exists."; body.Error.Message != want {
		t.Fatalf("message = %q, want %q", body.Error.Message, want)
	}
}

func TestBudgetPresetBlankNameIs422(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)

	rec := env.authed(t, http.MethodPost, budgetPresetsPath, map[string]any{"name": "   "}, session, csrf)
	body := assertErrorResponse(t, rec, http.StatusUnprocessableEntity, "BUDGET_PRESET_NAME_REQUIRED")
	if want := "A saved budget needs a name."; body.Error.Message != want {
		t.Fatalf("message = %q, want %q", body.Error.Message, want)
	}
}

// TestAtTheSavedBudgetCapCreateAnswersLimitReached fills the household to
// the cap straight in the database, then checks the next POST is refused
// with the sentence that names saved budgets.
func TestAtTheSavedBudgetCapCreateAnswersLimitReached(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	if _, err := env.db.Pool().Exec(context.Background(),
		`INSERT INTO budget_presets (household_id, name) SELECT $1, 'Filler ' || g FROM generate_series(1, 200) g`,
		env.householdID); err != nil {
		t.Fatalf("fill presets: %v", err)
	}

	rec := env.authed(t, http.MethodPost, budgetPresetsPath, map[string]any{"name": "One more"}, session, csrf)
	body := assertErrorResponse(t, rec, http.StatusConflict, "LIMIT_REACHED")
	if want := "This household has reached Hearth's limit of 200 saved budgets."; body.Error.Message != want {
		t.Fatalf("message = %q, want %q", body.Error.Message, want)
	}
}

// TestBudgetPresetOtherHouseholdIs404: another household's owner who learns
// a preset's id can neither replace, rename nor delete it. Each answers the
// same 404 as an id that does not exist, and the preset is unchanged.
//
// Household B's PUT carries B's own category. Lines are checked before the
// preset is looked up, so a foreign category would answer 422 and the test
// would never reach the household scope it exists to check.
func TestBudgetPresetOtherHouseholdIs404(t *testing.T) {
	env := newTestEnv(t)
	sessionA, csrfA := env.signIn(t, env.ownerEmail, env.ownerPassword)
	catA, _ := env.firstExpenseCategory(t, sessionA)
	preset := env.mustCreatePreset(t, sessionA, csrfA, map[string]any{
		"name": "Normal month", "expectedIncomeMinor": 900_000,
		"lines": []map[string]any{{"categoryId": catA, "capMinor": 50_000}},
	})
	before := env.authedGet(t, budgetPresetsPath, sessionA).Body.String()

	sessionB, csrfB := env.signUpSecondHousehold(t)
	catB, _ := env.firstExpenseCategory(t, sessionB)

	t.Run("PUT", func(t *testing.T) {
		rec := env.authed(t, http.MethodPut, presetPath(preset.ID), map[string]any{
			"name": "Taken over", "expectedIncomeMinor": 1,
			"lines": []map[string]any{{"categoryId": catB, "capMinor": 1}},
		}, sessionB, csrfB)
		assertNotFoundFromHandler(t, rec)
	})
	t.Run("PATCH", func(t *testing.T) {
		rec := env.authed(t, http.MethodPatch, presetPath(preset.ID), map[string]any{"name": "Taken over"}, sessionB, csrfB)
		assertNotFoundFromHandler(t, rec)
	})
	t.Run("DELETE", func(t *testing.T) {
		rec := env.authed(t, http.MethodDelete, presetPath(preset.ID), nil, sessionB, csrfB)
		assertNotFoundFromHandler(t, rec)
	})

	if after := env.authedGet(t, budgetPresetsPath, sessionA).Body.String(); after != before {
		t.Fatalf("household A's presets changed:\nbefore %s\nafter  %s", before, after)
	}
	if rec := env.authedGet(t, budgetPresetsPath, sessionB); !strings.Contains(rec.Body.String(), `"presets":[]`) {
		t.Fatalf("household B's list = %s, want \"presets\":[]", rec.Body.String())
	}
}

// TestBudgetPresetMalformedIdIs404: an id that is not a uuid is an id
// nobody has. It answers the same 404, never a 500 from the database.
func TestBudgetPresetMalformedIdIs404(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	path := presetPath("not-a-uuid")

	t.Run("PUT", func(t *testing.T) {
		assertNotFoundFromHandler(t, env.authed(t, http.MethodPut, path, map[string]any{"name": "Plan"}, session, csrf))
	})
	t.Run("PATCH", func(t *testing.T) {
		assertNotFoundFromHandler(t, env.authed(t, http.MethodPatch, path, map[string]any{"name": "Plan"}, session, csrf))
	})
	t.Run("DELETE", func(t *testing.T) {
		assertNotFoundFromHandler(t, env.authed(t, http.MethodDelete, path, nil, session, csrf))
	})
}
