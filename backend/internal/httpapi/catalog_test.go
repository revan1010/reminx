package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/revan1010/reminx/backend/internal/store"
	"github.com/revan1010/reminx/backend/internal/testdb"
)

var fixedNow = time.Date(2026, 12, 16, 12, 0, 0, 0, time.UTC)

// realAPI returns the API on a temporary, migrated database and a fixed clock.
func realAPI(t *testing.T) (*pgxpool.Pool, http.Handler) {
	t.Helper()
	pool := testdb.New(t)
	h := New(Deps{DB: pool, Store: store.New(pool), Log: quietLog(), Now: func() time.Time { return fixedNow }})
	return pool, h
}

func decode[T any](t *testing.T, body []byte) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(body, &v); err != nil {
		t.Fatalf("decode: %v: %s", err, body)
	}
	return v
}

func TestProvidersAndCorridors(t *testing.T) {
	_, h := realAPI(t)

	rec := do(t, h, "GET", "/v1/providers", nil)
	if rec.Code != 200 {
		t.Fatalf("providers: %d %s", rec.Code, rec.Body.String())
	}
	providers := decode[listBody[store.Provider]](t, rec.Body.Bytes()).Data
	if len(providers) < 2 {
		t.Fatalf("want the seeded providers, got %d", len(providers))
	}
	found := false
	for i, p := range providers {
		if i > 0 && providers[i-1].Slug >= p.Slug {
			t.Fatalf("providers not sorted by slug: %q before %q", providers[i-1].Slug, p.Slug)
		}
		if p.Slug == "wise" {
			found = p.DisplayName == "Wise" && p.SourceType == "website_endpoint" && p.Enabled
		}
	}
	if !found {
		t.Fatalf("wise provider missing or wrong: %+v", providers)
	}

	rec = do(t, h, "GET", "/v1/corridors", nil)
	if rec.Code != 200 {
		t.Fatalf("corridors: %d %s", rec.Code, rec.Body.String())
	}
	corridors := decode[listBody[store.Corridor]](t, rec.Body.Bytes()).Data
	if len(corridors) != 10 {
		t.Fatalf("want 10 seeded corridors, got %d", len(corridors))
	}
	want := store.Corridor{Code: "US-IN", SourceCountry: "US", DestinationCountry: "IN", SourceCurrency: "USD", DestinationCurrency: "INR"}
	if corridors[0].Code != "US-AR" || corridors[5] != want { // sorted by code
		t.Fatalf("corridors wrong or not sorted: %+v", corridors)
	}
}

