-- ============================================================================
-- BENCHMARK TUẦN 5: database/benchmarks/w5_folio_item_benchmark.sql
-- Tác giả: Phan Thị Mai Trang – HMS-W5-TRANG (Issue #19)
--
-- Quy tắc nghiệm thu Tuần 5:
--   1. Chạy ANALYZE trước phép đo.
--   2. Đo cùng dữ liệu và cùng truy vấn lọc folio_id / thời gian,
--      ORDER BY occurred_at DESC, folio_item_id DESC LIMIT 50.
--   3. CHỈ tạo index ứng viên SAU KHI đã lưu đủ 3 kết quả chạy trước index.
--   4. Mỗi phương án chạy ít nhất 3 lần bằng EXPLAIN (ANALYZE, BUFFERS).
-- ============================================================================


-- ============================================================================
-- BƯỚC 0: KIỂM TRA SỐ DÒNG THỰC TẾ, DUNG LƯỢNG & CẬP NHẬT THỐNG KÊ
-- ============================================================================
ANALYZE folio_item;

SELECT 'reservation'        AS bang, COUNT(*) AS so_dong, pg_size_pretty(pg_total_relation_size('reservation'))        AS dung_luong FROM reservation
UNION ALL SELECT 'stay',               COUNT(*), pg_size_pretty(pg_total_relation_size('stay'))               FROM stay
UNION ALL SELECT 'folio',              COUNT(*), pg_size_pretty(pg_total_relation_size('folio'))              FROM folio
UNION ALL SELECT 'folio_item',         COUNT(*), pg_size_pretty(pg_total_relation_size('folio_item'))         FROM folio_item
UNION ALL SELECT 'service_order_item', COUNT(*), pg_size_pretty(pg_total_relation_size('service_order_item')) FROM service_order_item
UNION ALL SELECT 'housekeeping_task',  COUNT(*), pg_size_pretty(pg_total_relation_size('housekeeping_task'))  FROM housekeeping_task
UNION ALL SELECT 'invoice',            COUNT(*), pg_size_pretty(pg_total_relation_size('invoice'))            FROM invoice
UNION ALL SELECT 'payment',            COUNT(*), pg_size_pretty(pg_total_relation_size('payment'))            FROM payment;

-- Kiểm tra các index hiện có trên folio_item trước khi đo
SELECT indexname, indexdef
FROM pg_indexes
WHERE tablename = 'folio_item'
ORDER BY indexname;


-- ============================================================================
-- BƯỚC 1: ĐO TRƯỚC INDEX (CHẠY 3 LẦN LIÊN TIẾP, LƯU KẾT QUẢ VÀO BÁO CÁO)
-- Lưu ý: Đảm bảo chưa có idx_folio_item_folio_occurred_desc khi chạy Bước 1.
-- ============================================================================

-- Lần 1 (Trước index)
EXPLAIN (ANALYZE, BUFFERS)
SELECT folio_item_id, folio_id, entry_type, description, quantity, unit_price, occurred_at
FROM folio_item
WHERE folio_id = 100
  AND occurred_at >= '2023-01-01'::timestamptz
  AND occurred_at <  '2027-01-01'::timestamptz
ORDER BY occurred_at DESC, folio_item_id DESC
LIMIT 50;

-- Lần 2 (Trước index)
EXPLAIN (ANALYZE, BUFFERS)
SELECT folio_item_id, folio_id, entry_type, description, quantity, unit_price, occurred_at
FROM folio_item
WHERE folio_id = 100
  AND occurred_at >= '2023-01-01'::timestamptz
  AND occurred_at <  '2027-01-01'::timestamptz
ORDER BY occurred_at DESC, folio_item_id DESC
LIMIT 50;

-- Lần 3 (Trước index)
EXPLAIN (ANALYZE, BUFFERS)
SELECT folio_item_id, folio_id, entry_type, description, quantity, unit_price, occurred_at
FROM folio_item
WHERE folio_id = 100
  AND occurred_at >= '2023-01-01'::timestamptz
  AND occurred_at <  '2027-01-01'::timestamptz
ORDER BY occurred_at DESC, folio_item_id DESC
LIMIT 50;


-- ============================================================================
-- BƯỚC 2: TẠO INDEX ỨNG VIÊN (CHỈ CHẠY SAU KHI ĐÃ LƯU KẾT QUẢ BƯỚC 1)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_folio_item_folio_occurred_desc
    ON folio_item (folio_id, occurred_at DESC, folio_item_id DESC);

ANALYZE folio_item;

SELECT pg_size_pretty(pg_relation_size('idx_folio_item_folio_occurred_desc')) AS index_size;


-- ============================================================================
-- BƯỚC 3: ĐO SAU INDEX (CHẠY ĐÚNG CÙNG TRUY VẤN 3 LẦN LIÊN TIẾP)
-- ============================================================================

-- Lần 1 (Sau index)
EXPLAIN (ANALYZE, BUFFERS)
SELECT folio_item_id, folio_id, entry_type, description, quantity, unit_price, occurred_at
FROM folio_item
WHERE folio_id = 100
  AND occurred_at >= '2023-01-01'::timestamptz
  AND occurred_at <  '2027-01-01'::timestamptz
ORDER BY occurred_at DESC, folio_item_id DESC
LIMIT 50;

-- Lần 2 (Sau index)
EXPLAIN (ANALYZE, BUFFERS)
SELECT folio_item_id, folio_id, entry_type, description, quantity, unit_price, occurred_at
FROM folio_item
WHERE folio_id = 100
  AND occurred_at >= '2023-01-01'::timestamptz
  AND occurred_at <  '2027-01-01'::timestamptz
ORDER BY occurred_at DESC, folio_item_id DESC
LIMIT 50;

-- Lần 3 (Sau index)
EXPLAIN (ANALYZE, BUFFERS)
SELECT folio_item_id, folio_id, entry_type, description, quantity, unit_price, occurred_at
FROM folio_item
WHERE folio_id = 100
  AND occurred_at >= '2023-01-01'::timestamptz
  AND occurred_at <  '2027-01-01'::timestamptz
ORDER BY occurred_at DESC, folio_item_id DESC
LIMIT 50;
