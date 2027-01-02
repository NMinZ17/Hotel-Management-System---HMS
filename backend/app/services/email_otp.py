"""Email OTP generation, HMAC-SHA256 hashing, SMTP delivery and verification."""

from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import hashlib
import hmac
import logging
import secrets
import smtplib

from app.config import Settings
from app.errors import ApiError, invalid

OTP_TTL_SECONDS = 300       # 5 phút
OTP_RESEND_COOLDOWN_SEC = 60
OTP_MAX_ATTEMPTS = 5
_FALLBACK_HMAC_KEY = "hms-dev-otp-key-only"

logger = logging.getLogger("hms.email_otp")


def _hmac_key(secret: str) -> bytes:
    key = secret.strip() or _FALLBACK_HMAC_KEY
    return key.encode("utf-8")


def _hash_otp(email: str, code: str, secret: str = "", salt: str | None = None) -> str:
    """Hash OTP with random salt and HMAC-SHA256 keyed by AUTH_SECRET."""
    salt_hex = salt or secrets.token_hex(16)
    msg = f"{salt_hex}:{email.strip().lower()}:{code.strip()}".encode("utf-8")
    digest = hmac.new(_hmac_key(secret), msg, hashlib.sha256).hexdigest()
    return f"{salt_hex}:{digest}"


def _verify_otp_hash(email: str, code: str, stored_hash: str, secret: str = "") -> bool:
    try:
        salt_hex, expected_digest = stored_hash.split(":", 1)
    except ValueError:
        return False
    msg = f"{salt_hex}:{email.strip().lower()}:{code.strip()}".encode("utf-8")
    actual_digest = hmac.new(_hmac_key(secret), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected_digest, actual_digest)


def send_email_message(
    settings: Settings, to_email: str, otp_code: str, purpose: str = "REGISTER"
) -> str:
    """Send OTP via SMTP outside any DB transaction."""
    if not settings.smtp_configured:
        if settings.is_production:
            raise ApiError(
                503,
                "SMTP_NOT_CONFIGURED",
                "Máy chủ chưa cấu hình dịch vụ gửi email OTP.",
            )
        logger.warning(
            "DEV_EMAIL_OTP purpose=%s to=%s code=%s (SMTP_HOST chưa cấu hình)",
            purpose,
            to_email,
            otp_code,
        )
        return "DEV_LOG"

    title = (
        "xác minh đăng ký tài khoản"
        if purpose == "REGISTER"
        else "đặt lại mật khẩu"
    )
    msg = EmailMessage()
    msg["Subject"] = f"Mã OTP {title} HMS"
    msg["From"] = settings.smtp_from
    msg["To"] = to_email
    msg.set_content(
        f"Xin chào,\n\n"
        f"Mã OTP {title} HMS của bạn là: {otp_code}\n"
        f"Mã có hiệu lực trong 5 phút. Vui lòng không chia sẻ mã này cho người khác.\n\n"
        f"Trân trọng,\nHMS Hotel"
    )

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
            if settings.smtp_use_tls:
                server.starttls()
            if settings.smtp_user and settings.smtp_password:
                server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg)
    except Exception as exc:
        logger.error("SMTP_SEND_FAILED to=%s error=%s", to_email, type(exc).__name__)
        raise ApiError(
            503,
            "EMAIL_SEND_FAILED",
            "Không thể gửi email mã OTP lúc này. Vui lòng thử lại sau.",
        ) from exc
    return "SMTP"