func TestDataStatus(t *testing.T) {
	pool, h := realAPI(t)
	ctx := context.Background()

	at := func(hhmm string) time.Time {
		tm, err := time.Parse("2006-01-02 15:04", "2026-12-16 "+hhmm)
		if err != nil {
			t.Fatal(err)
		}
		return tm
	}
	type run struct {
		id, job, origin, status string
		start                   time.Time
		finish                  *time.Time
	}
	p := func(t time.Time) *time.Time { return &t }
	runs := []run{
		// Wise: success at 10:02, then a failed run. Last success 1h58m ago: not stale.
		{"00000000-0000-0000-0000-000000000001", "remittance:wise", "live", "success", at("10:00"), p(at("10:02"))},
		{"00000000-0000-0000-0000-000000000002", "remittance:wise", "live", "failed", at("11:00"), p(at("11:01"))},
		// A newer fixture run must not count.
		{"00000000-0000-0000-0000-000000000003", "remittance:wise", "fixture", "success", at("11:30"), p(at("11:31"))},
		// fx: last success at 08:01, 3h59m ago: stale.
		{"00000000-0000-0000-0000-000000000004", "fx", "live", "success", at("08:00"), p(at("08:01"))},
		// network-fees: only a running run, no success: stale, finished_at null.
		{"00000000-0000-0000-0000-000000000005", "network-fees", "live", "running", at("11:59"), nil},
		// A job with fixture runs only: not shown.
		{"00000000-0000-0000-0000-000000000006", "fixture-only", "fixture", "success", at("11:00"), p(at("11:01"))},
	}
	for _, r := range runs {
		_, err := pool.Exec(ctx, `INSERT INTO ingestion_runs (id, job_key, data_origin, status, started_at, finished_at, code_version)
			VALUES ($1, $2, $3, $4, $5, $6, 'test')`, r.id, r.job, r.origin, r.status, r.start, r.finish)
		if err != nil {
			t.Fatal(err)
		}
	}

	rec := do(t, h, "GET", "/v1/data-status", nil)
	if rec.Code != 200 {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	body := decode[dataStatusBody](t, rec.Body.Bytes())
	if !body.CheckedAt.Equal(fixedNow) || body.StaleAfterHours != 2 {
		t.Fatalf("header fields: %+v", body)
	}
	if len(body.Data) != 3 {
		t.Fatalf("want 3 live jobs, got %+v", body.Data)
	}
	byJob := map[string]jobStatus{}
	for _, j := range body.Data {
		byJob[j.Job] = j
	}

	w := byJob["remittance:wise"]
	if w.LastRun.ID != runs[1].id || w.LastRun.Status != "failed" || w.Stale ||
		w.LastSuccessAt == nil || !w.LastSuccessAt.Equal(at("10:02")) {
		t.Errorf("wise: %+v", w)
	}
	if f := byJob["fx"]; !f.Stale || f.LastRun.Status != "success" {
		t.Errorf("fx: %+v", f)
	}
	n := byJob["network-fees"]
	if !n.Stale || n.LastSuccessAt != nil || n.LastRun.FinishedAt != nil || n.LastRun.Status != "running" {
		t.Errorf("network-fees: %+v", n)
	}
	if _, ok := byJob["fixture-only"]; ok {
		t.Error("fixture-only job must not be shown")
	}
}

func TestDataStatusEmpty(t *testing.T) {
	_, h := realAPI(t)
	rec := do(t, h, "GET", "/v1/data-status", nil)
	if rec.Code != 200 {
		t.Fatalf("%d", rec.Code)
	}
	var raw map[string]json.RawMessage
	_ = json.Unmarshal(rec.Body.Bytes(), &raw)
	if string(raw["data"]) != "[]" {
		t.Fatalf("empty data must be [], got %s", raw["data"])
	}
}

// fakeReader returns err from every query.
type fakeReader struct{ err error }

func (f fakeReader) ListProviders(context.Context) ([]store.Provider, error) { return nil, f.err }
func (f fakeReader) ListCorridors(context.Context) ([]store.Corridor, error) { return nil, f.err }
func (f fakeReader) DataStatus(context.Context) ([]store.JobStatus, error)   { return nil, f.err }
func (f fakeReader) QuoteHistory(context.Context, store.HistoryFilter) ([]store.Quote, error) {
	return nil, f.err
}
func (f fakeReader) CompareQuotes(context.Context, store.CompareFilter) ([]store.Quote, error) {
	return nil, f.err
}
func (f fakeReader) LatestReference(context.Context, string, string, time.Duration) (*store.FXRate, error) {
	return nil, f.err
}
func (f fakeReader) RouteData(context.Context, string, time.Time) (*store.RouteData, error) {
	return nil, f.err
}
func (f fakeReader) BankData(context.Context, string) (*store.BankData, error) {
	return nil, f.err
}
func (f fakeReader) LatestQuotes(context.Context, store.LatestFilter) ([]store.Quote, error) {
	return nil, f.err
}

func TestQueryErrors(t *testing.T) {
	broken := New(Deps{DB: fakeDB{}, Store: fakeReader{err: errors.New(`relation "x" does not exist`)}, Log: quietLog()})
	slow := New(Deps{DB: fakeDB{}, Store: fakeReader{err: context.DeadlineExceeded}, Log: quietLog()})
	for _, path := range []string{"/v1/providers", "/v1/corridors", "/v1/data-status", "/v1/quotes?corridor=US-IN", "/v1/quotes/history?corridor=US-IN&amount=100"} {
		rec := do(t, broken, "GET", path, nil)
		if rec.Code != 500 || decodeError(t, rec).Code != "internal_error" {
			t.Errorf("%s broken: %d %s", path, rec.Code, rec.Body.String())
		}
		if strings.Contains(rec.Body.String(), "relation") {
			t.Errorf("%s: SQL error leaked", path)
		}
		rec = do(t, slow, "GET", path, nil)
		if rec.Code != 504 || decodeError(t, rec).Code != "timeout" {
			t.Errorf("%s slow: %d %s", path, rec.Code, rec.Body.String())
		}
	}
}
