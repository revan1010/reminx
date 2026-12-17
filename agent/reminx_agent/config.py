"""Settings from environment variables. The API key and AGENT_TOKEN are never printed."""

import os
from dataclasses import dataclass, field

DEFAULT_API_URL = "https://api-production-3e0814a7.up.railway.app"


@dataclass(frozen=True)
class Config:
    api_url: str = DEFAULT_API_URL
    http_timeout_s: float = 10.0
    model: str = "claude-haiku-5-5"
    # Agent service (server.py) only.
    agent_token: str = field(default="", repr=False)  # shared secret with the Go API; never printed
    daily_budget_usd: float = 0.50
    host: str = "::"
    port: int = 8000


ENV_FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")


def load_env_file(path: str = ENV_FILE) -> None:
    """Put ANTHROPIC_API_KEY from agent/.env into the environment, if it is not set.

    The value is never printed or logged. Git ignores .env files.
    """
    if os.environ.get("ANTHROPIC_API_KEY") or not os.path.isfile(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            key, sep, value = line.strip().partition("=")
            if sep and key.strip() == "ANTHROPIC_API_KEY":
                os.environ["ANTHROPIC_API_KEY"] = value.strip().strip("'\"")
                return


def load() -> Config:
    load_env_file()
    return Config(
        api_url=os.environ.get("REMINX_API_URL", DEFAULT_API_URL).rstrip("/"),
        http_timeout_s=float(os.environ.get("REMINX_HTTP_TIMEOUT_S", "10")),
        model=os.environ.get("REMINX_AGENT_MODEL", "claude-haiku-5-5"),
        agent_token=os.environ.get("AGENT_TOKEN", ""),
        daily_budget_usd=float(os.environ.get("AGENT_DAILY_BUDGET_USD", "0.50")),
        host=os.environ.get("HOST", "::"),
        port=int(os.environ.get("PORT", "8000")),
    )