def prepare_register_otp(connection, email: str, settings: Settings) -> tuple[dict, str | None]:
    """Check cooldown under advisory lock, invalidate old OTPs, store new salted HMAC OTP.

    Does NOT reveal whether `email` is already registered (prevents user enumeration)
    and returns `(public_response, plaintext_otp_to_send)` so SMTP I/O runs outside the DB tx.
    """
    normalized = email.strip().lower()
    connection.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"otp:{normalized}",))

    exists = connection.execute(
        "SELECT 1 FROM app_user WHERE lower(email) = %s", (normalized,)
    ).fetchone()
    if exists:
        return (
            {
                "email": normalized,
                "expires_in_seconds": OTP_TTL_SECONDS,
                "delivery": "ACCEPTED",
                "message": "Nếu email hợp lệ và chưa đăng ký, mã OTP đã được gửi.",
                "dev_otp": None,
            },
            None,
        )

    recent = connection.execute(
        """
        SELECT created_at
        FROM email_otp
        WHERE lower(email) = %s AND purpose = 'REGISTER' AND verified_at IS NULL
        ORDER BY otp_id DESC
        LIMIT 1
        """,
        (normalized,),
    ).fetchone()
    now = datetime.now(timezone.utc)
    if recent is not None:
        created_at = recent["created_at"]
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        elapsed = (now - created_at).total_seconds()
        if elapsed < OTP_RESEND_COOLDOWN_SEC:
            wait_sec = max(1, int(OTP_RESEND_COOLDOWN_SEC - elapsed))
            raise ApiError(
                429,
                "OTP_COOLDOWN",
                f"Vui lòng đợi {wait_sec} giây trước khi yêu cầu gửi lại mã OTP.",
            )

    connection.execute(
        """
        UPDATE email_otp
        SET expires_at = now()
        WHERE lower(email) = %s AND purpose = 'REGISTER'
          AND verified_at IS NULL AND expires_at > now()
        """,
        (normalized,),
    )

    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    otp_hash = _hash_otp(normalized, otp_code, settings.auth_secret)
    expires_at = now + timedelta(seconds=OTP_TTL_SECONDS)

    connection.execute(
        """
        INSERT INTO email_otp (email, purpose, otp_hash, expires_at, attempts, created_at)
        VALUES (%s, 'REGISTER', %s, %s, 0, now())
        """,
        (normalized, otp_hash, expires_at),
    )

    return (
        {
            "email": normalized,
            "expires_in_seconds": OTP_TTL_SECONDS,
            "delivery": "SMTP" if settings.smtp_configured else "DEV_LOG",
            "message": "Nếu email hợp lệ và chưa đăng ký, mã OTP đã được gửi.",
            "dev_otp": None,
        },
        otp_code,
    )


