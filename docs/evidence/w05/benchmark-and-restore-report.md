# Báo cáo Benchmark Dữ liệu Lớn & Backup/Restore (Tuần 5 — HMS-W5-TRANG)

- **Người thực hiện:** Phan Thị Mai Trang (`maitrang1112`)
- **Issue:** `#19`
- **Script seed:** [`database/seeds/08_bench_w5_seed.sql`](../../../database/seeds/08_bench_w5_seed.sql) (`setseed = 0.42`)
- **Script benchmark:** [`database/benchmarks/w5_folio_item_benchmark.sql`](../../../database/benchmarks/w5_folio_item_benchmark.sql)
- **Hướng dẫn thao tác:** [`docs/deployment/backup-restore.md`](../../deployment/backup-restore.md)

---

## 1. Thông số môi trường đo thực tế

| Thông số | Giá trị thực tế |
|---|---|
| Phiên bản PostgreSQL | PostgreSQL `17.11` (chạy trên `localhost:5433`) |
| Công cụ Backup/Restore | `pg_dump` / `pg_restore` phiên bản `17.x` |
| Máy / VM chạy DB | Local Windows (`HMS Local PostgreSQL`) |
| Commit chạy đo | `db32c1b` (nhánh `trang/checkpoint_1`) |
| Ngày chạy | `19/12/2026` |

---

## 2. Số dòng và dung lượng thực tế (`hms_bench` / `hms_bench_restore`)

| Bảng | Số dòng mục tiêu | Số dòng thực tế | Dung lượng (`pg_total_relation_size`) |
|---|---:|---:|---:|
| `room` | 60 | `60` | *(Chưa chụp phần Bước 0)* |
| `reservation` | 12.000 | `12000` | *(Chưa chụp)* |
| `stay` | 11.040 | `11040` | *(Chưa chụp)* |
| `folio` | 11.040 | `11040` | *(Chưa chụp)* |
| `folio_item` | 120.000 | `120000` | *(Chưa chụp)* |
| `service_order_item` | 25.000 | `25000` | *(Chưa chụp)* |
| `housekeeping_task` | 30.000 | `30000` | *(Chưa chụp)* |
| `invoice` | 10.980 | `10980` | *(Chưa chụp)* |
| `payment` | 10.980 | `10980` | *(Chưa chụp)* |

---

## 3. Số đo `EXPLAIN (ANALYZE, BUFFERS)` trước và sau Index

**Truy vấn đo:**
```sql
SELECT folio_item_id, folio_id, entry_type, description, quantity, unit_price, occurred_at
FROM folio_item
WHERE folio_id = 100
  AND occurred_at >= '2023-01-01'::timestamptz
  AND occurred_at <  '2027-01-01'::timestamptz
ORDER BY occurred_at DESC, folio_item_id DESC
LIMIT 50;
```

**Index ứng viên:** `idx_folio_item_folio_occurred_desc ON folio_item (folio_id, occurred_at DESC, folio_item_id DESC)` — dung lượng index: *(Chưa chụp)*.

| Phương án | Lần chạy | Node chính trong Plan | Planning Time (ms) | Execution Time (ms) | Shared Buffers |
|---|---|---|---:|---:|---|
| **Trước index** | Lần 1 | `Limit` → `Sort (quicksort 26kB)` → `Bitmap Heap Scan` → `Bitmap Index Scan on idx_folio_item_folio_id` (`rows=13`) | `5.444` | `0.472` | `shared hit=18` (`index hit=5`; planning `hit=48 dirtied=1`) |
| **Trước index** | Lần 2 | `Limit` → `Sort (quicksort 26kB)` → `Bitmap Heap Scan` → `Bitmap Index Scan on idx_folio_item_folio_id` (`rows=13`) | `0.294` | `0.196` | `shared hit=15` (`index hit=2`) |
| **Trước index** | Lần 3 | `Limit` → `Sort (quicksort 26kB)` → `Bitmap Heap Scan` → `Bitmap Index Scan on idx_folio_item_folio_id` (`rows=13`) | `0.430` | `0.437` | `shared hit=15` (`index hit=2`) |
| **Sau index** | Lần 1 | `Limit` → `Sort (quicksort 26kB)` → `Bitmap Heap Scan` → `Bitmap Index Scan on idx_folio_item_folio_id` (`rows=13`) | `3.006` | `0.112` | `shared hit=15` (`index hit=2`; planning `hit=43 read=1`) |
| **Sau index** | Lần 2 | `Limit` → `Sort (quicksort 26kB)` → `Bitmap Heap Scan` → `Bitmap Index Scan on idx_folio_item_folio_id` (`rows=13`) | `0.383` | `0.268` | `shared hit=15` (`index hit=2`) |
| **Sau index** | Lần 3 | `Limit` → `Sort (quicksort 26kB)` → `Bitmap Heap Scan` → `Bitmap Index Scan on idx_folio_item_folio_id` (`rows=13`) | `0.268` | `0.223` | `shared hit=15` (`index hit=2`) |

