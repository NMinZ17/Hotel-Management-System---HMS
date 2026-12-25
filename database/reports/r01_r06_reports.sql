-- ============================================================================
-- BÁO CÁO CHUẨN HMS (R01 – R06): database/reports/r01_r06_reports.sql
-- Tác giả: Phan Thị Mai Trang – HMS-W4-TRANG (Issue #15)
-- Tham chiếu đặc tả: docs/REPORT_FORMULAS_R01_R06.md
--
-- Nguyên tắc chống nhân bản tổng tiền:
--   1. Luôn aggregate bảng con (folio_item, payment) ở CTE riêng theo folio_id / invoice_id
--      TRƯỚC KHI JOIN với invoice hoặc reservation.
--   2. Khoảng thời gian luôn dùng nửa mở [from_date, to_date).
--   3. Bảo vệ chia cho 0 bằng NULLIF(..., 0).
-- ============================================================================


-- ============================================================================
-- R01: BÁO CÁO CÔNG SUẤT PHÒNG (Occupancy Report)
-- Kỳ mặc định: ['2026-12-05', '2026-12-09')
-- ============================================================================
WITH params AS (
    SELECT '2026-12-05'::date AS from_date,
           '2026-12-09'::date AS to_date,
           NULL::bigint       AS filter_room_type_id
),
active_rooms AS (
    SELECT r.room_id, r.room_type_id, rt.name AS room_type_name
    FROM room r
    JOIN room_type rt ON rt.room_type_id = r.room_type_id
    CROSS JOIN params p
    WHERE r.is_active = TRUE
      AND r.maintenance_status <> 'OUT_OF_ORDER'
      AND (p.filter_room_type_id IS NULL OR r.room_type_id = p.filter_room_type_id)
),
valid_bookings AS (
    SELECT
        rr.room_id,
        rr.check_in_date,
        rr.check_out_date
    FROM reservation_room rr
    JOIN reservation res
      ON res.reservation_id = rr.reservation_id
    CROSS JOIN params p
    WHERE rr.is_cancelled = FALSE
      AND res.status IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT')
      AND rr.check_in_date  < p.to_date
      AND rr.check_out_date > p.from_date
),
occupied AS (
    SELECT
        ar.room_type_id,
        COALESCE(SUM(
            GREATEST(0, LEAST(vb.check_out_date, p.to_date) - GREATEST(vb.check_in_date, p.from_date))
        ), 0) AS occupied_nights
    FROM active_rooms ar
    CROSS JOIN params p
    LEFT JOIN valid_bookings vb
        ON vb.room_id = ar.room_id
    GROUP BY ar.room_type_id
)
SELECT
    rt.room_type_id,
    rt.name AS room_type_name,
    COUNT(ar.room_id) * (p.to_date - p.from_date) AS total_room_nights,
    COALESCE(o.occupied_nights, 0) AS occupied_room_nights,
    GREATEST(0, COUNT(ar.room_id) * (p.to_date - p.from_date) - COALESCE(o.occupied_nights, 0)) AS available_room_nights,
    COALESCE(ROUND(
        COALESCE(o.occupied_nights, 0)::numeric * 100
        / NULLIF(COUNT(ar.room_id) * (p.to_date - p.from_date), 0),
        2
    ), 0.00) AS occupancy_rate_pct
FROM active_rooms ar
CROSS JOIN params p
JOIN room_type rt ON rt.room_type_id = ar.room_type_id
LEFT JOIN occupied o ON o.room_type_id = rt.room_type_id
GROUP BY rt.room_type_id, rt.name, o.occupied_nights, p.to_date, p.from_date
ORDER BY rt.room_type_id;


-- ============================================================================
-- R02: BÁO CÁO DOANH THU, ADR & REVPAR (Revenue & Yield Report)
-- Aggregate folio_item theo folio_id trước khi JOIN invoice để tránh nhân bản
-- ============================================================================
WITH params AS (
    SELECT '2026-12-05'::date AS from_date,
           '2026-12-09'::date AS to_date
),
valid_invoices AS (
    SELECT i.invoice_id, i.folio_id, i.subtotal, i.discount_total, i.tax_amount
    FROM invoice i
    CROSS JOIN params p
    WHERE i.status IN ('ISSUED', 'PARTIAL', 'PAID')
      AND i.issued_at >= p.from_date::timestamptz
      AND i.issued_at <  p.to_date::timestamptz
),
folio_revenue AS (
    SELECT
        fi.folio_id,
        SUM(CASE WHEN fi.source_key LIKE 'ROOM:%' THEN fi.quantity * fi.unit_price ELSE 0 END) AS room_revenue,
        SUM(CASE WHEN fi.source_key LIKE 'SO%'    THEN fi.quantity * fi.unit_price ELSE 0 END) AS service_revenue,
        SUM(CASE WHEN COALESCE(fi.source_key, '') NOT LIKE 'ROOM:%'
                  AND COALESCE(fi.source_key, '') NOT LIKE 'SO%'
                 THEN fi.quantity * fi.unit_price ELSE 0 END) AS other_charge_revenue
    FROM folio_item fi
    WHERE fi.entry_type = 'CHARGE'
    GROUP BY fi.folio_id
),
occupied_nights_total AS (
    SELECT COALESCE(SUM(
        GREATEST(0, LEAST(rr.check_out_date, p.to_date) - GREATEST(rr.check_in_date, p.from_date))
    ), 0) AS total_occ
    FROM reservation_room rr
    JOIN reservation res ON res.reservation_id = rr.reservation_id
    CROSS JOIN params p
    WHERE rr.is_cancelled = FALSE
      AND res.status IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT')
      AND rr.check_in_date  < p.to_date
      AND rr.check_out_date > p.from_date
),
total_room_nights AS (
    SELECT COUNT(r.room_id) * (MAX(p.to_date) - MAX(p.from_date)) AS trn
    FROM room r
    CROSS JOIN params p
    WHERE r.is_active = TRUE
      AND r.maintenance_status <> 'OUT_OF_ORDER'
)
SELECT
    COUNT(vi.invoice_id)                                                  AS invoice_count,
    COALESCE(ROUND(SUM(fr.room_revenue), 2), 0.00)                        AS room_revenue,
    COALESCE(ROUND(SUM(fr.service_revenue), 2), 0.00)                     AS service_revenue,
    COALESCE(ROUND(SUM(fr.other_charge_revenue), 2), 0.00)                AS other_charge_revenue,
    COALESCE(ROUND(SUM(vi.subtotal), 2), 0.00)                            AS subtotal,
    COALESCE(ROUND(SUM(vi.discount_total), 2), 0.00)                      AS discount_total,
    COALESCE(ROUND(SUM(vi.subtotal - vi.discount_total), 2), 0.00)        AS net_revenue,
    COALESCE(ROUND(SUM(vi.tax_amount), 2), 0.00)                          AS tax_amount,
    COALESCE(ROUND(SUM(vi.subtotal - vi.discount_total + vi.tax_amount), 2), 0.00) AS gross_revenue,
    COALESCE(ROUND(SUM(fr.room_revenue) / NULLIF(MAX(ont.total_occ), 0), 2), 0.00) AS adr,
    COALESCE(ROUND(SUM(fr.room_revenue) / NULLIF(MAX(trn.trn), 0), 2), 0.00)       AS revpar
FROM valid_invoices vi
LEFT JOIN folio_revenue fr ON fr.folio_id = vi.folio_id
CROSS JOIN occupied_nights_total ont
CROSS JOIN total_room_nights trn;


-- ============================================================================
-- R03: BÁO CÁO CÔNG NỢ & DÒNG TIỀN THỰC THU (Billing & Cashflow Report)
-- Aggregate payment theo invoice_id trước khi tính A/R để tránh nhân bản
-- ============================================================================
WITH params AS (
    SELECT '2026-12-05'::date AS from_date,
           '2026-12-09'::date AS to_date
),
paid_per_invoice AS (
    SELECT invoice_id, SUM(amount) AS paid_sum
    FROM payment
    GROUP BY invoice_id
)
SELECT
    (SELECT COALESCE(SUM(i.subtotal - i.discount_total + i.tax_amount), 0.00)
     FROM invoice i CROSS JOIN params p
     WHERE i.status IN ('ISSUED', 'PARTIAL', 'PAID')
       AND i.issued_at >= p.from_date::timestamptz
       AND i.issued_at <  p.to_date::timestamptz) AS billed_gross_total,

    (SELECT COALESCE(SUM(pm.amount), 0.00)
     FROM payment pm CROSS JOIN params p
     WHERE pm.paid_at >= p.from_date::timestamptz
       AND pm.paid_at <  p.to_date::timestamptz) AS collected_total,

    (SELECT COALESCE(SUM(GREATEST(0, (i.subtotal - i.discount_total + i.tax_amount) - COALESCE(ppi.paid_sum, 0))), 0.00)
     FROM invoice i
     LEFT JOIN paid_per_invoice ppi ON ppi.invoice_id = i.invoice_id
     WHERE i.status IN ('ISSUED', 'PARTIAL')) AS outstanding_ar_balance,

    (SELECT COALESCE(SUM(fi.quantity * fi.unit_price), 0.00)
     FROM folio f
     JOIN folio_item fi ON fi.folio_id = f.folio_id
     WHERE f.status = 'OPEN') AS unbilled_open_folio_total;

-- R03b: Chi tiết dòng tiền thực thu theo phương thức thanh toán
SELECT
    pm.method,
    COUNT(*)        AS tx_count,
    SUM(pm.amount)  AS amount
FROM payment pm
WHERE pm.paid_at >= '2026-12-05'::date::timestamptz
  AND pm.paid_at <  '2026-12-09'::date::timestamptz
GROUP BY pm.method
ORDER BY pm.method;


-- ============================================================================
-- R04: BÁO CÁO ĐẶT PHÒNG, HỦY PHÒNG & HIỆU QUẢ KHUYẾN MÃI
-- Kỳ mặc định: ['2026-11-01', '2026-12-09') theo reservation.created_at
-- ============================================================================
WITH params AS (
    SELECT '2026-11-01'::date AS from_date,
           '2026-12-09'::date AS to_date
),
res_in_period AS (
    SELECT r.*
    FROM reservation r
    CROSS JOIN params p
    WHERE r.created_at >= p.from_date::timestamptz
      AND r.created_at <  p.to_date::timestamptz
),
booking_stats AS (
    SELECT
        COUNT(*) AS total_reservations,
        COUNT(*) FILTER (WHERE status = 'PENDING')     AS pending_count,
        COUNT(*) FILTER (WHERE status = 'CONFIRMED')   AS confirmed_count,
        COUNT(*) FILTER (WHERE status = 'CHECKED_IN')  AS checked_in_count,
        COUNT(*) FILTER (WHERE status = 'CHECKED_OUT') AS checked_out_count,
        COUNT(*) FILTER (WHERE status = 'CANCELLED')   AS cancelled_count,
        COUNT(*) FILTER (WHERE status = 'NO_SHOW')     AS no_show_count,
        COALESCE(ROUND(COUNT(*) FILTER (WHERE status = 'CANCELLED')::numeric * 100 / NULLIF(COUNT(*), 0), 2), 0.00) AS cancellation_rate_pct,
        COALESCE(ROUND(COUNT(*) FILTER (WHERE status = 'NO_SHOW')::numeric * 100   / NULLIF(COUNT(*), 0), 2), 0.00) AS no_show_rate_pct
    FROM res_in_period
),
lead_alos AS (
    SELECT
        COALESCE(ROUND(AVG(rr.check_in_date - r.created_at::date), 2), 0.00)  AS avg_lead_time_days,
        COALESCE(ROUND(AVG(rr.check_out_date - rr.check_in_date), 2), 0.00)   AS avg_length_of_stay_nights
    FROM res_in_period r
    JOIN reservation_room rr ON rr.reservation_id = r.reservation_id
    WHERE rr.is_cancelled = FALSE
)
SELECT bs.*, la.avg_lead_time_days, la.avg_length_of_stay_nights
FROM booking_stats bs
CROSS JOIN lead_alos la;


-- ============================================================================
-- R05: BÁO CÁO DOANH THU & SLA DỊCH VỤ BỔ SUNG
-- ============================================================================
WITH params AS (
    SELECT '2026-12-05'::date AS from_date,
           '2026-12-09'::date AS to_date
),
orders_in_period AS (
    SELECT so.*
    FROM service_order so
    CROSS JOIN params p
    WHERE so.ordered_at >= p.from_date::timestamptz
      AND so.ordered_at <  p.to_date::timestamptz
),
sales AS (
    SELECT COALESCE(SUM(soi.quantity * soi.unit_price), 0.00) AS total_service_sales
    FROM orders_in_period op
    JOIN service_order_item soi ON soi.service_order_id = op.service_order_id
    WHERE op.status = 'COMPLETED'
),
sla AS (
    SELECT COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (op.completed_at - op.ordered_at)) / 60), 2), 0.00) AS avg_fulfillment_minutes
    FROM orders_in_period op
    WHERE op.status = 'COMPLETED'
),
attach AS (
    SELECT COALESCE(ROUND(
        COUNT(DISTINCT sr.stay_id) FILTER (WHERE op_c.service_order_id IS NOT NULL)::numeric * 100
        / NULLIF(COUNT(DISTINCT sr.stay_id), 0),
        2
    ), 0.00) AS service_attach_rate_pct
    FROM stay_room sr
    JOIN stay st ON st.stay_id = sr.stay_id
    CROSS JOIN params p
    LEFT JOIN orders_in_period op_c
        ON op_c.stay_room_id = sr.stay_room_id
       AND op_c.status = 'COMPLETED'
    WHERE st.actual_check_in >= p.from_date::timestamptz
      AND st.actual_check_in <  p.to_date::timestamptz
)
SELECT
    (SELECT COUNT(*) FROM orders_in_period)                                       AS total_orders,
    (SELECT COUNT(*) FROM orders_in_period WHERE status = 'COMPLETED')            AS completed_orders,
    (SELECT COUNT(*) FROM orders_in_period WHERE status = 'IN_PROGRESS')          AS in_progress_orders,
    (SELECT COUNT(*) FROM orders_in_period WHERE status = 'CANCELLED')            AS cancelled_orders,
    (SELECT total_service_sales FROM sales)                                       AS total_service_sales,
    (SELECT avg_fulfillment_minutes FROM sla)                                     AS avg_fulfillment_minutes,
    (SELECT service_attach_rate_pct FROM attach)                                  AS service_attach_rate_pct;


