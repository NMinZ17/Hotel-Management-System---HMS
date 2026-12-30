# Kết quả kiểm thử T01–T08 & Đối chiếu Backend/Database (HMS-W6-THU)

- **Người thực hiện:** Đỗ Thị Thanh Thư (`thanhthu-1666`) — Reviewer: `maingoclinh1681`
- **Ngày chạy lại thực tế:** `30/12/2026` (cập nhật sau khi kích hoạt `AUTH_SECRET` trong `backend/.env` và nạp 5 tài khoản thật vào `hms_dev`)
- **Commit đang kiểm tra:**
  - Nhánh `Thanh-Thư`: `51ed2a3e966bb0e00a563fd72ab99a3755d6e6d0`
  - Tham chiếu Backend (`origin/Minh-Nhật`): `3bf18676f3d6133b171a0ff521bfd03b3c7bc08a`
  - Tham chiếu Database (`origin/trang/checkpoint_1`): `14c4ecc24b2f487624c54828b228d5a369c44d1e`

---

## 1. Rà soát trạng thái Backend & Database

### 1.1. Backend (`origin/Minh-Nhật` — `3bf1867`)
- **Routers hiện có:** `auth.py`, `rooms.py`, `reservations.py`, `stays.py`, `operations.py`, `reports.py` (`/api/health`, `/api/v1/health`, `/api/v1/reports/r01-occupancy`..`r06-operations-csat`).
- **Tài khoản demo (`scripts/seed_demo_accounts.py`):**
  - `admin@hms.example` (`ADMIN`)
  - `letan@hms.example` (`RECEPTION`)
  - `buongphong@hms.example` (`HOUSEKEEPING`)
  - `kythuat@hms.example` (`MAINTENANCE`)
  - `khach1@hms.example` (`GUEST`)
- **Trạng thái môi trường local đang chạy (`http://127.0.0.1:8000`):**
  - `GET /api/health` → `200 {"status":"ok","service":"hms-api"}`
  - `POST /api/auth/login` → `200 OK` (đã kích hoạt `AUTH_SECRET` trong `backend/.env` và seed đủ 5 tài khoản thật `ADMIN`, `RECEPTION`, `HOUSEKEEPING`, `MAINTENANCE`, `GUEST`).
  - `backend/.venv` đã cài sẵn `httpx` phục vụ chạy test HTTP/TestClient.

### 1.2. Database (`origin/trang/checkpoint_1` — `14c4ecc`)
- **Schema & Migration:** `V001__init_hms_schema.sql` (28 bảng, `btree_gist`) + `V002__hardening_constraints.sql` (`ON DELETE RESTRICT`, trigger `trg_sync_reservation_room_cancel`, 4 partial unique index).
- **Seed & Benchmark:** `01_master_seed.sql`, `02_dev_fixture.sql`, `03_test_fixture.sql`, `06_financial_fixture.sql`, `07_deterministic_generator.sql`, `08_bench_w5_seed.sql`.
- **PostgreSQL local (`0.0.0.0:5432`):** đang chạy, `GET /api/availability?check_in=2027-01-10&check_out=2027-01-12&guests=2&room_type_id=2` trả về `available_rooms = 1` (phòng `201` Deluxe).

---

## 2. Kết quả chạy thực tế T01–T08 (ngày 30/12/2026)

