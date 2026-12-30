# Minh chứng kiểm thử Backend Tuần 4 (T06–T08, vận hành độc lập & đánh giá)

```text
Mã test / Issue: HMS-W4-MINH / Issue #14 (T06, T07, T08, vận hành buồng phòng/bảo trì, đánh giá sau check-out & rà quyền)
Ngày chạy: 12/12/2026
Người chạy và người kiểm tra: Nguyễn Nhật Minh (tự kiểm tra; chờ maitrang1112 review)
Commit / nhánh: Minh-Nhật (bản làm bù hoàn chỉnh Tuần 4–5)
Python, PostgreSQL, OS và môi trường: Python 3.14.8 (.venv), PostgreSQL 18.6 (Windows 11, 127.0.0.1:55480/hms_dev)
Dữ liệu/fixture và bước chuẩn bị:
  - Migration thật của Trang: V001__init_hms_schema.sql + V002__hardening_constraints.sql chạy trên schema ngẫu nhiên riêng cho mỗi test rồi xóa sạch.
  - Chạy xác nhận thêm trên fallback database/schema.sql (9/9 OK).
Request hoặc lệnh:
  .\.venv\Scripts\python.exe -W ignore -m unittest tests.test_week1_api tests.test_week2_api tests.test_week3_api tests.test_week4_api tests.test_week5_api -v
Kết quả kỳ vọng: 57/57 test đạt; lỗi ghi phí rollback trạng thái dịch vụ; không ghi phí lặp hoặc sau khi folio đóng; trạng thái sạch/bẩn độc lập hoàn toàn với sửa chữa.
Kết quả thực tế: Ran 57 tests in 77.213s — OK (log đầy đủ tại docs/evidence/w05/minh-w1-w5-tests.txt).
SQL xác nhận trạng thái cuối: Kiểm tra trực tiếp trong từng ca test trên service_order, service_order_item, folio, folio_item, housekeeping_task, maintenance_ticket, room, guest_review, audit_event.
Kết luận: Đạt (phần backend; hợp đồng endpoint đồng bộ 100% với frontend của Linh và Thư).
PR/ảnh/log và lỗi còn mở: docs/evidence/w05/minh-w1-w5-tests.txt
```

## 1. Ánh xạ T06–T08 và điều kiện nghiệm thu Tuần 4

| Mã / Tiêu chí | Ca kiểm thử chạy thật (`tests/test_week4_api.py`) | Kết quả |
| --- | --- | --- |
| **T06a** (Hoàn thành dịch vụ lặp chỉ 1 dòng phí) | `test_t06_t07_t08_service_order_flow_idempotency_rollback_and_post_close`: khóa `folio FOR UPDATE` trước `service_order FOR UPDATE`, ghi `source_key = SOI:<id>` và gán `service_order_item.folio_item_id`; gọi `/complete` lần 2 trả `200`, `COUNT(folio_item)` giữ nguyên, chỉ 1 `audit_event` | **Đạt** |
| **T06b** (Lỗi ghi phí rollback trạng thái dịch vụ) | Gắn trigger `BEFORE INSERT` giả lập lỗi trên `folio_item` khi gọi `/complete`: API trả `503`, `service_order.status` giữ nguyên `'IN_PROGRESS'`, `folio_item_id IS NULL` | **Đạt** |
| **T07** (Quyền đối tượng cho GUEST/STAFF/ADMIN) | Khách chỉ đọc/tạo đơn dịch vụ và đánh giá trên `stay` của mình (khách khác nhận `404`); nhân viên không được phân công không thể `claim`/`complete`/`cancel`/`start`/`resolve` việc của người khác (`403 FORBIDDEN`); chỉ quản lý/lễ tân (`ADMIN`/`RECEPTION`) mới được đổi phân công | **Đạt** |
| **T08** (Thanh toán/chốt lặp không trùng; không ghi phí sau chốt) | Sau khi check-out (`folio.status = 'CLOSED'`), đặt mới hoặc hoàn thành dịch vụ trên folio đã đóng đều bị chặn với `409 FOLIO_CLOSED` (kết hợp T08 thanh toán idempotent ở `test_week3_api.py`) | **Đạt** |
| **Độc lập trạng thái dọn phòng & bảo trì** | `test_housekeeping_and_maintenance_statuses_stay_strictly_independent`: báo hỏng phòng `DIRTY` chỉ đổi `maintenance_status = OUT_OF_ORDER` (giữ `DIRTY`); hoàn thành dọn phòng chỉ đổi `housekeeping_status = CLEAN` (giữ `OUT_OF_ORDER`); đóng phiếu bảo trì trên phòng `DIRTY` chỉ trả `maintenance_status = OK` (giữ `DIRTY`) | **Đạt** |

## 2. Trạng thái từng mục phạm vi Mức B (chốt khóa chức năng cuối Tuần 4)

| Mục nghiệp vụ Mức B | Trạng thái Backend | Ghi chú |
| --- | --- | --- |
| Đơn nhiều phòng nguyên tử (khóa theo `room_id`) | **Đã hoàn thành & có test đồng thời** | `POST /api/reservations` với `rooms: [...]` (`test_week3_api.py`) |
| Nhiều khách đi cùng (`companion_guest_ids`) | **Đã hoàn thành & có test** | Lưu vào `reservation_guest (is_primary=FALSE)` |
| Một mã giảm giá (`PERCENT` / `FIXED`) | **Đã hoàn thành & tự đồng bộ folio** | `billing.sync_discount_item` tự cập nhật `DISCOUNT` âm (`<= 0` theo `V002`) khi phát sinh thêm phí dịch vụ |
| Đánh giá sau check-out (`1–5` sao) | **Đã hoàn thành & có test** | `POST /api/reviews` chặn khi chưa `CHECKED_OUT` (`409`) và chặn đánh giá trùng `(stay_id, guest_id)` (`409`) |
