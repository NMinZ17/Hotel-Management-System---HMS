-- ============================================================================
-- SCRIPT SINH DỮ LIỆU XÁC ĐỊNH (DETERMINISTIC GENERATOR)
-- File: database/seeds/07_deterministic_generator.sql
-- Tác giả: Phan Thị Mai Trang – HMS-W4-TRANG (Issue #15)
--
-- Mục đích:
--   - Dùng seed cố định (setseed(0.42)) để tái tạo 100% cùng một bộ dữ liệu.
--   - Tôn trọng toàn bộ PK/FK/CHECK/UNIQUE và EXCLUDE USING gist (không chồng lịch).
--   - Phân bố phí (folio_item), dịch vụ, dọn phòng, bảo trì theo nhiều ngày/folio.
--   - Cho phép chỉnh quy mô qua biến cấu hình:
--       + Tuần 4 (thử sinh mức nhỏ): 60 phòng, 200 khách, 300 đơn (5 slot x 60 phòng)
--       + Tuần 5 (mục tiêu benchmark 60 phòng / 4 năm):
--         n_rooms = 60, n_slots = 200 (12.000 đơn), ~120.000 folio_item,
--         ~30.000 housekeeping_task, ~25.000 service_order_item.
--
-- Chạy trên DB thử/bench RỖNG sau khi đã chạy:
--   1. database/migrations/V001__init_hms_schema.sql
--   2. database/migrations/V002__hardening_constraints.sql
--   3. database/seeds/01_master_seed.sql
-- ============================================================================

BEGIN;

-- Seed cố định cho mọi hàm random() trong transaction này
SELECT setseed(0.42);

DO $$
DECLARE
    -- === THAM SỐ QUY MÔ (Đổi 2 số này khi nâng lên quy mô Tuần 5) ===
    v_n_rooms       INT  := 60;          -- Số phòng vật lý (60 phòng)
    v_n_slots       INT  := 5;           -- Tuần 4 thử: 5 slot (300 đơn). Tuần 5 full: 200 slot (12.000 đơn)
    v_slot_days     INT  := 3;           -- Mỗi slot 3 ngày: [start, start + 3) không chồng lịch
    v_n_guests      INT  := 200;         -- Tuần 4 thử: 200 khách. Tuần 5 full: 5.000 khách
    v_n_staff       INT  := 12;          -- Số nhân viên vận hành
    v_start_date    DATE := '2023-01-01';
    v_total_res     INT;
BEGIN
    v_total_res := v_n_rooms * v_n_slots;

    -- 1. Sinh phòng (v_n_rooms phòng, chia 3 hạng phòng đều nhau)
    INSERT INTO room (room_id, room_type_id, room_number, floor, housekeeping_status, maintenance_status, is_active)
    SELECT
        g AS room_id,
        ((g - 1) % 3) + 1 AS room_type_id,
        LPAD((((g - 1) / 10) + 1)::text, 2, '0') || LPAD((((g - 1) % 10) + 1)::text, 2, '0') AS room_number,
        (((g - 1) / 10) + 1)::smallint AS floor,
        'CLEAN',
        'OK',
        TRUE
    FROM generate_series(1, v_n_rooms) AS g
    ON CONFLICT (room_id) DO NOTHING;

    INSERT INTO room_amenity (room_id, amenity_id)
    SELECT r.room_id, a.amenity_id
    FROM room r
    CROSS JOIN amenity a
    WHERE a.amenity_id <= 3 OR r.room_type_id >= 2
    ON CONFLICT DO NOTHING;

    -- 2. Sinh nhân viên & khách hàng
    INSERT INTO app_user (user_id, email, password_hash, is_active)
    SELECT g, 'gen_staff_' || g || '@hms-gen.example', 'gen_hash', TRUE
    FROM generate_series(1, v_n_staff) AS g
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO user_role (user_id, role_id)
    SELECT g, ((g - 1) % 5) + 1
    FROM generate_series(1, v_n_staff) AS g
    ON CONFLICT DO NOTHING;

    INSERT INTO employee (employee_id, user_id, full_name, job_title, is_active)
    SELECT
        g, g, 'Nhan vien Gen ' || g,
        CASE ((g - 1) % 4)
            WHEN 0 THEN 'Manager'
            WHEN 1 THEN 'Receptionist'
            WHEN 2 THEN 'Housekeeping Staff'
            ELSE 'Maintenance Tech'
        END,
        TRUE
    FROM generate_series(1, v_n_staff) AS g
    ON CONFLICT (employee_id) DO NOTHING;

    INSERT INTO guest (guest_id, user_id, full_name, phone, email)
    SELECT
        g, NULL, 'Khach Gen ' || g,
        '09' || LPAD(g::text, 8, '0'),
        'gen_guest_' || g || '@example.com'
    FROM generate_series(1, v_n_guests) AS g
    ON CONFLICT (guest_id) DO NOTHING;

    -- 3. Sinh đơn đặt phòng theo slot cố định (đảm bảo 0% xung đột EXCLUDE USING gist)
    -- 85% đơn đầu tiên: CHECKED_OUT; 5% tiếp: CHECKED_IN; 10% cuối: CONFIRMED
    INSERT INTO reservation (reservation_id, booked_by_guest_id, status, created_at, cancelled_at, note)
    SELECT
        (s * v_n_rooms) + r AS reservation_id,
        1 + floor(random() * v_n_guests)::int AS booked_by_guest_id,
        CASE
            WHEN s < FLOOR(v_n_slots * 0.85) THEN 'CHECKED_OUT'
            WHEN s = FLOOR(v_n_slots * 0.85) THEN 'CHECKED_IN'
            ELSE 'CONFIRMED'
        END AS status,
        (v_start_date + (s * v_slot_days) - (1 + floor(random() * 14)::int))::timestamptz AS created_at,
        NULL,
        'Generated deterministic slot ' || s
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

    -- 4. Sinh stay, stay_room, folio cho các đơn CHECKED_OUT và CHECKED_IN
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

    -- 5. Sinh folio_item phân bố theo từng đêm (3 dòng tiền phòng/folio + dòng thuế)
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

    -- 6. Sinh service_order và service_order_item (2 đơn dịch vụ cho mỗi stay)
    INSERT INTO service_order (service_order_id, stay_room_id, assigned_to, status, ordered_at, completed_at)
    SELECT
        ((sr.stay_room_id - 1) * 2) + k,
        sr.stay_room_id,
        ((sr.room_id + k) % v_n_staff) + 1,
        'COMPLETED',
        sr.assigned_from + (k * INTERVAL '12 hours'),
        sr.assigned_from + (k * INTERVAL '12 hours') + INTERVAL '25 minutes'
    FROM stay_room sr
    CROSS JOIN generate_series(1, 2) AS k;

    -- Ghi bút toán dịch vụ vào folio_item trước, sau đó liên kết service_order_item -> folio_item
    WITH svc_rows AS (
        INSERT INTO folio_item (folio_id, entry_type, description, quantity, unit_price, source_key, occurred_at)
        SELECT
            sr.stay_id,
            'CHARGE',
            sv.name,
            ((so.service_order_id % 3) + 1)::numeric(10,2),
            sv.unit_price,
            'SOI:' || so.service_order_id,
            so.completed_at
        FROM service_order so
        JOIN stay_room sr ON sr.stay_room_id = so.stay_room_id
        JOIN service sv ON sv.service_id = ((so.service_order_id % 3) + 1)
        RETURNING folio_item_id, folio_id, source_key, quantity, unit_price
    )
    INSERT INTO service_order_item (service_order_item_id, service_order_id, service_id, quantity, unit_price, folio_item_id)
    SELECT
        so.service_order_id,
        so.service_order_id,
        ((so.service_order_id % 3) + 1),
        sr_ins.quantity,
        sr_ins.unit_price,
        sr_ins.folio_item_id
    FROM service_order so
    JOIN svc_rows sr_ins ON sr_ins.source_key = ('SOI:' || so.service_order_id);

    -- 7. Sinh thuế, hóa đơn & thanh toán cho các folio CLOSED
    INSERT INTO folio_item (folio_id, entry_type, description, quantity, unit_price, source_key, occurred_at)
    SELECT
        f.folio_id,
        'TAX',
        'Thue VAT 8%',
        1.00,
        ROUND(SUM(fi.quantity * fi.unit_price) * 0.08, 2),
        'TAX:' || f.folio_id,
        f.closed_at
    FROM folio f
    JOIN folio_item fi ON fi.folio_id = f.folio_id AND fi.entry_type = 'CHARGE'
    WHERE f.status = 'CLOSED'
    GROUP BY f.folio_id, f.closed_at;

    INSERT INTO invoice (invoice_id, folio_id, invoice_number, subtotal, discount_total, tax_amount, issued_at, status)
    SELECT
        f.folio_id,
        f.folio_id,
        'INV-GEN-' || LPAD(f.folio_id::text, 7, '0'),
        SUM(fi.quantity * fi.unit_price) FILTER (WHERE fi.entry_type = 'CHARGE'),
        0.00,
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
        'GEN-TXN-' || LPAD(i.invoice_id::text, 8, '0'),
        i.issued_at
    FROM invoice i;

    -- 8. Sinh housekeeping_task, maintenance_ticket, guest_review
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

    INSERT INTO maintenance_ticket (room_id, reported_by, assigned_to, description, status, reported_at, closed_at)
    SELECT
        ((g - 1) % v_n_rooms) + 1,
        1,
        ((g) % v_n_staff) + 1,
        'Bao tri dinh ky thiet bi #' || g,
        'CLOSED',
        v_start_date::timestamptz + (g * INTERVAL '2 days'),
        v_start_date::timestamptz + (g * INTERVAL '2 days') + INTERVAL '90 minutes'
    FROM generate_series(1, GREATEST(10, v_n_slots * 2)) AS g;

    INSERT INTO guest_review (stay_id, guest_id, rating, comment, created_at)
    SELECT
        st.stay_id,
        res.booked_by_guest_id,
        (3 + (st.stay_id % 3))::smallint,
        'Danh gia luu tru #' || st.stay_id,
        st.actual_check_out + INTERVAL '4 hours'
    FROM stay st
    JOIN reservation res ON res.reservation_id = st.reservation_id
    WHERE st.status = 'CHECKED_OUT'
      AND (st.stay_id % 2 = 0);
END $$;

-- 9. Đồng bộ toàn bộ sequence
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
