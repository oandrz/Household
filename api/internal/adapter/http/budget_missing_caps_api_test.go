package httpadapter_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
)

type monthCategoriesBody struct {
	Month             string   `json:"month"`
	CappedCategoryIDs []string `json:"cappedCategoryIds"`
	CategoryIDs       []string `json:"categoryIds"`
}

func TestMissingCapsRoundTrip(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	categoryIDs := env.expenseCategoryIDs(t, session)
	groceries, transport := categoryIDs[0], categoryIDs[1]

	now := time.Now().UTC()
	thisMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	nextMonth := thisMonth.AddDate(0, 1, 0)
	names := []string{thisMonth.Format("2006-01"), nextMonth.Format("2006-01")}
	for _, month := range []time.Time{thisMonth, nextMonth} {
		env.mustPutBudget(t, session, csrf, monthPath(month), map[string]any{
			"lines": []map[string]any{{"categoryId": groceries, "capMinor": 80_000}},
		})
	}

	var upcoming struct{ Months []monthCategoriesBody }
	rec := env.authedGet(t, "/api/v1/budgets/upcoming", session)
	if err := json.Unmarshal(rec.Body.Bytes(), &upcoming); err != nil || len(upcoming.Months) != 2 {
		t.Fatalf("upcoming = %s (%v), want two months", rec.Body.String(), err)
	}
	for i, m := range upcoming.Months {
		if m.Month != names[i] || !slices.Equal(m.CappedCategoryIDs, []string{groceries}) {
			t.Fatalf("upcoming month %d = %+v, want %s capping only %s", i, m, names[i], groceries)
		}
	}

	body := map[string]any{
		"months": names,
		"caps":   []map[string]any{{"categoryId": transport, "capMinor": 8_000}},
	}
	rec = env.authed(t, http.MethodPost, "/api/v1/budgets/missing-caps", body, session, csrf)
	var reply struct{ Added []monthCategoriesBody }
	if err := json.Unmarshal(rec.Body.Bytes(), &reply); err != nil || rec.Code != http.StatusOK || len(reply.Added) != 2 {
		t.Fatalf("missing-caps = %d %s, want both months", rec.Code, rec.Body.String())
	}
	for i, m := range reply.Added {
		if m.Month != names[i] || !slices.Equal(m.CategoryIDs, []string{transport}) {
			t.Fatalf("added %d = %+v, want %s gaining %s", i, m, names[i], transport)
		}
	}

	for _, month := range []time.Time{thisMonth, nextMonth} {
		got := decodeBudgetBody(t, env.authedGet(t, monthPath(month), session))
		caps := map[string]int64{}
		for _, line := range got.Budget.Lines {
			caps[line.CategoryID] = line.CapMinor
		}
		if len(caps) != 2 || caps[groceries] != 80_000 || caps[transport] != 8_000 {
			t.Fatalf("%v: caps = %v, want the old one and the new one", month, caps)
		}
	}

	rec = env.authed(t, http.MethodPost, "/api/v1/budgets/missing-caps", body, session, csrf)
	if got := strings.TrimSpace(rec.Body.String()); rec.Code != http.StatusOK || got != `{"added":[]}` {
		t.Fatalf("a second time = %d %s, want {\"added\":[]}", rec.Code, got)
	}
}

func TestUpcomingIsAnEmptyListForANewHousehold(t *testing.T) {
	env := newTestEnv(t)
	session, _ := env.signIn(t, env.ownerEmail, env.ownerPassword)
	rec := env.authedGet(t, "/api/v1/budgets/upcoming", session)
	if got := strings.TrimSpace(rec.Body.String()); got != `{"months":[]}` {
		t.Fatalf("body = %s, want {\"months\":[]}", got)
	}
}

func TestMissingCapsRefusals(t *testing.T) {
	env := newTestEnv(t)
	session, csrf := env.signIn(t, env.ownerEmail, env.ownerPassword)
	category := env.expenseCategoryIDs(t, session)[0]
	now := time.Now().UTC()
	// Two months back: today's month in the household's own calendar can be a
	// day either side of UTC's.
	past := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -2, 0).Format("2006-01")
	caps := []map[string]any{{"categoryId": category, "capMinor": 8_000}}

	cases := []struct {
		name   string
		body   map[string]any
		status int
		code   string
	}{
		{"a past month", map[string]any{"months": []string{past}, "caps": caps}, http.StatusUnprocessableEntity, "BUDGET_MONTH_OUT_OF_RANGE"},
		{"an unreadable month", map[string]any{"months": []string{"2026-7"}, "caps": caps}, http.StatusBadRequest, "INVALID_MONTH"},
		{"nothing named", map[string]any{"months": []string{}, "caps": []any{}}, http.StatusUnprocessableEntity, "INVALID_BUDGET_CHANGE"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			rec := env.authed(t, http.MethodPost, "/api/v1/budgets/missing-caps", c.body, session, csrf)
			assertErrorResponse(t, rec, c.status, c.code)
		})
	}
}
