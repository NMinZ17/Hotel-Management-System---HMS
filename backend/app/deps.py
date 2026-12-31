"""Current-user dependency and granular RBAC role checks, enforced at the API layer."""

import logging
from dataclasses import dataclass, field

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.db import get_db
from app.errors import forbidden, unauthorized
from app.security import decode_token_claims, is_token_revoked

security_logger = logging.getLogger("hms.security")

STAFF_ROLES = frozenset(
    {"ADMIN", "RECEPTION", "HOUSEKEEPING", "MAINTENANCE", "ACCOUNTANT", "STAFF"}
)
SUPERVISOR_ROLES = frozenset({"ADMIN", "RECEPTION", "MANAGER"})
RECEPTION_ROLES = frozenset({"ADMIN", "RECEPTION", "STAFF"})
BILLING_ROLES = frozenset({"ADMIN", "RECEPTION", "ACCOUNTANT", "STAFF"})

_bearer = HTTPBearer(auto_error=False)


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@dataclass(frozen=True)
class CurrentUser:
    user_id: int
    email: str
    roles: frozenset[str] = field(default_factory=frozenset)
    guest_id: int | None = None
    employee_id: int | None = None
    full_name: str | None = None
    phone: str | None = None
    token_jti: str | None = None
    token_exp: int = 0

    @property
    def is_staff(self) -> bool:
        return bool(self.roles & STAFF_ROLES)

    @property
    def is_supervisor(self) -> bool:
        return bool(self.roles & SUPERVISOR_ROLES)

    @property
    def is_reception_or_admin(self) -> bool:
        return bool(self.roles & RECEPTION_ROLES)

    @property
    def is_billing_staff(self) -> bool:
        return bool(self.roles & BILLING_ROLES)

    @property
    def is_admin(self) -> bool:
        return "ADMIN" in self.roles


USER_SQL = """
    SELECT u.user_id, u.email, u.is_active,
           g.guest_id, g.full_name AS guest_name, g.phone AS guest_phone,
           e.employee_id, e.full_name AS employee_name,
           COALESCE(
               (SELECT array_agg(r.code ORDER BY r.code)
                FROM user_role ur JOIN role r ON r.role_id = ur.role_id
                WHERE ur.user_id = u.user_id), ARRAY[]::varchar[]
           ) AS roles
    FROM app_user u
    LEFT JOIN guest g ON g.user_id = u.user_id
    LEFT JOIN employee e ON e.user_id = u.user_id AND e.is_active IS TRUE
    WHERE u.user_id = %(user_id)s
    ORDER BY g.guest_id, e.employee_id
    LIMIT 1
"""


def load_user(
    connection,
    user_id: int,
    token_jti: str | None = None,
    token_exp: int = 0,
) -> CurrentUser | None:
    row = connection.execute(USER_SQL, {"user_id": user_id}).fetchone()
    if row is None or row["is_active"] is not True:
        return None
    return CurrentUser(
        user_id=row["user_id"],
        email=row["email"],
        roles=frozenset(row["roles"]),
        guest_id=row["guest_id"],
        employee_id=row["employee_id"],
        full_name=row["guest_name"] or row["employee_name"],
        phone=row["guest_phone"],
        token_jti=token_jti,
        token_exp=token_exp,
    )


def current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> CurrentUser:
    if credentials is None:
        raise unauthorized()
    secret = request.app.state.settings.auth_secret
    decoded = decode_token_claims(credentials.credentials, secret) if secret else None
    if decoded is None:
        security_logger.warning("AUTH_INVALID_TOKEN ip=%s path=%s", client_ip(request), request.url.path)
        raise unauthorized("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.")
    user_id, jti, exp = decoded
    if is_token_revoked(jti):
        security_logger.warning("AUTH_REVOKED_TOKEN user_id=%s ip=%s", user_id, client_ip(request))
        raise unauthorized("Phiên đăng nhập đã được đăng xuất. Vui lòng đăng nhập lại.")
    with get_db(request) as connection:
        user = load_user(connection, user_id, token_jti=jti, token_exp=exp)
    if user is None:
        raise unauthorized("Tài khoản không tồn tại hoặc đã bị khóa.")
    return user


def optional_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> CurrentUser | None:
    if credentials is None:
        return None
    return current_user(request, credentials)


def require_guest(request: Request, user: CurrentUser = Depends(current_user)) -> CurrentUser:
    if "GUEST" not in user.roles or user.guest_id is None:
        security_logger.warning(
            "RBAC_DENIED required=GUEST user_id=%s path=%s", user.user_id, request.url.path
        )
        raise forbidden("Chỉ tài khoản khách mới thực hiện được thao tác này.")
    return user


def require_staff(request: Request, user: CurrentUser = Depends(current_user)) -> CurrentUser:
    if not user.is_staff or user.employee_id is None:
        security_logger.warning(
            "RBAC_DENIED required=STAFF user_id=%s path=%s", user.user_id, request.url.path
        )
        raise forbidden("Chỉ nhân viên được phân quyền mới thực hiện được thao tác này.")
    return user


def require_reception_or_admin(
    request: Request, user: CurrentUser = Depends(current_user)
) -> CurrentUser:
    if not user.is_reception_or_admin or user.employee_id is None:
        security_logger.warning(
            "RBAC_DENIED required=RECEPTION_OR_ADMIN user_id=%s path=%s",
            user.user_id,
            request.url.path,
        )
        raise forbidden("Chỉ Lễ tân hoặc Quản trị viên mới có quyền thực hiện thao tác này.")
    return user


def require_billing_staff(
    request: Request, user: CurrentUser = Depends(current_user)
) -> CurrentUser:
    if not user.is_billing_staff or user.employee_id is None:
        security_logger.warning(
            "RBAC_DENIED required=BILLING user_id=%s path=%s", user.user_id, request.url.path
        )
        raise forbidden("Chỉ Lễ tân, Kế toán hoặc Quản trị viên mới có quyền thao tác hóa đơn/thanh toán.")
    return user


def require_admin(request: Request, user: CurrentUser = Depends(current_user)) -> CurrentUser:
    if not user.is_admin:
        security_logger.warning(
            "RBAC_DENIED required=ADMIN user_id=%s path=%s", user.user_id, request.url.path
        )
        raise forbidden("Chỉ quản trị viên (ADMIN) mới có quyền truy cập chức năng này.")
    return user
