import logging

from fastapi import APIRouter, Depends, Request

from app.db import get_db, get_tx
from app.deps import CurrentUser, client_ip, current_user, load_user
from app.errors import ApiError, conflict, unauthorized
from app.schemas import (
    ForgotPasswordSendOtpRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterOtpConfigOut,
    RegisterRequest,
    RegisterWithOtpRequest,
    ResetPasswordCompleteRequest,
    SendRegisterOtpOut,
    SendRegisterOtpRequest,
    TokenOut,
    UserOut,
)
from app.security import (
    allow_login_attempt,
    allow_otp_attempt,
    check_otp_cooldown,
    clear_otp_cooldown,
    create_token,
    hash_password,
    is_secret_usable,
    revoke_token,
    verify_password,
)
from app.services.booking import ID_LOCK, next_id
from app.services.email_otp import (
    OTP_RESEND_COOLDOWN_SEC,
    prepare_register_otp,
    prepare_reset_password_otp,
    send_email_message,
    verify_register_otp,
    verify_reset_password_otp,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])
security_logger = logging.getLogger("hms.security")

# Verifying against a fixed hash keeps unknown-email timing close to wrong-password.
_DUMMY_HASH = hash_password("not-a-real-password")


def _user_out(user: CurrentUser) -> UserOut:
    return UserOut(
        user_id=user.user_id,
        email=user.email,
        roles=sorted(user.roles),
        guest_id=user.guest_id,
        employee_id=user.employee_id,
        full_name=user.full_name,
        phone=user.phone,
    )


def _secret(request: Request) -> str:
    settings = request.app.state.settings
    secret = settings.auth_secret
    if not is_secret_usable(secret, is_production=settings.is_production):
        raise ApiError(
            503, "AUTH_NOT_CONFIGURED", "Máy chủ chưa cấu hình AUTH_SECRET hợp lệ để đăng nhập."
        )
    return secret


def _create_guest_account(connection, email: str, password: str, full_name: str, phone: str) -> CurrentUser:
    password_hash = hash_password(password)
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    exists = connection.execute(
        "SELECT 1 FROM app_user WHERE lower(email) = %s", (email,)
    ).fetchone()
    if exists:
        raise conflict("EMAIL_TAKEN", "Email này đã được đăng ký.")
    role = connection.execute("SELECT role_id FROM role WHERE code = 'GUEST'").fetchone()
    if role is None:
        raise ApiError(503, "ROLE_MISSING", "Hệ thống chưa có vai trò GUEST.")
    user_id = next_id(connection, "app_user", "user_id")
    guest_id = next_id(connection, "guest", "guest_id")
    connection.execute(
        "INSERT INTO app_user (user_id, email, password_hash, is_active, created_at) "
        "VALUES (%s, %s, %s, TRUE, now())",
        (user_id, email, password_hash),
    )
    connection.execute(
        "INSERT INTO user_role (user_id, role_id) VALUES (%s, %s)",
        (user_id, role["role_id"]),
    )
    connection.execute(
        "INSERT INTO guest (guest_id, user_id, full_name, phone, email) "
        "VALUES (%s, %s, %s, %s, %s)",
        (guest_id, user_id, full_name, phone, email),
    )
    return load_user(connection, user_id)


@router.get(
    "/register/otp-config",
    response_model=RegisterOtpConfigOut,
    summary="Kiểm tra máy chủ có bật xác minh Email OTP khi đăng ký hay không",
)
def register_otp_config(request: Request) -> RegisterOtpConfigOut:
    settings = request.app.state.settings
    return RegisterOtpConfigOut(
        otp_required=settings.is_email_otp_required,
        smtp_configured=settings.smtp_configured,
    )


@router.post(
    "/register/send-otp",
    response_model=SendRegisterOtpOut,
    summary="Gửi mã OTP 6 chữ số qua email trước khi đăng ký",
)
def send_register_otp(body: SendRegisterOtpRequest, request: Request) -> SendRegisterOtpOut:
    settings = request.app.state.settings
    ip = client_ip(request)
    if not allow_otp_attempt(f"send:{ip}", settings.rate_limit_otp_per_min):
        security_logger.warning("AUTH_OTP_RATE_LIMITED ip=%s", ip)
        raise ApiError(429, "RATE_LIMITED", "Bạn yêu cầu gửi mã OTP quá nhiều lần. Vui lòng thử lại sau 1 phút.")
    # Kiểm tra cấu hình SMTP trước khi truy vấn app_user để không tạo kênh dò tài khoản (503 vs 200)
    if settings.is_production and not settings.smtp_configured:
        raise ApiError(
            503,
            "SMTP_NOT_CONFIGURED",
            "Máy chủ chưa cấu hình dịch vụ gửi email OTP.",
        )
    with get_tx(request) as connection:
        result, otp_code = prepare_register_otp(connection, body.email, settings)
    # Gửi SMTP ngoài transaction DB để không giữ kết nối PostgreSQL khi chờ mạng
    internal_delivery = "ACCEPTED"
    if otp_code is not None:
        internal_delivery = send_email_message(settings, result["email"], otp_code)
        if internal_delivery == "DEV_LOG" and not settings.is_production:
            result["dev_otp"] = otp_code
    # Giữ đồng nhất delivery="ACCEPTED" trong response để tránh lộ email đã tồn tại (user enumeration)
    result["delivery"] = "ACCEPTED"
    security_logger.info(
        "AUTH_REGISTER_OTP_SENT delivery=%s ip=%s",
        internal_delivery,
        ip,
    )
    return SendRegisterOtpOut(**result)


