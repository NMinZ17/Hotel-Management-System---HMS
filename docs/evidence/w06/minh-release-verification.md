# Minh chứng Nghiệm thu Tuần 6 — Regression W1–W6, Cài mới, Backup/Restore & Durability (HMS-W6-MINH)

```text
Mã test / Issue: HMS-W6-MINH / Issue #22 (Regression W1–W6, Clean Install 3 vai trò, B04 Restart Durability & pg_dump/pg_restore)
Ngày chạy: 22/12/2026
Người chạy và người kiểm tra: Nguyễn Nhật Minh (tự kiểm tra; chờ maitrang1112 review & nhóm tổng duyệt)
Commit / nhánh: Minh-Nhật (ứng viên phát hành v1.0.0-rc1)
Python, PostgreSQL, OS và môi trường: Python 3.14.8 (.venv), PostgreSQL 18.6 (Windows 11, 127.0.0.1:55480)
Dữ liệu/fixture và bước chuẩn bị:
  - Dựng sạch từ V001__init_hms_schema.sql + V002__hardening_constraints.sql + 01_master_seed.sql + 02_dev_fixture.sql + 06_financial_fixture.sql (và 07_deterministic_generator.sql cho test phân trang W5).
  - Khởi tạo mật khẩu scrypt cho 5 tài khoản demo qua scripts/seed_demo_accounts.py.
Request hoặc lệnh:
  1. .\.venv\Scripts\python.exe -W ignore -m unittest tests.test_week1_api tests.test_week2_api tests.test_week3_api tests.test_week4_api tests.test_week5_api tests.test_week6_release -v
  2. scripts/seed_demo_accounts.py --password <demo> && scripts/start.py --check
  3. Uvicorn HTTP thật: GET /api/health, GET /api/v1/health, POST /api/auth/login, GET /api/v1/reports/r02-revenue
  4. pg_dump -Fc -> pg_ctl stop -m fast -> pg_ctl start -> đối chứng B04 -> pg_restore sang DB độc lập hms_w6_restore_verify
Kết quả kỳ vọng: 59/59 test hồi quy đạt; API HTTP thật hoạt động; 100% dữ liệu đã COMMIT giữ nguyên sau restart PostgreSQL và sau pg_restore.
Kết quả thực tế: Ran 59 tests in 105.055s — OK; durability_match = true; restore_match = true.
SQL xác nhận trạng thái cuối: Xem bảng đối chứng bên dưới (khớp 100% giữa trước restart, sau restart và sau pg_restore; 0 bản ghi mồ côi, 0 chênh lệch invoice/payment).
Kết luận: Đạt toàn bộ tiêu chí kỹ thuật backend & cài mới; phần kết nối thực tế trên cụm 3 VM vật lý/cloud dùng chung ghi nhận trung thực là chờ hạ tầng VM chung của nhóm.
PR/ảnh/log và lỗi còn mở: docs/evidence/w06/minh-w1-w6-regression.txt, docs/release/release-notes-v1.0.0.md
```

---

## 1. Kết quả Hồi quy Toàn hệ thống (Tuần 1 → Tuần 6)

- **Lệnh chạy trên `V001` + `V002` + bộ seed thật của Trang:** **59/59 test `OK`** trong `105.055s` (log đầy đủ tại [`minh-w1-w6-regression.txt`](minh-w1-w6-regression.txt)).
- **Kiểm tra fallback độc lập trên `database/schema.sql` (`test_week6_release.py`):** **2/2 test `OK`**.
- **Luồng 3 vai trò / 3 luồng cài mới (`test_clean_install_three_roles_three_flows_and_db_integrity`):**
  - Xác nhận đủ `28` bảng, khóa tài khoản `demo_hash` trước bootstrap (`401`), kích hoạt thành công 5 tài khoản 3 vai trò (`ADMIN`, `RECEPTION`, `HOUSEKEEPING`, `MAINTENANCE`, `GUEST`).
  - Xác nhận hủy kèm lý do (`{"reason": "Doi lich cong tac"}`) lưu đúng vào `audit_event`.
  - Chạy trọn 3 luồng: Đặt phòng (`WELCOME10`) → Check-in → Gọi & hoàn thành dịch vụ (ghi phí `SOI:*` + cập nhật giảm giá) → Xuất hóa đơn (`1.652.400,00`) → Thanh toán tách `CARD` + `CASH` → Check-out sinh task dọn → Đánh giá 5 sao → Hoàn thành dọn phòng (`CLEAN`) & đóng bảo trì (`OK`) → Admin gọi đủ 6 báo cáo `R01–R06` → Toàn bộ 5 truy vấn kiểm tra toàn vẹn `P2`/`P4` trả `0` dòng lỗi.

---

## 2. Kết quả Diễn tập Cài mới, HTTP Uvicorn thật, Restart PostgreSQL (B04) & `pg_dump`/`pg_restore`

- **Khởi tạo DB sạch (`hms_w6_clean_verify`):** `V001` → `V002` → `01_master_seed` → `02_dev_fixture` → `06_financial_fixture` (`28` bảng).
- **CLI cài mới:**
  - `scripts/seed_demo_accounts.py`: `[OK] Đã kích hoạt scrypt hash cho 5 tài khoản demo: admin@hms.example, letan@hms.example, buongphong@hms.example, kythuat@hms.example, khach1@hms.example`.
  - `scripts/start.py --check`: `[OK] Kết nối PostgreSQL; đã tìm thấy room và room_type.` (đã xác thực `AUTH_SECRET` hợp lệ).
- **Uvicorn HTTP thật:**
  - `GET /api/health` → `200 {"status":"ok","service":"hms-api"}`
  - `GET /api/v1/health` → `200 {"status":"ok","service":"hms-api"}`
  - `POST /api/auth/login` (`admin@hms.example`) → `200` nhận JWT
  - `GET /api/v1/reports/r02-revenue?from_date=2026-12-05&to_date=2026-12-09` → `200`, `gross_revenue = 6162480.0` (khớp `06_financial_fixture.sql`).
- **Backup (`pg_dump -Fc`):** kích thước `85.378` byte (đã xóa file `.dump` tạm sau khi diễn tập xong, không commit vào Git).

### Bảng đối chứng Trước Restart / Sau Restart (`pg_ctl stop` → `start`) / Sau `pg_restore` (`hms_w6_restore_verify`)

| Chỉ tiêu kiểm chứng | Trước Restart | Sau Restart PG 18.6 | Sau `pg_restore` (DB mới) | Khớp 100%? |
| --- | ---: | ---: | ---: | --- |
| `tables_count` | `28` | `28` | `28` | **Có** |
| `cnt_reservation` | `4` | `4` | `4` | **Có** |
| `cnt_stay` | `3` | `3` | `3` | **Có** |
| `cnt_folio` | `3` | `3` | `3` | **Có** |
| `cnt_folio_item` | `9` | `9` | `9` | **Có** |
| `cnt_invoice` | `2` | `2` | `2` | **Có** |
| `cnt_payment` | `3` | `3` | `3` | **Có** |
| `sum_payment_amount` | `8754480.00` | `8754480.00` | `8754480.00` | **Có** |
| `cnt_durability_probes` | `1` | `1` | `1` | **Có** |
