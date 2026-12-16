package config

import "testing"

func env(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestLoadDefaults(t *testing.T) {
	cfg, err := Load(env(map[string]string{"DATABASE_URL": "postgres://x"}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != 8080 {
		t.Fatalf("port = %d, want 8080", cfg.Port)
	}
}

func TestLoadNeedsDatabaseURL(t *testing.T) {
	if _, err := Load(env(nil)); err == nil {
		t.Fatal("want error when DATABASE_URL is missing")
	}
}

func TestLoadPort(t *testing.T) {
	cfg, err := Load(env(map[string]string{"DATABASE_URL": "postgres://x", "PORT": "9000"}))
	if err != nil || cfg.Port != 9000 {
		t.Fatalf("got %d, %v", cfg.Port, err)
	}
	for _, bad := range []string{"abc", "0", "70000", "-1"} {
		if _, err := Load(env(map[string]string{"DATABASE_URL": "postgres://x", "PORT": bad})); err == nil {
			t.Errorf("PORT=%q: want error", bad)
		}
	}
}
