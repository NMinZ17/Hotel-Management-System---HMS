-- HMS business SQL: eight queries used by API, screens, and reports.
-- PostgreSQL 14+. $1..$n are bound parameters; never concatenate user input into SQL.
-- Results depend on the selected dataset: hms_dev (demo) or hms_bench (large).

-- Q01 | Search room types with available rooms in [check-in, check-out).
-- API GET /api/availability. $1 check_in DATE, $2 check_out DATE, $3 guest count SMALLINT.
SELECT rt.room_type_id, rt.name, rt.base_price, COUNT(r.room_id) AS available_rooms
FROM room_type AS rt
JOIN room AS r ON r.room_type_id = rt.room_type_id AND r.is_active
WHERE rt.is_active AND rt.max_guests >= $3
  AND r.maintenance_status <> 'OUT_OF_ORDER'
  AND NOT EXISTS (
      SELECT 1
      FROM reservation_room AS rr
      JOIN reservation AS res ON res.reservation_id = rr.reservation_id
      WHERE rr.room_id = r.room_id
        AND rr.is_cancelled IS NOT TRUE
        AND res.status NOT IN ('CANCELLED', 'NO_SHOW')
        AND rr.check_in_date < $2::date
        AND rr.check_out_date > $1::date
  )
GROUP BY rt.room_type_id, rt.name, rt.base_price
ORDER BY rt.room_type_id;

-- Q02 | Monthly invoice revenue aggregation (JOIN + aggregate).
-- Finance report. $1 month start TIMESTAMPTZ, $2 next month TIMESTAMPTZ.
SELECT date_trunc('month', i.issued_at) AS month,
       COUNT(*) AS invoice_count,
       SUM(i.subtotal) AS subtotal,
       SUM(i.discount_total) AS discounts,
       SUM(i.tax_amount) AS tax,
       SUM(i.subtotal - i.discount_total + i.tax_amount) AS gross_revenue,
       COALESCE(SUM(paid.amount), 0) AS collected
FROM invoice AS i
LEFT JOIN LATERAL (
    SELECT SUM(p.amount) AS amount
    FROM payment AS p
    WHERE p.invoice_id = i.invoice_id
      AND p.paid_at >= $1 AND p.paid_at < $2
) AS paid ON TRUE
WHERE i.issued_at >= $1 AND i.issued_at < $2
  AND i.status <> 'VOID'
GROUP BY date_trunc('month', i.issued_at)
ORDER BY month;

-- Q03 | Guests with at least a configurable number of completed stays (EXISTS).
-- Loyalty report. $1 minimum stay count INTEGER.
SELECT g.guest_id, g.full_name, g.email
FROM guest AS g
WHERE EXISTS (
    SELECT 1
    FROM reservation_guest AS rg
    JOIN stay AS s ON s.reservation_id = rg.reservation_id
    WHERE rg.guest_id = g.guest_id AND s.status = 'CHECKED_OUT'
    GROUP BY rg.guest_id
    HAVING COUNT(DISTINCT s.stay_id) >= $1
)
ORDER BY g.full_name, g.guest_id;

-- Q04 | Room occupancy by type over a date range (CTE).
-- Operations report. $1 from_date DATE, $2 to_date DATE (exclusive).
WITH room_nights AS (
    SELECT rt.room_type_id, rt.name,
           COUNT(r.room_id) * ($2::date - $1::date) AS total_room_nights
    FROM room_type AS rt
    JOIN room AS r ON r.room_type_id = rt.room_type_id
    WHERE r.is_active AND r.maintenance_status <> 'OUT_OF_ORDER'
    GROUP BY rt.room_type_id, rt.name
), occupied AS (
    SELECT r.room_type_id,
           SUM(LEAST(rr.check_out_date, $2::date)
               - GREATEST(rr.check_in_date, $1::date)) AS occupied_room_nights
    FROM reservation_room AS rr
    JOIN reservation AS res ON res.reservation_id = rr.reservation_id
    JOIN room AS r ON r.room_id = rr.room_id
    WHERE rr.is_cancelled IS NOT TRUE
      AND res.status IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT')
      AND rr.check_in_date < $2::date AND rr.check_out_date > $1::date
    GROUP BY r.room_type_id
)
SELECT rn.room_type_id, rn.name, rn.total_room_nights,
       COALESCE(o.occupied_room_nights, 0) AS occupied_room_nights,
       ROUND(100.0 * COALESCE(o.occupied_room_nights, 0)
             / NULLIF(rn.total_room_nights, 0), 2) AS occupancy_pct
