from datetime import date, datetime
from decimal import Decimal
import re
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

_COMMON_WEAK_PASSWORDS = frozenset(
    {
        "12345678",
        "123456789",
        "1234567890",
        "00000000",
        "11111111",
        "password",
        "password1",
        "qwerty12",
        "qwerty123",
        "admin123",
        "admin1234",
        "letmein1",
        "welcome1",
    }
)


def _check_not_weak_password(value: str, require_letter_and_digit: bool = False) -> str:
    if not value.strip():
        raise ValueError("Mật khẩu không được chỉ chứa khoảng trắng.")
    if len(set(value)) <= 2:
        raise ValueError("Mật khẩu quá đơn giản (lặp ký tự).")
    if value.isdigit():
        raise ValueError("Mật khẩu không được chỉ gồm chữ số.")
    if value.lower() in _COMMON_WEAK_PASSWORDS:
        raise ValueError("Mật khẩu nằm trong danh sách mật khẩu yếu phổ biến.")
    if require_letter_and_digit and not (
        re.search(r"[A-Za-z]", value) and re.search(r"[0-9]", value)
    ):
        raise ValueError("Mật khẩu nhân viên phải chứa cả chữ cái và chữ số.")
    return value


class RoomType(BaseModel):
    room_type_id: int
    name: str | None
    max_guests: int | None
    base_price: Decimal | None


class Room(BaseModel):
    room_id: int
    room_number: str | None
    room_type_id: int
    floor: int | None
    housekeeping_status: str | None
    maintenance_status: str | None
    room_type: RoomType


# ---- Week 2: auth -------------------------------------------------------

Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        max_length=254,
        pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
    ),
]


# guest.phone and guest.full_name are NOT NULL in Trang's migration V001, so the
# API requires them and rejects blanks with 422 before any database work.
FullName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Phone = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=10,
        max_length=20,
        pattern=r"^(?:0|\+84)[ .()-]*[35789](?:[ .()-]*[0-9]){8}$",
    ),
]


class RegisterRequest(BaseModel):
    email: Email
    password: str = Field(min_length=8, max_length=128)
    full_name: FullName
    phone: Phone

    @field_validator("password")
    @classmethod
    def _validate_password(cls, value: str) -> str:
        return _check_not_weak_password(value, require_letter_and_digit=False)


class SendRegisterOtpRequest(BaseModel):
    email: Email

class ForgotPasswordSendOtpRequest(BaseModel):
    email: Email


class ResetPasswordCompleteRequest(BaseModel):
    email: Email
    otp_code: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[0-9]{6}$")]
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def _validate_new_password(cls, value: str) -> str:
        return _check_not_weak_password(value, require_letter_and_digit=False)
    
class SendRegisterOtpOut(BaseModel):
    email: str
    expires_in_seconds: int
    delivery: str
    message: str = "Nếu email hợp lệ và chưa đăng ký, mã OTP đã được gửi."
    dev_otp: str | None = None


class RegisterOtpConfigOut(BaseModel):
    otp_required: bool
    smtp_configured: bool


class RegisterWithOtpRequest(RegisterRequest):
    otp_code: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=6, max_length=6, pattern=r"^\d{6}$"),
    ]


class LoginRequest(BaseModel):
    email: Email
    password: str = Field(min_length=1, max_length=128)


class ProfileUpdateRequest(BaseModel):
    full_name: FullName
    phone: Phone | None = None


class UserOut(BaseModel):
    user_id: int
    email: str
    roles: list[str]
    guest_id: int | None
    employee_id: int | None = None
    full_name: str | None
    phone: str | None = None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


# ---- Week 2 & 3: availability and reservations (single + multi-room) ----


class AvailabilityItem(BaseModel):
    room_type: RoomType
    available_rooms: int
    nights: int
    nightly_price: Decimal | None
    total_price: Decimal | None


class ReservationRoomRequest(BaseModel):
    room_type_id: int = Field(gt=0, le=9223372036854775807)
    check_in: date
    check_out: date
    adults: int = Field(ge=1, le=20)
    children: int = Field(default=0, ge=0, le=20)


DepositMethod = Literal["CASH", "CARD", "TRANSFER", "EWALLET"]


