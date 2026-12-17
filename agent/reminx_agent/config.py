"""Settings from environment variables. No secrets are read here."""

import os
from dataclasses import dataclass

DEFAULT_API_URL = "https://api-production-3e0814a7.up.railway.app"


@dataclass(frozen=True)
class Config:
    api_url: str = DEFAULT_API_URL
    http_timeout_s: float = 10.0
    model: str = "claude-opus-5-5"


def load() -> Config:
    return Config(
        api_url=os.environ.get("REMINX_API_URL", DEFAULT_API_URL).rstrip("/"),
        http_timeout_s=float(os.environ.get("REMINX_HTTP_TIMEOUT_S", "10")),
        model=os.environ.get("REMINX_AGENT_MODEL", "claude-opus-5-5"),
    )
