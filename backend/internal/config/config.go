// Package config reads the API settings from the environment.
package config

import (
	"errors"
	"fmt"
	"strconv"
)

// Config holds the API settings. DatabaseURL is a secret: never log it.
type Config struct {
	DatabaseURL string
	Port        int
}

// Load reads the settings with getenv (os.Getenv in production).
func Load(getenv func(string) string) (Config, error) {
	cfg := Config{DatabaseURL: getenv("DATABASE_URL"), Port: 8080}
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
	return cfg, nil
}
