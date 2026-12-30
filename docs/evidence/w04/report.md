# Báo cáo bằng chứng triển khai & kiểm thử Tuần 4 – HMS (HMS-W4-THU)

- **Issue:** [#17](https://github.com/NMinZ17/Hotel-Management-System---HMS/issues/17)
- **Người thực hiện:** Đỗ Thị Thanh Thư (`thanhthu-1666`)
- **Reviewer:** `maingoclinh1681`
- **Nhánh làm việc (local-only):** `Thanh-Thư`
- **Ngày ghi nhận:** `2026-12-08`
- **Đối chiếu nhánh nhóm (`git fetch origin`):**
  - `origin/Minh-Nhật`: commit `1f6230c` (Tuần 3 — `stays.py`, `billing.py`; chưa có endpoint Tuần 4).
  - `origin/trang/checkpoint_1`: `V001__init_hms_schema.sql`, `V002__hardening_constraints.sql`, `week3_financial_checks.sql`.
  - `origin/Ngọc-Linh`: commit `c0e605c` (đã merge `merge`, chưa chạm trực tiếp vào nhánh để giữ sạch code local).
- **Log build & lint:** [build-and-lint-log.txt](build-and-lint-log.txt)
- **Bộ SQL kiểm chứng:** [sql-verification-queries.sql](sql-verification-queries.sql)

---

## 1. Hạng mục Frontend & Tài liệu đã hoàn thiện

1. **Nối API Tuần 4 (`frontend/src/lib/api.js`):**
   - Bổ sung `serviceOrderApi`, `housekeepingApi`, `maintenanceApi` và `reportApi` (`/api/v1/reports/r01-occupancy` … `/api/v1/reports/r06-operations-csat`), giữ nguyên toàn bộ hàm Guest/Auth/W1–W3.
2. **Màn vận hành Staff (`frontend/src/pages/staff/`):**
   - [`StaffServiceOrdersPage.jsx`](../../../frontend/src/pages/staff/views/StaffServiceOrdersPage.jsx): Phân công, nhận việc, nhận xử lý, hoàn thành, hủy dịch vụ; hiển thị banner fallback rõ ràng khi backend Tuần 4 chưa merge endpoint; khóa nút thao tác đối với công việc giao cho nhân viên khác (so sánh `assignee_id` / `assigned_to` / `staff_id` với `employee_id` / `user_id` đang đăng nhập).
   - [`StaffHousekeepingPage.jsx`](../../../frontend/src/pages/staff/views/StaffHousekeepingPage.jsx): 3 tab gồm **Danh sách dọn phòng**, **Phiếu bảo trì** (tạo phiếu, phân công, nhận sửa, khắc phục, đóng phiếu với khóa quyền sở hữu) và **Trạng thái phòng tách biệt**.
   - [`StaffRoomsPage.jsx`](../../../frontend/src/pages/staff/views/StaffRoomsPage.jsx) & [`StaffStatusTag.jsx`](../../../frontend/src/pages/staff/common/StaffStatusTag.jsx): Tách biệt 2 nhóm trạng thái `Vệ sinh (CLEAN / DIRTY / CLEANING)` và `Sử dụng / Bảo trì (AVAILABLE / BLOCKED)` kèm bộ lọc riêng.
3. **Khung 6 báo cáo Admin & Dashboard (`frontend/src/pages/Admin/`):**
   - [`ReportsPage.jsx`](../../../frontend/src/pages/Admin/views/ReportsPage.jsx): Bộ lọc ngày nửa mở (`from_date`, `to_date`), `room_type_id`, `granularity`, xuất CSV tổng hợp và đủ 6 bảng/KPI `R01–R06` khớp `docs/REPORT_FORMULAS_R01_R06.md`.
   - [`AdminLayout.jsx`](../../../frontend/src/pages/Admin/AdminLayout.jsx) & [`DashboardR06Section.jsx`](../../../frontend/src/pages/Admin/common/DashboardR06Section.jsx): Bổ sung khung hiển thị đủ 6 chỉ tiêu `R01–R06` trên `AdminDashboard`, giữ nguyên sidebar mượt, `Reveal`, bố cục full-width và bảng màu `#2B6A7A`.
4. **Đặc tả kiểm thử (`docs/testing/test-cases.md`):**
   - Đã bổ sung chi tiết kịch bản `T06`, `T07`, `T08` (`T08a/b/c`), ca **Check-out đồng thời Hoàn thành dịch vụ (`T08-CC`)** và bộ SQL đối chiếu.

---

## 2. Kết quả kiểm tra thực tế

| Hạng mục kiểm tra | Lệnh / Kịch bản | Kết quả thực tế | Trạng thái |
|---|---|---|---|
| **Frontend Build** | `npm --prefix frontend run build` | `126 modules transformed`, build xong trong `192ms`, `BUILD_EXIT=0`. | **Đạt** |
| **ESLint (phạm vi W4)** | `npx --prefix frontend eslint frontend/src/lib/api.js frontend/src/pages/staff frontend/src/pages/Admin/AdminLayout.jsx frontend/src/pages/Admin/common/DashboardR06Section.jsx frontend/src/pages/Admin/common/reportContracts.js frontend/src/pages/Admin/views/ReportsPage.jsx` | `LINT_EXIT=0` (0 errors, 0 warnings). | **Đạt** |
| **T06** (Hoàn thành dịch vụ lặp → phí 1 lần trên folio) | `POST /api/service-orders/{id}/complete` | Chưa chạy được API thật: `BACKEND_LOCAL=OFFLINE` và `origin/Minh-Nhật` chưa có endpoint `/api/service-orders`. | **Bị chặn** (`HMS-W4-MINH` #14) |
| **T07** (Quyền sở hữu công việc Staff) | UI lock + `403 Forbidden` trên API | Phần khóa nút trên UI đã cài đặt qua `checkTaskOwnership`; phần kiểm thử `403 Forbidden` trên API bị chặn do thiếu endpoint W4. | **Bị chặn** (`HMS-W4-MINH` #14) |
| **T08** (Chốt hóa đơn & Thanh toán lặp) | `POST /api/folios/{id}/invoices`, `POST /api/invoices/{id}/payments` | Đã đối chiếu logic backend trong `origin/Minh-Nhật:billing.py`; chưa chạy HTTP test thực tế do `BACKEND_LOCAL=OFFLINE`. | **Chưa chạy** |
| **T08-CC** (Check-out đồng thời Hoàn thành dịch vụ) | 2 luồng `POST /api/stays/{id}/check-out` + `POST /api/service-orders/{id}/complete` | Chưa chạy thực tế do thiếu endpoint `/api/service-orders/{id}/complete`. | **Bị chặn** (`HMS-W4-MINH` #14) |

---

## 3. Danh sách ảnh chụp màn hình cần chuẩn bị khi mở PR Tuần 4

1. `ui-staff-services-ownership.png`: Màn `/staff/services` hiển thị danh sách dịch vụ, banner fallback/API và trạng thái **khóa nút thao tác** (`🔒`) đối với đơn giao cho nhân viên khác.
2. `ui-staff-housekeeping-maintenance.png`: Màn `/staff/housekeeping` ở 2 tab **Danh sách dọn phòng** và **Phiếu bảo trì** (kèm form tạo mới + khóa quyền sở hữu).
3. `ui-staff-rooms-separated-status.png`: Màn `/staff/rooms` (hoặc tab Trạng thái phòng) thể hiện rõ 2 cột tách biệt **Vệ sinh (`CLEAN`/`DIRTY`/`CLEANING`)** và **Sử dụng/Bảo trì (`AVAILABLE`/`BLOCKED`)**.
4. `ui-admin-dashboard-r01-r06.png`: Màn `/admin` (`AdminDashboard`) hiển thị đủ khung 6 chỉ tiêu `R01–R06` giữ nguyên bố cục full-width & bảng màu `#2B6A7A`.
5. `ui-admin-reports-r01-r06.png`: Màn `/admin` → **Báo cáo** với bộ lọc `from_date` / `to_date` và 6 khung bảng `R01–R06`.
6. `terminal-build-eslint-w04.png`: Ảnh chụp terminal chạy `npm run build` và `eslint` đạt `0` lỗi.
7. *(Sau khi Minh merge backend W4)* `t06-t08-concurrent-log.png` & `sql-w04-verification.png`: Kết quả chạy HTTP test `T06–T08` + ca check-out đồng thời và kết quả chạy [sql-verification-queries.sql](sql-verification-queries.sql) trên `hms_test`.
