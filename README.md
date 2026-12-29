# Hotel Management System — HMS (Release v1.0.0)

Hệ thống quản lý khách sạn trên lược đồ **28 bảng PostgreSQL**, do nhóm 4 thành viên xây dựng từ số 0 với **React (Vite)**, **FastAPI (`v1.0.0`)** và **PostgreSQL (`btree_gist`)**.

---

## 1. Kiến trúc & Phân công thành viên

| Thành viên | Vai trò chính | Hướng dẫn 6 tuần |
| --- | --- | --- |
| Nguyễn Nhật Minh (`NMinZ17`) | Backend FastAPI, Transaction/Locking, API Báo cáo R01–R06, VM2 & Release | [Hướng dẫn Minh](docs/members/minh.md) |
| Phan Thị Mai Trang (`maitrang1112`) | Migration 28 bảng (`V001`–`V002`), Seed/Fixture, SQL Báo cáo, Benchmark & Backup/Restore (VM3) | [Hướng dẫn Trang](docs/members/trang.md) |
| Mai Ngọc Linh (`maingoclinh1681`) | Giao diện Khách & Lễ tân (Tìm/Đặt nhiều phòng, Check-in, Folio, Thu tiền, Check-out) | [Hướng dẫn Linh](docs/members/linh.md) |
| Đỗ Thị Thanh Thư (`thanhthu-1666`) | Giao diện Vận hành Staff, Dashboard Báo cáo Admin R01–R06, NGINX VM1 & Tổng hợp kiểm thử | [Hướng dẫn Thư](docs/members/thu.md) |

```text
backend/       FastAPI v1.0.0, transaction nghiệp vụ, báo cáo R01–R06, script cài mới & bộ test W1–W6
database/      Migration 28 bảng (V001, V002), seed danh mục/tài chính/benchmark, kiểm tra toàn vẹn
frontend/      Ứng dụng React + Vite cho 3 nhóm vai trò (Guest, Staff, Admin)
infra/         Cấu hình NGINX reverse proxy (VM1) và systemd + script vận hành ops.sh (VM2)
docs/          Hợp đồng API, kế hoạch, hướng dẫn triển khai/backup, ghi chú release và minh chứng W1–W6
```

---

## 2. Hướng dẫn cài đặt mới từ đầu (Clean Install)

### Bước 1 — Khởi tạo Cơ sở dữ liệu PostgreSQL (14+, đã kiểm chứng trên 17.11 & 18.6)
```powershell
createdb -h 127.0.0.1 -p 5432 -U postgres hms_dev
psql -h 127.0.0.1 -p 5432 -U postgres -d hms_dev -v ON_ERROR_STOP=1 -f database/migrations/V001__init_hms_schema.sql
psql -h 127.0.0.1 -p 5432 -U postgres -d hms_dev -v ON_ERROR_STOP=1 -f database/migrations/V002__hardening_constraints.sql
psql -h 127.0.0.1 -p 5432 -U postgres -d hms_dev -v ON_ERROR_STOP=1 -f database/migrations/V003__reservation_overview_view.sql
psql -h 127.0.0.1 -p 5432 -U postgres -d hms_dev -v ON_ERROR_STOP=1 -f database/seeds/01_master_seed.sql
psql -h 127.0.0.1 -p 5432 -U postgres -d hms_dev -v ON_ERROR_STOP=1 -f database/seeds/02_dev_fixture.sql
# Tùy chọn: nạp thêm fixture đối chiếu báo cáo R01–R06
psql -h 127.0.0.1 -p 5432 -U postgres -d hms_dev -v ON_ERROR_STOP=1 -f database/seeds/06_financial_fixture.sql
```
*(Nếu dùng trên nhánh riêng chưa merge `database/migrations/`, có thể nạp `database/schema.sql` + `database/seed.sql`.)*

