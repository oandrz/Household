package usecase_test

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/andreasoentoro/hearth/api/internal/domain"
	"github.com/andreasoentoro/hearth/api/internal/usecase"
)

// day parses "2026-08-09" into a UTC midnight time.Time -- the same helper
// domain/bill_test.go and postgres/bill_repo_test.go each define for their
// own package.
func day(s string) time.Time {
	t, err := time.Parse("2006-01-02", s)
	if err != nil {
		panic(err)
	}
	return t
}

// --- BillService fixtures -------------------------------------------------
//
// newBillServiceWith and newBillServiceWithFX are thin wrappers for a test
// that only needs a *usecase.BillService back with no other fixture setup.

// billServiceFixture is what newBillService's opts mutate before the
// service is built.
type billServiceFixture struct {
	primary    string
	accounts   *fakeAccountLookup
	categories *fakeCategoryLookup
	fx         usecase.FXRateProvider
	usage      usecase.HouseholdUsage
}

type billServiceOption func(*billServiceFixture)

// withAccount registers id in the AccountLookup double with currency, live --
// for a test whose bill pays from an account other than the default "acct-1"
// SGD, most often paired with billOn.
func withAccount(id, currency string) billServiceOption {
	return func(f *billServiceFixture) {
		f.accounts.accounts[id] = fakeAccountRecord{householdID: "h1", currency: currency}
	}
}

// withArchivedAccount is withAccount's archived form, for a test proving a
// bill cannot be created against, or paid from, an account that has since
// been archived.
func withArchivedAccount(id, currency string) billServiceOption {
	return func(f *billServiceFixture) {
		f.accounts.accounts[id] = fakeAccountRecord{householdID: "h1", currency: currency, archived: true}
	}
}

// withArchivedCategory archives categories in the CategoryLookup double, for a
// test about a bill whose category was archived after the bill was made.
func withArchivedCategory(ids ...string) billServiceOption {
	return func(f *billServiceFixture) { f.categories.archive(ids...) }
}

// withMembership registers membershipID as belonging to householdID in the
// AccountLookup double's memberships map, for a test proving
// PaidByMembershipID is validated against the CALLER's household, not just
// "some membership exists somewhere".
func withMembership(membershipID, householdID string) billServiceOption {
	return func(f *billServiceFixture) {
		f.accounts.memberships[membershipID] = householdID
	}
}

// withUsage swaps the usage double, for a test that puts the household at a
// cap.
func withUsage(usage usecase.HouseholdUsage) billServiceOption {
	return func(f *billServiceFixture) { f.usage = usage }
}

// withPrimaryCurrency sets household h1's primary currency, for a test about
// converting into a currency other than the default SGD.
func withPrimaryCurrency(currency string) billServiceOption {
	return func(f *billServiceFixture) { f.primary = currency }
}

// withFX swaps the FX double -- newBillServiceWithFX's own reason to exist,
// factored out as one more option rather than a second constructor with its
// own household/account wiring to keep in sync with newBillService's.
func withFX(fx usecase.FXRateProvider) billServiceOption {
	return func(f *billServiceFixture) { f.fx = fx }
}

// newBillService wires a BillService against repo -- already constructed, so
// a test can seed it directly and read state back afterward. Household "h1"
// (SGD primary currency) and "acct-1" (SGD, live) are pre-registered as the
// account every plain bill() fixture pays from; opts layer on anything else.
func newBillService(t *testing.T, repo *fakeBillRepo, opts ...billServiceOption) *usecase.BillService {
	t.Helper()
	f := &billServiceFixture{
		primary: "SGD",
		accounts: &fakeAccountLookup{
			accounts: map[string]fakeAccountRecord{
				"acct-1": {householdID: "h1", currency: "SGD"},
			},
			memberships: map[string]string{},
		},
		// "cat-utilities" is what bill() fixtures use, so it must be a known
		// expense category (BillService.validateCategory allows only that
		// kind). "cat-salary" is the income category the refusal tests need;
		// seeding it here instead of via an option covers both the
		// wrong-kind and wrong-household cases with no extra wiring.
		categories: &fakeCategoryLookup{kinds: map[string]domain.CategoryKind{
			"cat-utilities": domain.CategoryExpense,
			"cat-dining":    domain.CategoryExpense,
			"cat-salary":    domain.CategoryIncome,
		}},
		fx:    newFXDouble(),
		usage: newUsageDouble(),
	}
	for _, opt := range opts {
		opt(f)
	}
	households := newHouseholdDouble()
	households.put(domain.Household{ID: "h1", PrimaryCurrency: f.primary})

	return usecase.NewBillService(usecase.BillDeps{
		Bills:      repo,
		Households: households,
		FX:         f.fx,
		Accounts:   f.accounts,
		Categories: f.categories,
		Usage:      f.usage,
	})
}

// newBillServiceWith is newBillService for a test that only ever calls List:
// it builds its own repo, seeds it with records (each getting a "bill-N" id
// via fakeBillRepo.add), and returns just the service.
func newBillServiceWith(t *testing.T, records ...usecase.BillRecord) *usecase.BillService {
	t.Helper()
	repo := &fakeBillRepo{}
	for _, r := range records {
		repo.add(r)
	}
	return newBillService(t, repo)
}

// newBillServiceWithFX is newBillServiceWith with the FX double swapped, for
// TestSummaryExcludesABillWithNoRateAndCountsIt: the default FX double
// knows SGD<->IDR, so that test needs newFXDouble().withNoRates() instead.
func newBillServiceWithFX(t *testing.T, fx usecase.FXRateProvider, records ...usecase.BillRecord) *usecase.BillService {
	t.Helper()
	repo := &fakeBillRepo{}
	for _, r := range records {
		repo.add(r)
	}
	return newBillService(t, repo, withFX(fx))
}

// bill is the default fixture: a monthly SGD bill, paid from "acct-1" --
// newBillService's always-registered account -- categorised "cat-utilities".
// A test names only the thing it is actually about.
func bill(name, dueOn string, amountMinor int64) usecase.BillRecord {
	due := day(dueOn)
	return usecase.BillRecord{
		Bill: domain.Bill{
			HouseholdID:      "h1",
			Name:             name,
			Amount:           domain.Money{Amount: amountMinor, Currency: "SGD"},
			Cadence:          domain.CadenceMonthly,
			NextDue:          &due,
			DueAnchorDay:     due.Day(),
			CategoryID:       "cat-utilities",
			PayFromAccountID: "acct-1",
		},
		CategoryName: "Utilities",
		AccountName:  "Everyday",
	}
}

// billOn is bill's general form for a currency other than the default SGD:
// its account id is derived from the currency ("acct-idr" for IDR), so a
// fixture built here and a withAccount(id, currency) call in the same test
// always agree without either hard-coding the other's id.
func billOn(name, currency, dueOn string, amountMinor int64) usecase.BillRecord {
	rec := bill(name, dueOn, amountMinor)
	rec.Bill.Amount.Currency = currency
	rec.Bill.PayFromAccountID = "acct-" + strings.ToLower(currency)
	return rec
}

// autopayBill is bill with Autopay ticked.
func autopayBill(name, dueOn string, amountMinor int64) usecase.BillRecord {
	rec := bill(name, dueOn, amountMinor)
	rec.Bill.Autopay = true
	return rec
}

// subscription is a recurring bill ticked IsSubscription at cadence, due a
// fixed date the rollup tests never look at -- only the cadence and amount
// matter to them.
func subscription(name string, cadence domain.Cadence, amountMinor int64) usecase.BillRecord {
	rec := bill(name, "2026-08-20", amountMinor)
	rec.Bill.Cadence = cadence
	rec.Bill.IsSubscription = true
	return rec
}

// oneOffSubscription is ticked IsSubscription but cadence one_off -- the
// rollup's own exclusion for a one-off (domain.AnnualEquivalentMinor's
// ok=false) is what a naive "just check IsSubscription" implementation would
// miss.
func oneOffSubscription(name string, amountMinor int64) usecase.BillRecord {
	rec := bill(name, "2026-08-20", amountMinor)
	rec.Bill.Cadence = domain.CadenceOneOff
	rec.Bill.IsSubscription = true
	return rec
}

// oneOff is a plain one-off bill, NOT ticked as a subscription -- distinct
// from oneOffSubscription, which is. MarkPaid tests need this one; the
// rollup tests need the ticked form.
func oneOff(name, dueOn string, amountMinor int64) usecase.BillRecord {
	rec := bill(name, dueOn, amountMinor)
	rec.Bill.Cadence = domain.CadenceOneOff
	return rec
}

// archivedBill stamps rec's bill archived at an arbitrary past date -- no
// test reads the exact timestamp, only that ArchivedAt is non-nil. Named
// archivedBill, not "archived", because networth_test.go already declares a
// package-level archived (an *AccountView mutator) in this same
// usecase_test package.
func archivedBill(rec usecase.BillRecord) usecase.BillRecord {
	at := day("2026-01-01")
	rec.Bill.ArchivedAt = &at
	return rec
}

// --- List ------------------------------------------------------------------

