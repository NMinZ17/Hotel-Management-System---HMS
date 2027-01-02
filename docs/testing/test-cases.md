# Đặc tả kiểm thử tranh chấp & đặt phòng – HMS Tuần 3 (T01–T05)

**Mã công việc:** HMS-W3-THU  
**Issue:** [#13](https://github.com/NMinZ17/Hotel-Management-System---HMS/issues/13)  
**Người phụ trách:** Đỗ Thị Thanh Thư  
**Reviewer:** `maingoclinh1681`  
**Phụ thuộc:** `HMS-W2-MINH` (PR #37 — API đặt/hủy phòng), `HMS-W2-TRANG` (Schema, migration & SQL kiểm chứng)

---

## 1. Hợp đồng API & Cấu hình Fixture

### 1.1. Endpoint & Payload đối chiếu từ Backend (`origin/pr/37`)
- **Tìm phòng trống:** `GET /api/availability?check_in=YYYY-MM-DD&check_out=YYYY-MM-DD&guests=1&room_type_id=<id>`
- **Đăng ký / Đăng nhập khách:** `POST /api/auth/register`, `POST /api/auth/login` → nhận `access_token` (`Bearer`)
- **Đặt phòng:** `POST /api/reservations`
  - Đặt 1 phòng: `{"room_type_id": 2, "check_in": "2026-12-20", "check_out": "2026-12-22", "adults": 2, "children": 0}`
  - Đặt nhiều phòng: `{"rooms": [{"room_type_id": 2, "check_in": "...", "check_out": "...", "adults": 1, "children": 0}], "companion_guest_ids": [], "discount_code": "...", "note": "..."}`
- **Hủy đơn:** `POST /api/reservations/{reservation_id}/cancel` (không cần body)
- **Cơ chế Backend (`backend/app/services/booking.py`):** Chạy trong 1 transaction (`get_tx`), lấy `pg_advisory_xact_lock`, khóa phòng ứng viên theo thứ tự `room_id` tăng dần bằng `SELECT ... FOR UPDATE` để tránh deadlock và chống double-booking.

### 1.2. Cấu hình phòng Fixture
> **[Ghi chú — Cần xác nhận với Minh]:** Chốt cấu hình fixture phòng cuối cùng dùng cho T01–T05 trên môi trường test dùng chung.

Đối chiếu `database/seed.sql` và `database/seeds/03_test_fixture.sql`:
- `room_type_id = 2` (`Deluxe`, `max_guests = 3`, `base_price = 1200000.00`) có **đúng 1 phòng vật lý** (`room_id = 201`, `room_number = '201'`, `housekeeping_status = 'CLEAN'`, `maintenance_status = 'OK'`, `is_active = TRUE`).
- Đơn seed `#2` trên phòng `201` đã `CHECKED_OUT` ở `2026-11-01..2026-11-03`, nên với khoảng ngày tương lai `[2026-12-20, 2026-12-22)`, `Deluxe` có `available_rooms = 1` — phù hợp để ép tranh chấp 2 luồng cho đúng 1 phòng mà không cần sửa seed gốc.
- Ngoài ra, `room_type_id = 1` (`Standard`) có 2 phòng `101`, `102`; trong `[2026-12-10, 2026-12-12)` phòng `102` đã có đơn seed `#1` nên chỉ còn phòng `101`.

---

## 2. Chi tiết 5 kịch bản kiểm thử (T01–T05)

Script thực thi tự động độc lập: [`tests/w03/concurrency_http_test.py`](../../tests/w03/concurrency_http_test.py).

| Mã | Tên kịch bản | Đầu vào & Cách thực hiện | Kết quả kỳ vọng (HTTP & DB) |
|---|---|---|---|
| **T01** | **Tranh phòng đồng thời** | 2 luồng HTTP (`Thread-A`, `Thread-B`) dùng 2 tài khoản `GUEST` độc lập, đồng bộ điểm xuất phát bằng `threading.Barrier(2)`, cùng gọi `POST /api/reservations` cho `room_type_id = 2` trong `[2026-12-20, 2026-12-22)`. | - Đúng **1 luồng** trả `201 Created` (`status = CONFIRMED`, cấp phòng `201`).<br>- Đúng **1 luồng** trả `409 Conflict` (`detail.code = NO_ROOM_AVAILABLE`).<br>- DB chỉ có **đúng 1** `reservation_room` active trong `[2026-12-20, 2026-12-22)`. |
| **T02** | **Ngày liền kề** | Sau khi T01 thành công, Guest B gọi `POST /api/reservations` cho `room_type_id = 2` với `check_in = 2026-12-22` (trùng `check_out` của T01) và `check_out = 2026-12-24`. | - HTTP `201 Created`.<br>- Xếp được vào chính phòng `201` vì khoảng nửa mở `[check_in, check_out)` cho phép nhận ngày khách trước trả. |
| **T03** | **Ngày sai** | Gửi `POST /api/reservations` với 3 trường hợp:<br>1) `check_out == check_in` (`2026-12-25` → `2026-12-25`)<br>2) `check_out < check_in` (`2026-12-26` → `2026-12-25`)<br>3) `check_in < today` (ngày quá khứ). | - HTTP `422 Unprocessable Entity`.<br>- `detail.code = INVALID_DATES`.<br>- Không phát sinh dữ liệu trong DB. |
| **T04** | **Lỗi giữa transaction (Rollback)** | Gửi yêu cầu gây lỗi sau bước kiểm tra ban đầu trong cùng 1 transaction `get_tx`:<br>- **T04a:** Đặt đơn đa phòng gồm 2 dòng `room_type_id = 2` trong `[2026-12-26, 2026-12-28)` (chỉ có 1 phòng vật lý `201` → dòng 1 tìm thấy `201`, dòng 2 thiếu phòng → raise `409 NO_ROOM_AVAILABLE`).<br>- **T04b:** Đặt 1 phòng với `companion_guest_ids: [999999999]` → raise `404 GUEST_NOT_FOUND`.<br>*(Ghi chú: không tự sửa code backend để chèn lỗi nhân tạo).* | - HTTP `409` (T04a) / `404` (T04b).<br>- Toàn bộ transaction rollback: **0 bản ghi** `reservation` / `reservation_room` được ghi cho `[2026-12-26, 2026-12-28)`.<br>- `GET /api/availability` vẫn trả `available_rooms = 1`. |
| **T05** | **Hủy lặp & Đặt lại** | 1) Gọi `POST /api/reservations/{id_T02}/cancel` **lần 1**.<br>2) Gọi `POST /api/reservations/{id_T02}/cancel` **lần 2** (hủy lặp).<br>3) Guest A đặt lại đúng khoảng `[2026-12-22, 2026-12-24)` bằng `POST /api/reservations`. | - Hủy lần 1: `200 OK`, `status = CANCELLED`, `is_cancelled = TRUE`.<br>- Hủy lần 2: `200 OK`, `status = CANCELLED`, `cancelled_at` giữ nguyên không đổi (idempotent).<br>- Đặt lại: `201 Created`, phòng `201` được đặt lại hợp lệ. |

