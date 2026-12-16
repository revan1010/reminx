// Package httpapi has the HTTP routes, handlers and middleware of the Reminx API.
package httpapi

import (
	"context"
	"log/slog"
	"net/http"
)

// Pinger checks the database connection. *pgxpool.Pool satisfies it.
type Pinger interface {
	Ping(ctx context.Context) error
}

// Deps are the parts the handlers need.
type Deps struct {
	DB  Pinger
	Log *slog.Logger
}

// New returns the full API handler with all middleware.
func New(d Deps) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", healthz)
	mux.HandleFunc("GET /readyz", readyz(d.DB, d.Log))

	var h http.Handler = withErrorFormat(mux)
	h = withRecover(d.Log, h)
	h = withSecurityHeaders(h)
	h = withLogging(d.Log, h)
	h = withRequestID(h)
	return h
}

// withErrorFormat sends 404 and 405 in the API error format, not the
// plain-text default of http.ServeMux. All routes are GET (and HEAD).
func withErrorFormat(mux *http.ServeMux) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, pattern := mux.Handler(r); pattern != "" {
			mux.ServeHTTP(w, r)
			return
		}
		probe := r.Clone(r.Context())
		probe.Method = http.MethodGet
		if _, pattern := mux.Handler(probe); pattern != "" {
			w.Header().Set("Allow", "GET, HEAD")
			writeError(w, r, http.StatusMethodNotAllowed, "method_not_allowed", "method not allowed")
			return
		}
		writeError(w, r, http.StatusNotFound, "not_found", "route not found")
	})
}
