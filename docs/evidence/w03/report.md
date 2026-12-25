# Báo cáo bằng chứng kiểm thử Tuần 3 – HMS (HMS-W3-THU)

- **Issue:** [#13](https://github.com/NMinZ17/Hotel-Management-System---HMS/issues/13)
- **Người thực hiện:** Đỗ Thị Thanh Thư (`thanhthu-1666`)
- **Reviewer:** `maingoclinh1681`
- **Thời điểm chạy thực tế:** `2026-12-05 12:44:21` → `12:44:24` (`+07:00`)
- **Commit nhánh `Thanh-Thư` lúc kiểm thử:** `e619772e6f114b96529b6e10d571d77c59a8278f`
- **Backend đối chiếu (read-only PR #37 `Minh-Nhật`):** `1f6230ccb374b0db4158962dfd8e1bfa94047929`
- **Database local:** `localhost:5432/hms_test` (nạp `V001__init_hms_schema.sql`, `V002__hardening_constraints.sql`, `01_master_seed.sql`, `03_test_fixture.sql`)
- **Script thực thi:** [`tests/w03/concurrency_http_test.py`](../../../tests/w03/concurrency_http_test.py)
- **Log chi tiết:** [t01-t05-run-log.txt](t01-t05-run-log.txt) | **Kết quả SQL:** [sql-verification-result.txt](sql-verification-result.txt)

---

## 1. Tổng hợp kết quả T01–T05

| Mã ca | Kịch bản | Kết quả thực tế | Trạng thái |
|---|---|---|---|
| **T01** | Tranh phòng đồng thời (`2` luồng, `room_type_id=2` phòng `201`, `[2026-12-20, 2026-12-22)`) | `Thread-A`: `201 Created` (`reservation_id=3`, `room_id=201`, `CONFIRMED`); `Thread-B`: `409 Conflict` (`NO_ROOM_AVAILABLE`). SQL xác nhận đúng `1` đơn hợp lệ và `0` cặp trùng lịch. | **Đạt** |
| **T02** | Ngày liền kề (`[2026-12-22, 2026-12-24)`) | `201 Created` (`reservation_id=4`, xếp cùng phòng `201`). | **Đạt** |
| **T03** | Ngày sai (`check_out == check_in`, `check_out < check_in`, `check_in < today`) | Cả 3 ca đều trả `422 Unprocessable Entity` với `detail.code = INVALID_DATES`. | **Đạt** |
| **T04** | Lỗi giữa transaction & rollback (`T04a` đa phòng thiếu phòng thứ 2 → `409`; `T04b` khách đi cùng không tồn tại → `404`) | Transaction rollback toàn phần: `GET /api/availability` giữ nguyên `available_rooms=1`; SQL `orphan_count = 0` cho `[2026-12-26, 2026-12-28)`. | **Đạt** |
| **T05** | Hủy lặp (idempotent) & đặt lại phòng | Hủy lần 1 & lần 2 cho `reservation_id=4` đều trả `200 OK`, `status=CANCELLED`, giữ nguyên `cancelled_at = 2026-12-05T12:44:23.560107+07:00`; đặt lại `[2026-12-22, 2026-12-24)` trả `201 Created` (`reservation_id=5`). | **Đạt** |

---

## 2. Đối chiếu xác nhận SQL của Trang
- Truy vấn kiểm tra trùng lịch trên `reservation_room`: **0 dòng** (`0 rows`).
- Danh sách đơn trên phòng `201` từ `2026-12-20` trở đi: đúng **3 dòng** gồm `#3 CONFIRMED` (T01), `#4 CANCELLED` (T02 đã hủy ở T05, `is_cancelled = t`), `#5 CONFIRMED` (T05 đặt lại).
- Truy vấn `orphan_count` cho T04 (`[2026-12-26, 2026-12-28)`): **0**.
- Bảng `audit_event`: ghi nhận đủ 4 sự kiện (`RESERVATION_CREATED` cho `#3`, `#4`, `#5` và `RESERVATION_CANCELLED` cho `#4`), không có sự kiện rác từ T04.

---

## 3. Tình trạng triển khai VM & Bằng chứng hình ảnh

### 3.1. Hạ tầng VM1 / VM2
- Cấu hình Nginx reverse proxy mẫu đã chuẩn bị tại [`infra/nginx/hms.conf`](../../../infra/nginx/hms.conf) và hướng dẫn dựng từng bước tại [`docs/deployment/vm-deploy-guide.md`](../../deployment/vm-deploy-guide.md).
- **Trạng thái:** Chưa triển khai thực tế (**Blocker tài nguyên**: nhóm chưa được cấp phát và thống nhất hạ tầng VM1/VM2 dùng chung).

### 3.2. Hình ảnh bằng chứng

**Kết quả chạy script T01–T05 (`concurrency_http_test.py`):**

![Kết quả chạy T01-T05](images/t01-t05-terminal.png)

**Kết quả kiểm chứng SQL trên `hms_test`:**

![Kết quả kiểm chứng SQL](images/sql-verification.png)

**Khung giao diện Nhận dịch vụ (`/staff/services` — chuẩn bị cho Tuần 4):**

![Giao diện Nhận dịch vụ](images/ui-nhan-dich-vu.png)

---

## 4. Tóm tắt công việc dự kiến Tuần 4 (`HMS-W4-THU` – Issue #17)
*(Theo lộ trình đã thống nhất tại [`docs/members/thu.md`](../../members/thu.md))*

1. **Hoàn thiện UI vận hành & nối API thật:** Kết nối màn Nhận dịch vụ ([`StaffServiceOrdersPage.jsx`](../../../frontend/src/pages/staff/views/StaffServiceOrdersPage.jsx)), danh sách dọn phòng và phiếu bảo trì với API backend Tuần 4 (`/api/service-orders`, `/api/housekeeping-tasks`, `/api/maintenance-tickets`), kiểm tra phân quyền nhân viên và hiển thị tách biệt trạng thái vệ sinh/bảo trì.

2. **Dựng khung 6 báo cáo Admin (`R01–R06`):** Chuẩn bị bảng và bộ lọc ngày theo công thức đã thống nhất trong [`docs/REPORT_FORMULAS_R01_R06.md`](../../REPORT_FORMULAS_R01_R06.md).

3. **Kiểm thử mở rộng `T06–T08` & Regression:** Chạy T06 (hoàn thành dịch vụ lặp, phí vào folio đúng 1 lần), T07 (quyền sở hữu), T08 (chốt/thanh toán lặp), và trường hợp check-out đồng thời hoàn thành dịch vụ, đối chiếu SQL với Trang và lưu bằng chứng vào `docs/evidence/w04/`.

> *Cập nhật đối chiếu giao diện Admin/Staff hoàn thiện cho nghiệm thu HMS-W3-THU.*

<!-- HMS-W3-THU: verified W3 evidence report -->