---

## 3. Câu lệnh SQL xác nhận trạng thái phòng & đơn đặt
> **[Ghi chú — Cần xác nhận với Trang]:** Xác nhận bộ truy vấn dưới đây (đối chiếu từ `database/migrations/verify_final_state.sql` và `database/tests/verify_rules.sql`) làm tiêu chuẩn nghiệm chứng DB sau khi chạy T01–T05.

```sql
-- 1) Kiểm tra không có 2 đơn active trùng khoảng ngày trên cùng phòng (phải trả 0 dòng)
SELECT a.room_id, a.reservation_room_id AS rr1, b.reservation_room_id AS rr2
FROM reservation_room AS a
JOIN reservation_room AS b
  ON a.room_id = b.room_id
 AND a.reservation_room_id < b.reservation_room_id
 AND a.is_cancelled IS NOT TRUE AND b.is_cancelled IS NOT TRUE
 AND a.check_in_date < b.check_out_date
 AND a.check_out_date > b.check_in_date;

-- 2) Kiểm tra các đơn trên phòng test (room_id = 201) sau khi chạy T01–T05
SELECT r.reservation_id, r.status, r.created_at, r.cancelled_at,
       rr.reservation_room_id, rr.room_id, rr.check_in_date, rr.check_out_date, rr.is_cancelled
FROM reservation AS r
JOIN reservation_room AS rr ON rr.reservation_id = r.reservation_id
WHERE rr.room_id = 201
  AND rr.check_in_date >= '2026-12-20'
ORDER BY r.reservation_id;

-- 3) Kiểm tra T04 không để lại đơn mồ côi trong [2026-12-26, 2026-12-28) (phải trả 0)
SELECT COUNT(*) AS orphan_count
FROM reservation_room
WHERE room_id = 201
  AND check_in_date = '2026-12-26'
  AND check_out_date = '2026-12-28'
  AND is_cancelled IS NOT TRUE;
```