### Bước 2 — Thiết lập & Chạy Backend FastAPI
```powershell
cd backend
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```
Mở `backend/.env`, cập nhật `DATABASE_URL` và sinh khóa `AUTH_SECRET` thật:
```powershell
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
```
Kích hoạt mật khẩu `scrypt` cho các tài khoản demo trong môi trường local (seed gốc giữ `demo_hash` khóa đăng nhập cho tới khi khởi tạo tường minh):
```powershell
.\.venv\Scripts\python.exe scripts/seed_demo_accounts.py --password DemoPass2026!
```
Khởi động API từ thư mục gốc repository:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\backend\scripts\start.ps1
```
- Điểm cuối kiểm tra nhanh: [Health (`/api/health`)](http://127.0.0.1:8000/api/health) · [Health Proxy (`/api/v1/health`)](http://127.0.0.1:8000/api/v1/health) · [Danh mục phòng (`/api/rooms`)](http://127.0.0.1:8000/api/rooms) · [Swagger UI (`/docs`)](http://127.0.0.1:8000/docs).

### Bước 3 — Thiết lập & Chạy Frontend React
```powershell
cd frontend
Copy-Item .env.example .env   # VITE_API_URL=http://127.0.0.1:8000
npm install
npm run dev
```

### Bước 4 — Chạy bộ kiểm thử tự động Backend (W1–W6)
Mỗi test tự tạo và xóa schema ngẫu nhiên riêng, không làm hỏng dữ liệu có sẵn trong DB:
```powershell
cd backend
$env:HMS_TEST_DATABASE_URL = "postgresql://postgres:CHANGE_ME@127.0.0.1:5432/hms_dev"
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

---

## 3. Tài khoản thử nghiệm 3 nhóm vai trò (sau khi chạy `seed_demo_accounts.py`)

| Nhóm vai trò | Email đăng nhập | Mã vai trò (`role.code`) | Quyền chính trong kịch bản Demo |
| --- | --- | --- | --- |
| **ADMIN** | `admin@hms.example` | `ADMIN` (`employee_id=1`) | Xem đủ 6 báo cáo quản trị `R01–R06`, điều phối vận hành & tra cứu toàn bộ đơn |
| **STAFF (Lễ tân)** | `letan@hms.example` | `RECEPTION` (`employee_id=2`) | Tra cứu đơn, Check-in, xuất hóa đơn, ghi nhận thanh toán, Check-out, giao việc |
| **STAFF (Buồng phòng)** | `buongphong@hms.example` | `HOUSEKEEPING` (`employee_id=3`) | Nhận/hoàn thành đơn dịch vụ (ghi phí folio) và nhiệm vụ dọn phòng (`CLEAN`) |
| **STAFF (Kỹ thuật)** | `kythuat@hms.example` | `MAINTENANCE` (`employee_id=4`) | Xử lý & đóng phiếu bảo trì (`OUT_OF_ORDER` / `OK` tách biệt với trạng thái sạch/bẩn) |
| **GUEST (Khách)** | `khach1@hms.example` | `GUEST` (`guest_id=1`) | Tìm phòng trống, đặt 1 hoặc nhiều phòng + mã giảm giá, hủy đơn, gọi dịch vụ, xem folio, gửi đánh giá sau check-out |

*(Hoặc đăng ký tài khoản khách mới bất kỳ qua `POST /api/auth/register` trên giao diện Đăng ký.)*

---

## 4. Bảng tổng hợp Phạm vi bàn giao & Giới hạn thực tế

Theo nguyên tắc nghiệm thu của nhóm: **chỉ đánh dấu hoàn thành những mục đã chạy và có kiểm chứng thực tế; phần chưa hoàn thành hoặc giới hạn được công bố minh bạch.**