def verify_register_otp(connection, email: str, otp_code: str, secret: str = "") -> None:
    """Verify the latest unverified REGISTER OTP for `email` and mark it verified."""
    normalized = email.strip().lower()

    row = connection.execute(
        """
        SELECT otp_id, otp_hash, expires_at, attempts
        FROM email_otp
        WHERE lower(email) = %s AND purpose = 'REGISTER' AND verified_at IS NULL
        ORDER BY otp_id DESC
        LIMIT 1
        FOR UPDATE
        """,
        (normalized,),
    ).fetchone()
    if row is None:
        raise invalid("OTP_REQUIRED", "Chưa có mã OTP hợp lệ. Vui lòng bấm gửi mã OTP trước.")

    now = datetime.now(timezone.utc)
    expires_at = row["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if now > expires_at:
        raise invalid("OTP_EXPIRED", "Mã OTP đã hết hạn. Vui lòng yêu cầu gửi mã mới.")

    if row["attempts"] >= OTP_MAX_ATTEMPTS:
        raise invalid(
            "OTP_LOCKED",
            "Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng yêu cầu gửi mã mới.",
        )

    if not _verify_otp_hash(normalized, otp_code, row["otp_hash"], secret):
        connection.execute(
            "UPDATE email_otp SET attempts = attempts + 1 WHERE otp_id = %s",
            (row["otp_id"],),
        )
        connection.commit()
        remaining = max(0, OTP_MAX_ATTEMPTS - (row["attempts"] + 1))
        raise invalid(
            "OTP_INVALID",
            f"Mã OTP không đúng. Bạn còn {remaining} lần thử.",
        )

    connection.execute(
        "UPDATE email_otp SET verified_at = now() WHERE otp_id = %s",
        (row["otp_id"],),
    )

def prepare_reset_password_otp(connection, email: str, settings: Settings) -> tuple[dict, str | None]:
    """Tạo OTP đặt lại mật khẩu (không tiết lộ email có tồn tại hay không)."""
    normalized = email.strip().lower()
    connection.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"otp_reset:{normalized}",))

    user = connection.execute(
        "SELECT 1 FROM app_user WHERE lower(email) = %s AND is_active IS TRUE",
        (normalized,),
    ).fetchone()
    if user is None:
        return (
            {
                "email": normalized,
                "expires_in_seconds": OTP_TTL_SECONDS,
                "delivery": "ACCEPTED",
                "message": "Nếu email tồn tại trong hệ thống, mã OTP đặt lại mật khẩu đã được gửi.",
                "dev_otp": None,
            },
            None,
        )

    recent = connection.execute(
        """
        SELECT created_at
        FROM email_otp
        WHERE lower(email) = %s AND purpose = 'RESET_PASSWORD' AND verified_at IS NULL
        ORDER BY otp_id DESC
        LIMIT 1
        """,
        (normalized,),
    ).fetchone()
    now = datetime.now(timezone.utc)
    if recent is not None:
        created_at = recent["created_at"]
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        elapsed = (now - created_at).total_seconds()
        if elapsed < OTP_RESEND_COOLDOWN_SEC:
            wait_sec = max(1, int(OTP_RESEND_COOLDOWN_SEC - elapsed))
            raise ApiError(
                429,
                "OTP_COOLDOWN",
                f"Vui lòng đợi {wait_sec} giây trước khi yêu cầu gửi lại mã OTP.",
            )

    connection.execute(
        """
        UPDATE email_otp
        SET expires_at = now()
        WHERE lower(email) = %s AND purpose = 'RESET_PASSWORD'
          AND verified_at IS NULL AND expires_at > now()
        """,
        (normalized,),
    )

    otp_code = f"{secrets.randbelow(1_000_000):06d}"
    otp_hash = _hash_otp(normalized, otp_code, settings.auth_secret)
    expires_at = now + timedelta(seconds=OTP_TTL_SECONDS)

    connection.execute(
        """
        INSERT INTO email_otp (email, purpose, otp_hash, expires_at, attempts, created_at)
        VALUES (%s, 'RESET_PASSWORD', %s, %s, 0, now())
        """,
        (normalized, otp_hash, expires_at),
    )

    return (
        {
            "email": normalized,
            "expires_in_seconds": OTP_TTL_SECONDS,
            "delivery": "SMTP" if settings.smtp_configured else "DEV_LOG",
            "message": "Nếu email tồn tại trong hệ thống, mã OTP đặt lại mật khẩu đã được gửi.",
            "dev_otp": None,
        },
        otp_code,
    )


def verify_reset_password_otp(connection, email: str, otp_code: str, secret: str = "") -> None:
    """Xác minh OTP RESET_PASSWORD mới nhất và đánh dấu đã dùng."""
    normalized = email.strip().lower()
    row = connection.execute(
        """
        SELECT otp_id, otp_hash, expires_at, attempts
        FROM email_otp
        WHERE lower(email) = %s AND purpose = 'RESET_PASSWORD' AND verified_at IS NULL
        ORDER BY otp_id DESC
        LIMIT 1
        FOR UPDATE
        """,
        (normalized,),
    ).fetchone()
    if row is None:
        raise invalid("OTP_REQUIRED", "Chưa có mã OTP hợp lệ. Vui lòng bấm gửi mã OTP trước.")

    now = datetime.now(timezone.utc)
    expires_at = row["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if now > expires_at:
        raise invalid("OTP_EXPIRED", "Mã OTP đã hết hạn. Vui lòng yêu cầu gửi mã mới.")

    if row["attempts"] >= OTP_MAX_ATTEMPTS:
        raise invalid(
            "OTP_LOCKED",
            "Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng yêu cầu gửi mã mới.",
        )

    if not _verify_otp_hash(normalized, otp_code, row["otp_hash"], secret):
        connection.execute(
            "UPDATE email_otp SET attempts = attempts + 1 WHERE otp_id = %s",
            (row["otp_id"],),
        )
        connection.commit()
        remaining = max(0, OTP_MAX_ATTEMPTS - (row["attempts"] + 1))
        raise invalid("OTP_INVALID", f"Mã OTP không đúng. Bạn còn {remaining} lần thử.")

    connection.execute(
        "UPDATE email_otp SET verified_at = now() WHERE otp_id = %s",
        (row["otp_id"],),
    )