> *Đã kiểm thử thực tế T01–T05 trên hms_test (HMS-W3-THU).*

<!-- HMS-W3-THU: verified T01-T05 specification -->

---

# Đặc tả kiểm thử Tuần 4 – Dịch vụ, Quyền sở hữu, Thanh toán & Check-out đồng thời (T06–T08)

**Mã công việc:** HMS-W4-THU  
**Issue:** [#17](https://github.com/NMinZ17/Hotel-Management-System---HMS/issues/17)  
**Người phụ trách:** Đỗ Thị Thanh Thư  
**Reviewer:** `maingoclinh1681`  
**Phụ thuộc:** `HMS-W4-MINH` (Issue #14 — API `/api/service-orders`, `/api/housekeeping-tasks`, `/api/maintenance-tickets`), `HMS-W3-MINH` (PR #37 — `stays.py`, `billing.py`), `HMS-W3-TRANG` (`week3_financial_checks.sql`, `V002__hardening_constraints.sql`)

---

## 4. Hợp đồng kiểm thử Tuần 4 & Bất biến giao dịch

1. **Thứ tự khóa chống deadlock & tính phí dịch vụ 1 lần (`T06`):**
   - Khi hoàn thành đơn dịch vụ (`POST /api/service-orders/{id}/complete`), Backend phải khóa `folio` (`SELECT ... FOR UPDATE`) trước `service_order`, kiểm tra `folio.status = 'OPEN'`, sau đó chèn `folio_item` với `source_key` duy nhất (ví dụ `SO:{service_order_id}` hoặc `SOI:{service_order_item_id}` — được gia cố bởi unique index `uq_folio_item_folio_source_key` và `uq_service_order_item_folio_item`), cập nhật `service_order.status = 'COMPLETED'`, `completed_at` và `audit_event` trong cùng 1 transaction.
2. **Quyền sở hữu ở tầng API (`T07`):**
   - Frontend (`/staff/services`, `/staff/housekeeping`) khóa nút thao tác dựa trên so sánh `assignee_id` / `assigned_to` / `staff_id` với `employee_id` của tài khoản đang đăng nhập.
   - Tuy nhiên, quyền an toàn bắt buộc phải được backend kiểm tra tại API (`403 Forbidden`) để chặn request gửi trực tiếp bằng cURL/script từ nhân viên không được phân công hoặc từ `GUEST`.
3. **Chốt hóa đơn & Thanh toán lặp (`T08`):**
   - Đối chiếu `backend/app/services/billing.py` (`origin/Minh-Nhật`): `record_payment` sử dụng `transaction_ref` kết hợp `uq_payment_transaction_ref` để xử lý lặp idempotent (`idempotent_replay: true`), đồng thời chặn `INVOICE_ALREADY_PAID` và `OVERPAYMENT` bằng `409 Conflict`.
4. **Check-out đồng thời hoàn thành dịch vụ:**
   - Đối chiếu `backend/app/services/stays.py` (`origin/Minh-Nhật`): `check_out` kiểm tra `open_services` (`so.status IN ('PENDING', 'IN_PROGRESS')` → `409 OPEN_SERVICE_ORDERS`), kiểm tra tổng hóa đơn khớp với tổng `folio` mới nhất (`409 INVOICE_STALE`), và kiểm tra đã thanh toán đủ (`409 PAYMENT_REQUIRED`).

---

## 5. Chi tiết kịch bản kiểm thử Tuần 4 (T06–T08 & Ca đồng thời)

| Mã | Tên kịch bản | Đầu vào & Cách thực hiện | Kết quả kỳ vọng (HTTP & DB) |
|---|---|---|---|
| **T06** | **Hoàn thành dịch vụ lặp (Idempotent)** | 1) Tạo `stay` đang `CHECKED_IN` (`folio.status = 'OPEN'`) và `service_order` #X (`status = 'IN_PROGRESS'`, `assigned_to = staff_A`, gồm 1 món `An sang`, SL `2`, đơn giá `120.000`).<br>2) Dùng token `staff_A` gọi `POST /api/service-orders/{id}/complete` **lần 1**.<br>3) Gọi tiếp `POST /api/service-orders/{id}/complete` **lần 2** (hoặc bắn 2 luồng đồng thời qua `threading.Barrier(2)`). | - Lần 1: `200 OK`, `service_order.status = 'COMPLETED'`, `completed_at` khác NULL.<br>- Lần 2: `200 OK` (idempotent replay) hoặc `409 Conflict` nếu backend từ chối chuyển trạng thái lặp, nhưng **không bao giờ** sinh thêm dòng `folio_item`.<br>- DB: Bảng `folio_item` có **đúng 1 dòng** phí `240.000` gắn với đơn dịch vụ #X (`uq_service_order_item_folio_item` & `uq_folio_item_folio_source_key` không bị trùng). |
| **T07** | **Quyền sở hữu công việc (Ownership)** | 1) Giao `service_order` #X, `housekeeping_task` #Y, `maintenance_ticket` #Z cho `staff_A` (`employee_id = A`).<br>2) Đăng nhập bằng `staff_B` (`employee_id = B`, `B <> A`) trên UI `/staff/services` và `/staff/housekeeping` → quan sát nút thao tác.<br>3) Gửi trực tiếp HTTP API bằng token `staff_B` tới `/complete`, `/start`, `/resolve`, `/cancel` của các bản ghi thuộc `staff_A`.<br>4) Gửi token `GUEST` tới các endpoint staff và `/api/v1/reports/*`. | - UI: Toàn bộ nút `Nhận xử lý`, `Hoàn thành`, `Hủy`, `Bắt đầu`, `Đã khắc phục`, `Đóng phiếu` trên việc của `staff_A` bị **khóa (`disabled`)** kèm thông báo giao cho nhân viên khác.<br>- API: Trả **`403 Forbidden`** cho `staff_B` (khi chưa phải người được giao) và cho `GUEST`.<br>- DB: Trạng thái các bản ghi và `folio_item` **không thay đổi**. |
| **T08** | **Chốt hóa đơn & Thanh toán lặp** | **T08a (Xuất hóa đơn lặp):** Gọi `POST /api/folios/{folio_id}/invoices` **2 lần** liên tiếp khi `folio` không phát sinh thay đổi.<br>**T08b (Thanh toán lặp cùng `transaction_ref`):** Gọi `POST /api/invoices/{invoice_id}/payments` **2 lần** (hoặc 2 luồng đồng thời) với cùng `{"amount": <gross>, "method": "TRANSFER", "transaction_ref": "TXN-T08-001"}`.<br>**T08c (Thanh toán lặp khác `transaction_ref` khi đã `PAID`):** Gửi thêm 1 payment mới `transaction_ref = "TXN-T08-002"`. | - **T08a:** Chỉ tồn tại **1** hóa đơn hiệu lực (`status <> 'VOID'`); không nhân bản hóa đơn.<br>- **T08b:** Lần 1 `200 OK` (`idempotent_replay: false`, `invoice.status = 'PAID'`); lần 2 `200 OK` (`idempotent_replay: true`); DB chỉ có **1 dòng `payment`**.<br>- **T08c:** Trả **`409 Conflict`** (`detail.code = INVOICE_ALREADY_PAID`); tổng `SUM(payment.amount) == gross_total`. |
| **T08-CC** *(Ca đồng thời)* | **Check-out đồng thời Hoàn thành dịch vụ** | **Tiền điều kiện:** `stay` đang `CHECKED_IN` (phòng `201`), đã xuất hóa đơn tiền phòng và thanh toán đủ hóa đơn cũ, nhưng vẫn còn `service_order` #X ở trạng thái `IN_PROGRESS` (chưa ghi phí vào folio).<br>**Thực thi:** Dùng 2 luồng HTTP đồng bộ bằng `threading.Barrier(2)`:<br>- **Luồng 1 (Lễ tân):** `POST /api/stays/{stay_id}/check-out`.<br>- **Luồng 2 (Nhân viên dịch vụ được giao):** `POST /api/service-orders/{id}/complete`. | **Một trong hai kết quả an toàn sau (không mất phí, không đóng folio sai):**<br>- **Trường hợp A (Check-out khóa trước):** Luồng 1 gặp đơn `IN_PROGRESS` → trả **`409 Conflict` (`OPEN_SERVICE_ORDERS`)**, không đóng `stay`/`folio`. Luồng 2 hoàn thành dịch vụ #X (`200 OK`) và ghi phí vào `folio` đang `OPEN`.<br>- **Trường hợp B (Hoàn thành dịch vụ khóa trước):** Luồng 2 hoàn thành dịch vụ #X và ghi phí vào `folio`. Luồng 1 vào sau → phát hiện hóa đơn cũ lệch tổng `folio` mới → trả **`409 Conflict` (`INVOICE_STALE`)**.<br>- **Sau đó:** Cập nhật lại hóa đơn, thu bổ sung đúng phần phí dịch vụ và gọi `check-out` lại → `200 OK`, phòng chuyển `DIRTY` (giữ nguyên `maintenance_status`), tạo đúng 1 `housekeeping_task` `PENDING`. |