| Mã | Tên kịch bản | Trạng thái thực tế | Lý do / Bằng chứng |
|---|---|---|---|
| **T01** | Tranh phòng đồng thời | **PASS** | 2 luồng đồng bộ `threading.Barrier(2)` cùng đặt `room_type_id=2` (`[2027-07-10, 2027-07-12)`): đúng 1 luồng `201 Created` (`#11`, `CONFIRMED`), 1 luồng `409 Conflict` (`NO_ROOM_AVAILABLE`). |
| **T02** | Ngày liền kề | **PASS** | Đặt tiếp `[2027-07-12, 2027-07-14)` trùng ngày trả phòng T01: trả `201 Created` (`#12`, `CONFIRMED`). |
| **T03** | Ngày sai (`INVALID_DATES`) | **PASS** | 3 trường hợp (`check_out == check_in`, `check_out < check_in`, `check_in < today`) đều trả `422 Unprocessable Entity` (`INVALID_DATES`). |
| **T04** | Lỗi giữa transaction (Rollback) | **PASS** | Đặt 2 phòng Deluxe khi chỉ có 1 phòng (`409 NO_ROOM_AVAILABLE`) và `companion_guest_ids: [999999999]` (`404 GUEST_NOT_FOUND`); `GET /api/availability` sau đó vẫn giữ `available_rooms = 1`. |
| **T05** | Hủy lặp & Đặt lại | **PASS** | Hủy lần 1 (`200 OK`), hủy lặp lần 2 (`200 OK`, idempotent), đặt lại cùng khoảng ngày (`201 Created`). |
| **T06** | Hoàn thành dịch vụ lặp (Idempotent) | **PASS** | Tạo đơn (`201`), giao (`200`), nhận (`200`), hoàn thành lần 1 (`200`), hoàn thành lặp lần 2 (`200`); `folio_item` chỉ ghi đúng 1 dòng phí cho đơn vừa tạo (`dup_service_folio_items = 0`). |
| **T07** | Quyền sở hữu công việc (Ownership) | **PASS** | Nhân viên khác (`tech`) và `GUEST` gọi `/complete` trên đơn giao cho `hk` đều bị chặn `403`; `GUEST` gọi `/api/v1/reports/r01-occupancy` bị chặn `403`; không token trả `401`. |
| **T08** | Chốt hóa đơn & Thanh toán lặp | **PASS** | Xuất hóa đơn 2 lần trả cùng `invoice_id = 1` (`200 OK`); thanh toán cùng `transaction_ref` lần 1 (`200`, `idempotent_replay: false`), lần 2 (`200`, `idempotent_replay: true`), lần 3 khác ref (`409 INVOICE_ALREADY_PAID`); SQL `invoice_payment_mismatch = 0`. |

> **SQL xác nhận sau khi chạy T01–T08 (30/12/2026):** `overlap_rooms = 0`, `dup_service_folio_items = 0`, `invoice_payment_mismatch = 0`.

---

## 3. Câu lệnh SQL đối chiếu (theo cấu trúc DB của Trang)

```sql
-- 1) Kiểm tra không có 2 đơn active trùng khoảng ngày trên cùng phòng (T01-T05)
SELECT a.room_id, a.reservation_room_id AS rr1, b.reservation_room_id AS rr2
FROM reservation_room AS a
JOIN reservation_room AS b
  ON a.room_id = b.room_id
 AND a.reservation_room_id < b.reservation_room_id
 AND a.is_cancelled IS NOT TRUE AND b.is_cancelled IS NOT TRUE
 AND a.check_in_date < b.check_out_date
 AND a.check_out_date > b.check_in_date;

-- 2) Kiểm tra không có service_order_item ghi trùng folio_item_id (T06)
SELECT folio_item_id, COUNT(*) AS so_lan_tham_chieu
FROM service_order_item
WHERE folio_item_id IS NOT NULL
GROUP BY folio_item_id
HAVING COUNT(*) > 1;

-- 3) Kiểm tra hóa đơn và thanh toán khớp 100% không sai lệch (T08)
SELECT i.invoice_id, i.status,
       (i.subtotal - i.discount_total + i.tax_amount) AS gross_total,
       COALESCE(SUM(p.amount), 0) AS collected_total
FROM invoice i
LEFT JOIN payment p ON p.invoice_id = i.invoice_id
WHERE i.status IN ('ISSUED', 'PARTIAL', 'PAID')
GROUP BY i.invoice_id, i.status, i.subtotal, i.discount_total, i.tax_amount
HAVING (i.subtotal - i.discount_total + i.tax_amount) <> COALESCE(SUM(p.amount), 0);
```
