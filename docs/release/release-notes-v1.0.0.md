# Ghi chú phát hành — HMS Release `v1.0.0` (Tuần 6)

- **Mã công việc / Issue:** `HMS-W6-MINH` / [#22](https://github.com/NMinZ17/Hotel-Management-System---HMS/issues/22)
- **Điều phối phát hành & Backend:** Nguyễn Nhật Minh (`NMinZ17`)
- **Phối hợp nghiệm thu:** Phan Thị Mai Trang (`maitrang1112` — Database `#23`), Mai Ngọc Linh (`maingoclinh1681` — Guest/Reception UI `#24`), Đỗ Thị Thanh Thư (`thanhthu-1666` — Staff/Admin UI, NGINX VM1 & Regression `#25`).
- **Tag phát hành dự kiến sau khi merge PR cuối:** `v1.0.0` (ứng viên hiện tại `v1.0.0-rc1` trên nhánh `Minh-Nhật`).

---

## 1. Phiên bản công cụ & Môi trường đã kiểm chứng

| Thành phần | Phiên bản khóa / đã kiểm chứng | Ghi chú |
| --- | --- | --- |
| Python | `3.14.8` | Virtualenv `backend/.venv` |
| FastAPI / Uvicorn | `0.162.2` / `0.54.0` | Khóa trong `backend/requirements.txt` & `requirements-lock.txt` |
| Psycopg / Pydantic | `3.3.8` (`psycopg[binary]`) / `2.14.3` | Tham số hóa 100% SQL, `Decimal` tiền tệ chính xác |
| PostgreSQL | `17.11` (máy Trang) & `18.6` (máy Minh) | Bắt buộc cài extension `btree_gist` (tự tạo trong `V001`) |
| Frontend | React + Vite + Axios | Phục vụ tĩnh qua NGINX (`infra/nginx/hms.conf`) |

---

## 2. Các sửa đổi ổn định hóa & khớp tích hợp ở Tuần 6

1. **Đồng bộ điểm cuối kiểm tra sức khỏe cho NGINX Reverse Proxy (`GET /api/v1/health`):**
   - Bổ sung alias `/api/v1/health` bên cạnh `/api/health` trong `backend/app/main.py` để khớp trực tiếp với kịch bản smoke test reverse proxy trên VM1 (`docs/deployment/vm1.md`). Nâng phiên bản OpenAPI lên `1.0.0`.
2. **Lưu lý do hủy đặt phòng từ giao diện khách (`POST /api/reservations/{id}/cancel`):**
   - Chấp nhận body tùy chọn `{"reason": "..."}` (tương thích đồng thời kiểu gọi có `reason` từ `MyReservationsPage.jsx` và kiểu gọi không body) và ghi lý do hủy vào `audit_event.details`.
3. **Đồng bộ phương thức thanh toán theo ràng buộc `V001` (`CASH`, `TRANSFER`, `CARD`, `EWALLET`):**
   - Mở rộng `PaymentRequest.method` khớp `ck_payment_method` của `V001` và báo cáo dòng tiền `R03`.
4. **Gia cố kiểm tra cài mới (`backend/scripts/start.py` & `scripts/seed_demo_accounts.py`):**
   - `start.py` kiểm tra sớm `AUTH_SECRET` (chặn giá trị mẫu `CHANGE_ME_TO_A_LONG_RANDOM_STRING`) và hỗ trợ `--host` cho VM2.
   - Bổ sung `scripts/seed_demo_accounts.py` để khởi tạo mật khẩu `scrypt` thật cho 5 tài khoản mẫu thuộc 3 nhóm vai trò (`ADMIN`, `RECEPTION`/`HOUSEKEEPING`/`MAINTENANCE`, `GUEST`) ngay sau khi nạp seed trên máy mới, không lưu mật khẩu cứng trong mã nguồn hay SQL seed.

---

## 3. Ma trận nghiệm thu Kỹ thuật (T01–T08, B03, B04 & Cài mới)

| Hạng mục kiểm tra | Cơ chế bảo vệ tại Backend + DB | Minh chứng thực nghiệm |
| --- | --- | --- |
| **T01** Tranh chấp phòng cuối (1 phòng & nhiều phòng) | Khóa `FOR UPDATE` theo thứ tự `room_id` tăng dần + `ex_reservation_room_no_overlap` (`btree_gist`) | `test_week2_api.py`, `test_week3_api.py` (`OK`) |
| **T02 / T03** Ngày liền kề `[ci, co)` & chặn ngày sai | Kiểm tra `check_out > check_in`, không quá khứ (UTC+7), tối đa 30 đêm trước khi mở kết nối DB | `test_week2_api.py` (`OK`) |
| **T04** Rollback nguyên tử khi lỗi giữa giao dịch | `get_tx` chỉ commit khi thoát sạch khỏi context; lỗi bất kỳ hoàn tác toàn bộ bảng liên quan và trả `503` | `test_week2_api.py`, `test_week3_api.py`, `test_week4_api.py` (`OK`) |
| **T05** Hủy lặp idempotent & giải phóng phòng | Giữ nguyên `cancelled_at` lần đầu, đồng bộ `reservation_room.is_cancelled = TRUE` (cả ở code và trigger `V002`) | `test_week2_api.py`, `test_week6_release.py` (`OK`) |
| **T06** Hoàn thành dịch vụ lặp & rollback lỗi ghi phí | Khóa `folio FOR UPDATE` trước `service_order FOR UPDATE`; `source_key = SOI:<id>` + `uq_folio_item_folio_source_key` | `test_week4_api.py` (`OK`) |
| **T07** Khóa quyền đối tượng (`GUEST`/`STAFF`/`ADMIN`) | Khách chỉ đọc dữ liệu của mình (`404` nếu của người khác); nhân viên chỉ thao tác việc giao cho `employee_id` của mình (`403`) | `test_week2_api.py` → `test_week6_release.py` (`OK`) |
| **T08** Thanh toán/check-out lặp & chặn ghi phí sau chốt | `uq_payment_transaction_ref` replay idempotent; chặn `OVERPAYMENT`; chặn tạo/hoàn thành dịch vụ khi `folio != OPEN` | `test_week3_api.py`, `test_week4_api.py` (`OK`) |
| **B03** Độ chính xác 6 báo cáo `R01–R06` | CTE gom riêng `folio_item`, `payment`, `stay_room` chống nhân bản `SUM`; chỉ `ADMIN` truy cập | `test_week5_api.py` khớp 100% đáp án tính tay (`OK`) |
| **B04** Durability sau Restart PG & `pg_dump`/`pg_restore` | Kiểm chứng stop/start tiến trình PostgreSQL 18.6 và khôi phục sang DB độc lập `hms_w6_restore_verify` | `docs/evidence/w06/minh-release-verification.md` (`OK`) |

---

## 4. Kịch bản Tổng duyệt Demo (3 Vai trò — 3 Luồng chính)

1. **Luồng 1 — Khách đặt phòng & Lễ tân Check-in:**
   - Đăng nhập `khach1@hms.example` (`GUEST`) → Tìm phòng trống `/api/availability` → Đặt 1 hoặc 2 phòng kèm mã `WELCOME10` (`POST /api/reservations`).
   - Đăng nhập `letan@hms.example` (`RECEPTION`) → Mở danh sách đơn `/api/reservations` → Bấm **Check-in** (`POST /api/reservations/{id}/check-in`) → Hệ thống tạo `stay`, `stay_room`, `folio` và dòng `CHARGE` tiền phòng + `DISCOUNT`.
2. **Luồng 2 — Dịch vụ lưu trú, Xuất hóa đơn, Thanh toán & Check-out:**
   - Khách gọi dịch vụ Giặt ủi ×2 trên trang Folio (`POST /api/service-orders`).
   - Đăng nhập `buongphong@hms.example` (`HOUSEKEEPING`) → Nhận đơn (`/claim`) và Hoàn thành (`/complete`) → Phí `SOI:<id>` tự động chảy vào Folio và cập nhật lại mức giảm giá 10%.
   - Lễ tân xuất hóa đơn (`POST /api/folios/{id}/invoices`), thu tiền 2 đợt (`CASH` / `TRANSFER`), rồi bấm **Check-out** (`POST /api/stays/{id}/check-out`) → Folio đóng (`CLOSED`), phòng chuyển `DIRTY` và sinh tự động `housekeeping_task` `PENDING`.
   - Khách gửi đánh giá 5 sao sau khi đã trả phòng (`POST /api/reviews`).
3. **Luồng 3 — Vận hành Buồng phòng/Bảo trì độc lập & Báo cáo Quản trị R01–R06:**
   - Buồng phòng nhận và hoàn thành task dọn phòng → phòng trở lại `CLEAN`. Kỹ thuật (`kythuat@hms.example`) xử lý và đóng phiếu bảo trì → `maintenance_status = OK` (độc lập hoàn toàn với `housekeeping_status`).
   - Đăng nhập `admin@hms.example` (`ADMIN`) → Mở trang Báo cáo kiểm tra 6 báo cáo `R01–R06` và xuất CSV.

---

## 5. Quy trình Quay lui (Rollback) & Tag Release

- **Quay lui ứng dụng trên VM2:** `sudo /opt/hms/infra/vm2/ops.sh rollback <commit-hoac-tag-truoc>` (tự checkout mã nguồn, đồng bộ thư viện, restart `hms-api` và probe `/api/health`, `/api/v1/health`, `/api/rooms?limit=1`).
- **Quay lui cơ sở dữ liệu trên VM3:** dừng `hms-api`, khôi phục từ bản `pg_dump -Fc` gần nhất bằng `pg_restore --clean --if-exists` (chi tiết tại `docs/deployment/vm2-backend-runbook.md` và `docs/deployment/backup-restore.md`).
- **Tạo Tag Release chính thức sau khi nhóm review & merge hết PR vào `main`:**
  ```powershell
  git switch main
  git pull --ff-only
  git tag -a v1.0.0 -m "HMS Release v1.0.0: 28-table PostgreSQL, FastAPI, React, T01-T08 & R01-R06 verified"
  git push origin v1.0.0
  ```

---

## 6. Giới hạn & Phần chưa hoàn tất (Công bố trung thực)

1. **Triển khai 3 VM dùng chung qua mạng:** Đã hoàn tất cấu hình NGINX VM1, systemd + `ops.sh` VM2, quy trình PostgreSQL VM3 và kiểm thử qua Docker/PostgreSQL thật cục bộ, nhưng chưa triển khai lên cụm 3 Cloud VM có IP chung cho cả 4 máy truy cập đồng thời do thiếu tài nguyên hạ tầng dùng chung.
2. **CRUD danh mục quản trị phụ:** Backend ưu tiên khóa chặt 3 luồng giao dịch cốt lõi, 4 mục Mức B và 6 báo cáo `R01–R06`; các danh mục tĩnh (`hotel`, `room_type`, `amenity`, `service`, `employee`) được khởi tạo qua SQL migration/seed chuẩn thay vì mở API CRUD chỉnh sửa trực tiếp từ UI.
3. **Mẫu số công suất lịch sử của `R01`:** Tính trên số phòng `is_active = TRUE` và `maintenance_status <> 'OUT_OF_ORDER'` tại thời điểm truy vấn (chưa lưu bảng lịch sử đóng/mở phòng theo từng ngày quá khứ).