---

## 6. Câu lệnh SQL xác nhận Tuần 4

```sql
-- 1) T06: Kiểm tra không có service_order_item nào ghi trùng folio_item_id hoặc nhân đôi phí trên folio
SELECT folio_item_id, COUNT(*) AS so_lan_tham_chieu
FROM service_order_item
WHERE folio_item_id IS NOT NULL
GROUP BY folio_item_id
HAVING COUNT(*) > 1;

SELECT f.folio_id, fi.source_key, COUNT(*) AS so_dong
FROM folio_item fi
JOIN folio f ON f.folio_id = fi.folio_id
WHERE fi.source_key IS NOT NULL
GROUP BY f.folio_id, fi.source_key
HAVING COUNT(*) > 1;

-- 2) T08: Kiểm tra hóa đơn PAID không bị thu thừa hoặc thu thiếu (sai_lech = 0)
SELECT
    i.invoice_id,
    i.invoice_number,
    i.status,
    (i.subtotal - i.discount_total + i.tax_amount) AS gross_total,
    COALESCE(SUM(p.amount), 0) AS collected_total,
    (i.subtotal - i.discount_total + i.tax_amount) - COALESCE(SUM(p.amount), 0) AS sai_lech
FROM invoice i
LEFT JOIN payment p ON p.invoice_id = i.invoice_id
WHERE i.status IN ('ISSUED', 'PARTIAL', 'PAID')
GROUP BY i.invoice_id, i.invoice_number, i.status, i.subtotal, i.discount_total, i.tax_amount
ORDER BY i.invoice_id;

-- 3) Ca đồng thời Check-out + Service Order: không có stay CHECKED_OUT nào còn service_order chưa xong hoặc folio còn OPEN
SELECT s.stay_id, s.status AS stay_status, f.folio_id, f.status AS folio_status,
       so.service_order_id, so.status AS service_status
FROM stay s
JOIN folio f ON f.stay_id = s.stay_id
LEFT JOIN stay_room sr ON sr.stay_id = s.stay_id
LEFT JOIN service_order so ON so.stay_room_id = sr.stay_room_id
WHERE s.status = 'CHECKED_OUT'
  AND (f.status <> 'CLOSED' OR so.status IN ('PENDING', 'IN_PROGRESS'));

-- 4) Kiểm tra tách biệt trạng thái phòng sau check-out (housekeeping_status = DIRTY nhưng maintenance_status độc lập)
SELECT r.room_id, r.room_number, r.housekeeping_status, r.maintenance_status,
       ht.task_id, ht.status AS hk_task_status, ht.assigned_to
FROM room r
LEFT JOIN housekeeping_task ht ON ht.room_id = r.room_id
ORDER BY r.room_id, ht.task_id DESC;
```

<!-- HMS-W4-THU: added T06-T08 & concurrent check-out specifications -->
