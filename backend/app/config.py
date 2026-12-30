import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class Settings:
    database_url: str = ""
    cors_origins: tuple[str, ...] = (
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    )

    auth_secret: str = ""
    token_ttl_seconds: int = 8 * 3600
    app_env: str = "development"
    release_version: str = "1.0.0"
    commit_sha: str = "local"
    public_read_only: bool = False
    rate_limit_login_per_min: int = 0

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @classmethod
    def from_environment(cls) -> "Settings":
        # Existing environment variables take precedence over backend/.env.
        load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)
        origins = os.getenv("CORS_ORIGINS")
        return cls(
            database_url=os.getenv("DATABASE_URL", "").strip(),
            auth_secret=os.getenv("AUTH_SECRET", "").strip(),
            token_ttl_seconds=int(os.getenv("TOKEN_TTL_SECONDS", "28800")),
            app_env=os.getenv("HMS_ENV", "development").strip().lower() or "development",
            release_version=os.getenv("HMS_RELEASE_VERSION", "1.0.0").strip() or "1.0.0",
            commit_sha=os.getenv("HMS_COMMIT_SHA", "local").strip() or "local",
            public_read_only=_parse_bool(os.getenv("HMS_PUBLIC_READONLY"), False),
            rate_limit_login_per_min=max(
                0, int(os.getenv("HMS_RATE_LIMIT_LOGIN_PER_MIN", "0"))
            ),
            cors_origins=(
                tuple(origin.strip() for origin in origins.split(",") if origin.strip())
                if origins is not None
                else cls().cors_origins
            ),
        )