class ReservationDepositOut(BaseModel):
    deposit_id: int
    reservation_id: int
    amount: Decimal
    method: str
    status: str
    transaction_ref: str | None = None
    paid_at: datetime | None = None
    settled_at: datetime | None = None
    note: str | None = None


class DepositPaymentRequest(BaseModel):
    amount: Decimal | None = Field(default=None, gt=0, max_digits=14, decimal_places=2)
    method: DepositMethod = "TRANSFER"
    transaction_ref: str | None = Field(default=None, max_length=80)
    note: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def _clean_fields(self) -> "DepositPaymentRequest":
        if self.transaction_ref is not None:
            self.transaction_ref = self.transaction_ref.strip() or None
        if self.note is not None:
            self.note = self.note.strip() or None
        return self


class ReservationRequest(BaseModel):
    """Accepts either the Week 2 single-room payload or Week 3 multi-room `rooms`."""

    room_type_id: int | None = Field(default=None, gt=0, le=9223372036854775807)
    check_in: date | None = None
    check_out: date | None = None
    adults: int | None = Field(default=None, ge=1, le=20)
    children: int = Field(default=0, ge=0, le=20)
    rooms: list[ReservationRoomRequest] | None = Field(default=None, min_length=1, max_length=20)
    companion_guest_ids: list[int] = Field(default_factory=list, max_length=20)
    discount_code: str | None = Field(default=None, max_length=30)
    note: str | None = Field(default=None, max_length=200)
    pay_deposit_now: bool = False
    deposit_method: DepositMethod = "TRANSFER"
    deposit_amount: Decimal | None = Field(default=None, gt=0, max_digits=14, decimal_places=2)
    deposit_transaction_ref: str | None = Field(default=None, max_length=80)

    @model_validator(mode="after")
    def _validate_shape(self) -> "ReservationRequest":
        single_fields = (self.room_type_id, self.check_in, self.check_out, self.adults)
        if self.rooms is not None:
            if any(v is not None for v in single_fields):
                raise ValueError("Không truyền đồng thời `rooms` và các trường đặt 1 phòng.")
        else:
            if any(v is None for v in single_fields):
                raise ValueError(
                    "Cần truyền `rooms` hoặc đủ `room_type_id`, `check_in`, `check_out`, `adults`."
                )
        for gid in self.companion_guest_ids:
            if gid <= 0 or gid > 9223372036854775807:
                raise ValueError("Mã khách đi cùng không hợp lệ.")
        if self.deposit_transaction_ref is not None:
            self.deposit_transaction_ref = self.deposit_transaction_ref.strip() or None
        return self

    def normalized_rooms(self) -> list[ReservationRoomRequest]:
        if self.rooms is not None:
            return self.rooms
        return [
            ReservationRoomRequest(
                room_type_id=self.room_type_id,
                check_in=self.check_in,
                check_out=self.check_out,
                adults=self.adults,
                children=self.children,
            )
        ]


class ReservationRoomOut(BaseModel):
    reservation_room_id: int
    room_id: int
    room_number: str | None
    room_type: RoomType
    check_in_date: date
    check_out_date: date
    nights: int
    adults: int
    children: int
    nightly_price: Decimal
    line_total: Decimal
    is_cancelled: bool


class ReservationOut(BaseModel):
    reservation_id: int
    status: str
    created_at: datetime | None
    cancelled_at: datetime | None
    note: str | None
    stay_id: int | None = None
    folio_id: int | None = None
    rooms: list[ReservationRoomOut]
    subtotal: Decimal = Decimal("0.00")
    discount_code: str | None = None
    discount_amount: Decimal = Decimal("0.00")
    total_price: Decimal
    deposit_required: Decimal = Decimal("0.00")
    deposit_paid: Decimal = Decimal("0.00")
    deposit_status: str = "UNPAID"
    deposits: list[ReservationDepositOut] = Field(default_factory=list)


# ---- Week 3: stays, folios, invoices and payments -----------------------


class StayRoomOut(BaseModel):
    stay_room_id: int
    reservation_room_id: int | None
    room_id: int
    room_number: str | None
    housekeeping_status: str | None
    maintenance_status: str | None
    assigned_from: datetime
    assigned_to: datetime | None


