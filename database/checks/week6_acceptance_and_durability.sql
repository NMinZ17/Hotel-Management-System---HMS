-- ============================================================================
-- NGHIỆM THU DB & DURABILITY TUẦN 6: database/checks/week6_acceptance_and_durability.sql
-- Tác giả: Phan Thị Mai Trang – HMS-W6-TRANG (Issue #23)
--
-- Mục đích:
--   Chạy trên DB dựng mới từ migration + seed bàn giao (hms_dev / hms_test)
--   và chạy lại SAU KHI restart dịch vụ PostgreSQL / sau khi pg_restore.
--
-- Cấu trúc:
--   P1 – Kiểm tra đủ 28 bảng, extension btree_gist, EXCLUDE, index và trigger V002
--   P2 – Kiểm tra toàn vẹn dữ liệu & không bản ghi mồ côi
--   P3 – Kiểm tra Durability (trước và sau khi restart dịch vụ PostgreSQL)
--   P4 – Đối chiếu nhanh số tiền invoice vs payment
-- ============================================================================


-- ============================================================================
-- PHẦN 1: KIỂM TRA GÓI DB 28 BẢNG, RÀNG BUỘC VÀ TRIGGER
-- ============================================================================

-- P1-A: Đếm số bảng trong schema public (KỲ VỌNG: 28)
SELECT COUNT(*) AS so_bang
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_type   = 'BASE TABLE';

-- P1-B: Kiểm tra extension btree_gist đã được cài đặt (KỲ VỌNG: 1 dòng)
SELECT extname, extversion
FROM pg_extension
WHERE extname = 'btree_gist';

-- P1-C: Kiểm tra 2 ràng buộc EXCLUDE USING gist chống chồng lịch (KỲ VỌNG: 2 dòng)
SELECT conname, conrelid::regclass AS table_name
FROM pg_constraint
WHERE contype = 'x'
ORDER BY conname;

-- P1-D: Kiểm tra trigger giải phóng phòng khi hủy đơn (V002) (KỲ VỌNG: 1 dòng)
SELECT tgname, tgrelid::regclass AS table_name, tgenabled
FROM pg_trigger
WHERE tgname = 'trg_sync_reservation_room_cancel'
  AND NOT tgisinternal;

-- P1-E: Kiểm tra các partial unique index bảo vệ idempotency (KỲ VỌNG: >= 4 dòng)
SELECT indexname, tablename
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
      'uq_folio_item_folio_source_key',
      'uq_payment_transaction_ref',
      'uq_service_order_item_folio_item',
      'uq_reservation_guest_one_primary'
  )
ORDER BY indexname;


-- ============================================================================
-- PHẦN 2: KIỂM TRA TOÀN VẸN DỮ LIỆU & KHÔNG MỒ CÔI
-- ============================================================================

-- P2-A: Không có reservation_room mồ côi (KỲ VỌNG: 0 dòng)
SELECT rr.reservation_room_id
FROM reservation_room rr
LEFT JOIN reservation r ON r.reservation_id = rr.reservation_id
WHERE r.reservation_id IS NULL;

-- P2-B: Không có folio_item mồ côi (KỲ VỌNG: 0 dòng)
SELECT fi.folio_item_id
FROM folio_item fi
LEFT JOIN folio f ON f.folio_id = fi.folio_id
WHERE f.folio_id IS NULL;

-- P2-C: Không có folio OPEN trên stay đã CHECKED_OUT (KỲ VỌNG: 0 dòng)
SELECT f.folio_id, f.status AS folio_status, s.status AS stay_status
FROM folio f
JOIN stay s ON s.stay_id = f.stay_id
WHERE s.status = 'CHECKED_OUT'
  AND f.status = 'OPEN';

-- P2-D: Không có service_order_item trỏ trùng folio_item_id (KỲ VỌNG: 0 dòng)
SELECT folio_item_id, COUNT(*) AS so_lan
FROM service_order_item
WHERE folio_item_id IS NOT NULL
GROUP BY folio_item_id
HAVING COUNT(*) > 1;


-- ============================================================================
-- PHẦN 3: KIỂM TRA DURABILITY (CHẠY TRƯỚC VÀ SAU RESTART POSTGRESQL)
--
-- Cách dùng cho bài test B04:
--   1. Chạy khối [TRƯỚC RESTART] để ghi nhận số dòng hiện tại (và/hoặc tạo 1
--      bản ghi audit_event đánh dấu đã COMMIT).
--   2. Khởi động lại dịch vụ PostgreSQL (Services.msc hoặc Restart-Service).
--   3. Chạy lại khối [SAU RESTART] và đối chiếu 100% khớp trước restart.
-- ============================================================================

-- [TRƯỚC RESTART] Tạo 1 sự kiện kiểm toán đã COMMIT để kiểm chứng durability
-- (Nếu chạy lại nhiều lần, có thể bỏ qua bước INSERT này hoặc giữ để ghi nhận từng lần restart)
INSERT INTO audit_event (actor_user_id, reservation_id, service_order_id, action, details)
VALUES (
    NULL,
    NULL,
    NULL,
    'W6_DURABILITY_PROBE',
    jsonb_build_object('note', 'Committed before PostgreSQL service restart', 'checked_at', CURRENT_TIMESTAMP)
);

-- [TRƯỚC & SAU RESTART] Truy vấn đối chứng số lượng bản ghi & tổng tiền đã commit
SELECT
    (SELECT COUNT(*) FROM reservation)                                    AS cnt_reservation,
    (SELECT COUNT(*) FROM stay)                                           AS cnt_stay,
    (SELECT COUNT(*) FROM folio)                                          AS cnt_folio,
    (SELECT COUNT(*) FROM folio_item)                                     AS cnt_folio_item,
    (SELECT COUNT(*) FROM invoice)                                        AS cnt_invoice,
    (SELECT COUNT(*) FROM payment)                                        AS cnt_payment,
    (SELECT COALESCE(SUM(amount), 0.00) FROM payment)                     AS sum_payment_amount,
    (SELECT COUNT(*) FROM audit_event WHERE action = 'W6_DURABILITY_PROBE') AS cnt_durability_probes;


-- ============================================================================
-- PHẦN 4: ĐỐI CHIẾU TỔNG TIỀN INVOICE VS PAYMENT
-- (KỲ VỌNG: 0 dòng sai lệch đối với các invoice đã PAID)
-- ============================================================================
WITH paid_sum AS (
    SELECT invoice_id, SUM(amount) AS total_paid
    FROM payment
    GROUP BY invoice_id
)
SELECT
    i.invoice_id,
    i.invoice_number,
    (i.subtotal - i.discount_total + i.tax_amount) AS gross,
    COALESCE(ps.total_paid, 0.00)                  AS total_paid,
    (i.subtotal - i.discount_total + i.tax_amount)
      - COALESCE(ps.total_paid, 0.00)              AS diff
FROM invoice i
LEFT JOIN paid_sum ps ON ps.invoice_id = i.invoice_id
WHERE i.status = 'PAID'
  AND (i.subtotal - i.discount_total + i.tax_amount) <> COALESCE(ps.total_paid, 0.00);
