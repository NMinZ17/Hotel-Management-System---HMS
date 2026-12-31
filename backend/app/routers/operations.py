from typing import Annotated

from fastapi import APIRouter, Body, Depends, Query, Request

from app.db import get_db, get_tx
from app.deps import CurrentUser, current_user, optional_current_user, require_guest, require_staff
from app.errors import forbidden
from app.schemas import (
    AssignEmployeeRequest,
    CancelOrderRequest,
    DeleteOut,
    EligibleReviewStayOut,
    HousekeepingTaskCreateRequest,
    HousekeepingTaskOut,
    MaintenanceTicketCreateRequest,
    MaintenanceTicketOut,
    MaintenanceTicketResolveRequest,
    ReviewCreateRequest,
    ReviewOut,
    ReviewUpdateRequest,
    Room,
    RoomHousekeepingStatusRequest,
    ServiceCatalogOut,
    ServiceOrderCreateRequest,
    ServiceOrderOut,
)
from app.services import operations

router = APIRouter(prefix="/api", tags=["operations"])


# ---- Service catalog & service orders -----------------------------------


@router.get(
    "/services",
    response_model=list[ServiceCatalogOut],
    summary="Danh mục dịch vụ khách sạn (có phân trang)",
)
def get_services(
    request: Request,
    category: Annotated[str | None, Query(max_length=15)] = None,
    include_inactive: bool = False,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
    user: CurrentUser | None = Depends(optional_current_user),
):
    if include_inactive and (user is None or not user.is_admin):
        raise forbidden("Chỉ quản trị viên (ADMIN) mới được xem dịch vụ đã ngừng phục vụ.")
    with get_db(request) as connection:
        return operations.list_services(
            connection,
            category=category,
            include_inactive=include_inactive,
            limit=limit,
            offset=offset,
        )


@router.get(
    "/service-orders",
    response_model=list[ServiceOrderOut],
    summary="Danh sách đơn dịch vụ (nhân viên xem toàn bộ; khách chỉ xem lượt ở của mình)",
)
def get_service_orders(
    request: Request,
    stay_id: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
    stay_room_id: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
    status: Annotated[str | None, Query(max_length=15)] = None,
    assigned_to: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
    user: CurrentUser = Depends(current_user),
):
    with get_db(request) as connection:
        return operations.list_service_orders(
            connection,
            user,
            stay_id=stay_id,
            stay_room_id=stay_room_id,
            status=status,
            assigned_to=assigned_to,
            limit=limit,
            offset=offset,
        )


@router.post(
    "/service-orders",
    response_model=ServiceOrderOut,
    status_code=201,
    summary="Tạo đơn dịch vụ cho lượt lưu trú đang ở (folio OPEN)",
)
def create_service_order(
    body: ServiceOrderCreateRequest,
    request: Request,
    user: CurrentUser = Depends(current_user),
):
    with get_tx(request) as connection:
        return operations.create_service_order(connection, user, body)