// Every unpaid bill is on the page under one heading or the other. A 30-day
// filter alone would leave a yearly insurance bill invisible for eleven
// months while the header kept counting it.
func TestListSplitsDueSoonFromLaterAndKeepsBoth(t *testing.T) {
	today := day("2026-08-09")
	svc := newBillServiceWith(t,
		bill("Income tax", "2026-08-24", 23000),
		bill("Car insurance", "2026-11-01", 96500),
	)
	view, err := svc.List(context.Background(), "h1", false, today)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(view.Bills) != 2 {
		t.Fatalf("got %d bills, want both on the page", len(view.Bills))
	}
	byName := map[string]usecase.BillView{}
	for _, b := range view.Bills {
		byName[b.Bill.Name] = b
	}
	if !byName["Income tax"].DueSoon {
		t.Error("a bill 15 days out belongs under Due soon")
	}
	if byName["Car insurance"].DueSoon {
		t.Error("a bill 84 days out belongs under Later")
	}
	// The negative case for Settled (TestMarkPaidSettlesAOneOffAsNeitherDueSoonNorLater
	// is the positive one): an ordinary bill with a real next_due is never
	// Settled, so a hardcoded `Settled: true` cannot pass this suite unnoticed.
	if byName["Car insurance"].Settled {
		t.Error("a bill with a real next_due is never Settled")
	}
}

func TestListMarksAnOverdueBillOverdueAndSortsItFirst(t *testing.T) {
	today := day("2026-08-09")
	svc := newBillServiceWith(t,
		bill("Netflix", "2026-08-20", 1998),
		bill("Income tax", "2026-07-24", 23000), // overdue
	)
	view, err := svc.List(context.Background(), "h1", false, today)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if view.Bills[0].Bill.Name != "Income tax" {
		t.Fatalf("first row = %q, want the overdue bill", view.Bills[0].Bill.Name)
	}
	if !view.Bills[0].Overdue {
		t.Error("a due date in the past is overdue")
	}
	// Overdue is also Due soon: it belongs above the Later heading, not below.
	if !view.Bills[0].DueSoon {
		t.Error("an overdue bill belongs under Due soon")
	}
	if view.Bills[1].Overdue {
		t.Error("a future due date is not overdue")
	}
}

// TestListDueSoonBoundaryIsThirtyDaysInclusive pins the boundary the two
// tests above never approach (15 and 84 days out, nowhere near 30): the 30th
// day itself is Due soon, the 31st is Later.
func TestListDueSoonBoundaryIsThirtyDaysInclusive(t *testing.T) {
	today := day("2026-08-09")
	svc := newBillServiceWith(t,
		bill("Exactly thirty days out", "2026-09-08", 5000), // today+30
		bill("Thirty-one days out", "2026-09-09", 5000),     // today+31
	)
	view, err := svc.List(context.Background(), "h1", false, today)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	byName := map[string]usecase.BillView{}
	for _, b := range view.Bills {
		byName[b.Bill.Name] = b
	}
	if !byName["Exactly thirty days out"].DueSoon {
		t.Error("exactly 30 days out is Due soon -- the boundary is inclusive")
	}
	if byName["Thirty-one days out"].DueSoon {
		t.Error("31 days out belongs under Later")
	}
}

// TestListReadsDueSoonInUTCRegardlessOfTodaysLocation is the usecase-layer
// counterpart of domain's TestNextDueAndIsOverdueNormaliseNonUTCInputToUTC.
// Overdue converts to UTC via domain.IsOverdue; DueSoon is computed here and
// must do the same -- don't route it back through signup.go's startOfDay,
// which deliberately does not convert.
func TestListReadsDueSoonInUTCRegardlessOfTodaysLocation(t *testing.T) {
	// 2026-08-08T20:00-07:00 is 2026-08-09T03:00Z: the UTC calendar day is
	// 9 August, so a bill due 8 September is exactly 30 days out -- Due soon
	// by the inclusive boundary above. Read in -07:00 instead, "today" is
	// 8 August and the same bill is 31 days out, which lands it under Later.
	sevenHoursWest := time.FixedZone("-07:00", -7*60*60)
	today := time.Date(2026, time.August, 8, 20, 0, 0, 0, sevenHoursWest)

	svc := newBillServiceWith(t, bill("Exactly thirty days out in UTC", "2026-09-08", 5000))
	view, err := svc.List(context.Background(), "h1", false, today)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if !view.Bills[0].DueSoon {
		t.Fatal("DueSoon read today in its own Location instead of UTC and pushed a bill 30 days out into Later")
	}
}

// TestListReadsTheDueThisMonthProbeInUTCRegardlessOfTodaysLocation is the
// sibling of the test above for List's other date comparison: the
// due-this-month probe that decides which bill an ExcludedNoRate count is
// attributed to. Year/Month read a time's own Location, so an unconverted
// `today` would answer "which month is it" in the caller's zone while
// Bills.MonthTotals scopes its month in UTC.
func TestListReadsTheDueThisMonthProbeInUTCRegardlessOfTodaysLocation(t *testing.T) {
	// 2026-07-31T20:00-07:00 is 2026-08-01T03:00Z: August in UTC, July in
	// -07:00. The bill is due 9 August on an IDR account with no rate, so it
	// is excluded from DueThisMonth either way -- but only a UTC reading of
	// `today` says the month it was excluded FROM is this one, and counts it.
	sevenHoursWest := time.FixedZone("-07:00", -7*60*60)
	today := time.Date(2026, time.July, 31, 20, 0, 0, 0, sevenHoursWest)

	svc := newBillServiceWithFX(t, newFXDouble().withNoRates(), billOn("Arisan", "IDR", "2026-08-09", 50_000_000))
	view, err := svc.List(context.Background(), "h1", false, today)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if view.Summary.ExcludedNoRate != 1 {
		t.Fatalf("ExcludedNoRate = %d, want 1 -- the month probe read today in its own Location instead of UTC",
			view.Summary.ExcludedNoRate)
	}
}

