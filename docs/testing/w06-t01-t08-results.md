# Kết quả kiểm thử T01–T08 & Đối chiếu Backend/Database (HMS-W6-THU)

- **Người thực hiện:** Đỗ Thị Thanh Thư (`thanhthu-1666`) — Reviewer: `maingoclinh1681`
- **Ngày kiểm tra:** `23/12/2026`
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
  - `GET /api/v1/health` → `404` (bản Uvicorn đang chạy trên cổng 8000 là bản trước commit `3bf1867` của Minh).
  - `POST /api/auth/login` → `503 {"detail":{"code":"AUTH_NOT_CONFIGURED","message":"Máy chủ chưa cấu hình AUTH_SECRET để đăng nhập."}}`
  - `backend/.venv` thiếu gói `httpx` nên `unittest` dùng `fastapi.testclient.TestClient` không chạy trực tiếp được nếu chưa cài thêm thư viện.

### 1.2. Database (`origin/trang/checkpoint_1` — `14c4ecc`)
- **Schema & Migration:** `V001__init_hms_schema.sql` (28 bảng, `btree_gist`) + `V002__hardening_constraints.sql` (`ON DELETE RESTRICT`, trigger `trg_sync_reservation_room_cancel`, 4 partial unique index).
- **Seed & Benchmark:** `01_master_seed.sql`, `02_dev_fixture.sql`, `03_test_fixture.sql`, `06_financial_fixture.sql`, `07_deterministic_generator.sql`, `08_bench_w5_seed.sql`.
- **PostgreSQL local (`0.0.0.0:5432`):** đang chạy, `GET /api/availability?check_in=2027-01-10&check_out=2027-01-12&guests=2&room_type_id=2` trả về `available_rooms = 1` (phòng `201` Deluxe).

---

## 2. Kết quả chạy thực tế T01–T08 (ngày 23/12/2026)

| Mã | Tên kịch bản | Trạng thái thực tế | Lý do / Bằng chứng |
|---|---|---|---|
| **T01** | Tranh phòng đồng thời | **BLOCKED** | `POST /api/auth/login` trên `127.0.0.1:8000` trả `503 AUTH_NOT_CONFIGURED`; `tests/w03/concurrency_http_test.py` dùng ngày `2026-12-20` bị `422 INVALID_DATES` (do ngày hiện tại là `2026-12-23`). |
| **T02** | Ngày liền kề | **BLOCKED** | Phụ thuộc token `GUEST` từ `POST /api/auth/login` (`503 AUTH_NOT_CONFIGURED`). |
| **T03** | Ngày sai (`INVALID_DATES`) | **BLOCKED** | Chưa lấy được token `GUEST` trên server đang chạy (`503 AUTH_NOT_CONFIGURED`). *(Ghi chú: `GET /api/availability` với ngày quá khứ `2026-12-20` đã xác nhận trả `422 INVALID_DATES`.)* |
| **T04** | Lỗi giữa transaction (Rollback) | **BLOCKED** | Phụ thuộc token `GUEST` (`503 AUTH_NOT_CONFIGURED`). |
| **T05** | Hủy lặp & Đặt lại | **BLOCKED** | Phụ thuộc token `GUEST` (`503 AUTH_NOT_CONFIGURED`). |
| **T06** | Hoàn thành dịch vụ lặp (Idempotent) | **BLOCKED** | Phụ thuộc token `STAFF` (`503 AUTH_NOT_CONFIGURED`) và thiếu `httpx` trong `backend/.venv`. |
| **T07** | Quyền sở hữu công việc (Ownership) | **BLOCKED** | Phụ thuộc token `STAFF`/`GUEST` (`503 AUTH_NOT_CONFIGURED`); đã xác nhận `GET /api/v1/reports/r01-occupancy` không token trả `401 UNAUTHORIZED`. |
| **T08** | Chốt hóa đơn & Thanh toán lặp | **BLOCKED** | Phụ thuộc token `RECEPTION` (`503 AUTH_NOT_CONFIGURED`) và thiếu `httpx` trong `backend/.venv`. |

> **Ghi chú đối chiếu:** Trên nhánh `origin/Minh-Nhật` (`3bf1867`), bộ `unittest` (`test_week1_api`..`test_week6_release`) đã được Minh ghi nhận đạt `59/59` tại `docs/evidence/w06/minh-w1-w6-regression.txt`. Tuy nhiên theo nguyên tắc trung thực, tại phiên kiểm tra độc lập của `HMS-W6-THU` trên `127.0.0.1:8000` ngày `23/12/2026`, toàn bộ T01–T08 phải ghi **`BLOCKED`** do server local thiếu `AUTH_SECRET` và `backend/.venv` thiếu `httpx`.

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
