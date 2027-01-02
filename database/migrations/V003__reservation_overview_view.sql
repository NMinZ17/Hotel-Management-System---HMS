-- V003: read model used by reservation list endpoints. Safe to re-run.
BEGIN;

-- Read model for reservation list/detail screens. Keeps one row per reservation.
CREATE OR REPLACE VIEW v_reservation_overview AS
SELECT
    r.reservation_id,
    r.booked_by_guest_id,
    r.status,
    r.created_at,
    r.cancelled_at,
    r.note,
    room_stats.room_count,
    room_stats.first_check_in,
    room_stats.last_check_out,
    s.stay_id,
    f.folio_id
FROM reservation AS r
LEFT JOIN LATERAL (
    SELECT
        COUNT(*) FILTER (WHERE rr.is_cancelled IS NOT TRUE)::integer AS room_count,
        MIN(rr.check_in_date) FILTER (WHERE rr.is_cancelled IS NOT TRUE) AS first_check_in,
        MAX(rr.check_out_date) FILTER (WHERE rr.is_cancelled IS NOT TRUE) AS last_check_out
    FROM reservation_room AS rr
    WHERE rr.reservation_id = r.reservation_id
) AS room_stats ON TRUE
LEFT JOIN stay AS s ON s.reservation_id = r.reservation_id
LEFT JOIN folio AS f ON f.stay_id = s.stay_id;

COMMIT;