// Integer-first: multiply every bill up to a year, add, then divide once.
func TestSubscriptionsRollupMultipliesThenDividesOnce(t *testing.T) {
	svc := newBillServiceWith(t,
		subscription("Netflix", domain.CadenceMonthly, 1998),
		subscription("YouTube Premium", domain.CadenceMonthly, 1798),
		subscription("Spotify family", domain.CadenceMonthly, 1698),
		subscription("Disney+", domain.CadenceMonthly, 1198),
		subscription("iCloud 200GB", domain.CadenceMonthly, 398),
		// Not ticked as a subscription: it must not reach either figure.
		bill("SP utilities", "2026-08-08", 14230),
		// A one-off is excluded even when ticked -- it is not a recurring cost.
		oneOffSubscription("Domain renewal", 3500),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	// 70.90/mo is the design's own figure; 70.90 * 12 = 850.80 is its own
	// annual line, and the two agree because one is derived from the other.
	if got := view.Summary.SubscriptionsAnnual.Amount; got != 85080 {
		t.Fatalf("annual = %d, want 85080", got)
	}
	if got := view.Summary.SubscriptionsMonthly.Amount; got != 7090 {
		t.Fatalf("monthly = %d, want 7090", got)
	}
}

func TestSubscriptionsRollupNormalisesANonMonthlyCadence(t *testing.T) {
	svc := newBillServiceWith(t,
		subscription("Insurance", domain.CadenceQuarterly, 30000),
		subscription("Domain", domain.CadenceYearly, 1200),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	// 30000*4 + 1200*1 = 121200 a year; 121200/12 = 10100 a month.
	if got := view.Summary.SubscriptionsAnnual.Amount; got != 121200 {
		t.Fatalf("annual = %d, want 121200", got)
	}
	if got := view.Summary.SubscriptionsMonthly.Amount; got != 10100 {
		t.Fatalf("monthly = %d, want 10100", got)
	}
}

// TestSubscriptionsRollupDividesTheCombinedAnnualTotalNotEachBill is the
// mutation-catching test the other two rollup tests cannot be: their own
// numbers divide evenly whether the total is divided once at the end
// (correct) or each bill's annual figure is divided first (wrong). Two
// yearly bills of 1206 do not: 2412/12 = 201, but 1206/12 (floored) twice is
// only 200 -- a minor unit only the combined-total division avoids losing.
func TestSubscriptionsRollupDividesTheCombinedAnnualTotalNotEachBill(t *testing.T) {
	svc := newBillServiceWith(t,
		subscription("Cloud backup A", domain.CadenceYearly, 1206),
		subscription("Cloud backup B", domain.CadenceYearly, 1206),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if got := view.Summary.SubscriptionsAnnual.Amount; got != 2412 {
		t.Fatalf("annual = %d, want 2412", got)
	}
	if got := view.Summary.SubscriptionsMonthly.Amount; got != 201 {
		t.Fatalf("monthly = %d, want 201 -- dividing per bill before adding loses a minor unit the combined total does not", got)
	}
}

// inCategory moves rec into another category; "" is a bill with none.
func inCategory(rec usecase.BillRecord, id, name string) usecase.BillRecord {
	rec.Bill.CategoryID = id
	rec.CategoryName = name
	return rec
}

func withCadence(rec usecase.BillRecord, cadence domain.Cadence) usecase.BillRecord {
	rec.Bill.Cadence = cadence
	return rec
}

// A household tracking whether it has cut its bills needs every bill that
// repeats, not only the ones ticked as subscriptions. A one-off does not
// repeat and an archived bill is no longer paid, so neither counts.
func TestRecurringTotalCountsEveryRepeatingBillButNotOneOffsOrArchived(t *testing.T) {
	svc := newBillServiceWith(t,
		bill("SP utilities", "2026-08-20", 14230),
		subscription("Netflix", domain.CadenceMonthly, 1998),
		withCadence(bill("Car insurance", "2026-11-01", 120000), domain.CadenceYearly),
		oneOff("Plumber", "2026-08-15", 50000),
		archivedBill(bill("Old gym", "2026-08-20", 9999)),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	// 14230*12 + 1998*12 + 120000 = 314736 a year; /12 = 26228 a month.
	if got := view.Summary.RecurringAnnual.Amount; got != 314736 {
		t.Fatalf("recurring annual = %d, want 314736", got)
	}
	if got := view.Summary.RecurringMonthly.Amount; got != 26228 {
		t.Fatalf("recurring monthly = %d, want 26228", got)
	}
}

// "Show archived" lists archived bills, so List sees them; they must still
// never count, or turning the toggle on would undo the drop archiving made.
func TestRecurringTotalLeavesOutAnArchivedBillEvenWhenArchivedAreShown(t *testing.T) {
	svc := newBillServiceWith(t,
		bill("SP utilities", "2026-08-20", 14230),
		archivedBill(bill("Old gym", "2026-08-20", 9999)),
	)
	view, err := svc.List(context.Background(), "h1", true, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(view.Bills) != 2 {
		t.Fatalf("bills = %d, want the archived row listed too", len(view.Bills))
	}
	if got := view.Summary.RecurringAnnual.Amount; got != 14230*12 {
		t.Fatalf("recurring annual = %d, want %d -- an archived bill never counts", got, 14230*12)
	}
	if len(view.Summary.RecurringByCategory) != 1 {
		t.Fatalf("rows = %+v, want only the live bill's category", view.Summary.RecurringByCategory)
	}
}

func TestRecurringBreakdownGroupsByCategoryLargestFirst(t *testing.T) {
	svc := newBillServiceWith(t,
		inCategory(bill("SP utilities", "2026-08-20", 14230), "cat-utilities", "Utilities"),
		inCategory(bill("Water", "2026-08-21", 3000), "cat-utilities", "Utilities"),
		inCategory(bill("Rent", "2026-08-01", 250000), "cat-housing", "Housing"),
		inCategory(bill("Gift fund", "2026-08-03", 5000), "", ""),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	rows := view.Summary.RecurringByCategory
	want := []struct {
		id      string
		monthly int64
	}{{"cat-housing", 250000}, {"cat-utilities", 17230}, {"", 5000}}
	if len(rows) != len(want) {
		t.Fatalf("rows = %+v, want %d rows", rows, len(want))
	}
	for i, w := range want {
		if rows[i].CategoryID != w.id || rows[i].Monthly.Amount != w.monthly {
			t.Fatalf("row %d = %s %d, want %s %d", i, rows[i].CategoryID, rows[i].Monthly.Amount, w.id, w.monthly)
		}
	}
	if got := rows[1].Annual.Amount; got != 17230*12 {
		t.Fatalf("utilities annual = %d, want %d", got, 17230*12)
	}
}

// Rows each worth 100.5 a month would print 100 + 100 + 100 under a
// headline of 301. The breakdown must add up to the figure above it.
func TestRecurringBreakdownAddsUpToTheMonthlyHeadline(t *testing.T) {
	svc := newBillServiceWith(t,
		withCadence(inCategory(bill("Backup", "2026-11-01", 1206), "cat-a", "A"), domain.CadenceYearly),
		withCadence(inCategory(bill("Domain", "2026-11-01", 1206), "cat-b", "B"), domain.CadenceYearly),
		withCadence(inCategory(bill("Licence", "2026-11-01", 1206), "cat-c", "C"), domain.CadenceYearly),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if got := view.Summary.RecurringMonthly.Amount; got != 301 {
		t.Fatalf("monthly = %d, want 301", got)
	}
	var sum int64
	for _, row := range view.Summary.RecurringByCategory {
		sum += row.Monthly.Amount
	}
	if sum != 301 {
		t.Fatalf("rows add up to %d, want 301 -- %+v", sum, view.Summary.RecurringByCategory)
	}

	// Value: protects=a remainder tie gives the leftover unit to the same row (first by name) on every request;
	// fails_when=the sort before the shares or its name tie-break is dropped, so map order picks the row;
	// why_new=the sum check above passes whichever row takes the unit; seam=none;
	// no_claim=none beyond protects (in-memory repo and FX double; unit only)
	// Ten requests, because a map-order regression picks the right row by
	// luck one time in three.
	for range 10 {
		again, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
		if err != nil {
			t.Fatalf("List: %v", err)
		}
		rows := again.Summary.RecurringByCategory
		if len(rows) != 3 || rows[0].CategoryID != "cat-a" || rows[0].Monthly.Amount != 101 ||
			rows[1].CategoryID != "cat-b" || rows[2].CategoryID != "cat-c" {
			t.Fatalf("rows = %+v, want A at 101 then B and C at 100 on every request", rows)
		}
	}
}

func TestRecurringBreakdownLeavesOutACategoryWithOnlyOneOffs(t *testing.T) {
	svc := newBillServiceWith(t,
		inCategory(bill("SP utilities", "2026-08-20", 14230), "cat-utilities", "Utilities"),
		inCategory(oneOff("Plumber", "2026-08-15", 50000), "cat-repairs", "Repairs"),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	rows := view.Summary.RecurringByCategory
	if len(rows) != 1 || rows[0].CategoryID != "cat-utilities" {
		t.Fatalf("rows = %+v, want only Utilities", rows)
	}
}

// A repeating bill in a currency with no rate cannot be added to the total.
// It is counted in ExcludedNoRate even when it is neither due this month nor
// a subscription, and its category row says it is short.
func TestRecurringTotalExcludesANoRateBillAndMarksItsRow(t *testing.T) {
	svc := newBillServiceWithFX(t, newFXDouble().withNoRates(),
		inCategory(bill("SP utilities", "2026-08-20", 14230), "cat-utilities", "Utilities"),
		inCategory(billOn("Arisan", "IDR", "2026-11-20", 500_000), "cat-family", "Family"),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if got := view.Summary.RecurringMonthly.Amount; got != 14230 {
		t.Fatalf("monthly = %d, want 14230 -- the no-rate bill must not be summed", got)
	}
	if got := view.Summary.ExcludedNoRate; got != 1 {
		t.Fatalf("ExcludedNoRate = %d, want 1", got)
	}
	var family *usecase.RecurringCategory
	for i := range view.Summary.RecurringByCategory {
		if view.Summary.RecurringByCategory[i].CategoryID == "cat-family" {
			family = &view.Summary.RecurringByCategory[i]
		}
	}
	if family == nil || family.ExcludedNoRate != 1 || family.Monthly.Amount != 0 {
		t.Fatalf("family row = %+v, want a zero row marked with 1 excluded bill", family)
	}
}

// Value: protects=a category holding a counted bill and a no-rate bill keeps one row with the counted figure and the short count;
// fails_when=add files a no-rate bill under its own row or resets the row's sum; why_new=the test above has
// only the no-rate bill in its category; seam=none; no_claim=none beyond protects (FX double with no rates; unit only)
// A category that is only partly convertible still shows what it can
// count, marked short, rather than a second row or a lost figure.
func TestRecurringRowKeepsItsFigureWhenOnlySomeOfItsBillsHaveNoRate(t *testing.T) {
	svc := newBillServiceWithFX(t, newFXDouble().withNoRates(),
		inCategory(bill("Allowance", "2026-08-20", 14230), "cat-family", "Family"),
		inCategory(billOn("Arisan", "IDR", "2026-11-20", 500_000), "cat-family", "Family"),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	rows := view.Summary.RecurringByCategory
	if len(rows) != 1 {
		t.Fatalf("rows = %+v, want one Family row", rows)
	}
	if rows[0].Monthly.Amount != 14230 || rows[0].Annual.Amount != 14230*12 || rows[0].ExcludedNoRate != 1 {
		t.Fatalf("family row = %+v, want 14230/mo with 1 excluded bill", rows[0])
	}
}

// Value: protects=a repeating bill in another currency reaches the recurring and subscriptions totals converted into primary;
// fails_when=annualInPrimary returns the bill's own unconverted amount;
// why_new=every other rollup test uses SGD bills or no rates; seam=none;
// no_claim=real rate-provider accuracy (fixed FX double at 1/12410; unit only)
// 1,241,000 IDR a month is 14,892,000 a year, exactly 1,200 SGD minor units
// at 1/12410, so no rounding rule decides the expected figures.
func TestRecurringTotalConvertsAForeignCurrencyBillIntoPrimary(t *testing.T) {
	gym := inCategory(billOn("Gym Jakarta", "IDR", "2026-11-20", 1_241_000), "cat-family", "Family")
	gym.Bill.IsSubscription = true
	svc := newBillServiceWith(t,
		inCategory(bill("SP utilities", "2026-08-20", 14230), "cat-utilities", "Utilities"),
		gym,
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	s := view.Summary
	if s.RecurringAnnual.Amount != 14230*12+1200 || s.RecurringMonthly.Amount != 14330 {
		t.Fatalf("recurring = %d/yr %d/mo, want %d/yr 14330/mo", s.RecurringAnnual.Amount, s.RecurringMonthly.Amount, 14230*12+1200)
	}
	if s.SubscriptionsAnnual.Amount != 1200 || s.SubscriptionsMonthly.Amount != 100 {
		t.Fatalf("subscriptions = %d/yr %d/mo, want 1200/yr 100/mo", s.SubscriptionsAnnual.Amount, s.SubscriptionsMonthly.Amount)
	}
	if len(s.RecurringByCategory) != 2 {
		t.Fatalf("rows = %+v, want 2", s.RecurringByCategory)
	}
	family := s.RecurringByCategory[1]
	if family.CategoryID != "cat-family" || family.Annual.Amount != 1200 || family.Monthly.Amount != 100 ||
		family.Annual.Currency != "SGD" || family.ExcludedNoRate != 0 {
		t.Fatalf("family row = %+v, want 1200 SGD/yr, 100/mo, nothing excluded", family)
	}
	if s.ExcludedNoRate != 0 {
		t.Fatalf("ExcludedNoRate = %d, want 0 -- the IDR bill has a rate", s.ExcludedNoRate)
	}
}

// One bill at the amount ceiling, monthly, in SGD, is S$12tn a year; in an
// IDR household that is past what an int64 holds. The page must still load,
// with that bill left out of the total and its row saying so, rather than
// every read of the Bills page failing.
func TestRecurringTotalFlagsABillTooLargeToConvertInsteadOfFailing(t *testing.T) {
	repo := &fakeBillRepo{}
	repo.add(inCategory(bill("Typo rent", "2026-08-20", domain.MaxAmountMinor), "cat-utilities", "Utilities"))
	repo.add(inCategory(billOn("Arisan", "IDR", "2026-11-20", 500_000), "cat-family", "Family"))
	svc := newBillService(t, repo, withPrimaryCurrency("IDR"))

	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v -- one oversized bill must not fail the whole page", err)
	}
	s := view.Summary
	if s.RecurringMonthly.Amount != 500_000 || s.RecurringMonthly.Currency != "IDR" {
		t.Fatalf("recurring monthly = %v, want IDR 500000 -- only the bill that fits", s.RecurringMonthly)
	}
	var utilities *usecase.RecurringCategory
	for i := range s.RecurringByCategory {
		if s.RecurringByCategory[i].CategoryID == "cat-utilities" {
			utilities = &s.RecurringByCategory[i]
		}
	}
	if utilities == nil || utilities.ExcludedTooLarge != 1 || utilities.Annual.Amount != 0 {
		t.Fatalf("utilities row = %+v, want a zero row marked with 1 bill too large", utilities)
	}
	if s.ExcludedNoRate != 0 {
		t.Fatalf("ExcludedNoRate = %d, want 0 -- the bill has a rate, it is just too large", s.ExcludedNoRate)
	}
}

// Every bill below fits on its own, but the browser holds numbers exactly
// only up to 2^53, so the total stops before that: the bill that would
// cross it is left out and flagged, never a figure the page would round.
func TestRecurringTotalStopsBeforeTheLargestExactFigure(t *testing.T) {
	var records []usecase.BillRecord
	for i := 0; i < 8; i++ {
		rec := bill(fmt.Sprintf("Ceiling bill %d", i), "2026-08-20", domain.MaxAmountMinor)
		rec.Bill.IsSubscription = true
		records = append(records, rec)
	}
	svc := newBillServiceWith(t, records...)

	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	s := view.Summary
	// 1e14 a month is 1.2e15 a year; seven of them are 8.4e15, and an eighth
	// would pass 2^53 (about 9.007e15).
	want := 7 * 12 * domain.MaxAmountMinor
	if s.RecurringAnnual.Amount != want || s.SubscriptionsAnnual.Amount != want {
		t.Fatalf("recurring %d, subscriptions %d; want both %d", s.RecurringAnnual.Amount, s.SubscriptionsAnnual.Amount, want)
	}
	if s.RecurringAnnual.Amount > domain.MaxExactTotalMinor {
		t.Fatalf("recurring annual %d is past the largest exact figure", s.RecurringAnnual.Amount)
	}
	if len(s.RecurringByCategory) != 1 || s.RecurringByCategory[0].ExcludedTooLarge != 1 {
		t.Fatalf("rows = %+v, want one row with 1 bill too large", s.RecurringByCategory)
	}
}

func TestSummaryExcludesABillWithNoRateAndCountsIt(t *testing.T) {
	// Household primary SGD; one bill on an IDR account the FX double has no
	// rate for.
	svc := newBillServiceWithFX(t, newFXDouble().withNoRates(),
		bill("SP utilities", "2026-08-08", 14230),         // SGD
		billOn("Arisan", "IDR", "2026-08-15", 50_000_000), // no rate
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if got := view.Summary.DueThisMonth.Amount; got != 14230 {
		t.Fatalf("due = %d, want 14230 -- the no-rate bill must not be summed", got)
	}
	// Excluded, never silently dropped: the screen says how many.
	if view.Summary.ExcludedNoRate != 1 {
		t.Fatalf("ExcludedNoRate = %d, want 1", view.Summary.ExcludedNoRate)
	}
}

// TestSummaryCountsEveryNoRateSubscriptionSeparately: three bills sharing
// one no-rate currency are three exclusions, not one deduped by currency. A
// prior version kept a "seen this currency" set and reported 1 -- invisible
// otherwise, since the annual figure is correctly 0 either way.
func TestSummaryCountsEveryNoRateSubscriptionSeparately(t *testing.T) {
	// Due in November, well outside the August query month, so the ONLY
	// path that can exclude these bills is the subscriptions one -- a due
	// date this month would set the exclusion flag via the due-this-month
	// path too, masking a subscriptions-only regression.
	makeSub := func(name string) usecase.BillRecord {
		rec := billOn(name, "IDR", "2026-11-20", 50_000)
		rec.Bill.IsSubscription = true
		return rec
	}
	svc := newBillServiceWithFX(t, newFXDouble().withNoRates(),
		makeSub("Netflix ID"),
		makeSub("Spotify ID"),
		makeSub("iCloud ID"),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if got := view.Summary.SubscriptionsAnnual.Amount; got != 0 {
		t.Fatalf("annual = %d, want 0 -- none of the three could convert", got)
	}
	if got := view.Summary.ExcludedNoRate; got != 3 {
		t.Fatalf("ExcludedNoRate = %d, want 3 -- one per bill, never deduped by currency", got)
	}
}

// TestSummaryCountsABillOnceEvenWhenBothDueThisMonthAndASubscription pins
// the other half of "one entity, one exclusion": a single bill that is BOTH
// due this month AND a ticked subscription touches two totals, but is still
// one no-rate bill.
func TestSummaryCountsABillOnceEvenWhenBothDueThisMonthAndASubscription(t *testing.T) {
	rec := billOn("Arisan", "IDR", "2026-08-15", 500_000) // due this month
	rec.Bill.IsSubscription = true
	svc := newBillServiceWithFX(t, newFXDouble().withNoRates(), rec)

	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if got := view.Summary.ExcludedNoRate; got != 1 {
		t.Fatalf("ExcludedNoRate = %d, want 1 -- one bill touching two totals is still one exclusion", got)
	}
}

// TestSummaryCountsANoRatePaymentSeparatelyFromItsCurrentBill covers the
// other identity ExcludedNoRate must recover: a payment already made this
// month, from a bill whose NextDue has since advanced past this month (so
// the per-bill pass never sees it as "due this month"). The payment is
// still a distinct no-rate fact and must still be counted -- seeded
// directly into the fake's payments rather than produced through MarkPaid.
func TestSummaryCountsANoRatePaymentSeparatelyFromItsCurrentBill(t *testing.T) {
	repo := &fakeBillRepo{}
	added := repo.add(billOn("Arisan", "IDR", "2026-09-15", 500_000)) // now due next month
	repo.payments = append(repo.payments, usecase.BillPaymentRecord{
		Payment: domain.BillPayment{
			ID: "pay-1", BillID: added.Bill.ID, HouseholdID: "h1",
			DueOn: day("2026-08-15"), PaidOn: day("2026-08-15"),
			Amount: domain.Money{Amount: 500_000, Currency: "IDR"},
		},
		BillName: "Arisan",
	})
	svc := newBillService(t, repo, withFX(newFXDouble().withNoRates()))

	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if got := view.Summary.ExcludedNoRate; got != 1 {
		t.Fatalf("ExcludedNoRate = %d, want 1 -- the payment, not the (no longer due) bill", got)
	}
}

func TestNextDueIsOmittedWhenThereIsNone(t *testing.T) {
	svc := newBillServiceWith(t)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	// nil, not a zero Money: the card renders nothing rather than "S$0.00".
	if view.Summary.NextDueOn != nil {
		t.Fatalf("NextDueOn = %v, want nil for a household with no bills", view.Summary.NextDueOn)
	}
	// [], not null: this is the screen's literal first-run state, and a JSON
	// encoder turns a nil slice into `null`, which the frontend would have to
	// special-case separately from an empty array meaning the same thing.
	if view.Bills == nil {
		t.Fatal("Bills = nil, want an empty (non-nil) slice")
	}
}

func TestAutopayCountsOnlyUnarchivedBills(t *testing.T) {
	svc := newBillServiceWith(t,
		autopayBill("Income tax", "2026-08-24", 23000),
		archivedBill(autopayBill("Old gym", "2026-08-02", 8000)),
		bill("School fees", "2026-08-15", 38000),
	)
	view, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if view.Summary.AutopayCount != 1 || view.Summary.BillCount != 2 {
		t.Fatalf("got %d of %d on autopay, want 1 of 2 -- the archived bill counts in neither",
			view.Summary.AutopayCount, view.Summary.BillCount)
	}
}

// --- Create ------------------------------------------------------------

func TestBillCreateValidates(t *testing.T) {
	svc := newBillService(t, &fakeBillRepo{})
	ctx := context.Background()
	today := day("2026-08-09")

	base := usecase.NewBill{
		HouseholdID: "h1", Name: "Rent", AmountMinor: 250000,
		Cadence: domain.CadenceMonthly, NextDue: day("2026-08-20"),
		PayFromAccountID: "acct-1",
	}

	blank := base
	blank.Name = "   "
	if _, err := svc.Create(ctx, blank, today); !errors.Is(err, domain.ErrBillNameRequired) {
		t.Fatalf("blank name err = %v, want domain.ErrBillNameRequired", err)
	}

	zeroAmount := base
	zeroAmount.AmountMinor = 0
	if _, err := svc.Create(ctx, zeroAmount, today); !errors.Is(err, domain.ErrBillAmountNotPositive) {
		t.Fatalf("zero amount err = %v, want domain.ErrBillAmountNotPositive", err)
	}

	badCadence := base
	badCadence.Cadence = domain.Cadence("fortnightly")
	if _, err := svc.Create(ctx, badCadence, today); !errors.Is(err, domain.ErrUnknownCadence) {
		t.Fatalf("bad cadence err = %v, want domain.ErrUnknownCadence", err)
	}

	created, err := svc.Create(ctx, base, today)
	if err != nil {
		t.Fatalf("valid create: %v", err)
	}
	if created.Bill.DueAnchorDay != 20 {
		t.Fatalf("anchor = %d, want 20 -- derived from NextDue.Day(), never a caller-supplied value", created.Bill.DueAnchorDay)
	}
}

// TestBillCreateRefusesAnArchivedPayFromAccount needs its own fixture (an
// account registered archived), not the shared live one TestBillCreateValidates
// uses for every other guard.
func TestBillCreateRefusesAnArchivedPayFromAccount(t *testing.T) {
	svc := newBillService(t, &fakeBillRepo{}, withArchivedAccount("acct-1", "SGD"))

	_, err := svc.Create(context.Background(), usecase.NewBill{
		HouseholdID: "h1", Name: "Rent", AmountMinor: 250000,
		Cadence: domain.CadenceMonthly, NextDue: day("2026-08-20"),
		PayFromAccountID: "acct-1",
	}, day("2026-08-09"))
	if !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("err = %v, want domain.ErrForbidden", err)
	}
}

// TestBillCreateRefusesAPayerFromAnotherHousehold: a membership id that
// genuinely exists, just not in the caller's household -- the same scoping
// AccountService.Create enforces for OwnerMembershipID.
func TestBillCreateRefusesAPayerFromAnotherHousehold(t *testing.T) {
	svc := newBillService(t, &fakeBillRepo{}, withMembership("m-foreign", "other-house"))

	_, err := svc.Create(context.Background(), usecase.NewBill{
		HouseholdID: "h1", Name: "Rent", AmountMinor: 250000,
		Cadence: domain.CadenceMonthly, NextDue: day("2026-08-20"),
		PayFromAccountID: "acct-1", PaidByMembershipID: "m-foreign",
	}, day("2026-08-09"))
	if !errors.Is(err, domain.ErrAccountOwnerNotInHousehold) {
		t.Fatalf("err = %v, want domain.ErrAccountOwnerNotInHousehold", err)
	}
}

// TestBillCreateAcceptsAPayerInTheHousehold is the guard's non-empty happy
// path -- a membership genuinely in "h1" must round-trip onto the bill.
func TestBillCreateAcceptsAPayerInTheHousehold(t *testing.T) {
	svc := newBillService(t, &fakeBillRepo{}, withMembership("m-andreas", "h1"))

	created, err := svc.Create(context.Background(), usecase.NewBill{
		HouseholdID: "h1", Name: "Rent", AmountMinor: 250000,
		Cadence: domain.CadenceMonthly, NextDue: day("2026-08-20"),
		PayFromAccountID: "acct-1", PaidByMembershipID: "m-andreas",
	}, day("2026-08-09"))
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if created.Bill.PaidByMembershipID != "m-andreas" {
		t.Fatalf("payer = %q, want m-andreas", created.Bill.PaidByMembershipID)
	}
}

// TestBillCreateValidatesTheCategory applies TransactionService.Create's
// category rule to bills, the ledger's other entry point: MarkPaid writes
// an expense under the bill's own category_id, so an income category would
// let Budget's Spent count money that shows in no category row
// (buildCategoryViews walks expense categories only). The frontend already
// filters its dropdown to expense categories, but an API caller isn't the
// dropdown, so the usecase layer checks too.
func TestBillCreateValidatesTheCategory(t *testing.T) {
	svc := newBillService(t, &fakeBillRepo{})
	ctx := context.Background()
	today := day("2026-08-09")

	base := usecase.NewBill{
		HouseholdID: "h1", Name: "Rent", AmountMinor: 250000,
		Cadence: domain.CadenceMonthly, NextDue: day("2026-08-20"),
		PayFromAccountID: "acct-1",
	}

	income := base
	income.CategoryID = "cat-salary"
	if _, err := svc.Create(ctx, income, today); !errors.Is(err, domain.ErrCategoryKindMismatch) {
		t.Fatalf("income category err = %v, want domain.ErrCategoryKindMismatch", err)
	}

	// A category id that is not one this household has at all -- the other
	// half of the rule, and the one that stops an id from another household
	// being written onto a bill.
	foreign := base
	foreign.Name = "Rent elsewhere"
	foreign.CategoryID = "cat-someone-elses"
	if _, err := svc.Create(ctx, foreign, today); !errors.Is(err, domain.ErrCategoryKindMismatch) {
		t.Fatalf("foreign category err = %v, want domain.ErrCategoryKindMismatch", err)
	}

	// "" is uncategorised, which is always valid: the "" <-> SQL NULL
	// convention, not a missing value to refuse.
	uncategorised := base
	uncategorised.Name = "Rent uncategorised"
	if _, err := svc.Create(ctx, uncategorised, today); err != nil {
		t.Fatalf("uncategorised create: %v -- \"\" must never reach the category lookup", err)
	}

	expense := base
	expense.Name = "Rent categorised"
	expense.CategoryID = "cat-utilities"
	created, err := svc.Create(ctx, expense, today)
	if err != nil {
		t.Fatalf("expense category create: %v", err)
	}
	if created.Bill.CategoryID != "cat-utilities" {
		t.Fatalf("category = %q, want cat-utilities", created.Bill.CategoryID)
	}
}

// TestUpdateRefusesAPayerFromAnotherHousehold is Update's own half of the
// same guard: the patch can name a DIFFERENT membership than the one Create
// originally validated, so Update must check again.
func TestUpdateRefusesAPayerFromAnotherHousehold(t *testing.T) {
	repo := &fakeBillRepo{}
	repo.add(bill("SP utilities", "2026-08-08", 14230))
	svc := newBillService(t, repo, withMembership("m-foreign", "other-house"))

	foreign := "m-foreign"
	_, err := svc.Update(context.Background(), "h1", "bill-1", usecase.BillPatch{
		PaidByMembershipID: &foreign,
	}, day("2026-08-09"))
	if !errors.Is(err, domain.ErrAccountOwnerNotInHousehold) {
		t.Fatalf("err = %v, want domain.ErrAccountOwnerNotInHousehold", err)
	}
}

// TestUpdateAcceptsAPayerInTheHousehold is the membership guard's happy path
// on the Update side. Without it, nothing proves MembershipBelongsToHousehold
// is called with its arguments in the right order: the refusal test above
// passes just as well swapped (the double answers false either way), and
// ClearPayer skips the check entirely. Pins the argument order, as
// TestBillCreateAcceptsAPayerInTheHousehold does for Create.
func TestUpdateAcceptsAPayerInTheHousehold(t *testing.T) {
	repo := &fakeBillRepo{}
	repo.add(bill("SP utilities", "2026-08-08", 14230))
	svc := newBillService(t, repo, withMembership("m-andreas", "h1"))

	andreas := "m-andreas"
	updated, err := svc.Update(context.Background(), "h1", "bill-1", usecase.BillPatch{
		PaidByMembershipID: &andreas,
	}, day("2026-08-09"))
	if err != nil {
		t.Fatalf("Update: %v -- a membership genuinely in this household must be accepted", err)
	}
	if updated.Bill.PaidByMembershipID != "m-andreas" {
		t.Fatalf("payer = %q, want m-andreas", updated.Bill.PaidByMembershipID)
	}
}

// TestUpdateClearPayerBypassesTheMembershipCheck: ClearPayer never needs to
// name a membership at all, so it must never be validated as one.
func TestUpdateClearPayerBypassesTheMembershipCheck(t *testing.T) {
	repo := &fakeBillRepo{}
	rec := bill("SP utilities", "2026-08-08", 14230)
	rec.Bill.PaidByMembershipID = "m-andreas"
	repo.add(rec)
	svc := newBillService(t, repo)

	updated, err := svc.Update(context.Background(), "h1", "bill-1", usecase.BillPatch{
		ClearPayer: true,
	}, day("2026-08-09"))
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	if updated.Bill.PaidByMembershipID != "" {
		t.Fatalf("payer = %q, want cleared", updated.Bill.PaidByMembershipID)
	}
}

// --- Update ------------------------------------------------------------

// TestUpdateReDerivesTheAnchorWhenNextDueMoves is the mirror image of
// TestUndoDoesNotDestroyTheDueAnchorDay's mechanical rewind, which must NOT
// touch the anchor: an explicit edit to NextDue IS the household picking a
// new anchor, so the NEXT advance must land on the day they just chose, not
// the day the bill used to carry.
func TestUpdateReDerivesTheAnchorWhenNextDueMoves(t *testing.T) {
	svc := newBillServiceWith(t, bill("SP utilities", "2026-08-08", 14230)) // anchor 8

	newDue := day("2026-08-15")
	updated, err := svc.Update(context.Background(), "h1", "bill-1", usecase.BillPatch{
		NextDue: &newDue,
	}, day("2026-08-09"))
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	if updated.Bill.DueAnchorDay != 15 {
		t.Fatalf("anchor = %d, want 15 -- an explicit NextDue edit re-derives it", updated.Bill.DueAnchorDay)
	}

	// The next advance must land on the 15th, not the 8th the bill used to
	// carry -- exactly what a service that forgot to re-derive the anchor
	// would get wrong.
	next, ok := domain.NextDue(updated.Bill.Cadence, *updated.Bill.NextDue, updated.Bill.DueAnchorDay)
	if !ok || next.Day() != 15 {
		t.Fatalf("next advance = %v, want the 15th", next)
	}
}

// TestUpdateLeavesTheAnchorAloneWhenNextDueIsNotPatched is the companion
// case: an ordinary rename must not touch the anchor at all.
func TestUpdateLeavesTheAnchorAloneWhenNextDueIsNotPatched(t *testing.T) {
	svc := newBillServiceWith(t, bill("SP utilities", "2026-08-08", 14230)) // anchor 8

	newName := "SP utilities (renamed)"
	updated, err := svc.Update(context.Background(), "h1", "bill-1", usecase.BillPatch{
		Name: &newName,
	}, day("2026-08-09"))
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	if updated.Bill.DueAnchorDay != 8 {
		t.Fatalf("anchor = %d, want unchanged 8 -- Update did not touch NextDue", updated.Bill.DueAnchorDay)
	}
}

// TestUpdateAppliesOnlyPatchedFieldsAndHandsTheRepoAWholeBill is the "the
// port never merges" invariant, tested rather than assumed: every field the
// patch left alone must survive the round trip through the repository.
func TestUpdateAppliesOnlyPatchedFieldsAndHandsTheRepoAWholeBill(t *testing.T) {
	repo := &fakeBillRepo{}
	repo.add(autopayBill("Income tax", "2026-08-24", 23000))
	svc := newBillService(t, repo)

	newAmount := int64(25000)
	if _, err := svc.Update(context.Background(), "h1", "bill-1", usecase.BillPatch{
		AmountMinor: &newAmount,
	}, day("2026-08-09")); err != nil {
		t.Fatalf("Update: %v", err)
	}

	stored := repo.records[0].Bill
	if stored.Name != "Income tax" {
		t.Errorf("name = %q, want unchanged \"Income tax\"", stored.Name)
	}
	if stored.Amount.Amount != 25000 {
		t.Errorf("amount = %d, want 25000", stored.Amount.Amount)
	}
	if !stored.Autopay {
		t.Error("autopay = false, want unchanged true")
	}
	if stored.CategoryID != "cat-utilities" {
		t.Errorf("category = %q, want unchanged \"cat-utilities\"", stored.CategoryID)
	}
	if stored.PayFromAccountID != "acct-1" {
		t.Errorf("pay-from account = %q, want unchanged \"acct-1\"", stored.PayFromAccountID)
	}
}

func TestUpdateClearsCategoryAndPayer(t *testing.T) {
	repo := &fakeBillRepo{}
	rec := bill("SP utilities", "2026-08-08", 14230)
	rec.Bill.PaidByMembershipID = "m-andreas"
	repo.add(rec)
	svc := newBillService(t, repo)

	updated, err := svc.Update(context.Background(), "h1", "bill-1", usecase.BillPatch{
		ClearCategory: true,
		ClearPayer:    true,
	}, day("2026-08-09"))
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	if updated.Bill.CategoryID != "" {
		t.Errorf("category = %q, want cleared", updated.Bill.CategoryID)
	}
	if updated.Bill.PaidByMembershipID != "" {
		t.Errorf("payer = %q, want cleared", updated.Bill.PaidByMembershipID)
	}
}

// TestUpdateValidatesTheCategory is Create's category rule on the Update
// side: a patch naming a different category than Create validated must be
// refused just the same. Clearing it is a separate act and stays free of
// the check -- "" means uncategorised, not an invalid category.
func TestUpdateValidatesTheCategory(t *testing.T) {
	repo := &fakeBillRepo{}
	repo.add(bill("SP utilities", "2026-08-08", 14230))
	svc := newBillService(t, repo)
	ctx := context.Background()
	today := day("2026-08-09")

	income := "cat-salary"
	if _, err := svc.Update(ctx, "h1", "bill-1", usecase.BillPatch{CategoryID: &income}, today); !errors.Is(err, domain.ErrCategoryKindMismatch) {
		t.Fatalf("income category err = %v, want domain.ErrCategoryKindMismatch", err)
	}

	foreign := "cat-someone-elses"
	if _, err := svc.Update(ctx, "h1", "bill-1", usecase.BillPatch{CategoryID: &foreign}, today); !errors.Is(err, domain.ErrCategoryKindMismatch) {
		t.Fatalf("foreign category err = %v, want domain.ErrCategoryKindMismatch", err)
	}

	expense := "cat-utilities"
	updated, err := svc.Update(ctx, "h1", "bill-1", usecase.BillPatch{CategoryID: &expense}, today)
	if err != nil {
		t.Fatalf("expense category patch: %v", err)
	}
	if updated.Bill.CategoryID != "cat-utilities" {
		t.Fatalf("category = %q, want cat-utilities", updated.Bill.CategoryID)
	}
}

// TestBillKeepsItsArchivedCategoryWhenEdited: archiving a category must not
// lock the bills that already use it. Choosing an archived category, or
// keeping one that is not for expenses, is still refused.
func TestBillKeepsItsArchivedCategoryWhenEdited(t *testing.T) {
	ctx := context.Background()
	today := day("2026-08-09")
	setup := func() (*fakeBillRepo, *usecase.BillService) {
		repo := &fakeBillRepo{}
		repo.add(bill("SP utilities", "2026-08-08", 14230))
		return repo, newBillService(t, repo, withArchivedCategory("cat-utilities", "cat-dining"))
	}

	t.Run("resending the same category with a new name succeeds", func(t *testing.T) {
		_, svc := setup()
		name, same := "SP Group", "cat-utilities"
		updated, err := svc.Update(ctx, "h1", "bill-1", usecase.BillPatch{Name: &name, CategoryID: &same}, today)
		if err != nil {
			t.Fatalf("Update: %v", err)
		}
		if updated.Bill.Name != "SP Group" || updated.Bill.CategoryID != "cat-utilities" {
			t.Fatalf("got name %q category %q, want renamed and still cat-utilities", updated.Bill.Name, updated.Bill.CategoryID)
		}
	})

	t.Run("a patch without a category succeeds", func(t *testing.T) {
		_, svc := setup()
		name := "SP Group"
		updated, err := svc.Update(ctx, "h1", "bill-1", usecase.BillPatch{Name: &name}, today)
		if err != nil {
			t.Fatalf("Update: %v", err)
		}
		if updated.Bill.CategoryID != "cat-utilities" {
			t.Fatalf("category = %q, want cat-utilities kept", updated.Bill.CategoryID)
		}
	})

	t.Run("moving to a different archived category is refused", func(t *testing.T) {
		_, svc := setup()
		other := "cat-dining"
		_, err := svc.Update(ctx, "h1", "bill-1", usecase.BillPatch{CategoryID: &other}, today)
		if !errors.Is(err, domain.ErrCategoryKindMismatch) {
			t.Fatalf("err = %v, want domain.ErrCategoryKindMismatch", err)
		}
	})

	t.Run("resending an income category the bill already has is refused", func(t *testing.T) {
		stored := bill("SP utilities", "2026-08-08", 14230)
		stored.Bill.CategoryID = "cat-salary"
		repo := &fakeBillRepo{}
		repo.add(stored)
		svc := newBillService(t, repo, withArchivedCategory("cat-salary"))
		same := "cat-salary"
		_, err := svc.Update(ctx, "h1", "bill-1", usecase.BillPatch{CategoryID: &same}, today)
		if !errors.Is(err, domain.ErrCategoryKindMismatch) {
			t.Fatalf("err = %v, want domain.ErrCategoryKindMismatch", err)
		}
	})
}

func TestUpdateRefusesRepointingToADifferentCurrencyAccount(t *testing.T) {
	repo := &fakeBillRepo{}
	repo.add(bill("SP utilities", "2026-08-08", 14230)) // SGD, acct-1
	svc := newBillService(t, repo, withAccount("acct-idr", "IDR"))

	other := "acct-idr"
	_, err := svc.Update(context.Background(), "h1", "bill-1", usecase.BillPatch{
		PayFromAccountID: &other,
	}, day("2026-08-09"))
	if !errors.Is(err, domain.ErrBillCurrencyImmutable) {
		t.Fatalf("err = %v, want domain.ErrBillCurrencyImmutable", err)
	}
}

// TestUpdateRefusesRepointingToAnArchivedAccount closes an asymmetry: Create
// already refuses an archived pay-from account with domain.ErrForbidden, but
// Update checked only currency. A bill silently re-pointed at a dead account
// becomes unpayable at the pay route, so the refusal belongs here too, at
// the edit.
//
// withArchivedAccount registers "acct-2" in SGD, the SAME currency as the
// bill's own, so a mismatched currency can't answer ErrBillCurrencyImmutable
// first and mask this check.
func TestUpdateRefusesRepointingToAnArchivedAccount(t *testing.T) {
	repo := &fakeBillRepo{}
	repo.add(bill("SP utilities", "2026-08-08", 14230)) // SGD, acct-1
	svc := newBillService(t, repo, withArchivedAccount("acct-2", "SGD"))

	other := "acct-2"
	_, err := svc.Update(context.Background(), "h1", "bill-1", usecase.BillPatch{
		PayFromAccountID: &other,
	}, day("2026-08-09"))
	if !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("err = %v, want domain.ErrForbidden", err)
	}
}

func TestUpdateValidatesNameAndAmountAndCadence(t *testing.T) {
	repo := &fakeBillRepo{}
	repo.add(bill("SP utilities", "2026-08-08", 14230))
	svc := newBillService(t, repo)
	ctx := context.Background()
	today := day("2026-08-09")

	blank := "   "
	if _, err := svc.Update(ctx, "h1", "bill-1", usecase.BillPatch{Name: &blank}, today); !errors.Is(err, domain.ErrBillNameRequired) {
		t.Fatalf("blank name err = %v, want domain.ErrBillNameRequired", err)
	}

	zero := int64(0)
	if _, err := svc.Update(ctx, "h1", "bill-1", usecase.BillPatch{AmountMinor: &zero}, today); !errors.Is(err, domain.ErrBillAmountNotPositive) {
		t.Fatalf("zero amount err = %v, want domain.ErrBillAmountNotPositive", err)
	}

	bad := domain.Cadence("fortnightly")
	if _, err := svc.Update(ctx, "h1", "bill-1", usecase.BillPatch{Cadence: &bad}, today); !errors.Is(err, domain.ErrUnknownCadence) {
		t.Fatalf("bad cadence err = %v, want domain.ErrUnknownCadence", err)
	}
}

// --- MarkPaid / UndoPayment ----------------------------------------------

// afterEveryPayment is a household today later than any paid-on date the
// tests below use, so the future-date rule plays no part in a test about
// something else.
var afterEveryPayment = day("2026-12-31")

// A payment is a recorded fact: it may not be dated after the household's
// today. The expense it writes is dated the same day and goes straight to
// the repository, so this is the only check that expense ever gets. A
// refused payment writes nothing, and the bill keeps its due date.
func TestMarkPaidRefusesAPaymentDatedAfterTheHouseholdsToday(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(bill("SP utilities", "2026-08-08", 14230))
	today := day("2026-08-08")

	_, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", PaidOn: day("2026-08-09"),
	}, today)
	if !errors.Is(err, domain.ErrDateInFuture) {
		t.Fatalf("paid tomorrow: err = %v, want ErrDateInFuture", err)
	}
	if len(repo.payments) != 0 {
		t.Fatalf("%d payment(s) written by a refused mark-paid", len(repo.payments))
	}
	if got := repo.records[0].Bill.NextDue; got == nil || !got.Equal(day("2026-08-08")) {
		t.Fatalf("next due = %v after a refused mark-paid, want it unchanged", got)
	}

	if _, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", PaidOn: today,
	}, today); err != nil {
		t.Fatalf("paid today: %v", err)
	}
}

// The due date is a plan and may be ahead of today: paying a bill a week
// early is ordinary. Only the day it was paid on is the fact.
func TestMarkPaidAllowsPayingABillBeforeItIsDue(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(bill("SP utilities", "2026-08-15", 14230))
	today := day("2026-08-08")

	if _, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", PaidOn: today,
	}, today); err != nil {
		t.Fatalf("paid a week early: %v", err)
	}
	if !repo.lastWrite.PaidOn.Equal(today) || !repo.lastWrite.DueOn.Equal(day("2026-08-15")) {
		t.Fatalf("paid_on = %v, due_on = %v; want paid today for the occurrence due on the 15th",
			repo.lastWrite.PaidOn, repo.lastWrite.DueOn)
	}
}

// The expense a bill payment writes must carry the ACCOUNT's currency, the
// same rule TransactionService.validate applies: the currency comes from
// the account, never the request. If these two ever disagree, a household's
// ledger row and its bill say different things about the same money.
func TestMarkPaidWritesTheExpenseInTheAccountsCurrency(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo, withAccount("acct-idr", "IDR"))
	repo.add(billOn("Arisan", "IDR", "2026-08-15", 50_000_000))

	if _, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", AmountMinor: int64Ptr(50_000_000), PaidOn: day("2026-08-15"),
	}, afterEveryPayment); err != nil {
		t.Fatalf("MarkPaid: %v", err)
	}
	if got := repo.lastWrite.Currency; got != "IDR" {
		t.Fatalf("expense currency = %q, want the account's IDR", got)
	}
	// And the description is the bill's own name, so an accidental duplicate
	// hand-entered in the ledger is recognisable rather than invisible.
	if got := repo.lastWrite.Description; got != "Arisan" {
		t.Fatalf("description = %q, want the bill's name", got)
	}
}

func TestMarkPaidAdvancesNextDueByTheCadenceFromTheDueDate(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(bill("SP utilities", "2026-08-08", 14230)) // monthly, anchor 8

	// Paid three days late.
	if _, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", AmountMinor: int64Ptr(14230), PaidOn: day("2026-08-11"),
	}, afterEveryPayment); err != nil {
		t.Fatalf("MarkPaid: %v", err)
	}
	// 2026-09-08, NOT 2026-09-11: paying late must not move the bill's day,
	// or a year of late payments walks it a month off.
	if got := repo.lastWrite.NextDue; got == nil || !got.Equal(day("2026-09-08")) {
		t.Fatalf("next due = %v, want 2026-09-08", got)
	}
	// The occurrence settled is the one that was due, not the day it was paid.
	if !repo.lastWrite.DueOn.Equal(day("2026-08-08")) {
		t.Fatalf("due_on = %s, want 2026-08-08", repo.lastWrite.DueOn.Format("2006-01-02"))
	}
}

