from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse

from app.config import Settings
from app.routers.auth import router as auth_router
from app.routers.operations import router as operations_router
from app.routers.reports import alias_router as reports_alias_router
from app.routers.reports import router as reports_router
from app.routers.reservations import router as reservations_router
from app.routers.rooms import router as rooms_router
from app.routers.stays import router as stays_router


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings if settings is not None else Settings.from_environment()
    application = FastAPI(
        title="HMS API",
        version="1.0.0",
        description=(
            "API quản lý khách sạn HMS (Release v1.0.0): xác thực, đặt phòng, "
            "lưu trú/folio/hóa đơn, dịch vụ/vận hành và 6 báo cáo quản trị R01–R06."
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

    @application.get("/", include_in_schema=False)
    def home() -> RedirectResponse:
        return RedirectResponse(url="/docs")

    @application.get("/api/health", tags=["health"], summary="Kiểm tra dịch vụ API")
    def health() -> dict[str, str]:
        """Kiểm tra tiến trình API; gọi /api/rooms để kiểm tra dữ liệu PostgreSQL."""
        return {"status": "ok", "service": "hms-api"}

    @application.get("/api/v1/health", include_in_schema=False)
    def health_v1() -> dict[str, str]:
        """Alias cho kiểm tra reverse proxy NGINX trên VM1 (/api/v1/health)."""
        return {"status": "ok", "service": "hms-api"}

    application.include_router(rooms_router)
    application.include_router(auth_router)
    application.include_router(reservations_router)
    application.include_router(stays_router)
    application.include_router(operations_router)
    application.include_router(reports_router)
    application.include_router(reports_alias_router)
    return application


app = create_app()