| Nhóm phạm vi | Hạng mục | Trạng thái thực tế | Tham chiếu |
| --- | --- | --- | --- |
| **Mức A (Cốt lõi)** | Đăng ký/Đăng nhập (`scrypt` + `HS256`), tìm phòng trống `[check_in, check_out)`, đặt/hủy phòng chống trùng lịch | **Hoàn thành** (T01–T05) | `app/routers/auth.py`, `reservations.py` |
| **Mức A (Cốt lõi)** | Check-in (kiểm tra `CLEAN` + `maintenance = OK`), Folio, Hóa đơn (VAT 8%), Thanh toán chống quá trả & idempotent, Check-out sinh task dọn | **Hoàn thành** (T04, T08) | `app/services/stays.py`, `billing.py` |
| **Mức A (Cốt lõi)** | Dịch vụ ghi phí nguyên tử (khóa `folio` trước `service_order`, `source_key = SOI:<id>`), Buồng phòng & Bảo trì độc lập trạng thái, khóa quyền sở hữu nhân viên | **Hoàn thành** (T06–T08) | `app/services/operations.py` |
| **Mức B (Mở rộng 28 bảng)** | Đơn nhiều phòng nguyên tử (khóa theo `room_id`), khách đi cùng (`reservation_guest`), 1 mã giảm giá (`PERCENT`/`FIXED` tự đồng bộ folio), đánh giá 1–5 sao sau check-out | **Hoàn thành** | `app/services/booking.py`, `operations.py` |
| **Quản trị & Dữ liệu lớn** | 6 Báo cáo Admin `R01–R06` chống nhân bản `SUM`, phân trang `limit/offset`, benchmark `EXPLAIN (ANALYZE, BUFFERS)` 120k `folio_item`, `pg_dump`/`pg_restore` & kiểm chứng Durability sau restart PostgreSQL | **Hoàn thành** | `app/services/reports.py`, [Release Notes](docs/release/release-notes-v1.0.0.md) |
| **Hạ tầng 3 VM** | Cấu hình NGINX VM1 (`infra/nginx/`), systemd + `ops.sh` rollback VM2 (`infra/vm2/`), hướng dẫn Backup/Restore VM3 | **Đã có cấu hình, script & kiểm thử local/Docker; chưa dựng cụm 3 VM vật lý/cloud dùng chung qua Internet** (do giới hạn tài nguyên VM chung của nhóm) | [Runbook VM2](docs/deployment/vm2-backend-runbook.md) |
| **Quản trị danh mục phụ UI** | Một số màn quản trị danh mục phụ trên UI Admin (CRUD nhân sự/tiện nghi/cài đặt) | **Dừng ở mức giao diện xem/tra cứu; API tập trung vào 3 luồng nghiệp vụ cốt lõi & 6 báo cáo** | [Release Notes](docs/release/release-notes-v1.0.0.md) |
| **Ngoài phạm vi bản 28 bảng** | Cổng thanh toán trực tuyến thật, hóa đơn điện tử thuế, kho nhà hàng riêng, lịch đặt spa/vui chơi, đa khách sạn, WebSocket | **Ngoài phạm vi ngay từ kế hoạch đầu kỳ** | [Kế hoạch 6 tuần](docs/ke-hoach-6-tuan.md) |

---

## 5. Danh mục tài liệu & Báo cáo tuần

- **Phát hành & Vận hành:** [Ghi chú phát hành v1.0.0](docs/release/release-notes-v1.0.0.md) · [Hợp đồng API W1–W6](docs/api-contract.md) · [Runbook Backend VM2](docs/deployment/vm2-backend-runbook.md) · [Lưu minh chứng kiểm thử](docs/testing/evidence-guide.md).
- **Tiến độ 6 tuần:** [Tuần 1](docs/progress/w01.md) · [Tuần 2](docs/progress/w02.md) · [Tuần 3](docs/progress/w03.md) · [Tuần 4](docs/progress/w04.md) · [Tuần 5](docs/progress/w05.md) · [Tuần 6](docs/progress/w06.md).
- **Nguồn thiết kế:** [Kế hoạch 6 tuần](docs/ke-hoach-6-tuan.md), `HMS_ERD_28_bang.pdf`, `Bao_cao_HMS_IEEE.pdf` và [Issue tổng #1](https://github.com/NMinZ17/Hotel-Management-System---HMS/issues/1).
