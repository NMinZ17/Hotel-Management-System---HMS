-- ============================================================================
-- SEED BENCHMARK TUẦN 5 (60 PHÒNG / 4 NĂM): database/seeds/08_bench_w5_seed.sql
-- Tác giả: Phan Thị Mai Trang – HMS-W5-TRANG (Issue #19)
--
-- Mục tiêu số dòng (tôn trọng toàn bộ PK/FK/CHECK/UNIQUE và EXCLUDE USING gist):
--   - room              :      60  (3 hạng phòng x 20 phòng)
--   - reservation       :  12.000  (60 phòng x 200 slot x 7 ngày = 1.400 ngày ~ 4 năm)
--   - stay / folio      :  11.040  (10.980 CHECKED_OUT/CLOSED + 60 IN_HOUSE/OPEN)
--   - service_order_item:  25.000  (gắn 1-1 với folio_item_id)
--   - folio_item        : 120.000  (77.280 phòng + 25.000 dịch vụ + 10.980 thuế + 6.740 giảm giá)
--   - housekeeping_task :  30.000  (10.980 sau checkout + 19.020 định kỳ)
--   - invoice / payment :  10.980
--
-- Chạy trên DB benchmark RỖNG (hms_bench) SAU KHI đã chạy:
--   1. database/migrations/V001__init_hms_schema.sql
--   2. database/migrations/V002__hardening_constraints.sql
--   3. database/seeds/01_master_seed.sql
-- ============================================================================

BEGIN;

-- Seed cố định để bộ benchmark tái tạo 100% giống nhau giữa các lần chạy
SELECT setseed(0.42);

DO $$
DECLARE
    v_n_rooms     INT  := 60;
    v_n_slots     INT  := 200;        -- 200 slot x 7 ngày = 1.400 ngày (~3.84 năm)
    v_slot_days   INT  := 7;
    v_n_guests    INT  := 5000;
    v_n_staff     INT  := 20;
    v_start_date  DATE := '2023-01-01';
BEGIN
    -- 1. Sinh 60 phòng (6 tầng x 10 phòng/tầng)
    INSERT INTO room (room_id, room_type_id, room_number, floor, housekeeping_status, maintenance_status, is_active)
    SELECT
        g AS room_id,
        ((g - 1) % 3) + 1 AS room_type_id,
        LPAD((((g - 1) / 10) + 1)::text, 2, '0') || LPAD((((g - 1) % 10) + 1)::text, 2, '0') AS room_number,
        (((g - 1) / 10) + 1)::smallint AS floor,
        'CLEAN',
        'OK',
        TRUE
    FROM generate_series(1, v_n_rooms) AS g;

    INSERT INTO room_amenity (room_id, amenity_id)
    SELECT r.room_id, a.amenity_id
    FROM room r
    CROSS JOIN amenity a
    WHERE a.amenity_id <= 3 OR r.room_type_id >= 2;

    -- 2. Sinh 20 nhân viên & 5.000 khách hàng
    INSERT INTO app_user (user_id, email, password_hash, is_active)
    SELECT g, 'w5_staff_' || g || '@hms-bench.example', 'bench_hash', TRUE
    FROM generate_series(1, v_n_staff) AS g;

    INSERT INTO user_role (user_id, role_id)
    SELECT g, ((g - 1) % 5) + 1
    FROM generate_series(1, v_n_staff) AS g;

    INSERT INTO employee (employee_id, user_id, full_name, job_title, is_active)
    SELECT
        g, g, 'Nhan vien W5 ' || g,
        CASE ((g - 1) % 4)
            WHEN 0 THEN 'Manager'
            WHEN 1 THEN 'Receptionist'
            WHEN 2 THEN 'Housekeeping Staff'
            ELSE 'Maintenance Tech'
        END,
        TRUE
    FROM generate_series(1, v_n_staff) AS g;

    INSERT INTO guest (guest_id, user_id, full_name, phone, email)
    SELECT
        g, NULL, 'Khach W5 ' || g,
        '09' || LPAD(g::text, 8, '0'),
        'w5_guest_' || g || '@bench.example'
    FROM generate_series(1, v_n_guests) AS g;

    -- 3. Sinh 12.000 đặt phòng không chồng lấn (slot 0..182 CHECKED_OUT, slot 183 CHECKED_IN, slot 184..199 CONFIRMED)
    INSERT INTO reservation (reservation_id, booked_by_guest_id, status, created_at, cancelled_at, note)
    SELECT
        (s * v_n_rooms) + r AS reservation_id,
        1 + floor(random() * v_n_guests)::int AS booked_by_guest_id,
        CASE
            WHEN s <= 182 THEN 'CHECKED_OUT'
            WHEN s = 183  THEN 'CHECKED_IN'
            ELSE 'CONFIRMED'
        END AS status,
        (v_start_date + (s * v_slot_days) - (1 + floor(random() * 21)::int))::timestamptz AS created_at,
        NULL,
        NULL
    FROM generate_series(0, v_n_slots - 1) AS s
    CROSS JOIN generate_series(1, v_n_rooms) AS r;

    INSERT INTO reservation_room (reservation_room_id, reservation_id, room_id, check_in_date, check_out_date, adults, children, nightly_price, is_cancelled)
    SELECT
        (s * v_n_rooms) + r,
        (s * v_n_rooms) + r,
        r,
        v_start_date + (s * v_slot_days),
        v_start_date + ((s + 1) * v_slot_days),
        2,
        floor(random() * 2)::smallint,
        CASE ((r - 1) % 3)
            WHEN 0 THEN 800000.00
            WHEN 1 THEN 1200000.00
            ELSE 2500000.00
        END,
        FALSE
    FROM generate_series(0, v_n_slots - 1) AS s
    CROSS JOIN generate_series(1, v_n_rooms) AS r;

    INSERT INTO reservation_guest (reservation_id, guest_id, is_primary)
    SELECT reservation_id, booked_by_guest_id, TRUE
    FROM reservation;

    -- 4. Sinh 11.040 stay, stay_room, folio (10.980 CHECKED_OUT + 60 IN_HOUSE)
    -- Mỗi phòng chỉ có tối đa 1 lượt IN_HOUSE tại slot 183 để thỏa ex_stay_room_no_overlap
    INSERT INTO stay (stay_id, reservation_id, checked_in_by, checked_out_by, actual_check_in, actual_check_out, status)
    SELECT
        res.reservation_id,
        res.reservation_id,
        ((rr.room_id - 1) % v_n_staff) + 1,
        CASE WHEN res.status = 'CHECKED_OUT' THEN ((rr.room_id - 1) % v_n_staff) + 1 ELSE NULL END,
        rr.check_in_date::timestamptz + INTERVAL '14 hours',
        CASE WHEN res.status = 'CHECKED_OUT' THEN rr.check_out_date::timestamptz + INTERVAL '11 hours' ELSE NULL END,
        CASE WHEN res.status = 'CHECKED_OUT' THEN 'CHECKED_OUT' ELSE 'IN_HOUSE' END
    FROM reservation res
    JOIN reservation_room rr ON rr.reservation_id = res.reservation_id
    WHERE res.status IN ('CHECKED_OUT', 'CHECKED_IN');

    INSERT INTO stay_room (stay_room_id, stay_id, reservation_room_id, room_id, assigned_from, assigned_to)
    SELECT st.stay_id, st.stay_id, rr.reservation_room_id, rr.room_id, st.actual_check_in, st.actual_check_out
    FROM stay st
    JOIN reservation_room rr ON rr.reservation_id = st.reservation_id;

    INSERT INTO folio (folio_id, stay_id, status, opened_at, closed_at)
    SELECT
        st.stay_id,
        st.stay_id,
        CASE WHEN st.status = 'CHECKED_OUT' THEN 'CLOSED' ELSE 'OPEN' END,
        st.actual_check_in,
        st.actual_check_out
    FROM stay st;

    -- 5. Sinh 77.280 dòng tiền phòng (11.040 folio x 7 đêm)
    INSERT INTO folio_item (folio_id, entry_type, description, quantity, unit_price, source_key, occurred_at)
    SELECT
        f.folio_id,
        'CHARGE',
        'Tien phong dem ' || (n + 1),
        1.00,
        rr.nightly_price,
        'ROOM:' || rr.reservation_room_id || ':D' || n,
        f.opened_at + (n * INTERVAL '1 day')
    FROM folio f
    JOIN reservation_room rr ON rr.reservation_id = f.stay_id
    CROSS JOIN generate_series(0, v_slot_days - 1) AS n;

    -- 6. Sinh 25.000 service_order_item (12.500 đơn x 2 item) + 25.000 folio_item dịch vụ
    -- Gồm: 11.040 stay x 1 đơn (22.080 item) + 1.460 stay đầu thêm 1 đơn (2.920 item) = 12.500 đơn / 25.000 item
    INSERT INTO service_order (service_order_id, stay_room_id, assigned_to, status, ordered_at, completed_at)
    SELECT
        row_number() OVER () AS service_order_id,
        sr.stay_room_id,
        ((sr.room_id + k) % v_n_staff) + 1,
        'COMPLETED',
        sr.assigned_from + (k * INTERVAL '18 hours'),
        sr.assigned_from + (k * INTERVAL '18 hours') + INTERVAL '20 minutes'
    FROM (
        SELECT stay_room_id, room_id, assigned_from, 1 AS k FROM stay_room
        UNION ALL
        SELECT stay_room_id, room_id, assigned_from, 2 AS k FROM stay_room WHERE stay_id <= 1460
    ) sr;

    WITH svc_items AS (
        SELECT
            ((so.service_order_id - 1) * 2) + idx AS soi_id,
            so.service_order_id,
            sr.stay_id AS folio_id,
            ((so.service_order_id + idx) % 3) + 1 AS service_id,
            (((so.service_order_id + idx) % 3) + 1)::numeric(10,2) AS qty,
            so.completed_at
        FROM service_order so
        JOIN stay_room sr ON sr.stay_room_id = so.stay_room_id
        CROSS JOIN generate_series(1, 2) AS idx
    ),
    ins_fi AS (
        INSERT INTO folio_item (folio_id, entry_type, description, quantity, unit_price, source_key, occurred_at)
        SELECT
            si.folio_id,
            'CHARGE',
            sv.name,
            si.qty,
            sv.unit_price,
            'SOI:' || si.soi_id,
            si.completed_at
        FROM svc_items si
        JOIN service sv ON sv.service_id = si.service_id
        RETURNING folio_item_id, source_key, quantity, unit_price
    )
    INSERT INTO service_order_item (service_order_item_id, service_order_id, service_id, quantity, unit_price, folio_item_id)
    SELECT
        si.soi_id,
        si.service_order_id,
        si.service_id,
        fi.quantity,
        fi.unit_price,
        fi.folio_item_id
    FROM svc_items si
    JOIN ins_fi fi ON fi.source_key = ('SOI:' || si.soi_id);

    -- 7. Sinh 6.740 dòng DISCOUNT cho 6.740 đơn CLOSED đầu tiên (10% trên tổng CHARGE)
    INSERT INTO reservation_discount (reservation_id, discount_id, discount_amount)
    SELECT
        f.stay_id,
        1,
        ROUND(SUM(fi.quantity * fi.unit_price) * 0.10, 2)
    FROM folio f
    JOIN folio_item fi ON fi.folio_id = f.folio_id AND fi.entry_type = 'CHARGE'
    WHERE f.status = 'CLOSED'
      AND f.folio_id <= 6740
    GROUP BY f.stay_id;

    INSERT INTO folio_item (folio_id, entry_type, description, quantity, unit_price, source_key, occurred_at)
    SELECT
        rd.reservation_id,
        'DISCOUNT',
        'Ma giam gia WELCOME10',
        1.00,
        -rd.discount_amount,
        'DISC:' || rd.reservation_id || ':1',
        f.closed_at
    FROM reservation_discount rd
    JOIN folio f ON f.folio_id = rd.reservation_id;

    -- 8. Sinh 10.980 dòng TAX (8% trên Net) cho 10.980 folio CLOSED -> tổng folio_item = 120.000
    INSERT INTO folio_item (folio_id, entry_type, description, quantity, unit_price, source_key, occurred_at)
    SELECT
        f.folio_id,
        'TAX',
        'Thue VAT 8%',
        1.00,
        ROUND((
            SUM(fi.quantity * fi.unit_price) FILTER (WHERE fi.entry_type = 'CHARGE')
            - COALESCE(ABS(SUM(fi.quantity * fi.unit_price) FILTER (WHERE fi.entry_type = 'DISCOUNT')), 0)
        ) * 0.08, 2),
        'TAX:' || f.folio_id,
        f.closed_at
    FROM folio f
    JOIN folio_item fi ON fi.folio_id = f.folio_id
    WHERE f.status = 'CLOSED'
    GROUP BY f.folio_id, f.closed_at;

    -- 9. Sinh 10.980 invoice & payment khớp 100% số tiền trên folio_item
    INSERT INTO invoice (invoice_id, folio_id, invoice_number, subtotal, discount_total, tax_amount, issued_at, status)
    SELECT
        f.folio_id,
        f.folio_id,
        'INV-W5-' || LPAD(f.folio_id::text, 7, '0'),
        SUM(fi.quantity * fi.unit_price) FILTER (WHERE fi.entry_type = 'CHARGE'),
        COALESCE(ABS(SUM(fi.quantity * fi.unit_price) FILTER (WHERE fi.entry_type = 'DISCOUNT')), 0.00),
        COALESCE(SUM(fi.quantity * fi.unit_price) FILTER (WHERE fi.entry_type = 'TAX'), 0.00),
        f.closed_at,
        'PAID'
    FROM folio f
    JOIN folio_item fi ON fi.folio_id = f.folio_id
    WHERE f.status = 'CLOSED'
    GROUP BY f.folio_id, f.closed_at;

    INSERT INTO payment (payment_id, invoice_id, recorded_by, amount, method, transaction_ref, paid_at)
    SELECT
        i.invoice_id,
        i.invoice_id,
        ((i.invoice_id - 1) % v_n_staff) + 1,
        i.subtotal - i.discount_total + i.tax_amount,
        CASE (i.invoice_id % 4)
            WHEN 0 THEN 'CASH'
            WHEN 1 THEN 'CARD'
            WHEN 2 THEN 'TRANSFER'
            ELSE 'EWALLET'
        END,
        'W5-TXN-' || LPAD(i.invoice_id::text, 8, '0'),
        i.issued_at
    FROM invoice i;

    -- 10. Sinh 30.000 housekeeping_task (10.980 sau checkout + 11.040 định kỳ 1 + 7.980 định kỳ 2)
    INSERT INTO housekeeping_task (room_id, assigned_to, scheduled_at, completed_at, status)
    SELECT
        sr.room_id,
        ((sr.room_id + 1) % v_n_staff) + 1,
        st.actual_check_out + INTERVAL '15 minutes',
        st.actual_check_out + INTERVAL '55 minutes',
        'COMPLETED'
    FROM stay st
    JOIN stay_room sr ON sr.stay_id = st.stay_id
    WHERE st.status = 'CHECKED_OUT';

    INSERT INTO housekeeping_task (room_id, assigned_to, scheduled_at, completed_at, status)
    SELECT
        sr.room_id,
        ((sr.room_id + 2) % v_n_staff) + 1,
        sr.assigned_from + INTERVAL '1 day',
        sr.assigned_from + INTERVAL '1 day 35 minutes',
        'COMPLETED'
    FROM stay_room sr;

    INSERT INTO housekeeping_task (room_id, assigned_to, scheduled_at, completed_at, status)
    SELECT
        sr.room_id,
        ((sr.room_id + 3) % v_n_staff) + 1,
        sr.assigned_from + INTERVAL '3 days',
        sr.assigned_from + INTERVAL '3 days 30 minutes',
        'COMPLETED'
    FROM stay_room sr
    WHERE sr.stay_id <= 7980;

    -- 11. Sinh maintenance_ticket & guest_review
    INSERT INTO maintenance_ticket (room_id, reported_by, assigned_to, description, status, reported_at, closed_at)
    SELECT
        ((g - 1) % v_n_rooms) + 1,
        1,
        (g % v_n_staff) + 1,
        'Bao tri dinh ky W5 #' || g,
        'CLOSED',
        v_start_date::timestamptz + (g * INTERVAL '1 day'),
        v_start_date::timestamptz + (g * INTERVAL '1 day') + INTERVAL '90 minutes'
    FROM generate_series(1, 500) AS g;

    INSERT INTO guest_review (stay_id, guest_id, rating, comment, created_at)
    SELECT
        st.stay_id,
        res.booked_by_guest_id,
        (3 + (st.stay_id % 3))::smallint,
        'Danh gia luu tru W5 #' || st.stay_id,
        st.actual_check_out + INTERVAL '4 hours'
    FROM stay st
    JOIN reservation res ON res.reservation_id = st.reservation_id
    WHERE st.status = 'CHECKED_OUT'
      AND (st.stay_id % 3 = 0);
END $$;

-- 12. Đồng bộ sequence
SELECT setval(pg_get_serial_sequence('room', 'room_id'), COALESCE(MAX(room_id), 1)) FROM room;
SELECT setval(pg_get_serial_sequence('app_user', 'user_id'), COALESCE(MAX(user_id), 1)) FROM app_user;
SELECT setval(pg_get_serial_sequence('guest', 'guest_id'), COALESCE(MAX(guest_id), 1)) FROM guest;
SELECT setval(pg_get_serial_sequence('employee', 'employee_id'), COALESCE(MAX(employee_id), 1)) FROM employee;
SELECT setval(pg_get_serial_sequence('reservation', 'reservation_id'), COALESCE(MAX(reservation_id), 1)) FROM reservation;
SELECT setval(pg_get_serial_sequence('reservation_room', 'reservation_room_id'), COALESCE(MAX(reservation_room_id), 1)) FROM reservation_room;
SELECT setval(pg_get_serial_sequence('stay', 'stay_id'), COALESCE(MAX(stay_id), 1)) FROM stay;
SELECT setval(pg_get_serial_sequence('stay_room', 'stay_room_id'), COALESCE(MAX(stay_room_id), 1)) FROM stay_room;
SELECT setval(pg_get_serial_sequence('folio', 'folio_id'), COALESCE(MAX(folio_id), 1)) FROM folio;
SELECT setval(pg_get_serial_sequence('folio_item', 'folio_item_id'), COALESCE(MAX(folio_item_id), 1)) FROM folio_item;
SELECT setval(pg_get_serial_sequence('invoice', 'invoice_id'), COALESCE(MAX(invoice_id), 1)) FROM invoice;
SELECT setval(pg_get_serial_sequence('payment', 'payment_id'), COALESCE(MAX(payment_id), 1)) FROM payment;
SELECT setval(pg_get_serial_sequence('service_order', 'service_order_id'), COALESCE(MAX(service_order_id), 1)) FROM service_order;
SELECT setval(pg_get_serial_sequence('service_order_item', 'service_order_item_id'), COALESCE(MAX(service_order_item_id), 1)) FROM service_order_item;
SELECT setval(pg_get_serial_sequence('housekeeping_task', 'task_id'), COALESCE(MAX(task_id), 1)) FROM housekeeping_task;
SELECT setval(pg_get_serial_sequence('maintenance_ticket', 'ticket_id'), COALESCE(MAX(ticket_id), 1)) FROM maintenance_ticket;
SELECT setval(pg_get_serial_sequence('guest_review', 'review_id'), COALESCE(MAX(review_id), 1)) FROM guest_review;

COMMIT;

-- Cập nhật thống kê planner (ANALYZE chạy được cả trong pgAdmin lẫn psql;
-- nếu muốn dọn dead tuples trên psql có thể chạy riêng: VACUUM ANALYZE;)
ANALYZE;