FROM room_nights AS rn
LEFT JOIN occupied AS o USING (room_type_id)
ORDER BY rn.room_type_id;

-- Q05 | Rank guests by paid invoice value (window function).
-- Guest report. $1 start date and $2 end date TIMESTAMPTZ.
WITH guest_spend AS (
    SELECT g.guest_id, g.full_name,
           SUM(i.subtotal - i.discount_total + i.tax_amount) AS gross_spend
    FROM guest AS g
    JOIN reservation AS r ON r.booked_by_guest_id = g.guest_id
    JOIN stay AS s ON s.reservation_id = r.reservation_id
    JOIN folio AS f ON f.stay_id = s.stay_id
    JOIN invoice AS i ON i.folio_id = f.folio_id
    WHERE i.status = 'PAID' AND i.issued_at >= $1 AND i.issued_at < $2
    GROUP BY g.guest_id, g.full_name
)
SELECT guest_id, full_name, gross_spend,
       DENSE_RANK() OVER (ORDER BY gross_spend DESC) AS spend_rank
FROM guest_spend
ORDER BY spend_rank, guest_id;

-- Q06 | Filter and paginate reservations (used by admin API).
-- $1 status VARCHAR or NULL, $2 guest_id BIGINT or NULL, $3 limit, $4 offset.
SELECT reservation_id, booked_by_guest_id, status, created_at, cancelled_at, note,
       room_count, first_check_in, last_check_out, stay_id, folio_id
FROM v_reservation_overview
WHERE ($1::varchar IS NULL OR status = $1)
  AND ($2::bigint IS NULL OR booked_by_guest_id = $2)
ORDER BY created_at DESC NULLS LAST, reservation_id DESC
LIMIT $3 OFFSET $4;

-- Q07 | Pending housekeeping tasks with assigned employee (filter + JOIN).
-- Housekeeping screen. $1 from_time, $2 to_time TIMESTAMPTZ.
SELECT ht.task_id, r.room_number, ht.status, ht.scheduled_at,
       e.employee_id, e.full_name AS assigned_employee
FROM housekeeping_task AS ht
JOIN room AS r ON r.room_id = ht.room_id
LEFT JOIN employee AS e ON e.employee_id = ht.assigned_to
WHERE ht.status IN ('PENDING', 'IN_PROGRESS')
  AND ht.scheduled_at >= $1 AND ht.scheduled_at < $2
ORDER BY ht.scheduled_at, ht.task_id;

-- Q08 | Reconcile paid invoices against recorded payments (CTE + aggregate).
-- Finance check; expected result is zero rows.
WITH payment_totals AS (
    SELECT invoice_id, SUM(amount) AS paid_total
    FROM payment
    GROUP BY invoice_id
)
SELECT i.invoice_id, i.invoice_number,
       i.subtotal - i.discount_total + i.tax_amount AS invoice_total,
       COALESCE(pt.paid_total, 0) AS paid_total
FROM invoice AS i
LEFT JOIN payment_totals AS pt USING (invoice_id)
WHERE i.status = 'PAID'
  AND i.subtotal - i.discount_total + i.tax_amount <> COALESCE(pt.paid_total, 0)
ORDER BY i.invoice_id;