@router.post(
    "/register/complete",
    response_model=UserOut,
    status_code=201,
    summary="Xác minh mã OTP email và hoàn tất đăng ký tài khoản khách",
)
def register_complete(body: RegisterWithOtpRequest, request: Request) -> UserOut:
    settings = request.app.state.settings
    ip = client_ip(request)
    if not allow_otp_attempt(f"verify:{ip}", max(10, settings.rate_limit_otp_per_min * 2)):
        security_logger.warning("AUTH_OTP_VERIFY_RATE_LIMITED ip=%s", ip)
        raise ApiError(429, "RATE_LIMITED", "Bạn thử xác minh OTP quá nhiều lần. Vui lòng thử lại sau 1 phút.")
    email = body.email.lower()
    with get_tx(request) as connection:
        verify_register_otp(connection, email, body.otp_code, settings.auth_secret)
        user = _create_guest_account(connection, email, body.password, body.full_name, body.phone)
    security_logger.info("AUTH_REGISTER_OTP_OK user_id=%s ip=%s", user.user_id, ip)
    return _user_out(user)


@router.post("/register", response_model=UserOut, status_code=201, summary="Đăng ký tài khoản khách")
def register(body: RegisterRequest, request: Request) -> UserOut:
    settings = request.app.state.settings
    if settings.is_email_otp_required:
        raise ApiError(
            403,
            "OTP_REQUIRED",
            "Hệ thống yêu cầu xác minh mã OTP qua email. Vui lòng dùng /api/auth/register/send-otp và /api/auth/register/complete.",
        )
    email = body.email.lower()
    with get_tx(request) as connection:
        user = _create_guest_account(connection, email, body.password, body.full_name, body.phone)
    security_logger.info("AUTH_REGISTER_OK user_id=%s ip=%s", user.user_id, client_ip(request))
    return _user_out(user)


@router.post("/login", response_model=TokenOut, summary="Đăng nhập, nhận access token")
def login(body: LoginRequest, request: Request) -> TokenOut:
    settings = request.app.state.settings
    ip = client_ip(request)
    if not allow_login_attempt(ip, settings.rate_limit_login_per_min):
        security_logger.warning("AUTH_RATE_LIMITED ip=%s", ip)
        raise ApiError(429, "RATE_LIMITED", "Bạn thao tác đăng nhập quá nhiều lần. Vui lòng thử lại sau 1 phút.")
    secret = _secret(request)
    with get_db(request) as connection:
        row = connection.execute(
            "SELECT user_id, password_hash FROM app_user "
            "WHERE lower(email) = %s ORDER BY user_id LIMIT 1",
            (body.email.lower(),),
        ).fetchone()
        stored = row["password_hash"] if row else _DUMMY_HASH
        valid = verify_password(body.password, stored) and row is not None
        user = load_user(connection, row["user_id"]) if valid else None
    if user is None:
        security_logger.warning("AUTH_LOGIN_FAILED ip=%s", ip)
        raise unauthorized("Email hoặc mật khẩu không đúng.")
    ttl = settings.token_ttl_seconds
    security_logger.info("AUTH_LOGIN_OK user_id=%s ip=%s", user.user_id, ip)
    return TokenOut(
        access_token=create_token(user.user_id, secret, ttl),
        expires_in=ttl,
        user=_user_out(user),
    )


@router.post("/logout", summary="Đăng xuất và thu hồi access token hiện tại")
def logout(request: Request, user: CurrentUser = Depends(current_user)) -> dict[str, bool]:
    revoke_token(user.token_jti, user.token_exp)
    security_logger.info("AUTH_LOGOUT user_id=%s ip=%s", user.user_id, client_ip(request))
    return {"logged_out": True}


@router.get("/me", response_model=UserOut, summary="Thông tin tài khoản đang đăng nhập")
def me(user: CurrentUser = Depends(current_user)) -> UserOut:
    return _user_out(user)


