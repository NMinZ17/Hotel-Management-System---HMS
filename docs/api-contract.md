# Hợp đồng tích hợp HMS

Backend tuần 1 cung cấp hai endpoint đọc bên dưới. Hướng dẫn chạy ở [backend-week1.md](backend-week1.md), kết quả kiểm tra ở [báo cáo kiểm thử](testing/backend-week1.md).

## Tuần 1: endpoint đọc dữ liệu

Base URL khi phát triển: `http://127.0.0.1:8000`. Các route đã bao gồm tiền tố `/api`.

`GET /` chuyển hướng `307` đến `/docs` để mở Swagger UI.

### GET /api/health (và alias GET /api/v1/health)

Trả `200 OK` khi tiến trình API xử lý được request (cả hai đường dẫn `/api/health` và `/api/v1/health` trả cùng payload để phục vụ kiểm tra trực tiếp lẫn qua NGINX reverse proxy trên VM1):

```json
{"status":"ok","service":"hms-api"}
```

Endpoint này không truy vấn PostgreSQL. Health trả 200 chưa chứng minh kết nối database hoạt động; cần gọi thêm `/api/rooms`.

### GET /api/rooms

Đọc PostgreSQL, chỉ lấy phòng đang hoạt động thuộc loại phòng đang hoạt động. Đây là danh mục phòng tuần 1, chưa phải tìm phòng trống theo ngày và chưa xác nhận phòng có thể đặt. Sắp xếp theo `room_number`, rồi `room_id`.

| Query parameter | Kiểu và giới hạn | Mặc định |
| --- | --- | --- |
| `room_type_id` | Số nguyên từ 1 đến 9223372036854775807; tùy chọn | Không lọc loại phòng |
| `limit` | Số nguyên từ 1 đến 200 | 100 |
| `offset` | Số nguyên từ 0 đến 9223372036854775807 | 0 |

Ví dụ request: `GET /api/rooms?room_type_id=1&limit=20&offset=0`.

Response `200 OK` là **mảng JSON**, không có envelope `data` hoặc `items`. Nếu không có bản ghi phù hợp, trả `[]`. Một phần tử trích từ [response chạy thật với seed Trang](evidence/w01/minh-rooms-response.json):

```json
[
  {
    "room_id": 101,
    "room_number": "101",
    "room_type_id": 1,
    "floor": 1,
    "housekeeping_status": "CLEAN",
    "maintenance_status": "OK",
    "room_type": {
      "room_type_id": 1,
      "name": "Standard",
      "max_guests": 2,
      "base_price": "800000.00"
    }
  }
]
```

`base_price` khi có giá trị là chuỗi thập phân, giữ độ chính xác của PostgreSQL `NUMERIC`. Schema hiện tại cho phép `NULL` ở `room_number`, `floor`, hai trạng thái phòng và `room_type.name`, `max_guests`, `base_price`; API giữ `null` tương ứng, không tự tạo dữ liệu thay thế. `room_id`, `room_type_id` và đối tượng `room_type` luôn có trong mỗi phần tử trả về. Phòng không có loại phòng phù hợp hoặc không có cờ hoạt động `true` bị loại khỏi danh sách.

Frontend định dạng giá để hiển thị; số tiền nghiệp vụ vẫn do backend xác nhận. Giữ nguyên trạng thái từ DB; seed Trang được kiểm tra hiện dùng `maintenance_status="OK"`. Cần nhóm chốt từ vựng trạng thái trước khi mở rộng nghiệp vụ, không tự đổi tên trong frontend. Vệ sinh và bảo trì là hai nhóm trạng thái độc lập.

### Lỗi tuần 1

| HTTP status | Trường hợp | Response |
| --- | --- | --- |
| 422 | Query sai kiểu hoặc ngoài giới hạn, được kiểm tra trước khi mở kết nối DB | Validation chuẩn FastAPI, `detail` là danh sách lỗi |
| 503 | Thiếu cấu hình DB, lỗi kết nối hoặc truy vấn DB | Body cố định bên dưới |

```json
{
  "detail": {
    "code": "DATABASE_UNAVAILABLE",
    "message": "Không thể đọc dữ liệu phòng. Kiểm tra cấu hình và kết nối PostgreSQL."
  }
}
```

