# Hướng dẫn Chạy Benchmark, Backup & Restore PostgreSQL (Tuần 5)

- **Phụ trách:** Phan Thị Mai Trang (`maitrang1112`), phối hợp Nguyễn Nhật Minh (`NMinZ17`).
- **Issue:** `#19` (`HMS-W5-TRANG`).
- **Lưu ý:** Nếu PostgreSQL trên máy dùng cổng khác `5432` (ví dụ `55441`), thêm `-p 55441` vào tất cả lệnh `psql`, `createdb`, `dropdb`, `pg_dump`, `pg_restore`.

---

## Phần 1: Dựng DB `hms_bench` và sinh bộ dữ liệu 60 phòng / 4 năm

```powershell
# 1. Tạo DB benchmark mới (nếu đã có từ trước thì drop trước khi tạo lại)
dropdb -h 127.0.0.1 -U postgres --if-exists hms_bench
createdb -h 127.0.0.1 -U postgres hms_bench

# 2. Chạy migration và danh mục gốc
psql -h 127.0.0.1 -U postgres -d hms_bench -v ON_ERROR_STOP=1 -f database/migrations/V001__init_hms_schema.sql
psql -h 127.0.0.1 -U postgres -d hms_bench -v ON_ERROR_STOP=1 -f database/migrations/V002__hardening_constraints.sql
psql -h 127.0.0.1 -U postgres -d hms_bench -v ON_ERROR_STOP=1 -f database/seeds/01_master_seed.sql

# 3. Sinh bộ dữ liệu lớn tái tạo được (setseed = 0.42)
psql -h 127.0.0.1 -U postgres -d hms_bench -v ON_ERROR_STOP=1 -f database/seeds/08_bench_w5_seed.sql
```

### Kết quả đúng mong đợi sau Phần 1:
- `room`: `60`
- `reservation`: `12000`
- `stay` / `folio`: `11040`
- `service_order_item`: `25000`
- `folio_item`: `120000`
- `housekeeping_task`: `30000`
- `invoice` / `payment`: `10980`

---

## Phần 2: Chạy Benchmark `EXPLAIN (ANALYZE, BUFFERS)` trước và sau Index

> **Quy tắc bắt buộc:** Phải lưu lại log Bước 0 + Bước 1 (3 lần trước index) **trước khi** chạy Bước 2 tạo index.

1. Mở [`database/benchmarks/w5_folio_item_benchmark.sql`](../../database/benchmarks/w5_folio_item_benchmark.sql) bằng `psql` hoặc pgAdmin Query Tool (kết nối vào `hms_bench`).
2. Chạy **Bước 0** và **Bước 1** (3 lần truy vấn trước index), lưu output ra file log hoặc ghi vào [`docs/evidence/w05/benchmark-and-restore-report.md`](../evidence/w05/benchmark-and-restore-report.md).
3. Chạy **Bước 2** (`CREATE INDEX idx_folio_item_folio_occurred_desc ...` + `ANALYZE folio_item;`).
4. Chạy **Bước 3** (3 lần truy vấn sau index), lưu output và ghi lại `Planning Time`, `Execution Time`, `Buffers` của từng lần.

Hoặc chạy tự động từng bước bằng `psql` (nếu muốn lưu log ra file ngoài Git, ví dụ vào `C:\temp\`):
```powershell
psql -h 127.0.0.1 -U postgres -d hms_bench -v ON_ERROR_STOP=1 -f database/benchmarks/w5_folio_item_benchmark.sql > C:\temp\w5_benchmark_log.txt
```
*(Nếu chạy cả file một lần, đọc `C:\temp\w5_benchmark_log.txt` để lấy đủ 3 kết quả Bước 1 và 3 kết quả Bước 3.)*

---

## Phần 3: Backup và Restore vào DB riêng (`hms_bench_restore`)

> Không lưu file `.dump` vào Git (chỉ lưu log đối chiếu). Tạo thư mục tạm `C:\temp\hms_backup` trên máy.

```powershell
# 1. Tạo thư mục chứa backup tạm ngoài repo
New-Item -ItemType Directory -Force -Path C:\temp\hms_backup

# 2. Backup DB hms_bench bằng custom format (-Fc)
pg_dump -h 127.0.0.1 -U postgres -Fc -v -f C:\temp\hms_backup\hms_bench_w5.dump hms_bench 2> C:\temp\hms_backup\pg_dump.log

# 3. Tạo DB riêng để restore
dropdb -h 127.0.0.1 -U postgres --if-exists hms_bench_restore
createdb -h 127.0.0.1 -U postgres hms_bench_restore

# 4. Restore vào DB riêng
pg_restore -h 127.0.0.1 -U postgres -d hms_bench_restore -v C:\temp\hms_backup\hms_bench_w5.dump 2> C:\temp\hms_backup\pg_restore.log
```

---

## Phần 4: Kiểm tra dữ liệu sau Restore

Chạy các truy vấn đối chiếu trên **cả `hms_bench` và `hms_bench_restore`** để xác nhận 100% khớp nhau:

```sql
-- 1. Đối chiếu số dòng các bảng trọng yếu
SELECT 'room' AS bang, COUNT(*) FROM room
UNION ALL SELECT 'reservation',        COUNT(*) FROM reservation
UNION ALL SELECT 'stay',               COUNT(*) FROM stay
UNION ALL SELECT 'folio',              COUNT(*) FROM folio
UNION ALL SELECT 'folio_item',         COUNT(*) FROM folio_item
UNION ALL SELECT 'service_order_item', COUNT(*) FROM service_order_item
UNION ALL SELECT 'housekeeping_task',  COUNT(*) FROM housekeeping_task
UNION ALL SELECT 'invoice',            COUNT(*) FROM invoice
UNION ALL SELECT 'payment',            COUNT(*) FROM payment;

-- 2. Kiểm tra 5 hóa đơn mẫu khớp tổng tiền với payment
SELECT
    i.invoice_id,
    i.invoice_number,
    (i.subtotal - i.discount_total + i.tax_amount) AS gross,
    SUM(p.amount)                                   AS paid_total
FROM invoice i
JOIN payment p ON p.invoice_id = i.invoice_id
WHERE i.invoice_id IN (1, 100, 1000, 5000, 10980)
GROUP BY i.invoice_id, i.invoice_number, i.subtotal, i.discount_total, i.tax_amount
ORDER BY i.invoice_id;

-- 3. Kiểm tra không có bản ghi mồ côi
SELECT COUNT(*) AS orphan_folio_items
FROM folio_item fi LEFT JOIN folio f ON f.folio_id = fi.folio_id
WHERE f.folio_id IS NULL;
```

### Kết quả đúng mong đợi sau Restore:
- Số dòng 9 bảng ở `hms_bench_restore` **trùng khớp 100%** với `hms_bench` (`folio_item = 120000`, `housekeeping_task = 30000`, `service_order_item = 25000`, `reservation = 12000`, `stay = 11040`).
- `gross = paid_total` trên cả 5 hóa đơn mẫu.
- `orphan_folio_items = 0`.