-- ============================================================================
-- R06: BÁO CÁO BUỒNG PHÒNG, BẢO TRÌ & CHẤT LƯỢNG ĐÁNH GIÁ (Operations & CSAT)
-- ============================================================================
WITH params AS (
    SELECT '2026-12-05'::date AS from_date,
           '2026-12-09'::date AS to_date
),
hk AS (
    SELECT
        COUNT(*) FILTER (WHERE status <> 'CANCELLED')                AS total_active_tasks,
        COUNT(*) FILTER (WHERE status = 'COMPLETED')                 AS completed_tasks,
        COUNT(*) FILTER (WHERE status IN ('PENDING', 'IN_PROGRESS')) AS pending_or_in_progress,
        COALESCE(ROUND(
            COUNT(*) FILTER (WHERE status = 'COMPLETED')::numeric * 100
            / NULLIF(COUNT(*) FILTER (WHERE status <> 'CANCELLED'), 0),
            2
        ), 0.00) AS completion_rate_pct,
        COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - scheduled_at)) / 60)
            FILTER (WHERE status = 'COMPLETED'), 2), 0.00) AS avg_turnaround_minutes
    FROM housekeeping_task ht
    CROSS JOIN params p
    WHERE ht.scheduled_at >= p.from_date::timestamptz
      AND ht.scheduled_at <  p.to_date::timestamptz
),
maint AS (
    SELECT
        COUNT(*) AS total_tickets,
        COUNT(*) FILTER (WHERE status IN ('OPEN', 'IN_PROGRESS')) AS open_or_in_progress,
        COUNT(*) FILTER (WHERE status IN ('RESOLVED', 'CLOSED'))  AS resolved_or_closed,
        COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (closed_at - reported_at)) / 3600)
            FILTER (WHERE closed_at IS NOT NULL), 2), 0.00) AS mttr_hours,
        (SELECT COUNT(*) FROM room WHERE maintenance_status = 'OUT_OF_ORDER') AS out_of_order_rooms_now
    FROM maintenance_ticket mt
    CROSS JOIN params p
    WHERE mt.reported_at >= p.from_date::timestamptz
      AND mt.reported_at <  p.to_date::timestamptz
),
csat AS (
    SELECT
        COUNT(*) AS review_count,
        COALESCE(ROUND(AVG(rating), 2), 0.00) AS avg_rating,
        COALESCE(ROUND(COUNT(*) FILTER (WHERE rating = 5)::numeric * 100 / NULLIF(COUNT(*), 0), 2), 0.00) AS five_star_share_pct
    FROM guest_review gr
    CROSS JOIN params p
    WHERE gr.created_at >= p.from_date::timestamptz
      AND gr.created_at <  p.to_date::timestamptz
)
SELECT
    hk.total_active_tasks, hk.completed_tasks, hk.pending_or_in_progress,
    hk.completion_rate_pct, hk.avg_turnaround_minutes,
    maint.total_tickets, maint.open_or_in_progress, maint.resolved_or_closed,
    maint.mttr_hours, maint.out_of_order_rooms_now,
    csat.review_count, csat.avg_rating, csat.five_star_share_pct
FROM hk CROSS JOIN maint CROSS JOIN csat;
