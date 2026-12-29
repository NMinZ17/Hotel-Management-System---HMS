-- Roll back V003 without changing reservation data.
BEGIN;
DROP VIEW IF EXISTS v_reservation_overview;
COMMIT;
