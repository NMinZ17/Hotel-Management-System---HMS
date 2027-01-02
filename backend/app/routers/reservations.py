from datetime import date
from typing import Annotated

from fastapi import APIRouter, Body, Depends, Query, Request

from app.db import get_db, get_tx
from app.deps import CurrentUser, current_user, require_guest, require_reception_or_admin
from app.schemas import (
    AvailabilityItem,
    CancelOrderRequest,
    DepositPaymentRequest,
    ReservationOut,
    ReservationRequest,
)
from app.services import booking

router = APIRouter(prefix="/api", tags=["reservations"])


@router.get(
    "/availability",
    response_model=list[AvailabilityItem],
    summary="Tìm loại phòng còn trống theo ngày và số khách",
)
def availability(
    request: Request,
    check_in: date,
    check_out: date,
    guests: Annotated[int, Query(ge=1, le=40)] = 1,
    room_type_id: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
):
    booking.validate_stay(check_in, check_out)  # reject bad dates before opening a DB connection
    with get_db(request) as connection:
        return booking.search_availability(connection, check_in, check_out, guests, room_type_id)


@router.get(
    "/reservations",
    response_model=list[ReservationOut],
    summary="Danh sách đơn đặt phòng có phân trang (nhân viên / lễ tân / admin)",
)
def list_all_reservations(
    request: Request,
    status: Annotated[str | None, Query(max_length=15)] = None,
    guest_id: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
    user: CurrentUser = Depends(require_reception_or_admin),
):
    with get_db(request) as connection:
        return booking.list_reservations(
            connection, status=status, guest_id=guest_id, limit=limit, offset=offset
        )


@router.post(
    "/reservations",
    response_model=ReservationOut,
    status_code=201,
    summary="Đặt một hoặc nhiều phòng theo loại phòng; server chọn phòng vật lý nguyên tử",
)
def create_reservation(
    body: ReservationRequest, request: Request, user: CurrentUser = Depends(require_guest)
):
    with get_tx(request) as connection:
        return booking.create_reservation(connection, user, body)


@router.get(
    "/reservations/mine",
    response_model=list[ReservationOut],
    summary="Đơn đặt phòng của tôi (có phân trang)",
)
def my_reservations(
    request: Request,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
    user: CurrentUser = Depends(require_guest),
):
    with get_db(request) as connection:
        return booking.list_my_reservations(connection, user, limit=limit, offset=offset)


@router.get(
    "/reservations/{reservation_id}",
    response_model=ReservationOut,
    summary="Chi tiết một đơn (chủ đơn hoặc nhân viên)",
)
def reservation_detail(
    reservation_id: int,
    request: Request,
    user: CurrentUser = Depends(current_user),
):
    with get_db(request) as connection:
        return booking.get_reservation(connection, reservation_id, user)


@router.post(
    "/reservations/{reservation_id}/cancel",
    response_model=ReservationOut,
    summary="Hủy đơn của mình; hủy lặp trả lại trạng thái đã hủy",
)
def cancel_reservation(
    reservation_id: int,
    request: Request,
    body: Annotated[CancelOrderRequest | None, Body()] = None,
    user: CurrentUser = Depends(current_user),
):
    with get_tx(request) as connection:
        return booking.cancel_reservation(
            connection,
            reservation_id,
            user,
            reason=body.reason if body else None,
        )


@router.post(
    "/reservations/{reservation_id}/deposit",
    response_model=ReservationOut,
    summary="Thanh toán tiền cọc cho đơn đặt phòng CONFIRMED (khách tạo PENDING, lễ tân/admin ghi PAID)",
)
def pay_deposit(
    reservation_id: int,
    body: DepositPaymentRequest,
    request: Request,
    user: CurrentUser = Depends(current_user),
):
    with get_tx(request) as connection:
        return booking.pay_reservation_deposit(connection, reservation_id, user, body)


@router.post(
    "/reservations/{reservation_id}/deposits/{deposit_id}/confirm",
    response_model=ReservationOut,
    summary="Lễ tân/Admin xác nhận đã nhận khoản tiền cọc PENDING -> PAID",
)
def confirm_deposit(
    reservation_id: int,
    deposit_id: int,
    request: Request,
    user: CurrentUser = Depends(require_reception_or_admin),
):
    with get_tx(request) as connection:
        return booking.confirm_reservation_deposit(connection, reservation_id, deposit_id, user)
