// Package config reads the API settings from the environment.
package config

import (
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"strings"
)

// Config holds the API settings. DatabaseURL is a secret: never log it.
type Config struct {
	DatabaseURL    string
	Port           int
	CORSOrigins    []string // browser origins allowed to call the API; empty = none
	RatePerMinute  int      // requests per minute per client IP; 0 = no limit
	ClientIPHeader string   // header with the client IP set by the proxy; empty = TCP peer
}

// Load reads the settings with getenv (os.Getenv in production).
func Load(getenv func(string) string) (Config, error) {
	cfg := Config{DatabaseURL: getenv("DATABASE_URL"), Port: 8080, RatePerMinute: 60}
	if cfg.DatabaseURL == "" {
		return Config{}, errors.New("DATABASE_URL is not set")
	}
	if p := getenv("PORT"); p != "" {
		n, err := strconv.Atoi(p)
		if err != nil || n < 1 || n > 65535 {
			return Config{}, fmt.Errorf("PORT must be a number from 1 to 65535, got %q", p)
		}
		cfg.Port = n
	}
	if v := getenv("RATE_LIMIT_PER_MINUTE"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 0 || n > 100000 {
			return Config{}, fmt.Errorf("RATE_LIMIT_PER_MINUTE must be a number from 0 to 100000, got %q", v)
		}
		cfg.RatePerMinute = n
	}
	cfg.ClientIPHeader = strings.TrimSpace(getenv("CLIENT_IP_HEADER"))
	for _, o := range strings.Split(getenv("CORS_ORIGINS"), ",") {
		o = strings.TrimSpace(o)
		if o == "" {
			continue
		}
		u, err := url.Parse(o)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.Path != "" || u.RawQuery != "" {
			return Config{}, fmt.Errorf("CORS_ORIGINS entry %q must be an origin like https://app.example.com (no path, no *)", o)
		}
		cfg.CORSOrigins = append(cfg.CORSOrigins, o)
	}
	return cfg, nil
}