Không trả chuỗi kết nối, mật khẩu hoặc lỗi nội bộ PostgreSQL trong response. Không thay lỗi DB bằng mảng mock hoặc mảng rỗng.

### Cấu hình ghép frontend

- Frontend dùng `VITE_API_BASE_URL=http://127.0.0.1:8000/api` nếu client ghép thêm `/rooms`. Thống nhất tên biến giữa cấu hình và mã client, không ghép `/api` hai lần.
- Backend đọc `DATABASE_URL` và `CORS_ORIGINS` từ `backend/.env`. CORS mặc định cho phép `http://localhost:5173` và `http://127.0.0.1:5173`; origin bổ sung ngăn cách bằng dấu phẩy.
- Frontend phân biệt đang tải, lỗi và mảng rỗng. Khi API trả 503 hoặc lỗi mạng, hiển thị lỗi thay vì dữ liệu mock.
- Kiểm tra tích hợp bằng cách thay dữ liệu DB phát triển, gọi lại API rồi tải lại UI; lưu response/SQL/ảnh tương ứng.

Hướng dẫn chạy và request kiểm tra: [backend tuần 1](backend-week1.md).

## Tuần 2: xác thực, tìm phòng và đặt / hủy

Cần `AUTH_SECRET` trong `backend/.env` (xem `.env.example`). Lỗi nghiệp vụ luôn có dạng `{"detail": {"code": "...", "message": "..."}}`. Mọi route ghi dữ liệu chạy trong một transaction; lỗi DB trả `503 DATABASE_UNAVAILABLE`, không bao giờ trả 2xx.

Token: gửi header `Authorization: Bearer <access_token>`. Vai trò theo seed: `ADMIN`, `RECEPTION` (nhân viên), `GUEST`. Mật khẩu băm scrypt; tài khoản seed dùng `demo_hash` không đăng nhập được cho tới khi đặt lại mật khẩu thật.

| Endpoint | Quyền | Kết quả |
| --- | --- | --- |
| `POST /api/auth/register` `{email, password≥8, full_name, phone}` | Công khai | 201 `UserOut`; 409 `EMAIL_TAKEN`; 422 thiếu/sai trường (kể cả thiếu `phone`). `phone` phải là số Việt Nam dạng `0` + 9 chữ số hoặc `+84` + 9 chữ số (tối đa 20 ký tự; có thể dùng dấu phân nhóm). |
| `POST /api/auth/login` `{email, password}` | Công khai | 200 `{access_token, token_type, expires_in, user}`; 401 sai thông tin; 503 `AUTH_NOT_CONFIGURED` |
| `GET /api/auth/me` | Đã đăng nhập | 200 `UserOut`; 401 |
| `GET /api/availability?check_in&check_out&guests=1&room_type_id?` | Công khai | 200 mảng `{room_type, available_rooms, nights, nightly_price, total_price}`; 422 `INVALID_DATES` |
| `POST /api/reservations` (1 phòng: `{room_type_id, check_in, check_out, adults, children=0, ...}` hoặc nhiều phòng: `{rooms: [...], companion_guest_ids?, discount_code?, note?}`) | GUEST | 201 `ReservationOut`; 404 `ROOM_TYPE_NOT_FOUND`/`GUEST_NOT_FOUND`/`DISCOUNT_NOT_FOUND`; 409 `NO_ROOM_AVAILABLE`; 422 `INVALID_DATES`/`INVALID_GUESTS`/`INVALID_DISCOUNT`; 403 tài khoản nhân viên |
| `GET /api/reservations/mine` | GUEST | 200 mảng `ReservationOut` |
| `GET /api/reservations/{id}` | Chủ đơn hoặc nhân viên | 200; 404 `RESERVATION_NOT_FOUND` (kể cả đơn của người khác) |
| `POST /api/reservations/{id}/cancel` `{reason?}` | Chủ đơn hoặc nhân viên | 200 `ReservationOut`; ghi `reason` (nếu có) vào `audit_event`; hủy lặp trả lại đơn đã hủy, không đổi `cancelled_at`; 409 nếu đã check-in |

