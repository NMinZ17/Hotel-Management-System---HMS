# Báo cáo Cơ sở dữ liệu & Hiệu năng — Hệ thống Quản lý Khách sạn (HMS)

- **Phiên bản tài liệu:** Release v1.0 (Tuần 6 — `HMS-W6-TRANG`)
- **Phụ trách CSDL:** Phan Thị Mai Trang (`maitrang1112`)
- **Reviewer:** Nguyễn Nhật Minh (`NMinZ17`)
- **Commit / Môi trường đo:** `db32c1b` (nhánh `trang/checkpoint_1`) — PostgreSQL `17.11` trên Local Windows (`localhost:5433`).

---

## 1. Tổng quan Kiến trúc 28 bảng (4 Phân hệ)

Hệ thống sử dụng **PostgreSQL 14+** (kiểm thử thực tế trên **PostgreSQL 17.11**) với extension `btree_gist`, gồm **28 bảng** chia thành 4 phân hệ:

1. **Cơ sở vật chất & Phòng (5 bảng):** `hotel`, `room_type`, `amenity`, `room`, `room_amenity`
2. **Tài khoản, Phân quyền & Con người (5 bảng):** `role`, `app_user`, `user_role`, `guest`, `employee`
3. **Khuyến mãi & Đặt phòng (5 bảng):** `discount`, `reservation`, `reservation_room`, `reservation_guest`, `reservation_discount`
4. **Lưu trú, Tài chính, Dịch vụ, Vận hành & Kiểm toán (13 bảng):** `stay`, `stay_room`, `folio`, `folio_item`, `invoice`, `payment`, `service`, `housekeeping_task`, `maintenance_ticket`, `service_order`, `service_order_item`, `guest_review`, `audit_event`

Chi tiết từng cột, kiểu dữ liệu, ràng buộc và trigger được đồng bộ tại [`docs/data_dictionary.md`](../data_dictionary.md).

### Sơ đồ Quan hệ Cốt lõi (ERD Rút gọn Luồng Nghiệp vụ)

```mermaid
erDiagram
    room_type ||--o{ room : "classifies"
    guest ||--o{ reservation : "books"
    reservation ||--|{ reservation_room : "reserves"
    room ||--o{ reservation_room : "allocated_to"
    reservation ||--o| reservation_discount : "applies"
    discount ||--o{ reservation_discount : "used_in"
    reservation ||--o| stay : "checks_in_to"
    stay ||--|{ stay_room : "occupies"
    stay ||--|| folio : "opens"
    folio ||--o{ folio_item : "records"
    folio ||--o{ invoice : "bills"
    invoice ||--o{ payment : "paid_by"
    stay_room ||--o{ service_order : "orders"
    service_order ||--|{ service_order_item : "contains"
    service ||--o{ service_order_item : "catalog"
    folio_item |o--o| service_order_item : "posted_to"
    room ||--o{ housekeeping_task : "cleaned_by"
    room ||--o{ maintenance_ticket : "repaired_by"
    stay ||--o{ guest_review : "reviewed_in"
```

---

## 2. Danh mục Gói DB Bàn giao (`database/`)

| Thành phần | Đường dẫn | Mục đích |
|---|---|---|
| **Migration khởi tạo (28 bảng)** | [`database/migrations/V001__init_hms_schema.sql`](../../database/migrations/V001__init_hms_schema.sql) | Tạo 28 bảng, PK/FK/CHECK/UNIQUE, `btree_gist` (`EXCLUDE USING gist`), partial unique indexes |
| **Migration gia cố (`V002`)** | [`database/migrations/V002__hardening_constraints.sql`](../../database/migrations/V002__hardening_constraints.sql) | `ON DELETE RESTRICT` cho `service_order_item.folio_item_id`, `DISCOUNT <= 0`, trigger `trg_sync_reservation_room_cancel` |
| **Rollback sạch** | [`database/migrations/V001__rollback_hms_schema.sql`](../../database/migrations/V001__rollback_hms_schema.sql) | Drop trigger, function, 28 bảng và `btree_gist` |
| **Master Seed (Tầng 1)** | [`database/seeds/01_master_seed.sql`](../../database/seeds/01_master_seed.sql) | Danh mục chuẩn: `hotel`, `room_type`, `amenity`, `role`, `service`, `discount` |
| **Fixture Dev & Edge Case** | [`02_dev_fixture.sql`](../../database/seeds/02_dev_fixture.sql), [`05_edge_case_fixture.sql`](../../database/seeds/05_edge_case_fixture.sql), [`06_financial_fixture.sql`](../../database/seeds/06_financial_fixture.sql) | Dữ liệu dev, kịch bản biên (ngày liền kề, phòng cuối, nhiều phòng) và fixture tài chính tính tay |
| **Seed Benchmark W5 (60 phòng/4 năm)** | [`database/seeds/08_bench_w5_seed.sql`](../../database/seeds/08_bench_w5_seed.sql) | Seed xác định (`setseed = 0.42`): `120.000 folio_item`, `30.000 housekeeping_task`, `25.000 service_order_item`, `12.000 reservation`, `11.040 stay/folio` |
| **SQL 6 Báo cáo (R01–R06)** | [`database/reports/r01_r06_reports.sql`](../../database/reports/r01_r06_reports.sql) | Truy vấn chuẩn chống nhân bản `SUM`; đáp án kỳ vọng tại [`r01_r06_expected_results.md`](../evidence/w04/r01_r06_expected_results.md) |
| **Kiểm tra & Benchmark** | [`w5_folio_item_benchmark.sql`](../../database/benchmarks/w5_folio_item_benchmark.sql), [`week6_acceptance_and_durability.sql`](../../database/checks/week6_acceptance_and_durability.sql) | Đo `EXPLAIN (ANALYZE, BUFFERS)` và nghiệm thu toàn vẹn / durability |
| **Hướng dẫn Backup/Restore** | [`docs/deployment/backup-restore.md`](../deployment/backup-restore.md) | Quy trình `pg_dump` / `pg_restore` và đối chiếu sau phục hồi |