class StayOut(BaseModel):
    stay_id: int
    reservation_id: int
    checked_in_by: int | None
    checked_out_by: int | None
    actual_check_in: datetime
    actual_check_out: datetime | None
    status: str
    folio_id: int | None
    rooms: list[StayRoomOut]
    housekeeping_task_ids: list[int] = Field(default_factory=list)


class FolioItemOut(BaseModel):
    folio_item_id: int
    entry_type: str
    description: str
    quantity: Decimal
    unit_price: Decimal
    line_total: Decimal
    source_key: str | None
    occurred_at: datetime | None


class PaymentRequest(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    method: Literal["CASH", "TRANSFER", "CARD", "EWALLET"]
    transaction_ref: str | None = Field(default=None, max_length=80)

    @model_validator(mode="after")
    def _clean_ref(self) -> "PaymentRequest":
        if self.transaction_ref is not None:
            cleaned = self.transaction_ref.strip()
            self.transaction_ref = cleaned or None
        return self


class PaymentOut(BaseModel):
    payment_id: int
    invoice_id: int
    recorded_by: int | None
    amount: Decimal
    method: str
    transaction_ref: str | None
    paid_at: datetime | None


class InvoiceOut(BaseModel):
    invoice_id: int
    folio_id: int
    invoice_number: str
    subtotal: Decimal
    discount_total: Decimal
    tax_amount: Decimal
    gross_total: Decimal
    paid_total: Decimal
    balance_due: Decimal
    issued_at: datetime | None
    status: str
    payments: list[PaymentOut]


class FolioOut(BaseModel):
    folio_id: int
    stay_id: int
    reservation_id: int
    status: str
    opened_at: datetime | None
    closed_at: datetime | None
    items: list[FolioItemOut]
    subtotal: Decimal
    discount_total: Decimal
    tax_amount: Decimal
    gross_total: Decimal
    paid_total: Decimal
    balance_due: Decimal
    invoice: InvoiceOut | None


class PaymentResultOut(BaseModel):
    payment: PaymentOut
    invoice: InvoiceOut
    idempotent_replay: bool = False


# ---- Week 4: services, housekeeping, maintenance and reviews ------------


class ServiceCatalogOut(BaseModel):
    service_id: int
    name: str
    category: str
    unit_price: Decimal
    is_active: bool


class ServiceOrderItemRequest(BaseModel):
    service_id: int = Field(gt=0, le=9223372036854775807)
    quantity: Decimal = Field(default=Decimal("1"), gt=0, max_digits=10, decimal_places=2)


class ServiceOrderCreateRequest(BaseModel):
    """Accepts either `{stay_id, service_id, quantity}` (Guest UI) or `{stay_room_id, items}`."""

    stay_id: int | None = Field(default=None, gt=0, le=9223372036854775807)
    stay_room_id: int | None = Field(default=None, gt=0, le=9223372036854775807)
    service_id: int | None = Field(default=None, gt=0, le=9223372036854775807)
    quantity: Decimal = Field(default=Decimal("1"), gt=0, max_digits=10, decimal_places=2)
    items: list[ServiceOrderItemRequest] | None = Field(default=None, min_length=1, max_length=30)
    assigned_to: int | None = Field(default=None, gt=0, le=9223372036854775807)
    note: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def _validate_order(self) -> "ServiceOrderCreateRequest":
        if self.stay_id is None and self.stay_room_id is None:
            raise ValueError("Cần truyền `stay_id` hoặc `stay_room_id`.")
        if self.items is not None:
            if self.service_id is not None:
                raise ValueError("Không truyền đồng thời `items` và `service_id`.")
        elif self.service_id is None:
            raise ValueError("Cần truyền `service_id` hoặc danh sách `items`.")
        return self

    def normalized_items(self) -> list[ServiceOrderItemRequest]:
        if self.items is not None:
            return self.items
        return [ServiceOrderItemRequest(service_id=self.service_id, quantity=self.quantity)]


class ServiceOrderItemOut(BaseModel):
    service_order_item_id: int
    service_id: int
    service_name: str
    name: str
    category: str
    quantity: Decimal
    unit_price: Decimal
    line_total: Decimal
    folio_item_id: int | None
    source_key: str | None


class ServiceOrderOut(BaseModel):
    service_order_id: int
    stay_id: int
    stay_room_id: int
    room_id: int
    room_number: str | None
    assigned_to: int | None
    assignee_name: str | None
    status: str
    ordered_at: datetime | None
    completed_at: datetime | None
    service_id: int | None = None
    service_name: str | None = None
    category: str | None = None
    quantity: Decimal = Decimal("0.00")
    unit_price: Decimal = Decimal("0.00")
    line_total: Decimal = Decimal("0.00")
    total_price: Decimal = Decimal("0.00")
    folio_item_id: int | None = None
    source_key: str | None = None
    service: ServiceCatalogOut | None = None
    items: list[ServiceOrderItemOut]


class AssignEmployeeRequest(BaseModel):
    assigned_to: int = Field(gt=0, le=9223372036854775807)


class CancelOrderRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=200)