Quy tắc: khoảng ngày `[check_in, check_out)`, không ở quá khứ (giờ UTC+7), tối đa 30 đêm; `adults ≥ 1` và `adults + children ≤ max_guests`. Server khóa phòng ứng viên theo thứ tự `room_id` tăng dần (tránh deadlock khi đặt nhiều phòng) và chọn phòng vật lý còn trống nguyên tử — thiếu bất kỳ dòng phòng nào sẽ rollback toàn bộ đơn (`409`). Giá đêm được chụp vào `reservation_room.nightly_price`; `line_total = nightly_price × nights`, `subtotal` cộng các dòng chưa hủy, `total_price = subtotal − discount_amount`. Hủy cập nhật `reservation.status = CANCELLED`, `cancelled_at` và `reservation_room.is_cancelled`, giữ nguyên lịch sử và ghi `audit_event`. Tiền là chuỗi thập phân.

## Tuần 3: check-in, folio, hóa đơn, thanh toán và check-out

Các thao tác nghiệp vụ ghi nhận yêu cầu tài khoản nhân viên (`ADMIN` hoặc `RECEPTION`) có bản ghi `employee` đang hoạt động (`employee_id` được trả thêm trong `UserOut`); khách chỉ được đọc `stay`, `folio`, `invoice` thuộc đơn của chính mình (đơn người khác trả `404`).

| Endpoint | Quyền | Kết quả |
| --- | --- | --- |
| `POST /api/reservations/{id}/check-in` | Nhân viên | 200 `StayOut` (gồm `folio_id`, danh sách `rooms`); lặp trên đơn đang `IN_HOUSE` trả lại lượt ở cũ; 409 `ROOM_NOT_CLEAN` / `ROOM_MAINTENANCE_BLOCKED` / `ROOM_OCCUPIED` / `RESERVATION_NOT_CHECKINABLE` / `ALREADY_CHECKED_OUT` |
| `GET /api/stays/{id}` | Nhân viên hoặc chủ đơn | 200 `StayOut`; 404 `STAY_NOT_FOUND` |
| `GET /api/folios/{id}` | Nhân viên hoặc chủ đơn | 200 `FolioOut` (danh sách `items`, `subtotal`, `discount_total`, `tax_amount`, `gross_total`, `paid_total`, `balance_due`, `invoice`); 404 `FOLIO_NOT_FOUND` |
| `POST /api/folios/{id}/invoices` | Nhân viên | 200 `InvoiceOut` (mã `INV-YYYYMM-NNNN`, gọi lặp trả lại hóa đơn hiện hành, tự cập nhật khi folio `OPEN` có thêm phí mới); 404 `FOLIO_NOT_FOUND`; 409 `FOLIO_VOID` / `INVOICE_OVERPAID` |
| `GET /api/invoices/{id}` | Nhân viên hoặc chủ đơn | 200 `InvoiceOut` kèm `payments`; 404 `INVOICE_NOT_FOUND` |
| `POST /api/invoices/{id}/payments` `{amount>0, method: "CASH"\|"TRANSFER"\|"CARD"\|"EWALLET", transaction_ref?}` | Nhân viên | 200 `{payment, invoice, idempotent_replay}`; lặp cùng `transaction_ref` + `invoice_id` + `amount` + `method` trả lại giao dịch cũ (`idempotent_replay=true`); 409 `OVERPAYMENT` / `INVOICE_ALREADY_PAID` / `DUPLICATE_TRANSACTION_REF` / `INVOICE_VOID` |
| `POST /api/stays/{id}/check-out` | Nhân viên | 200 `StayOut` (gồm `housekeeping_task_ids`); đóng `folio` (`CLOSED`), cập nhật `stay` & `reservation` (`CHECKED_OUT`), chuyển phòng `housekeeping_status=DIRTY` (giữ nguyên `maintenance_status`), tạo `housekeeping_task` `PENDING`; gọi lặp trả lại lượt ở đã chốt; 409 `PAYMENT_REQUIRED` / `INVOICE_STALE` / `OPEN_SERVICE_ORDERS` |