// TestMarkPaidAdvancesNextDueFromTheDueDateAcrossAMonthBoundary closes a gap
// the test above cannot: its due (8 Aug) and paid (11 Aug) dates share a
// month, and domain.NextDue clamps to the bill's stored DueAnchorDay
// regardless of which date it advances from -- so advancing from PaidOn by
// mistake would still land on the same 8 September there. Paying five days
// into the FOLLOWING month tells the two apart: advancing from the due date
// (28 Aug) reaches 28 September, advancing from PaidOn (2 Sep) would reach
// 28 October instead.
func TestMarkPaidAdvancesNextDueFromTheDueDateAcrossAMonthBoundary(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(bill("Rent", "2026-08-28", 250000)) // monthly, anchor 28

	if _, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", AmountMinor: int64Ptr(250000), PaidOn: day("2026-09-02"),
	}, afterEveryPayment); err != nil {
		t.Fatalf("MarkPaid: %v", err)
	}
	if got := repo.lastWrite.NextDue; got == nil || !got.Equal(day("2026-09-28")) {
		t.Fatalf("next due = %v, want 2026-09-28 -- advanced from the due date, not from paying into the next month", got)
	}
}

func TestMarkPaidSettlesAOneOffWithNoNextDate(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(oneOff("Renew passport", "2026-08-20", 7000))

	if _, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", AmountMinor: int64Ptr(7000), PaidOn: day("2026-08-20"),
	}, afterEveryPayment); err != nil {
		t.Fatalf("MarkPaid: %v", err)
	}
	if repo.lastWrite.NextDue != nil {
		t.Fatalf("next due = %v, want nil -- a one-off has no next occurrence", repo.lastWrite.NextDue)
	}
}

