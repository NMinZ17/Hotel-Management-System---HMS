# Hồ sơ Tổng kết 6 Tuần & Sẵn sàng Phát hành (HMS — Issue #1)

- **Dự án:** Hotel Management System (HMS)
- **Issue tổng:** [#1](https://github.com/NMinZ17/Hotel-Management-System---HMS/issues/1)
- **Ứng viên phát hành:** `v1.0.0-rc1` (Backend `origin/Minh-Nhật` `3bf1867`, DB `origin/trang/checkpoint_1` `14c4ecc`, Frontend/Ops `Thanh-Thư` `51ed2a3` + `origin/Ngọc-Linh` `2d23068`)

---

## 1. Tổng hợp những gì đã hoàn thành vs. Còn tồn đọng (Tuần 1–6)

### Đã hoàn thành
1. **Tuần 1–2 (Khung dự án, DB 28 bảng, Auth & Rooms):**
   - Schema PostgreSQL 28 bảng (`V001__init_hms_schema.sql`), `btree_gist` chống trùng lịch, API `/api/auth/*`, `/api/rooms`, `/api/availability`, layout dùng chung và quản trị phòng.
2. **Tuần 3 (Đặt phòng, Check-in, Folio, Hóa đơn, Thanh toán, Check-out & T01–T05):**
   - Transaction chống double-booking (`pg_advisory_xact_lock` + `SELECT ... FOR UPDATE`), `V002__hardening_constraints.sql`, kiểm thử T01–T05.
3. **Tuần 4 (Dịch vụ, Dọn phòng, Bảo trì, Đánh giá & T06–T08):**
   - Quy trình `service_order`, `housekeeping_task`, `maintenance_ticket`, `guest_review`, tách biệt trạng thái Vệ sinh (`CLEAN`/`DIRTY`) và Bảo trì (`OK`/`MAINTENANCE`), idempotency thanh toán & khóa quyền sở hữu công việc.
4. **Tuần 5 (6 Báo cáo R01–R06, Benchmark & NGINX VM1):**
   - SQL + API `/api/v1/reports/r01-occupancy`..`r06-operations-csat`, giao diện `ReportsPage.jsx` kèm ghi chú thời điểm/dòng tiền, cấu hình NGINX `infra/nginx/hms.conf` & tài liệu `docs/deployment/vm1.md` (PR #21).
5. **Tuần 6 (Regression, Durability, Backup/Restore & Hồ sơ phát hành):**
   - Bộ kiểm thử backend `59/59 OK` trên nhánh `origin/Minh-Nhật` (`3bf1867`).
   - Diễn tập `pg_dump` / `pg_restore` và B04 Restart Durability khớp 100% dữ liệu trên PostgreSQL (`origin/trang/checkpoint_1` `0564e65` & `origin/Minh-Nhật` `3bf1867`).

### Còn tồn đọng / Chặn phát hành (Blockers)
- **Chưa merge đồng bộ 4 nhánh về `main`:** Các nhánh `Minh-Nhật`, `trang/checkpoint_1`, `Ngọc-Linh`, `Thanh-Thư` vẫn nằm tách rời nên khi chạy local trên `Thanh-Thư` còn thiếu biến `AUTH_SECRET` (`503 AUTH_NOT_CONFIGURED`) và `httpx` trong `backend/.venv` (khiến T01–T08 chạy lại ngày 23/12/2026 bị `BLOCKED`).
- **Môi trường Cloud VM1–VM2–VM3 dùng chung:** Chưa kiểm tra thực tế trên Cloud VM1 (`PENDING`, cần chạy `infra/nginx/verify-vm1.sh` sau khi có SSH/deploy).

---

## 2. Chứng cứ Review / PR, Benchmark, Backup/Restore & Lỗi đã xử lý

- **PR / Issue liên quan:**
  - Issue tổng `#1` (24 đầu việc từ W1 đến W6).
  - `HMS-W5-THU` (Refs `#21`): cấu hình NGINX VM1, hoàn thiện 6 báo cáo `R01–R06`, ảnh chụp nghiệm thu tại `docs/evidence/w05/images/`.
  - `HMS-W6-MINH` (`#22`), `HMS-W6-TRANG` (`#23`), `HMS-W6-LINH` (`#24`), `HMS-W6-THU` (`#25`).
- **Benchmark & Backup/Restore DB (nguồn: `origin/trang/checkpoint_1` & `origin/Minh-Nhật`):**
  - Benchmark W5 (`database/seeds/08_bench_w5_seed.sql`, `120.000 folio_item`, `11.040 stay/folio`) và `EXPLAIN (ANALYZE, BUFFERS)` tại `docs/evidence/w05/benchmark-and-restore-report.md`.
  - Backup/Restore (`pg_dump -Fc` ~85.378 bytes → `pg_restore` sang `hms_w6_restore_verify`) & Restart Durability (B04) khớp 100% 28 bảng và toàn bộ bản ghi `reservation`, `stay`, `folio`, `folio_item`, `invoice`, `payment` tại `docs/evidence/w06/durability-and-acceptance-log.md` và `docs/evidence/w06/minh-release-verification.md`.
- **Danh sách lỗi tiêu biểu đã xử lý trong 6 tuần:**
  - `HMS-W2-BLK-01/02`: Bổ sung đầy đủ API auth/RBAC và booking/cancel (Minh).
  - Xung đột `frontend/src/lib/api.js` giữa `Thanh-Thư` và `Ngọc-Linh`: Đã đồng bộ lấy gốc `origin/Ngọc-Linh` và giữ đủ 4 nhóm API W4–W5 (Thư, commit `9cb47ab`).
  - Lệch `R01` occupancy khi chưa lọc trạng thái đặt phòng hợp lệ: Đã sửa tại `origin/trang/checkpoint_1` (`14c4ecc`).

---

## 3. Bảng đối chiếu tiến độ từng thành viên với Issue tổng #1

| Thành viên | Vai trò chính | Issue W1–W6 | Trạng thái trên repo (23/12/2026) | Ghi chú |
|---|---|---|---|---|
| **Nguyễn Nhật Minh** (`NMinZ17`) | Backend FastAPI, RBAC, Báo cáo, Regression | `#2, #6, #10, #14, #18, #22` | Đã hoàn thiện trên `origin/Minh-Nhật` (`3bf1867`) | 59/59 test passed; chờ merge về `main`. |
| **Phan Thị Mai Trang** (`maitrang1112`) | Schema 28 bảng, Seed, Benchmark, Backup/Restore | `#3, #7, #11, #15, #19, #23` | Đã hoàn thiện trên `origin/trang/checkpoint_1` (`14c4ecc`) | Đã sửa `R01` & chốt báo cáo DB v1.0. |
| **Mai Ngọc Linh** (`maingoclinh1681`) | Frontend Guest & Lễ tân, UI tích hợp | `#4, #8, #12, #16, #20, #24` | Đã cập nhật tới `origin/Ngọc-Linh` (`2d23068`) | Đã đồng bộ `api.js`; chờ kiểm tra W6 trên nhánh hợp nhất. |
| **Đỗ Thị Thanh Thư** (`thanhthu-1666`) | Admin/Staff UI, QA T01–T08, NGINX VM1, Hồ sơ W6 | `#5, #9, #13, #17, #21, #25` | Đã hoàn thiện phần hồ sơ & NGINX trên `Thanh-Thư` | T01–T08 local bị `BLOCKED` do thiếu `AUTH_SECRET`; Cloud VM1 `PENDING`. |