class HousekeepingTaskCreateRequest(BaseModel):
    room_id: int = Field(gt=0, le=9223372036854775807)
    assigned_to: int | None = Field(default=None, gt=0, le=9223372036854775807)
    scheduled_at: datetime | None = None


class HousekeepingTaskOut(BaseModel):
    task_id: int
    room_id: int
    room_number: str | None
    assigned_to: int | None
    assignee_name: str | None
    scheduled_at: datetime
    completed_at: datetime | None
    status: str


class RoomHousekeepingStatusRequest(BaseModel):
    housekeeping_status: Literal["CLEAN", "DIRTY", "INSPECTED", "OUT_OF_SERVICE"]


class MaintenanceTicketCreateRequest(BaseModel):
    room_id: int = Field(gt=0, le=9223372036854775807)
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
    ]
    assigned_to: int | None = Field(default=None, gt=0, le=9223372036854775807)
    maintenance_status: Literal["MINOR_ISSUE", "OUT_OF_ORDER"] = "OUT_OF_ORDER"


class MaintenanceTicketResolveRequest(BaseModel):
    note: str | None = Field(default=None, max_length=200)


class MaintenanceTicketOut(BaseModel):
    ticket_id: int
    room_id: int
    room_number: str | None
    reported_by: int
    reported_by_name: str | None
    assigned_to: int | None
    assignee_name: str | None
    description: str
    status: str
    reported_at: datetime
    closed_at: datetime | None


class ReviewCreateRequest(BaseModel):
    stay_id: int | None = Field(default=None, gt=0, le=9223372036854775807)
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)


class ReviewUpdateRequest(BaseModel):
    rating: int | None = Field(default=None, ge=1, le=5)
    comment: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def _has_changes(self) -> "ReviewUpdateRequest":
        if self.rating is None and self.comment is None:
            raise ValueError("Cần cung cấp ít nhất `rating` hoặc `comment` để cập nhật.")
        return self


class EligibleReviewStayOut(BaseModel):
    stay_id: int
    reservation_id: int
    actual_check_in: datetime
    actual_check_out: datetime | None
    room_numbers: list[str]
    already_reviewed: bool


class ReviewOut(BaseModel):
    review_id: int
    stay_id: int
    guest_id: int
    guest_name: str | None = None
    rating: int
    comment: str | None
    created_at: datetime | None


class DeleteOut(BaseModel):
    deleted: bool = True
    soft_deleted: bool = False
    id: int


# ---- Admin & Staff CRUD management schemas ------------------------------

RoomTypeName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]
RoomNumber = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=15)
]
AmenityName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]
ServiceName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
JobTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]

ServiceCategory = Literal["FOOD", "BEVERAGE", "LAUNDRY", "SPA", "TRANSPORT", "OTHER"]
StaffRoleCode = Literal["ADMIN", "RECEPTION", "HOUSEKEEPING", "MAINTENANCE", "ACCOUNTANT"]
HousekeepingStatus = Literal["CLEAN", "DIRTY", "INSPECTED", "OUT_OF_SERVICE"]
MaintenanceStatus = Literal["OK", "MINOR_ISSUE", "OUT_OF_ORDER"]


