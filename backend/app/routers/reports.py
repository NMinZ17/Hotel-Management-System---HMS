import logging
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request

from app.db import get_db
from app.deps import CurrentUser, client_ip, require_admin
from app.services import reports

security_logger = logging.getLogger("hms.security")


def _log_report_access(
    request: Request, admin: CurrentUser, report_code: str, from_date: date, to_date: date
) -> None:
    security_logger.info(
        "ADMIN_REPORT_READ report=%s user_id=%s ip=%s from=%s to=%s",
        report_code,
        admin.user_id,
        client_ip(request),
        from_date.isoformat(),
        to_date.isoformat(),
    )


def _build_reports_router(prefix: str, include_in_schema: bool = True) -> APIRouter:
    r = APIRouter(
        prefix=prefix,
        tags=["admin-reports"],
        include_in_schema=include_in_schema,
    )

    @r.get("/r01-occupancy", summary="R01 — Báo cáo công suất phòng (chỉ ADMIN)")
    def get_r01_occupancy(
        request: Request,
        from_date: date,
        to_date: date,
        room_type_id: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
        admin: CurrentUser = Depends(require_admin),
    ):
        reports.validate_report_period(from_date, to_date)
        _log_report_access(request, admin, "R01", from_date, to_date)
        with get_db(request) as connection:
            return reports.r01_occupancy(connection, from_date, to_date, room_type_id)

    @r.get("/r02-revenue", summary="R02 — Báo cáo doanh thu, ADR & RevPAR (chỉ ADMIN)")
    def get_r02_revenue(
        request: Request,
        from_date: date,
        to_date: date,
        room_type_id: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
        granularity: Literal["DAY", "WEEK", "MONTH"] = "DAY",
        limit: Annotated[int, Query(ge=1, le=366)] = 366,
        admin: CurrentUser = Depends(require_admin),
    ):
        reports.validate_report_period(from_date, to_date)
        _log_report_access(request, admin, "R02", from_date, to_date)
        with get_db(request) as connection:
            return reports.r02_revenue(
                connection,
                from_date,
                to_date,
                room_type_id=room_type_id,
                granularity=granularity,
                limit=limit,
            )

    @r.get(
        "/r03-billing-cashflow",
        summary="R03 — Báo cáo công nợ & dòng tiền thực thu (chỉ ADMIN)",
    )
    def get_r03_billing_cashflow(
        request: Request,
        from_date: date,
        to_date: date,
        limit: Annotated[int, Query(ge=1, le=200)] = 100,
        admin: CurrentUser = Depends(require_admin),
    ):
        reports.validate_report_period(from_date, to_date)
        _log_report_access(request, admin, "R03", from_date, to_date)
        with get_db(request) as connection:
            return reports.r03_billing_cashflow(connection, from_date, to_date, limit=limit)

    @r.get(
        "/r04-booking-funnel",
        summary="R04 — Báo cáo đặt phòng, hủy & khuyến mãi (chỉ ADMIN)",
    )
    def get_r04_booking_funnel(
        request: Request,
        from_date: date,
        to_date: date,
        room_type_id: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
        admin: CurrentUser = Depends(require_admin),
    ):
        reports.validate_report_period(from_date, to_date)
        _log_report_access(request, admin, "R04", from_date, to_date)
        with get_db(request) as connection:
            return reports.r04_booking_funnel(connection, from_date, to_date, room_type_id)

    @r.get("/r05-services", summary="R05 — Báo cáo doanh thu & SLA dịch vụ (chỉ ADMIN)")
    def get_r05_services(
        request: Request,
        from_date: date,
        to_date: date,
        admin: CurrentUser = Depends(require_admin),
    ):
        reports.validate_report_period(from_date, to_date)
        _log_report_access(request, admin, "R05", from_date, to_date)
        with get_db(request) as connection:
            return reports.r05_services(connection, from_date, to_date)

    @r.get(
        "/r06-operations-csat",
        summary="R06 — Báo cáo buồng phòng, bảo trì & CSAT (chỉ ADMIN)",
    )
    def get_r06_operations_csat(
        request: Request,
        from_date: date,
        to_date: date,
        admin: CurrentUser = Depends(require_admin),
    ):
        reports.validate_report_period(from_date, to_date)
        _log_report_access(request, admin, "R06", from_date, to_date)
        with get_db(request) as connection:
            return reports.r06_operations_csat(connection, from_date, to_date)

    return r


router = _build_reports_router("/api/v1/reports", include_in_schema=True)
alias_router = _build_reports_router("/api/reports", include_in_schema=False)
