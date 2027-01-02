import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse

from app.config import Settings
from app.routers.admin_crud import router as admin_crud_router
from app.routers.auth import router as auth_router
from app.routers.chat import router as chat_router
from app.routers.operations import router as operations_router
from app.routers.reports import alias_router as reports_alias_router
from app.routers.reports import router as reports_router
from app.routers.reservations import router as reservations_router
from app.routers.rooms import router as rooms_router
from app.routers.stays import router as stays_router

logger = logging.getLogger(__name__)

_READONLY_WRITE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
_READONLY_ALLOWED_PATHS = frozenset({"/api/auth/login", "/api/auth/logout", "/api/chat"})


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings if settings is not None else Settings.from_environment()
    docs_url = None if settings.is_production else "/docs"
    redoc_url = None if settings.is_production else "/redoc"
    openapi_url = None if settings.is_production else "/openapi.json"

    application = FastAPI(
        title="HMS API",
        version=settings.release_version,
        docs_url=docs_url,
        redoc_url=redoc_url,
        openapi_url=openapi_url,
        description=(
            "API quản lý khách sạn HMS (Release v1.0.0): xác thực, đặt phòng, "
            "lưu trú/folio/hóa đơn, dịch vụ/vận hành, quản trị CRUD và 6 báo cáo R01–R06."
        ),
    )
    application.state.settings = settings
    application.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
    )

    @application.middleware("http")
    async def security_and_readonly_middleware(request: Request, call_next):
        if (
            settings.public_read_only
            and request.method in _READONLY_WRITE_METHODS
            and request.url.path.startswith("/api/")
            and request.url.path not in _READONLY_ALLOWED_PATHS
        ):
            response = JSONResponse(
                status_code=403,
                content={
                    "detail": {
                        "code": "PUBLIC_READ_ONLY",
                        "message": "Môi trường demo công khai đang bật chế độ chỉ đọc (read-only).",
                    }
                },
            )
        else:
            response = await call_next(request)

        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception):
        logger.error("Unhandled API exception (%s)", type(exc).__name__)
        return JSONResponse(
            status_code=500,
            content={
                "detail": {
                    "code": "INTERNAL_ERROR",
                    "message": "Đã xảy ra lỗi nội bộ máy chủ. Vui lòng thử lại sau.",
                }
            },
        )

    @application.get("/", include_in_schema=False)
    def home():
        if settings.is_production:
            return {"status": "ok", "service": "hms-api", "version": settings.release_version}
        return RedirectResponse(url="/docs")

    @application.get("/api/health", tags=["health"], summary="Kiểm tra dịch vụ API")
    def health() -> dict[str, str]:
        """Kiểm tra tiến trình API; gọi /api/rooms để kiểm tra dữ liệu PostgreSQL."""
        return {"status": "ok", "service": "hms-api"}

    @application.get("/api/v1/health", include_in_schema=False)
    def health_v1() -> dict[str, str]:
        """Alias cho kiểm tra reverse proxy NGINX trên VM1 (/api/v1/health)."""
        return {"status": "ok", "service": "hms-api"}

    @application.get("/api/version", tags=["health"], summary="Thông tin phiên bản & commit đang triển khai")
    @application.get("/api/v1/version", include_in_schema=False)
    def version_info() -> dict[str, str | bool]:
        """Phục vụ kiểm chứng CI/CD gắn commit/release và xác nhận rollback."""
        return {
            "service": "hms-api",
            "version": settings.release_version,
            "commit_sha": settings.commit_sha,
            "env": settings.app_env,
            "public_read_only": settings.public_read_only,
        }

    application.include_router(rooms_router)
    application.include_router(admin_crud_router)
    application.include_router(auth_router)
    application.include_router(reservations_router)
    application.include_router(stays_router)
    application.include_router(operations_router)
    application.include_router(chat_router)
    application.include_router(reports_router)
    application.include_router(reports_alias_router)
    return application


app = create_app()