// TestMarkPaidSettlesAOneOffAsNeitherDueSoonNorLater settles a case neither
// list's own contract covers: the design's formula table requires a
// non-NULL next_due for both "Due soon" and "Later", but a settled one-off
// has NextDue == nil. 00008_bills.sql deliberately does not auto-archive
// it -- "that would hide a record the household may still want to see" --
// so the row stays on the page, marked Settled, which tells the frontend to
// place it in neither heading rather than guess from a null due date.
func TestMarkPaidSettlesAOneOffAsNeitherDueSoonNorLater(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(oneOff("Renew passport", "2026-08-20", 7000))

	if _, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", AmountMinor: int64Ptr(7000), PaidOn: day("2026-08-20"),
	}, afterEveryPayment); err != nil {
		t.Fatalf("MarkPaid: %v", err)
	}

	view, err := svc.List(context.Background(), "h1", false, day("2026-08-25"))
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(view.Bills) != 1 {
		t.Fatalf("got %d bills, want the settled one-off still on the page", len(view.Bills))
	}
	row := view.Bills[0]
	if !row.Settled {
		t.Error("Settled = false, want true for a live bill with no next occurrence")
	}
	if row.DueSoon {
		t.Error("a settled one-off must not render under Due soon")
	}
	if row.Bill.NextDue != nil {
		t.Fatalf("next due = %v, want nil", row.Bill.NextDue)
	}
}

