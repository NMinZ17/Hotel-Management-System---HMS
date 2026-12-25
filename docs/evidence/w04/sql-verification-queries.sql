-- ============================================================================
-- SQL KIỂM CHỨNG TUẦN 4 (HMS-W4-THU / Issue #17)
-- Đối chiếu schema V001__init_hms_schema.sql, V002__hardening_constraints.sql
-- và week3_financial_checks.sql (Trang)
-- ============================================================================

-- 1) T06: Kiểm tra không có service_order_item nào ghi trùng folio_item_id
-- Kỳ vọng: 0 dòng
SELECT folio_item_id, COUNT(*) AS so_lan_tham_chieu
FROM service_order_item
WHERE folio_item_id IS NOT NULL
GROUP BY folio_item_id
HAVING COUNT(*) > 1;

-- 2) T06: Kiểm tra không có folio_item nào trùng (folio_id, source_key)
-- Kỳ vọng: 0 dòng
SELECT f.folio_id, fi.source_key, COUNT(*) AS so_dong
FROM folio_item fi
JOIN folio f ON f.folio_id = fi.folio_id
WHERE fi.source_key IS NOT NULL
GROUP BY f.folio_id, fi.source_key
HAVING COUNT(*) > 1;

-- 3) T08: Kiểm tra hóa đơn PAID không bị thu thừa hoặc thu thiếu (sai_lech = 0)
SELECT
    i.invoice_id,
    i.invoice_number,
    i.status,
    (i.subtotal - i.discount_total + i.tax_amount) AS gross_total,
    COALESCE(SUM(p.amount), 0) AS collected_total,
    (i.subtotal - i.discount_total + i.tax_amount) - COALESCE(SUM(p.amount), 0) AS sai_lech
FROM invoice i
LEFT JOIN payment p ON p.invoice_id = i.invoice_id
WHERE i.status IN ('ISSUED', 'PARTIAL', 'PAID')
GROUP BY i.invoice_id, i.invoice_number, i.status, i.subtotal, i.discount_total, i.tax_amount
ORDER BY i.invoice_id;

-- 4) T08-CC (Check-out đồng thời Hoàn thành dịch vụ):
-- Không có stay CHECKED_OUT nào mà folio còn mở hoặc còn service_order PENDING/IN_PROGRESS
-- Kỳ vọng: 0 dòng
SELECT s.stay_id, s.status AS stay_status, f.folio_id, f.status AS folio_status,
       so.service_order_id, so.status AS service_status
FROM stay s
JOIN folio f ON f.stay_id = s.stay_id
LEFT JOIN stay_room sr ON sr.stay_id = s.stay_id
LEFT JOIN service_order so ON so.stay_room_id = sr.stay_room_id
WHERE s.status = 'CHECKED_OUT'
  AND (f.status <> 'CLOSED' OR so.status IN ('PENDING', 'IN_PROGRESS'));

-- 5) Kiểm tra tách biệt trạng thái phòng sau check-out
-- (housekeeping_status = DIRTY nhưng maintenance_status độc lập, kèm task dọn phòng PENDING)
SELECT r.room_id, r.room_number, r.housekeeping_status, r.maintenance_status,
       ht.task_id, ht.status AS hk_task_status, ht.assigned_to
FROM room r
LEFT JOIN housekeeping_task ht ON ht.room_id = r.room_id
ORDER BY r.room_id, ht.task_id DESC;