@router.patch("/me", response_model=UserOut, summary="Cập nhật thông tin cá nhân")
def update_me(
    body: ProfileUpdateRequest,
    request: Request,
    user: CurrentUser = Depends(current_user),
) -> UserOut:
    with get_tx(request) as connection:
        if user.guest_id is not None:
            if body.phone is not None:
                connection.execute(
                    "UPDATE guest SET full_name = %s, phone = %s WHERE guest_id = %s",
                    (body.full_name, body.phone, user.guest_id),
                )
            else:
                connection.execute(
                    "UPDATE guest SET full_name = %s WHERE guest_id = %s",
                    (body.full_name, user.guest_id),
                )
        elif user.employee_id is not None:
            connection.execute(
                "UPDATE employee SET full_name = %s WHERE employee_id = %s",
                (body.full_name, user.employee_id),
            )
        updated = load_user(connection, user.user_id, token_jti=user.token_jti, token_exp=user.token_exp)
    if updated is None:
        raise unauthorized("Tài khoản không tồn tại hoặc đã bị khóa.")
    security_logger.info("AUTH_PROFILE_UPDATED user_id=%s ip=%s", user.user_id, client_ip(request))
    return _user_out(updated)

@router.post(
    "/forgot-password/send-otp",
    response_model=SendRegisterOtpOut,
    summary="Gửi mã OTP 6 chữ số để đặt lại mật khẩu",
)
def forgot_password_send_otp(
    body: ForgotPasswordSendOtpRequest, request: Request
) -> SendRegisterOtpOut:
    settings = request.app.state.settings
    ip = client_ip(request)
    if not allow_otp_attempt(f"reset_send:{ip}", settings.rate_limit_otp_per_min):
        security_logger.warning("AUTH_RESET_OTP_RATE_LIMITED ip=%s", ip)
        raise ApiError(429, "RATE_LIMITED", "Bạn yêu cầu gửi mã OTP quá nhiều lần. Vui lòng thử lại sau 1 phút.")
    # Kiểm tra cấu hình SMTP trước khi truy vấn app_user để tránh user enumeration (503 vs 200)
    if settings.is_production and not settings.smtp_configured:
        raise ApiError(
            503,
            "SMTP_NOT_CONFIGURED",
            "Máy chủ chưa cấu hình dịch vụ gửi email OTP.",
        )
    # Cooldown đồng nhất theo email trước khi kiểm tra tồn tại trong DB
    normalized_email = body.email.lower()
    wait_sec = check_otp_cooldown(f"reset:{normalized_email}", OTP_RESEND_COOLDOWN_SEC)
    if wait_sec > 0:
        raise ApiError(
            429,
            "OTP_COOLDOWN",
            f"Vui lòng đợi {wait_sec} giây trước khi yêu cầu gửi lại mã OTP.",
        )
    with get_tx(request) as connection:
        result, otp_code = prepare_reset_password_otp(connection, normalized_email, settings)
    internal_delivery = "ACCEPTED"
    if otp_code is not None:
        internal_delivery = send_email_message(settings, result["email"], otp_code, purpose="RESET_PASSWORD")
        if internal_delivery == "DEV_LOG" and not settings.is_production:
            result["dev_otp"] = otp_code
    # Luôn giữ delivery="ACCEPTED" đồng nhất để không tiết lộ email có tồn tại hay không
    result["delivery"] = "ACCEPTED"
    security_logger.info("AUTH_RESET_OTP_SENT delivery=%s ip=%s", internal_delivery, ip)
    return SendRegisterOtpOut(**result)


@router.post(
    "/forgot-password/complete",
    summary="Xác minh mã OTP và đặt lại mật khẩu mới",
)
def forgot_password_complete(
    body: ResetPasswordCompleteRequest, request: Request
) -> dict[str, bool]:
    settings = request.app.state.settings
    ip = client_ip(request)
    if not allow_otp_attempt(f"reset_verify:{ip}", max(10, settings.rate_limit_otp_per_min * 2)):
        security_logger.warning("AUTH_RESET_VERIFY_RATE_LIMITED ip=%s", ip)
        raise ApiError(429, "RATE_LIMITED", "Bạn thử xác minh OTP quá nhiều lần. Vui lòng thử lại sau 1 phút.")
    email = body.email.lower()
    new_hash = hash_password(body.new_password)
    with get_tx(request) as connection:
        verify_reset_password_otp(connection, email, body.otp_code, settings.auth_secret)
        updated = connection.execute(
            "UPDATE app_user SET password_hash = %s WHERE lower(email) = %s AND is_active IS TRUE RETURNING user_id",
            (new_hash, email),
        ).fetchone()
        if updated is None:
            raise unauthorized("Tài khoản không tồn tại hoặc đã bị khóa.")
    clear_otp_cooldown(f"reset:{email}")
    security_logger.info("AUTH_PASSWORD_RESET_OK user_id=%s ip=%s", updated["user_id"], ip)
    return {"reset": True}