// markPaidReason is the shared assertion the three refusal tests below use:
// each must satisfy errors.Is(err, domain.ErrForbidden) (so the bare
// sentinel keeps working elsewhere) AND carry the ONE Reason that check
// produced -- not just any *domain.BillNotPayableError, or a bug that
// swapped two of the three reasons would slip past a bare errors.As check.
func markPaidReason(t *testing.T, err error, want domain.BillNotPayableReason) {
	t.Helper()
	if !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("err = %v, want it to satisfy errors.Is(err, domain.ErrForbidden)", err)
	}
	var notPayable *domain.BillNotPayableError
	if !errors.As(err, &notPayable) {
		t.Fatalf("err = %v, want a *domain.BillNotPayableError", err)
	}
	if notPayable.Reason != want {
		t.Fatalf("reason = %q, want %q", notPayable.Reason, want)
	}
}

func TestMarkPaidRefusesAnArchivedBill(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(archivedBill(bill("Old gym", "2026-08-02", 8000)))

	_, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", AmountMinor: int64Ptr(8000), PaidOn: day("2026-08-09"),
	}, afterEveryPayment)
	markPaidReason(t, err, domain.BillArchived)
}

func TestMarkPaidRefusesAnArchivedPayFromAccount(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo, withArchivedAccount("acct-1", "SGD"))
	repo.add(bill("SP utilities", "2026-08-08", 14230))

	_, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", AmountMinor: int64Ptr(14230), PaidOn: day("2026-08-09"),
	}, afterEveryPayment)
	markPaidReason(t, err, domain.PayFromAccountArchived)
}