@router.post(
    "/service-orders/{order_id}/assign",
    response_model=ServiceOrderOut,
    summary="Phân công nhân viên thực hiện đơn dịch vụ",
)
def assign_service_order(
    order_id: int,
    body: AssignEmployeeRequest,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.assign_service_order(connection, order_id, body.assigned_to, user)


@router.post(
    "/service-orders/{order_id}/claim",
    response_model=ServiceOrderOut,
    summary="Nhân viên tự nhận xử lý đơn dịch vụ (PENDING -> IN_PROGRESS)",
)
def claim_service_order(
    order_id: int,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.claim_service_order(connection, order_id, user)


@router.post(
    "/service-orders/{order_id}/complete",
    response_model=ServiceOrderOut,
    summary="Hoàn thành đơn dịch vụ và ghi phí vào folio (khóa folio trước đơn)",
)
def complete_service_order(
    order_id: int,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.complete_service_order(connection, order_id, user)


@router.post(
    "/service-orders/{order_id}/cancel",
    response_model=ServiceOrderOut,
    summary="Hủy đơn dịch vụ chưa hoàn thành",
)
def cancel_service_order(
    order_id: int,
    request: Request,
    body: Annotated[CancelOrderRequest | None, Body()] = None,
    user: CurrentUser = Depends(current_user),
):
    with get_tx(request) as connection:
        return operations.cancel_service_order(
            connection, order_id, user, reason=body.reason if body else None
        )


# ---- Housekeeping tasks -------------------------------------------------


@router.get(
    "/housekeeping-tasks",
    response_model=list[HousekeepingTaskOut],
    summary="Danh sách nhiệm vụ dọn phòng (có phân trang)",
)
def get_housekeeping_tasks(
    request: Request,
    status: Annotated[str | None, Query(max_length=15)] = None,
    room_id: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
    assigned_to: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
    user: CurrentUser = Depends(require_staff),
):
    with get_db(request) as connection:
        return operations.list_housekeeping_tasks(
            connection,
            status=status,
            room_id=room_id,
            assigned_to=assigned_to,
            limit=limit,
            offset=offset,
        )


@router.post(
    "/housekeeping-tasks",
    response_model=HousekeepingTaskOut,
    status_code=201,
    summary="Tạo nhiệm vụ dọn phòng",
)
def create_housekeeping_task(
    body: HousekeepingTaskCreateRequest,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.create_housekeeping_task(connection, user, body)


@router.post(
    "/housekeeping-tasks/{task_id}/assign",
    response_model=HousekeepingTaskOut,
    summary="Phân công nhân viên buồng phòng",
)
def assign_housekeeping_task(
    task_id: int,
    body: AssignEmployeeRequest,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.assign_housekeeping_task(connection, task_id, body.assigned_to, user)


@router.post(
    "/housekeeping-tasks/{task_id}/start",
    response_model=HousekeepingTaskOut,
    summary="Bắt đầu dọn phòng (chỉ nhân viên được giao)",
)
def start_housekeeping_task(
    task_id: int,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.start_housekeeping_task(connection, task_id, user)


@router.post(
    "/housekeeping-tasks/{task_id}/complete",
    response_model=HousekeepingTaskOut,
    summary="Hoàn thành dọn phòng (chỉ đổi housekeeping_status = CLEAN)",
)
def complete_housekeeping_task(
    task_id: int,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.complete_housekeeping_task(connection, task_id, user)


@router.post(
    "/housekeeping-tasks/{task_id}/cancel",
    response_model=HousekeepingTaskOut,
    summary="Hủy nhiệm vụ dọn phòng chưa hoàn thành",
)
def cancel_housekeeping_task(
    task_id: int,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.cancel_housekeeping_task(connection, task_id, user)


@router.patch(
    "/rooms/{room_id}/housekeeping-status",
    response_model=Room,
    summary="Cập nhật riêng trạng thái vệ sinh của phòng (không đụng maintenance_status)",
)
def patch_room_housekeeping_status(
    room_id: int,
    body: RoomHousekeepingStatusRequest,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.update_room_housekeeping_status(
            connection, room_id, body.housekeeping_status, user
        )


# ---- Maintenance tickets ------------------------------------------------


@router.get(
    "/maintenance-tickets",
    response_model=list[MaintenanceTicketOut],
    summary="Danh sách phiếu bảo trì (có phân trang)",
)
def get_maintenance_tickets(
    request: Request,
    status: Annotated[str | None, Query(max_length=15)] = None,
    room_id: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
    assigned_to: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
    user: CurrentUser = Depends(require_staff),
):
    with get_db(request) as connection:
        return operations.list_maintenance_tickets(
            connection,
            status=status,
            room_id=room_id,
            assigned_to=assigned_to,
            limit=limit,
            offset=offset,
        )


@router.post(
    "/maintenance-tickets",
    response_model=MaintenanceTicketOut,
    status_code=201,
    summary="Báo sự cố bảo trì (chỉ đổi maintenance_status, không đụng housekeeping_status)",
)
def create_maintenance_ticket(
    body: MaintenanceTicketCreateRequest,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.create_maintenance_ticket(connection, user, body)


@router.post(
    "/maintenance-tickets/{ticket_id}/assign",
    response_model=MaintenanceTicketOut,
    summary="Phân công kỹ thuật viên bảo trì",
)
def assign_maintenance_ticket(
    ticket_id: int,
    body: AssignEmployeeRequest,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.assign_maintenance_ticket(connection, ticket_id, body.assigned_to, user)


@router.post(
    "/maintenance-tickets/{ticket_id}/start",
    response_model=MaintenanceTicketOut,
    summary="Bắt đầu xử lý phiếu bảo trì (chỉ người được giao)",
)
def start_maintenance_ticket(
    ticket_id: int,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.start_maintenance_ticket(connection, ticket_id, user)


@router.post(
    "/maintenance-tickets/{ticket_id}/resolve",
    response_model=MaintenanceTicketOut,
    summary="Đánh dấu đã khắc phục sự cố (OPEN/IN_PROGRESS -> RESOLVED)",
)
def resolve_maintenance_ticket(
    ticket_id: int,
    request: Request,
    body: Annotated[MaintenanceTicketResolveRequest | None, Body()] = None,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.resolve_maintenance_ticket(
            connection, ticket_id, user, note=body.note if body else None
        )


@router.post(
    "/maintenance-tickets/{ticket_id}/close",
    response_model=MaintenanceTicketOut,
    summary="Đóng phiếu bảo trì và khôi phục maintenance_status = OK khi hết phiếu mở",
)
def close_maintenance_ticket(
    ticket_id: int,
    request: Request,
    user: CurrentUser = Depends(require_staff),
):
    with get_tx(request) as connection:
        return operations.close_maintenance_ticket(connection, ticket_id, user)


# ---- Post-checkout guest reviews ----------------------------------------


@router.get(
    "/reviews",
    response_model=list[ReviewOut],
    summary="Danh sách đánh giá của khách (lọc theo stay_id, có phân trang)",
)
def get_reviews(
    request: Request,
    stay_id: Annotated[int | None, Query(gt=0, le=9223372036854775807)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
):
    with get_db(request) as connection:
        return operations.list_reviews(connection, stay_id=stay_id, limit=limit, offset=offset)


@router.get(
    "/reviews/eligible-stays",
    response_model=list[EligibleReviewStayOut],
    summary="Danh sách lượt lưu trú đã check-out của khách hiện tại (để chọn khi gửi đánh giá)",
)
def get_eligible_review_stays(
    request: Request,
    user: CurrentUser = Depends(require_guest),
):
    with get_db(request) as connection:
        return operations.list_eligible_review_stays(connection, user)


@router.post(
    "/reviews",
    response_model=ReviewOut,
    status_code=201,
    summary="Khách gửi đánh giá 1–5 sao sau khi đã check-out (tự chọn lượt ở gần nhất nếu bỏ trống stay_id)",
)
def create_review(
    body: ReviewCreateRequest,
    request: Request,
    user: CurrentUser = Depends(require_guest),
):
    with get_tx(request) as connection:
        return operations.create_review(connection, user, body)


@router.patch(
    "/reviews/{review_id}",
    response_model=ReviewOut,
    summary="Khách chỉnh sửa đánh giá của chính mình",
)
def update_review(
    review_id: int,
    body: ReviewUpdateRequest,
    request: Request,
    user: CurrentUser = Depends(require_guest),
):
    with get_tx(request) as connection:
        return operations.update_review(connection, review_id, user, body)


@router.delete(
    "/reviews/{review_id}",
    response_model=DeleteOut,
    summary="Xóa đánh giá (chủ đánh giá hoặc ADMIN)",
)
def delete_review(
    review_id: int,
    request: Request,
    user: CurrentUser = Depends(current_user),
):
    with get_tx(request) as connection:
        return operations.delete_review(connection, review_id, user)
