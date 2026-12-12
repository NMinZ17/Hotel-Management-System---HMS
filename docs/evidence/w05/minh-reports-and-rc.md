# Minh chứng kiểm thử Backend Tuần 5 (6 Báo cáo R01–R06, Phân trang dữ liệu lớn & Bản ứng viên VM2)

```text
Mã test / Issue: HMS-W5-MINH / Issue #18 (R01–R06 Admin API, phân trang, cấu hình VM2 & Release Candidate)
Ngày chạy: 12/12/2026
Người chạy và người kiểm tra: Nguyễn Nhật Minh (tự kiểm tra; chờ maitrang1112 & thanhthu-1666 đối chiếu)
Commit / nhánh: Minh-Nhật (Release Candidate cho backend W1–W5)
Python, PostgreSQL, OS và môi trường: Python 3.14.8 (.venv), PostgreSQL 18.6 (Windows 11, 127.0.0.1:55480/hms_dev)
Dữ liệu/fixture và bước chuẩn bị:
  1. Fixture chuẩn của Trang: V001__init_hms_schema.sql + V002__hardening_constraints.sql + 01_master_seed.sql + 02_dev_fixture.sql + 06_financial_fixture.sql.
  2. Tập sinh dữ liệu xác định của Trang: 07_deterministic_generator.sql (setseed(0.42), 60 phòng, 200 khách, 300 đơn, không chồng lịch).
Request hoặc lệnh:
  .\.venv\Scripts\python.exe -W ignore -m unittest tests.test_week1_api tests.test_week2_api tests.test_week3_api tests.test_week4_api tests.test_week5_api -v
Kết quả kỳ vọng: 6 báo cáo khớp chính xác bảng đáp án r01_r06_expected_results.md (0 sai lệch nhân bản SUM); chỉ ADMIN xem được; phân trang không trùng trang trên tập 300 đơn.
Kết quả thực tế: Ran 57 tests in 77.213s — OK (log đầy đủ tại minh-w1-w5-tests.txt).
SQL xác nhận trạng thái cuối: Đối chiếu trực tiếp từng chỉ số R01–R06 với docs/evidence/w04/r01_r06_expected_results.md của Trang.
Kết luận: Đạt phần API báo cáo, phân trang, cấu hình/runbook VM2; phần kết nối trực tiếp trên 3 VM vật lý dùng chung đang ghi nhận trung thực là chờ hạ tầng VM chung của nhóm.
PR/ảnh/log và lỗi còn mở: docs/evidence/w05/minh-w1-w5-tests.txt, docs/deployment/vm2-backend-runbook.md, infra/vm2/
```

## 1. Đối chiếu kết quả API R01–R06 với đáp án SQL chuẩn của Trang

| Báo cáo | Endpoint | Kỳ kiểm tra | Kết quả API thực tế | Khớp `r01_r06_expected_results.md` |
| --- | --- | --- | --- | --- |
| **R01** Công suất phòng | `GET /api/v1/reports/r01-occupancy` | `[2026-12-05, 2026-12-09)` | `active_rooms=5`, `total=20`, `occupied=6`, `available=14`, `occupancy_rate_pct=30.00` (Standard `37.50`, Deluxe `37.50`, Suite `0.00`) | **Khớp 100%** (đã sửa bẫy `LEAST(NULL, to_date)` trên phòng trống) |
| **R02** Doanh thu, ADR & RevPAR | `GET /api/v1/reports/r02-revenue` | `[2026-12-05, 2026-12-09)` | `invoice_count=1`, `room=6000000`, `service=340000`, `subtotal=6340000`, `discount=634000`, `net=5706000`, `tax=456480`, `gross=6162480`, `adr=1000000`, `revpar=300000` | **Khớp 100%** (CTE `folio_revenue` tách riêng, không nhân bản `SUM`) |
| **R03** Công nợ & dòng tiền | `GET /api/v1/reports/r03-billing-cashflow` | `[2026-12-05, 2026-12-09)` | `billed=6162480`, `collected=6162480` (`CASH=3000000`, `TRANSFER=3162480`), `ar_balance=0`, `open_folio=2500000` | **Khớp 100%** (CTE `paid_per_invoice` & `stay_rooms_agg` tách riêng) |
| **R04** Phễu đặt phòng & KM | `GET /api/v1/reports/r04-booking-funnel` | `[2026-11-01, 2026-12-09)` | `total_reservations=3`, `cancel_pct=0.00`, `no_show_pct=0.00`, `avg_lead_time_days=14.00`, `avg_length_of_stay_nights=2.75` | **Khớp 100%** |
| **R05** Doanh thu & SLA dịch vụ | `GET /api/v1/reports/r05-services` | `[2026-12-05, 2026-12-09)` | `total_orders=3`, `completed=2`, `in_progress=1`, `sales=340000`, `avg_fulfillment_minutes=22.50`, `attach_rate_pct=100.00` | **Khớp 100%** |
| **R06** Vận hành & CSAT | `GET /api/v1/reports/r06-operations-csat` | `[2026-12-05, 2026-12-09)` | HK `2` active / `1` completed / `50.00%` / `40.00` phút; Bảo trì `1` closed / MTTR `2.00` giờ; CSAT `1` review / `4.00` sao | **Khớp 100%** |

## 2. Kiểm soát quyền Admin, Giới hạn bộ lọc & Dữ liệu lớn
- **Phân quyền:** `test_only_admin_can_access_all_six_reports` xác nhận `401` khi chưa đăng nhập, `403 FORBIDDEN` cho cả `GUEST`, `RECEPTION` và `HOUSEKEEPING` trên toàn bộ 6 endpoint; chỉ `ADMIN` nhận `200`.
- **Giới hạn bộ lọc:** `to_date <= from_date` hoặc khoảng ngày `> 366` ngày đều bị chặn ngay bằng `422 INVALID_REPORT_PERIOD`.
- **Phân trang & Tập dữ liệu xác định:** `test_pagination_and_large_deterministic_dataset` nạp `07_deterministic_generator.sql` (60 phòng, 300 đơn, 900 dòng tiền phòng, 600 đơn dịch vụ), kiểm tra phân trang `limit/offset` rời nhau và chạy cả 6 báo cáo `R01`–`R06` thành công trong giới hạn `statement_timeout`.