func TestMarkPaidRefusesASettledOneOff(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	settled := oneOff("Renew passport", "2026-08-20", 7000)
	settled.Bill.NextDue = nil // already paid; there is no occurrence left
	repo.add(settled)

	_, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", AmountMinor: int64Ptr(7000), PaidOn: day("2026-08-25"),
	}, afterEveryPayment)
	markPaidReason(t, err, domain.BillSettled)
}

// TestMarkPaidRefusesANonPositiveAmount gives MarkPaid the same
// domain.ErrBillAmountNotPositive check Create and Update already have,
// before the repository can let bill_payments' own CHECK (amount_minor > 0)
// surface as a raw constraint violation, answered as a 500.
func TestMarkPaidRefusesANonPositiveAmount(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(bill("SP utilities", "2026-08-08", 14230))

	for _, amount := range []int64{0, -100} {
		_, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
			HouseholdID: "h1", BillID: "bill-1", AmountMinor: int64Ptr(amount), PaidOn: day("2026-08-08"),
		}, afterEveryPayment)
		if !errors.Is(err, domain.ErrBillAmountNotPositive) {
			t.Fatalf("MarkPaid(amount=%d) = %v, want domain.ErrBillAmountNotPositive", amount, err)
		}
	}
}

func int64Ptr(v int64) *int64 { return &v }