**Tổng hợp trung vị (Median) & Phân tích nguyên nhân thực tế:**
- **Execution Time trung vị:** Trước index = `0.437 ms` (tập `{0.196, 0.437, 0.472}`); Sau index = `0.223 ms` (tập `{0.112, 0.223, 0.268}`).
- **Quan sát Query Plan:** Ở cả 3 lần trước index lẫn 3 lần sau khi tạo `idx_folio_item_folio_occurred_desc`, PostgreSQL đều giữ nguyên kế hoạch `Bitmap Index Scan on idx_folio_item_folio_id` + `Sort (quicksort 26kB)`.
- **Nguyên nhân:**
  1. Lược đồ `V001` đã có sẵn `idx_folio_item_folio_id` trên cột `folio_id`, nên tập dữ liệu của `folio_id = 100` chỉ có `13` dòng (`rows=11` ước lượng) được khoanh vùng rất nhanh với `shared hit=2`.
  2. Vì chỉ có `13` dòng thỏa điều kiện (nhỏ hơn `LIMIT 50`), phép sắp xếp `quicksort` trong RAM chỉ tốn `26kB`, nên Query Planner đánh giá việc giữ nguyên index 1 cột `idx_folio_item_folio_id` + `Sort` rẻ hơn hoặc tương đương việc đọc composite index 3 cột `(folio_id, occurred_at DESC, folio_item_id DESC)` có kích thước khóa lớn hơn.
  3. Thời gian thực thi đều dưới `0.5 ms` và toàn bộ trang dữ liệu đã nằm trong `shared buffers` (`read=0` ở bước execution). Index ghép `(folio_id, occurred_at DESC, folio_item_id DESC)` sẽ chỉ phát huy rõ lợi thế loại bỏ `Sort` khi một `folio_id` có hàng nghìn bút toán trở lên (`>> LIMIT 50`).

---

## 4. Log Backup & Restore (`hms_bench` → `hms_bench_restore`)

- **Lệnh backup:** `pg_dump` bản 17 (`-Fc -v`) trên `hms_bench` (`localhost:5433`) → `C:\temp\hms_backup\hms_bench_w5.dump`
- **Lệnh restore:** `pg_restore` bản 17 (`-v`) vào DB trống `hms_bench_restore` (`localhost:5433`)
- **Đối chiếu sau restore (`hms_bench_restore`):**
  - **Số dòng 9 bảng:** Khớp 100% mục tiêu (`room = 60`, `folio = 11040`, `reservation = 12000`, `payment = 10980`, `stay = 11040`, `invoice = 10980`, `service_order_item = 25000`, `housekeeping_task = 30000`, `folio_item = 120000`) — **Đạt**.
  - **5 hóa đơn mẫu khớp `gross = paid_total`:**
    - `invoice_id = 1` (`INV-W5-0000001`): `6006960.00 = 6006960.00`
    - `invoice_id = 100` (`INV-W5-0000100`): `6006960.00 = 6006960.00`
    - `invoice_id = 1000` (`INV-W5-0001000`): `6006960.00 = 6006960.00`
    - `invoice_id = 5000` (`INV-W5-0005000`): `8446680.00 = 8446680.00`
    - `invoice_id = 10980` (`INV-W5-0010980`): `19213200.00 = 19213200.00`
    - Kết luận: **Đạt**.
  - **Kiểm tra bản ghi mồ côi:** `orphan_folio_items = 0` — **Đạt**.
