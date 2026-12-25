# Kịch bản Tổng duyệt 3 Luồng Chính & Quy trình Chạy lại (HMS Demo)

## 1. Tài khoản demo & Điều kiện tiên quyết
- **Tài khoản mẫu (sau khi chạy `scripts/seed_demo_accounts.py`):**
  - Khách (`GUEST`): `khach1@hms.example`
  - Lễ tân (`RECEPTION`): `letan@hms.example`
  - Buồng phòng (`HOUSEKEEPING`): `buongphong@hms.example`
  - Kỹ thuật (`MAINTENANCE`): `kythuat@hms.example`
  - Quản trị (`ADMIN`): `admin@hms.example`
- **Điều kiện hạ tầng:**
  - PostgreSQL chạy đủ `V001` + `V002` + `01_master_seed` + `02_dev_fixture` + `06_financial_fixture`.
  - Backend VM2 cấu hình đầy đủ `DATABASE_URL` và `AUTH_SECRET` (khởi động qua `scripts/start.py --check`).
  - NGINX VM1 phục vụ `frontend/dist` và reverse proxy `/api/` sang `vm2:8000`.

---

## 2. Checklist Tổng duyệt 3 Luồng Chính

### Luồng 1: Guest (Khách đặt phòng & Đánh giá) — *(Phụ trách chính: Linh, Minh, Trang)*
- [ ] Đăng nhập `khach1@hms.example` → nhận JWT hợp lệ.
- [ ] Tìm phòng trống (`GET /api/availability`) cho khoảng ngày hợp lệ → hiển thị đúng hạng phòng & giá.
- [ ] Đặt phòng (`POST /api/reservations`, có thể áp mã `WELCOME10`) → trả `201 Created`, phòng chuyển trạng thái giữ chỗ.
- [ ] Thử hủy đơn hoặc xem danh sách đơn của tôi (`/api/reservations/mine`) → đúng dữ liệu của khách, không thấy đơn của khách khác.
- [ ] Sau khi check-out, gửi đánh giá (`POST /api/reviews`) → lưu `guest_review` hợp lệ.

### Luồng 2: Staff (Lễ tân, Buồng phòng, Kỹ thuật) — *(Phụ trách chính: Thư, Linh, Minh)*
- [ ] **Lễ tân (`letan@hms.example`):** Check-in đơn đặt (`POST /api/reservations/{id}/check-in`) → tạo `stay` + `folio` (`OPEN`).
- [ ] **Dịch vụ (`/staff/services`):** Tạo đơn dịch vụ, nhận xử lý, hoàn thành (`POST /api/service-orders/{id}/complete`) → ghi đúng 1 dòng `folio_item` (`SOI:*`). Kiểm tra nhân viên khác không thể hoàn thành hộ (`403 Forbidden`).
- [ ] **Thanh toán & Check-out:** Xuất hóa đơn (`POST /api/folios/{id}/invoices`), ghi nhận thanh toán (`POST /api/invoices/{id}/payments`), check-out (`POST /api/stays/{id}/check-out`) → phòng tự chuyển `DIRTY` và tạo `housekeeping_task` `PENDING`.
- [ ] **Buồng phòng & Kỹ thuật (`/staff/housekeeping`):** Cập nhật dọn phòng `CLEAN` tách biệt với trạng thái bảo trì `OK`/`MAINTENANCE`.

### Luồng 3: Admin (Quản trị & 6 Báo cáo R01–R06) — *(Phụ trách chính: Thư, Minh, Trang)*
- [ ] Đăng nhập `admin@hms.example`, truy cập `/admin/reports` (và thử F5 tải lại URL sâu qua NGINX VM1 → `200 OK`).
- [ ] Kiểm tra đủ 6 báo cáo `R01–R06` theo bộ lọc ngày/hạng phòng hiển thị đúng số liệu và ghi chú mốc thời gian (R01 vs R02) / dòng tiền (R03).
- [ ] Xác nhận tài khoản `GUEST` / `STAFF` gọi `/api/v1/reports/*` bị chặn `403 Forbidden`.

---

## 3. Lỗi chặn Demo hiện tại & Quy trình chạy lại sau khi sửa

### Lỗi chặn Demo ghi nhận ngày 23/12/2026
1. **Chưa hợp nhất nhánh về `main`:** Backend mới nhất (`3bf1867`) đang ở `origin/Minh-Nhật`, DB mới nhất (`14c4ecc`) đang ở `origin/trang/checkpoint_1`.
2. **Backend local thiếu `AUTH_SECRET` (`503 AUTH_NOT_CONFIGURED`):** Làm chặn toàn bộ đăng nhập và ca kiểm thử T01–T08.
3. **Cloud VM1 chưa kiểm tra trực tiếp (`PENDING`):** Cần chạy `bash infra/nginx/verify-vm1.sh` sau khi cấp quyền SSH và deploy bản build mới nhất.

### Quy trình chạy lại sau khi sửa (Re-run Procedure)
1. Merge theo thứ tự: `trang/checkpoint_1` → `Minh-Nhật` → `Ngọc-Linh` → `Thanh-Thư` vào nhánh tích hợp (`main`).
2. Trên **VM3 (DB)**: chạy migration + seed sạch + kiểm tra `week6_acceptance_and_durability.sql`.
3. Trên **VM2 (Backend)**: thiết lập `AUTH_SECRET` + `DATABASE_URL` trong `.env`, chạy `scripts/seed_demo_accounts.py`, chạy `scripts/start.py --check`, và chạy lại bộ test hồi quy + T01–T08.
4. Trên **VM1 (NGINX)**: build `npm --prefix frontend run build`, chạy `infra/nginx/deploy-vm1.sh`, sau đó chạy `bash infra/nginx/verify-vm1.sh` và diễn tập lại đủ 3 luồng ở Mục 2.
