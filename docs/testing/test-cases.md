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
