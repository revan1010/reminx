// Package httpapi has the HTTP routes, handlers and middleware of the Reminx API.
package httpapi

import (
	"context"
	"log/slog"
	"net/http"
	"time"
)

// Pinger checks the database connection. *pgxpool.Pool satisfies it.
type Pinger interface {
	Ping(ctx context.Context) error
}

// Deps are the parts the handlers need.
type Deps struct {
	DB    Pinger
	Store Reader
	Log   *slog.Logger
	Now   func() time.Time // optional; time.Now when nil (tests set a fixed clock)

	RateLimit   RateLimit // zero value: no limit
	CORSOrigins []string  // empty: no CORS headers
}

type api struct {
	db  Reader
	log *slog.Logger
	now func() time.Time
}

// New returns the full API handler with all middleware.
func New(d Deps) http.Handler {
	a := &api{db: d.Store, log: d.Log, now: d.Now}
	if a.now == nil {
		a.now = time.Now
	}

	mux := http.NewServeMux()
	for _, rt := range a.routes(d) {
		mux.HandleFunc(rt.pattern, rt.handler)
	}

	var h http.Handler = withErrorFormat(mux)
	h = withRateLimit(newLimiter(d.RateLimit, a.now), h)
	h = withCORS(d.CORSOrigins, h)
	h = withRecover(d.Log, h)
	h = withSecurityHeaders(h)
	h = withLogging(d.Log, h)
	h = withRequestID(h)
	return h
}

type route struct {
	pattern string
	handler http.HandlerFunc
}

// routes lists every endpoint. openapi.yaml must describe each one (see openapi_test.go).
func (a *api) routes(d Deps) []route {
	return []route{
		{"GET /healthz", healthz},
		{"GET /readyz", readyz(d.DB, d.Log)},
		{"GET /v1/providers", a.providers},
		{"GET /v1/corridors", a.corridors},
		{"GET /v1/data-status", a.dataStatus},
		{"GET /v1/quotes", a.quotes},
		{"GET /v1/quotes/history", a.quoteHistory},
		{"POST /v1/compare", a.compare},
	}
}

// withErrorFormat sends 404 and 405 in the API error format, not the
// plain-text default of http.ServeMux. Routes are GET (and HEAD) or POST.
func withErrorFormat(mux *http.ServeMux) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, pattern := mux.Handler(r); pattern != "" {
			mux.ServeHTTP(w, r)
			return
		}
		probe := r.Clone(r.Context())
		for _, m := range []struct{ method, allow string }{
			{http.MethodGet, "GET, HEAD"},
			{http.MethodPost, "POST"},
		} {
			probe.Method = m.method
			if _, pattern := mux.Handler(probe); pattern != "" {
				w.Header().Set("Allow", m.allow)
				writeError(w, r, http.StatusMethodNotAllowed, "method_not_allowed", "method not allowed")
				return
			}
		}
		writeError(w, r, http.StatusNotFound, "not_found", "route not found")
	})
}