---

## 3. Bảng Số liệu Thực nghiệm Hiệu năng (Trước & Sau Index)

- **Script đo:** [`database/benchmarks/w5_folio_item_benchmark.sql`](../../database/benchmarks/w5_folio_item_benchmark.sql)
- **Truy vấn đo:** Lọc `folio_id = 100` và khoảng `occurred_at` trong `['2023-01-01', '2027-01-01')`, `ORDER BY occurred_at DESC, folio_item_id DESC LIMIT 50`.
- **Index ứng viên:** `idx_folio_item_folio_occurred_desc ON folio_item (folio_id, occurred_at DESC, folio_item_id DESC)`.
- **Quy mô dữ liệu đo (`hms_bench`):** `120.000 folio_item`, `11.040 folio`, đã chạy `ANALYZE` trước phép đo.

| Phương án | Lần 1 (Exec ms) | Lần 2 (Exec ms) | Lần 3 (Exec ms) | Trung vị (ms) | Node chính & Buffers |
|---|---:|---:|---:|---:|---|
| **Trước index** | `0.472` | `0.196` | `0.437` | `0.437` | `Limit` → `Sort (26kB)` → `Bitmap Heap/Index Scan (idx_folio_item_folio_id)`, `shared hit=15..18` |
| **Sau index** | `0.112` | `0.268` | `0.223` | `0.223` | `Limit` → `Sort (26kB)` → `Bitmap Heap/Index Scan (idx_folio_item_folio_id)`, `shared hit=15` |

*(Ghi chú: Số liệu được lấy từ kết quả chạy thực tế trong [`docs/evidence/w05/benchmark-and-restore-report.md`](../evidence/w05/benchmark-and-restore-report.md); không thay thế số đo thực bằng kỳ vọng.)*

---

## 4. Kết quả Kiểm tra Backup/Restore, Durability & Báo cáo

- **Backup/Restore (`hms_bench` → `hms_bench_restore`):** Đã kiểm chứng theo [`docs/deployment/backup-restore.md`](../deployment/backup-restore.md), dùng `pg_dump` / `pg_restore` bản 17 khớp server `17.11`. Chi tiết ghi tại [`durability-and-acceptance-log.md`](../evidence/w06/durability-and-acceptance-log.md).
- **Durability (B04):** Kiểm chứng dữ liệu đã `COMMIT` giữ nguyên 100% sau khi restart dịch vụ PostgreSQL bằng [`week6_acceptance_and_durability.sql`](../../database/checks/week6_acceptance_and_durability.sql).
- **Báo cáo R01–R06 (B03):** Đã đối chiếu trên fixture nhiều `folio_item` và nhiều `payment` tại [`r01_r06_expected_results.md`](../evidence/w04/r01_r06_expected_results.md), không phát sinh nhân bản tổng tiền.

## ERD, data dictionary, and SQL queries

- ERD: [`database/ERD.md`](../../database/ERD.md).
- Column definitions and constraints: [`docs/data_dictionary.md`](../data_dictionary.md).
- Eight SQL queries connected to APIs, screens, and reports: [`database/queries.sql`](../../database/queries.sql).
- `v_reservation_overview` is used by the reservation API and is created by V001 (fresh install) and V003 (existing databases).
