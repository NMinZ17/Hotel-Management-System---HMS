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
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_use_tls: bool = True
    require_email_otp: bool | None = None
    rate_limit_otp_per_min: int = 5
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_timeout_seconds: float = 10.0
    rate_limit_chat_per_min: int = 20

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def smtp_configured(self) -> bool:
        return bool(self.smtp_host.strip())

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key.strip())

    @property
    def is_email_otp_required(self) -> bool:
        if self.require_email_otp is not None:
            return self.require_email_otp
        return self.smtp_configured

    @classmethod
    def from_environment(cls) -> "Settings":
        # Existing environment variables take precedence over backend/.env.
        load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)
        origins = os.getenv("CORS_ORIGINS")
        smtp_user = os.getenv("SMTP_USER", "").strip()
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
            smtp_host=os.getenv("SMTP_HOST", "").strip(),
            smtp_port=int(os.getenv("SMTP_PORT", "587")),
            smtp_user=smtp_user,
            smtp_password=os.getenv("SMTP_PASSWORD", "").strip(),
            smtp_from=os.getenv("SMTP_FROM", "").strip() or smtp_user or "no-reply@hms.local",
            smtp_use_tls=_parse_bool(os.getenv("SMTP_USE_TLS"), True),
            require_email_otp=(
                _parse_bool(os.getenv("HMS_REQUIRE_EMAIL_OTP"), False)
                if os.getenv("HMS_REQUIRE_EMAIL_OTP") is not None
                else None
            ),
            rate_limit_otp_per_min=max(
                0, int(os.getenv("HMS_RATE_LIMIT_OTP_PER_MIN", "5"))
            ),
            gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            gemini_model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite",
            gemini_timeout_seconds=max(
                2.0, min(30.0, float(os.getenv("GEMINI_TIMEOUT_SECONDS", "10")))
            ),
            rate_limit_chat_per_min=max(
                0, int(os.getenv("HMS_RATE_LIMIT_CHAT_PER_MIN", "20"))
            ),
            cors_origins=(
                tuple(origin.strip() for origin in origins.split(",") if origin.strip())
                if origins is not None
                else cls().cors_origins
            ),
        )