// TestMarkPaidWithNoAmountPaysTheBillsOwnAmount pins where the default lives:
// a caller that sends no amount pays the figure stored on the bill, decided
// once in the service so the web modal, the CLI and the chat bot cannot each
// work it out differently.
func TestMarkPaidWithNoAmountPaysTheBillsOwnAmount(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(bill("SP utilities", "2026-08-08", 14230))

	if _, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", PaidOn: day("2026-08-08"),
	}, afterEveryPayment); err != nil {
		t.Fatalf("MarkPaid: %v", err)
	}
	if got := repo.lastWrite.AmountMinor; got != 14230 {
		t.Fatalf("paid %d, want the bill's own 14230", got)
	}
}

// The other half: a caller's amount wins over the bill's, because this
// month's utility bill is rarely last month's figure.
func TestMarkPaidWithAnAmountPaysThatAmount(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(bill("SP utilities", "2026-08-08", 14230))

	if _, err := svc.MarkPaid(context.Background(), usecase.MarkPayment{
		HouseholdID: "h1", BillID: "bill-1", AmountMinor: int64Ptr(15990), PaidOn: day("2026-08-08"),
	}, afterEveryPayment); err != nil {
		t.Fatalf("MarkPaid: %v", err)
	}
	if got := repo.lastWrite.AmountMinor; got != 15990 {
		t.Fatalf("paid %d, want the caller's 15990", got)
	}
}

// --- View ------------------------------------------------------------------

func TestBillViewIsTheSameRowListRenders(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(bill("SP utilities", "2026-08-08", 14230))
	today := day("2026-08-06")

	page, err := svc.List(context.Background(), "h1", true, today)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	one, err := svc.View(context.Background(), "h1", "bill-1", today)
	if err != nil {
		t.Fatalf("View: %v", err)
	}
	row := page.Bills[0]
	if one.Bill.ID != row.Bill.ID || one.Bill.Amount != row.Bill.Amount ||
		one.CategoryName != row.CategoryName || one.AccountName != row.AccountName ||
		one.Overdue != row.Overdue || one.DueSoon != row.DueSoon || one.Settled != row.Settled {
		t.Fatalf("View = %+v, want List's own row %+v", one, row)
	}
	if !one.DueSoon {
		t.Fatal("a bill due in two days must be DueSoon -- View computed nothing")
	}
}

func TestBillViewOfABillThatIsNotHereIsNotFound(t *testing.T) {
	repo := &fakeBillRepo{}
	svc := newBillService(t, repo)
	repo.add(bill("SP utilities", "2026-08-08", 14230))

	for _, tc := range []struct{ household, billID string }{
		{"h1", "no-such-bill"},
		{"another-household", "bill-1"},
	} {
		if _, err := svc.View(context.Background(), tc.household, tc.billID, day("2026-08-06")); !errors.Is(err, domain.ErrNotFound) {
			t.Fatalf("View(%s, %s) = %v, want domain.ErrNotFound", tc.household, tc.billID, err)
		}
	}
}

func TestUndoPaymentPassesThroughTheMostRecentOnlyRefusal(t *testing.T) {
	// The rule lives in the repository, which owns the transaction that reads
	// the latest due_on and rewinds next_due together. This asserts the
	// service does not swallow or reinterpret the refusal on the way out.
	repo := &fakeBillRepo{undoErr: domain.ErrForbidden}
	svc := newBillService(t, repo)
	if err := svc.UndoPayment(context.Background(), "h1", "bill-1", "pay-old"); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("UndoPayment = %v, want ErrForbidden passed through", err)
	}
}

// --- SetArchived ---------------------------------------------------------

func TestSetArchivedReturnsAViewWithNoSecondGet(t *testing.T) {
	repo := &fakeBillRepo{}
	repo.add(bill("Old gym", "2026-07-01", 8000))
	svc := newBillService(t, repo)

	today := day("2026-08-09")
	view, err := svc.SetArchived(context.Background(), "h1", "bill-1", true, today, today)
	if err != nil {
		t.Fatalf("SetArchived: %v", err)
	}
	if !view.Bill.IsArchived() {
		t.Fatal("bill not archived")
	}
	// Overdue relative to today, computed by SetArchived itself with no
	// second Get -- BillRepository.SetArchived's own doc comment is why one
	// is not needed.
	if !view.Overdue {
		t.Error("overdue = false, want true (due 2026-07-01, archived on 2026-08-09)")
	}

	restored, err := svc.SetArchived(context.Background(), "h1", "bill-1", false, today, today)
	if err != nil {
		t.Fatalf("SetArchived (restore): %v", err)
	}
	if restored.Bill.IsArchived() {
		t.Fatal("bill still archived after restore")
	}
}

// Archiving needs two different times and used to be handed one. The stamp
// is an instant; "today", for the returned row's Overdue, is the household's
// calendar day. At 23:00 UTC on 30 September those are different days for a
// household in Singapore, where it is already 1 October: a bill due on the
// 30th is overdue there, though the instant alone says it is still the 30th.
func TestSetArchivedStampsTheInstantAndJudgesOverdueByTheHouseholdsDay(t *testing.T) {
	repo := &fakeBillRepo{}
	repo.add(bill("Old gym", "2026-09-30", 8000))
	svc := newBillService(t, repo)

	at := time.Date(2026, 9, 30, 23, 0, 0, 0, time.UTC)
	householdToday := day("2026-10-01")

	view, err := svc.SetArchived(context.Background(), "h1", "bill-1", true, at, householdToday)
	if err != nil {
		t.Fatalf("SetArchived: %v", err)
	}
	if view.Bill.ArchivedAt == nil || !view.Bill.ArchivedAt.Equal(at) {
		t.Errorf("archived at %v, want the instant %s", view.Bill.ArchivedAt, at)
	}
	if !view.Overdue {
		t.Error("overdue = false, want true: due 30 September, and it is 1 October for the household")
	}
}

// A failed lookup must fail the bills list rather than count the IDR bill as
// "no rate" and leave it out of DueThisMonth.
func TestBillsSummaryFailsWhenTheRateLookupItselfFails(t *testing.T) {
	svc := newBillServiceWithFX(t, newFXDouble().failWith(errProviderDown),
		bill("SP utilities", "2026-08-08", 14230),         // SGD
		billOn("Arisan", "IDR", "2026-08-15", 50_000_000), // needs a rate
	)

	_, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if !errors.Is(err, errProviderDown) {
		t.Fatalf("List error = %v, want the provider's error", err)
	}
}

// The subscriptions total is the one conversion in List a bill can reach
// alone: a subscription due outside this month feeds no due-or-paid figure,
// so it needs its own outage test -- the one above is caught by the
// due-this-month sites first and can't see this one regress.
func TestBillsSubscriptionTotalFailsWhenTheRateLookupItselfFails(t *testing.T) {
	sub := billOn("Netflix ID", "IDR", "2026-11-20", 50_000) // due in November, not August
	sub.Bill.IsSubscription = true
	svc := newBillServiceWithFX(t, newFXDouble().failWith(errProviderDown), sub)

	_, err := svc.List(context.Background(), "h1", false, day("2026-08-09"))
	if !errors.Is(err, errProviderDown) {
		t.Fatalf("List error = %v, want the provider's error", err)
	}
}
