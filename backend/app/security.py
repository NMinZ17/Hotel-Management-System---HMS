"""Password hashing (scrypt), signed access tokens (HS256), token revocation and rate limiting."""

import base64
import hashlib
import hmac
import json
import secrets
import threading
import time
from collections import defaultdict, deque

_SCRYPT_N = 2**14
_SCRYPT_R = 8
_SCRYPT_P = 1

_REVOKED_LOCK = threading.Lock()
_REVOKED_JTIS: dict[str, int] = {}

_RATE_LOCK = threading.Lock()
_LOGIN_HITS: dict[str, deque[float]] = defaultdict(deque)
_OTP_HITS: dict[str, deque[float]] = defaultdict(deque)
_OTP_COOLDOWN: dict[str, float] = {}
_CHAT_HITS: dict[str, deque[float]] = defaultdict(deque)


def _b64e(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64d(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P
    )
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${_b64e(salt)}${_b64e(digest)}"


def verify_password(password: str, stored: str | None) -> bool:
    """False for any malformed hash (for example the seed's placeholder)."""
    try:
        scheme, n, r, p, salt, digest = (stored or "").split("$")
        if scheme != "scrypt":
            return False
        expected = _b64d(digest)
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=_b64d(salt),
            n=int(n),
            r=int(r),
            p=int(p),
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(actual, expected)


def is_secret_usable(secret: str, is_production: bool = False) -> bool:
    """Reject empty secrets everywhere, and weak/placeholder secrets in production."""
    if not secret:
        return False
    if is_production:
        if len(secret) < 32 or secret.upper().startswith("CHANGE_ME"):
            return False
    return True


def create_token(user_id: int, secret: str, ttl_seconds: int, now: float | None = None) -> str:
    issued = int(now if now is not None else time.time())
    jti = secrets.token_hex(12)
    header = _b64e(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = _b64e(
        json.dumps(
            {
                "sub": str(user_id),
                "jti": jti,
                "iat": issued,
                "exp": issued + ttl_seconds,
            }
        ).encode()
    )
    signature = hmac.new(secret.encode(), f"{header}.{payload}".encode(), hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64e(signature)}"


def decode_token_claims(
    token: str, secret: str, now: float | None = None
) -> tuple[int, str | None, int] | None:
    """Return `(user_id, jti, exp)` for a valid, unexpired token, else None."""
    try:
        header, payload, signature = token.split(".")
        expected = hmac.new(
            secret.encode(), f"{header}.{payload}".encode(), hashlib.sha256
        ).digest()
        if not hmac.compare_digest(expected, _b64d(signature)):
            return None
        if json.loads(_b64d(header)).get("alg") != "HS256":
            return None
        claims = json.loads(_b64d(payload))
        exp = int(claims["exp"])
        if exp <= (now if now is not None else time.time()):
            return None
        jti = claims.get("jti")
        return int(claims["sub"]), (str(jti) if jti is not None else None), exp
    except (ValueError, KeyError, TypeError):
        return None


def decode_token(token: str, secret: str, now: float | None = None) -> int | None:
    """Return the user id for a valid, unexpired token, else None."""
    decoded = decode_token_claims(token, secret, now=now)
    return decoded[0] if decoded is not None else None


def revoke_token(jti: str | None, exp: int, now: float | None = None) -> None:
    """Record a revoked token ID until its natural expiration."""
    if not jti:
        return
    ts = int(now if now is not None else time.time())
    with _REVOKED_LOCK:
        expired = [k for k, v in _REVOKED_JTIS.items() if v <= ts]
        for k in expired:
            del _REVOKED_JTIS[k]
        if exp > ts:
            _REVOKED_JTIS[jti] = exp


def is_token_revoked(jti: str | None, now: float | None = None) -> bool:
    if not jti:
        return False
    ts = int(now if now is not None else time.time())
    with _REVOKED_LOCK:
        exp = _REVOKED_JTIS.get(jti)
        if exp is None:
            return False
        if exp <= ts:
            del _REVOKED_JTIS[jti]
            return False
        return True


def clear_revoked_tokens() -> None:
    with _REVOKED_LOCK:
        _REVOKED_JTIS.clear()


def allow_login_attempt(client_key: str, limit_per_min: int, now: float | None = None) -> bool:
    """Sliding-window rate limiter for authentication attempts (0 disables)."""
    if limit_per_min <= 0:
        return True
    ts = now if now is not None else time.time()
    cutoff = ts - 60.0
    with _RATE_LOCK:
        bucket = _LOGIN_HITS[client_key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit_per_min:
            return False
        bucket.append(ts)
        return True


def allow_otp_attempt(client_key: str, limit_per_min: int, now: float | None = None) -> bool:
    """Sliding-window rate limiter for OTP send/verify requests (0 disables)."""
    if limit_per_min <= 0:
        return True
    ts = now if now is not None else time.time()
    cutoff = ts - 60.0
    with _RATE_LOCK:
        bucket = _OTP_HITS[client_key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit_per_min:
            return False
        bucket.append(ts)
        return True


def allow_chat_attempt(client_key: str, limit_per_min: int, now: float | None = None) -> bool:
    """Sliding-window rate limiter for chatbot queries (0 disables)."""
    if limit_per_min <= 0:
        return True
    ts = now if now is not None else time.time()
    cutoff = ts - 60.0
    with _RATE_LOCK:
        bucket = _CHAT_HITS[client_key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit_per_min:
            return False
        bucket.append(ts)
        return True


def check_otp_cooldown(key: str, cooldown_seconds: int, now: float | None = None) -> int:
    """Enforce uniform per-email OTP resend cooldown regardless of account existence.

    Returns 0 when allowed (recording the current timestamp), or wait_seconds >= 1.
    """
    if cooldown_seconds <= 0:
        return 0
    ts = now if now is not None else time.time()
    with _RATE_LOCK:
        expired = [k for k, last in _OTP_COOLDOWN.items() if ts - last >= cooldown_seconds]
        for k in expired:
            del _OTP_COOLDOWN[k]
        last = _OTP_COOLDOWN.get(key)
        if last is not None and (ts - last) < cooldown_seconds:
            return max(1, int(cooldown_seconds - (ts - last)))
        _OTP_COOLDOWN[key] = ts
        return 0


def clear_otp_cooldown(key: str) -> None:
    with _RATE_LOCK:
        _OTP_COOLDOWN.pop(key, None)


def clear_rate_limits() -> None:
    with _RATE_LOCK:
        _LOGIN_HITS.clear()
        _OTP_HITS.clear()
        _OTP_COOLDOWN.clear()
        _CHAT_HITS.clear()