Công thức tài chính (khớp `database/seeds/06_financial_fixture.sql` và ràng buộc `V002`):
- Tiền phòng khi check-in ghi `folio_item` (`entry_type='CHARGE'`, `quantity=nights`, `unit_price=nightly_price`, `source_key='ROOM:<reservation_room_id>:<check_in_date>'`).
- Mã giảm giá của đơn ghi `folio_item` (`entry_type='DISCOUNT'`, `quantity=1`, `unit_price=-discount_amount <= 0`, `source_key='DISC:<reservation_id>:<discount_id>'`), tính lại theo tổng `CHARGE` (`PERCENT` hoặc `FIXED`, không vượt `subtotal`).
- `net = subtotal - discount_total`; `tax_amount = 8% × net` (làm tròn `ROUND_HALF_UP` đến 2 chữ số thập phân, hoặc lấy tổng các dòng `TAX` tường minh nếu có); `gross_total = net + tax_amount`; `balance_due = gross_total - paid_total`.
- Kiểm tra phòng trước check-in: `housekeeping_status IN ('CLEAN', 'INSPECTED')` và `maintenance_status = 'OK'` (chặn `DIRTY`, `OUT_OF_SERVICE`, `MINOR_ISSUE`, `OUT_OF_ORDER`, `BLOCKED`).

## Tuần 4: dịch vụ ghi phí, dọn phòng, bảo trì, đánh giá và phân quyền

Các nhóm vai trò nhân viên được hỗ trợ: `ADMIN`, `RECEPTION`, `HOUSEKEEPING`, `MAINTENANCE`, `ACCOUNTANT` (nhóm điều phối/quản lý: `ADMIN`, `RECEPTION`). Nhân viên chỉ được thao tác (`claim`, `start`, `complete`, `resolve`) trên công việc giao cho chính `employee_id` của mình; công việc của nhân viên khác trả `403 FORBIDDEN` (**T07**). CORS mở `GET, POST, PATCH, PUT, DELETE, OPTIONS`.

| Endpoint | Quyền | Kết quả |
| --- | --- | --- |
| `GET /api/reservations?status?&guest_id?&limit=50&offset=0` | Nhân viên | 200 mảng `ReservationOut` (kèm `stay_id`, `folio_id`) |
| `GET /api/services?category?&include_inactive=false&limit=100&offset=0` | Công khai | 200 mảng `ServiceCatalogOut` |
| `GET /api/service-orders?stay_id?&stay_room_id?&status?&assigned_to?&limit=100&offset=0` | Đã đăng nhập | 200 mảng `ServiceOrderOut` (khách chỉ thấy đơn thuộc lượt ở của mình) |
| `POST /api/service-orders` (`{stay_id, service_id, quantity, note?}` hoặc `{stay_room_id, items: [...]}`) | Khách chủ đơn hoặc nhân viên | 201 `ServiceOrderOut` (`PENDING`); 409 `FOLIO_CLOSED` nếu đã check-out |
| `POST /api/service-orders/{id}/assign` `{assigned_to}` | Nhân viên (đổi người khác cần `ADMIN`/`RECEPTION`) | 200 `ServiceOrderOut`; 403 `FORBIDDEN`; 409 `ORDER_CLOSED` |
| `POST /api/service-orders/{id}/claim` | Nhân viên | 200 `ServiceOrderOut` (`IN_PROGRESS`); 403 nếu đã giao người khác |
| `POST /api/service-orders/{id}/complete` | Nhân viên được giao | 200 `ServiceOrderOut` (`COMPLETED`); khóa `folio FOR UPDATE` trước `service_order`, ghi `CHARGE` với `source_key='SOI:<item_id>'`, tự đồng bộ `DISCOUNT`; gọi lặp không sinh phí trùng (**T06**); 409 `FOLIO_CLOSED` (**T08**) / `ORDER_UNASSIGNED`; 403 nếu không phải người được giao |
| `POST /api/service-orders/{id}/cancel` `{reason?}` | Nhân viên được giao / quản lý / khách (khi `PENDING`) | 200 `ServiceOrderOut` (`CANCELLED`); 409 nếu đã `COMPLETED` |
| `GET /api/housekeeping-tasks?status?&room_id?&assigned_to?&limit=100&offset=0` | Nhân viên | 200 mảng `HousekeepingTaskOut` |
| `POST /api/housekeeping-tasks` `{room_id, assigned_to?, scheduled_at?}` | Nhân viên | 201 `HousekeepingTaskOut` (`PENDING`) |
| `POST /api/housekeeping-tasks/{id}/assign` · `/start` · `/complete` · `/cancel` | Nhân viên (theo phân công) | 200 `HousekeepingTaskOut`; `/complete` **chỉ** đổi `room.housekeeping_status = 'CLEAN'`, giữ nguyên `maintenance_status` |
| `PATCH /api/rooms/{id}/housekeeping-status` `{housekeeping_status}` | Nhân viên | 200 `Room`; chỉ cập nhật `housekeeping_status` |
| `GET /api/maintenance-tickets?status?&room_id?&assigned_to?&limit=100&offset=0` | Nhân viên | 200 mảng `MaintenanceTicketOut` |
| `POST /api/maintenance-tickets` `{room_id, description, assigned_to?, maintenance_status?}` | Nhân viên | 201 `MaintenanceTicketOut` (`OPEN`); **chỉ** đổi `room.maintenance_status` (`OUT_OF_ORDER`/`MINOR_ISSUE`), giữ nguyên `housekeeping_status` |
| `POST /api/maintenance-tickets/{id}/assign` · `/start` · `/resolve` · `/close` | Nhân viên (theo phân công) | 200 `MaintenanceTicketOut`; `/close` khôi phục `room.maintenance_status = 'OK'` khi không còn phiếu mở trên phòng đó |
| `GET /api/reviews?stay_id?&limit=50&offset=0` | Công khai | 200 mảng `ReviewOut` |
| `POST /api/reviews` `{stay_id, rating: 1..5, comment?}` | GUEST (thuộc lượt ở) | 201 `ReviewOut`; 409 `STAY_NOT_CHECKED_OUT` nếu chưa check-out hoặc `REVIEW_ALREADY_EXISTS` nếu đánh giá trùng |

