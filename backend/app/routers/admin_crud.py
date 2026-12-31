"""Admin & Staff CRUD management API endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.db import get_db, get_tx
from app.deps import CurrentUser, optional_current_user, require_admin, require_reception_or_admin
from app.errors import forbidden
from app.schemas import (
    AmenityCreateRequest,
    AmenityOut,
    AmenityUpdateRequest,
    DeleteOut,
    EmployeeCreateRequest,
    EmployeeOut,
    EmployeeUpdateRequest,
    GuestCreateRequest,
    GuestOut,
    GuestUpdateRequest,
    Room,
    RoomAmenitiesUpdateRequest,
    RoomCreateRequest,
    RoomTypeAdminOut,
    RoomTypeCreateRequest,
    RoomTypeUpdateRequest,
    RoomUpdateRequest,
    ServiceCatalogOut,
    ServiceCreateRequest,
    ServiceUpdateRequest,
)
from app.services import admin_crud

router = APIRouter(prefix="/api", tags=["admin-crud"])


# ---- Room types ---------------------------------------------------------


@router.get(
    "/room-types",
    response_model=list[RoomTypeAdminOut],
    summary="Danh sách loại phòng kèm số lượng phòng",
)
def get_room_types(
    request: Request,
    include_inactive: bool = False,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
    user: CurrentUser | None = Depends(optional_current_user),
):
    if include_inactive and (user is None or not user.is_admin):
        raise forbidden("Chỉ quản trị viên (ADMIN) mới được xem loại phòng đã ngừng hoạt động.")
    with get_db(request) as connection:
        return admin_crud.list_room_types(
            connection, include_inactive=include_inactive, limit=limit, offset=offset
        )


@router.post(
    "/room-types",
    response_model=RoomTypeAdminOut,
    status_code=201,
    summary="Tạo loại phòng mới (chỉ ADMIN)",
)
def post_room_type(
    body: RoomTypeCreateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.create_room_type(connection, user, body)


@router.patch(
    "/room-types/{room_type_id}",
    response_model=RoomTypeAdminOut,
    summary="Cập nhật loại phòng (chỉ ADMIN)",
)
def patch_room_type(
    room_type_id: int,
    body: RoomTypeUpdateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.update_room_type(connection, room_type_id, user, body)


@router.delete(
    "/room-types/{room_type_id}",
    response_model=DeleteOut,
    summary="Xóa hoặc ngừng kích hoạt loại phòng (chỉ ADMIN)",
)
def delete_room_type(
    room_type_id: int,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.delete_room_type(connection, room_type_id, user)


# ---- Rooms write & room amenities ---------------------------------------


@router.post(
    "/rooms",
    response_model=Room,
    status_code=201,
    summary="Thêm phòng mới (chỉ ADMIN)",
)
def post_room(
    body: RoomCreateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.create_room(connection, user, body)


@router.patch(
    "/rooms/{room_id}",
    response_model=Room,
    summary="Cập nhật thông tin phòng (chỉ ADMIN)",
)
def patch_room(
    room_id: int,
    body: RoomUpdateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.update_room(connection, room_id, user, body)


@router.delete(
    "/rooms/{room_id}",
    response_model=DeleteOut,
    summary="Xóa hoặc ngừng kích hoạt phòng (chỉ ADMIN)",
)
def delete_room(
    room_id: int,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.delete_room(connection, room_id, user)


@router.get(
    "/rooms/{room_id}/amenities",
    response_model=list[AmenityOut],
    summary="Danh sách tiện nghi gắn với phòng",
)
def get_room_amenities(room_id: int, request: Request):
    with get_db(request) as connection:
        return admin_crud.list_room_amenities(connection, room_id)


@router.put(
    "/rooms/{room_id}/amenities",
    response_model=list[AmenityOut],
    summary="Cập nhật danh sách tiện nghi của phòng (chỉ ADMIN)",
)
def put_room_amenities(
    room_id: int,
    body: RoomAmenitiesUpdateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.set_room_amenities(connection, room_id, body.amenity_ids, user)


# ---- Amenities ----------------------------------------------------------


@router.get(
    "/amenities",
    response_model=list[AmenityOut],
    summary="Danh sách tiện nghi khách sạn",
)
def get_amenities(
    request: Request,
    limit: Annotated[int, Query(ge=1, le=200)] = 200,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
):
    with get_db(request) as connection:
        return admin_crud.list_amenities(connection, limit=limit, offset=offset)


@router.post(
    "/amenities",
    response_model=AmenityOut,
    status_code=201,
    summary="Thêm tiện nghi mới (chỉ ADMIN)",
)
def post_amenity(
    body: AmenityCreateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.create_amenity(connection, user, body)


@router.patch(
    "/amenities/{amenity_id}",
    response_model=AmenityOut,
    summary="Cập nhật tên tiện nghi (chỉ ADMIN)",
)
def patch_amenity(
    amenity_id: int,
    body: AmenityUpdateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.update_amenity(connection, amenity_id, user, body)


@router.delete(
    "/amenities/{amenity_id}",
    response_model=DeleteOut,
    summary="Xóa tiện nghi (chỉ ADMIN)",
)
def delete_amenity(
    amenity_id: int,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.delete_amenity(connection, amenity_id, user)


# ---- Services catalog write ---------------------------------------------


@router.post(
    "/services",
    response_model=ServiceCatalogOut,
    status_code=201,
    summary="Thêm dịch vụ mới vào danh mục (chỉ ADMIN)",
)
def post_service(
    body: ServiceCreateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.create_service(connection, user, body)


@router.patch(
    "/services/{service_id}",
    response_model=ServiceCatalogOut,
    summary="Cập nhật dịch vụ trong danh mục (chỉ ADMIN)",
)
def patch_service(
    service_id: int,
    body: ServiceUpdateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.update_service(connection, service_id, user, body)


@router.delete(
    "/services/{service_id}",
    response_model=DeleteOut,
    summary="Xóa hoặc ngừng phục vụ dịch vụ (chỉ ADMIN)",
)
def delete_service(
    service_id: int,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.delete_service(connection, service_id, user)


# ---- Guests management --------------------------------------------------


@router.get(
    "/guests",
    response_model=list[GuestOut],
    summary="Danh sách hồ sơ khách hàng (nhân viên / admin)",
)
def get_guests(
    request: Request,
    q: Annotated[str | None, Query(max_length=120)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
    _staff: CurrentUser = Depends(require_reception_or_admin),
):
    with get_db(request) as connection:
        return admin_crud.list_guests(connection, q=q, limit=limit, offset=offset)


@router.post(
    "/guests",
    response_model=GuestOut,
    status_code=201,
    summary="Tạo hồ sơ khách hàng mới (lễ tân / admin)",
)
def post_guest(
    body: GuestCreateRequest,
    request: Request,
    user: CurrentUser = Depends(require_reception_or_admin),
):
    with get_tx(request) as connection:
        return admin_crud.create_guest(connection, user, body)


@router.patch(
    "/guests/{guest_id}",
    response_model=GuestOut,
    summary="Cập nhật hồ sơ khách hàng (lễ tân / admin)",
)
def patch_guest(
    guest_id: int,
    body: GuestUpdateRequest,
    request: Request,
    user: CurrentUser = Depends(require_reception_or_admin),
):
    with get_tx(request) as connection:
        return admin_crud.update_guest(connection, guest_id, user, body)


@router.delete(
    "/guests/{guest_id}",
    response_model=DeleteOut,
    summary="Xóa hồ sơ khách hàng chưa có đặt phòng (chỉ ADMIN)",
)
def delete_guest(
    guest_id: int,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.delete_guest(connection, guest_id, user)


# ---- Employees / Staff management ---------------------------------------


@router.get(
    "/employees",
    response_model=list[EmployeeOut],
    summary="Danh sách nhân viên (nhân viên / admin)",
)
def get_employees(
    request: Request,
    include_inactive: bool = False,
    q: Annotated[str | None, Query(max_length=120)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
    _staff: CurrentUser = Depends(require_reception_or_admin),
):
    with get_db(request) as connection:
        return admin_crud.list_employees(
            connection, include_inactive=include_inactive, q=q, limit=limit, offset=offset
        )


@router.post(
    "/employees",
    response_model=EmployeeOut,
    status_code=201,
    summary="Tạo tài khoản và hồ sơ nhân viên mới (chỉ ADMIN)",
)
def post_employee(
    body: EmployeeCreateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.create_employee(connection, user, body)


@router.patch(
    "/employees/{employee_id}",
    response_model=EmployeeOut,
    summary="Cập nhật nhân viên, phân quyền hoặc trạng thái hoạt động (chỉ ADMIN)",
)
def patch_employee(
    employee_id: int,
    body: EmployeeUpdateRequest,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.update_employee(connection, employee_id, user, body)


@router.delete(
    "/employees/{employee_id}",
    response_model=DeleteOut,
    summary="Ngừng kích hoạt tài khoản nhân viên (chỉ ADMIN)",
)
def delete_employee(
    employee_id: int,
    request: Request,
    user: CurrentUser = Depends(require_admin),
):
    with get_tx(request) as connection:
        return admin_crud.delete_employee(connection, employee_id, user)