class RoomTypeAdminOut(BaseModel):
    room_type_id: int
    name: str
    max_guests: int
    base_price: Decimal
    is_active: bool
    room_count: int = 0
    active_room_count: int = 0


class RoomTypeCreateRequest(BaseModel):
    name: RoomTypeName
    max_guests: int = Field(ge=1, le=20)
    base_price: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    is_active: bool = True


class RoomTypeUpdateRequest(BaseModel):
    name: RoomTypeName | None = None
    max_guests: int | None = Field(default=None, ge=1, le=20)
    base_price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    is_active: bool | None = None


class RoomCreateRequest(BaseModel):
    room_number: RoomNumber
    room_type_id: int = Field(gt=0, le=9223372036854775807)
    floor: int = Field(ge=0, le=200)
    housekeeping_status: HousekeepingStatus = "CLEAN"
    maintenance_status: MaintenanceStatus = "OK"
    is_active: bool = True
    amenity_ids: list[int] = Field(default_factory=list, max_length=50)


class RoomUpdateRequest(BaseModel):
    room_number: RoomNumber | None = None
    room_type_id: int | None = Field(default=None, gt=0, le=9223372036854775807)
    floor: int | None = Field(default=None, ge=0, le=200)
    housekeeping_status: HousekeepingStatus | None = None
    maintenance_status: MaintenanceStatus | None = None
    is_active: bool | None = None
    amenity_ids: list[int] | None = Field(default=None, max_length=50)


class RoomAmenitiesUpdateRequest(BaseModel):
    amenity_ids: list[int] = Field(default_factory=list, max_length=50)


class AmenityOut(BaseModel):
    amenity_id: int
    name: str
    room_count: int = 0


class AmenityCreateRequest(BaseModel):
    name: AmenityName


class AmenityUpdateRequest(BaseModel):
    name: AmenityName


class ServiceCreateRequest(BaseModel):
    name: ServiceName
    category: ServiceCategory
    unit_price: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    is_active: bool = True


class ServiceUpdateRequest(BaseModel):
    name: ServiceName | None = None
    category: ServiceCategory | None = None
    unit_price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    is_active: bool | None = None


class GuestOut(BaseModel):
    guest_id: int
    user_id: int | None
    full_name: str
    phone: str
    email: str | None
    reservation_count: int = 0
    stay_count: int = 0
    in_house: bool = False


class GuestCreateRequest(BaseModel):
    full_name: FullName
    phone: Phone
    email: Email | None = None


class GuestUpdateRequest(BaseModel):
    full_name: FullName | None = None
    phone: Phone | None = None
    email: Email | None = None


class EmployeeOut(BaseModel):
    employee_id: int
    user_id: int
    email: str
    full_name: str
    job_title: str
    roles: list[str]
    is_active: bool


class EmployeeCreateRequest(BaseModel):
    email: Email
    password: str = Field(min_length=8, max_length=128)
    full_name: FullName
    job_title: JobTitle
    role_code: StaffRoleCode = "RECEPTION"

    @field_validator("password")
    @classmethod
    def _validate_password(cls, value: str) -> str:
        return _check_not_weak_password(value, require_letter_and_digit=True)


class EmployeeUpdateRequest(BaseModel):
    full_name: FullName | None = None
    job_title: JobTitle | None = None
    role_code: StaffRoleCode | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def _validate_password(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _check_not_weak_password(value, require_letter_and_digit=True)


# ---- Integrated Grounded Chatbot (RBAC + Optional Gemini API) -----------


class ChatHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=600)]


class ChatRequest(BaseModel):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=600)]
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=6)


class ChatSourceOut(BaseModel):
    type: str
    name: str
    reference: str


class ChatResponseOut(BaseModel):
    answer: str
    intent: str
    mode: Literal["gemini", "grounded_fallback", "guard"]
    role_scope: str
    sources: list[ChatSourceOut]
    suggestions: list[str] = Field(default_factory=list)


class ChatStatusOut(BaseModel):
    enabled: bool = True
    gemini_configured: bool
    gemini_model: str
    role_scope: str
    suggestions: list[str] = Field(default_factory=list)