## Tuần 5: sáu báo cáo quản trị R01–R06 và phân trang

Tất cả 6 endpoint báo cáo chỉ dành cho tài khoản có vai trò **`ADMIN`** (`401` chưa đăng nhập, `403 FORBIDDEN` cho `GUEST` và các vai trò nhân viên khác). Dùng khoảng nửa mở `[from_date, to_date)` theo múi giờ `Asia/Ho_Chi_Minh`, bắt buộc `to_date > from_date` và tối đa `366` ngày (`422 INVALID_REPORT_PERIOD`). Hỗ trợ đồng thời tiền tố `/api/v1/reports/...` (chuẩn frontend) và `/api/reports/...`.

| Endpoint | Tham số lọc | Kết quả |
| --- | --- | --- |
| `GET /api/v1/reports/r01-occupancy` | `from_date`, `to_date`, `room_type_id?` | 200 `{report_code: "R01", period, summary, breakdown_by_room_type}` |
| `GET /api/v1/reports/r02-revenue` | `from_date`, `to_date`, `room_type_id?`, `granularity=DAY\|WEEK\|MONTH`, `limit=366` | 200 `{report_code: "R02", period, currency, summary, series}` (aggregate `folio_item` tách biệt với `invoice`) |
| `GET /api/v1/reports/r03-billing-cashflow` | `from_date`, `to_date`, `limit=100` | 200 `{report_code: "R03", period, currency, summary, collections_by_method, open_folios}` (aggregate `payment` & `stay_room` tách biệt) |
| `GET /api/v1/reports/r04-booking-funnel` | `from_date`, `to_date`, `room_type_id?` | 200 `{report_code: "R04", period, summary, promo_performance}` |
| `GET /api/v1/reports/r05-services` | `from_date`, `to_date` | 200 `{report_code: "R05", period, currency, summary, breakdown_by_category}` |
| `GET /api/v1/reports/r06-operations-csat` | `from_date`, `to_date` | 200 `{report_code: "R06", period, housekeeping, maintenance, guest_satisfaction}` |


