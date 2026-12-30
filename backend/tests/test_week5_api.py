"""Week 5 API tests: Admin R01–R06 reports (exact SQL fixture match + RBAC) and pagination/scale.

Run from backend/:
    python -m unittest tests.test_week5_api -v
"""

import os
import unittest
from pathlib import Path
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app.config import Settings
from app.main import create_app
from app.security import create_token, hash_password

TEST_DATABASE_URL = os.environ.get("HMS_TEST_DATABASE_URL", "")
REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = REPO_ROOT / "database" / "schema.sql"
MIGRATIONS_DIR = Path(
    os.environ.get("HMS_TEST_MIGRATIONS_DIR", str(REPO_ROOT / "database" / "migrations"))
)
SEEDS_DIR = Path(
    os.environ.get("HMS_TEST_SEEDS_DIR", str(REPO_ROOT / "database" / "seeds"))
)
SECRET = "test-week5-secret-" + "w" * 32
UNAVAILABLE = "postgresql://u_w5:p_w5@127.0.0.1:1/hms_w5?connect_timeout=1"

# Self-contained replica of Trang's 01_master_seed + 02_dev_fixture + 06_financial_fixture
# used when database/seeds/ is not yet merged onto the current git branch.
BUILTIN_FIXTURE_SQL = """
INSERT INTO hotel (hotel_id, name, address, phone, timezone)
VALUES (1, 'HMS Demo Hotel', '1 Pho Demo, Ha Noi', '0240000000', 'Asia/Ho_Chi_Minh');

INSERT INTO room_type (room_type_id, name, max_guests, base_price, is_active) VALUES
(1, 'Standard', 2,  800000.00, TRUE),
(2, 'Deluxe',   3, 1200000.00, TRUE),
(3, 'Suite',    4, 2500000.00, TRUE);

INSERT INTO room (room_id, room_type_id, room_number, floor, housekeeping_status, maintenance_status, is_active) VALUES
(101, 1, '101', 1, 'CLEAN', 'OK', TRUE),
(102, 1, '102', 1, 'CLEAN', 'OK', TRUE),
(201, 2, '201', 2, 'CLEAN', 'OK', TRUE),
(202, 3, '202', 2, 'CLEAN', 'OK', TRUE),
(301, 2, '301', 3, 'CLEAN', 'OK', TRUE);

INSERT INTO role (role_id, code, name) VALUES
(1, 'ADMIN',        'Quan tri'),
(2, 'RECEPTION',    'Le tan'),
(3, 'GUEST',        'Khach'),
(4, 'HOUSEKEEPING', 'Buong phong'),
(5, 'MAINTENANCE',  'Ky thuat'),
(6, 'ACCOUNTANT',   'Ke toan');

INSERT INTO app_user (user_id, email, password_hash, is_active, created_at) VALUES
(1, 'admin@hms.example',  'demo_hash', TRUE, '2026-10-01 08:00:00+07'),
(2, 'letan@hms.example',  'demo_hash', TRUE, '2026-10-01 08:00:00+07'),
(3, 'hk@hms.example',     'demo_hash', TRUE, '2026-10-01 08:00:00+07'),
(4, 'tech@hms.example',   'demo_hash', TRUE, '2026-10-01 08:00:00+07'),
(5, 'khach1@hms.example', 'demo_hash', TRUE, '2026-10-15 09:00:00+07');

INSERT INTO user_role (user_id, role_id) VALUES (1,1),(2,2),(3,4),(4,5),(5,3);

INSERT INTO employee (employee_id, user_id, full_name, job_title, is_active) VALUES
(1, 1, 'Nguyen Van Quan', 'Manager',      TRUE),
(2, 2, 'Tran Thi Le',     'Receptionist', TRUE),
(3, 3, 'Le Thi Buong',    'Housekeeper',  TRUE),
(4, 4, 'Hoang Ky Thuat',  'Technician',   TRUE);

INSERT INTO guest (guest_id, user_id, full_name, phone, email) VALUES
(1, 5,    'Pham Thu Ha',     '0900000001', 'ha@example.com'),
(2, NULL, 'Nguyen Minh Anh', '0900000002', 'anh@example.com'),
(3, NULL, 'Tran Duc Long',   '0900000003', 'long@example.com');

INSERT INTO service (service_id, name, category, unit_price, is_active) VALUES
(1, 'Giat ui', 'LAUNDRY',  50000.00, TRUE),
(2, 'An sang', 'FOOD',    120000.00, TRUE),
(3, 'Minibar', 'BEVERAGE', 80000.00, TRUE);

INSERT INTO discount (discount_id, code, discount_type, value, valid_from, valid_to, is_active) VALUES
(1, 'WELCOME10', 'PERCENT', 10.00, '2026-01-01', '2026-12-31', TRUE);

-- 02_dev_fixture subset relevant to Nov-Dec periods (#1 CONFIRMED, #2 Oct, #3 IN_HOUSE open folio 2.5M)
INSERT INTO reservation (reservation_id, booked_by_guest_id, status, created_at, cancelled_at, note) VALUES
(1, 1, 'CONFIRMED',   '2026-11-15 10:00:00+07', NULL, 'Don 1'),
(2, 2, 'CHECKED_OUT', '2026-10-25 10:00:00+07', NULL, 'Don 2 ngoai ky'),
(3, 3, 'CHECKED_IN',  '2026-11-18 09:00:00+07', NULL, 'Don 3 dang o');

INSERT INTO reservation_guest (reservation_id, guest_id, is_primary) VALUES
(1, 1, TRUE), (2, 2, TRUE), (3, 3, TRUE);

INSERT INTO reservation_room (reservation_room_id, reservation_id, room_id, check_in_date, check_out_date, adults, children, nightly_price, is_cancelled) VALUES
(1, 1, 102, '2026-12-10', '2026-12-12', 2, 0,  800000.00, FALSE),
(2, 2, 201, '2026-11-01', '2026-11-03', 2, 0, 1200000.00, FALSE),
(3, 3, 202, '2026-11-19', '2026-11-22', 2, 1, 2500000.00, FALSE);

INSERT INTO stay (stay_id, reservation_id, checked_in_by, checked_out_by, actual_check_in, actual_check_out, status) VALUES
(1, 2, 2, 2,    '2026-11-01 14:00:00+07', '2026-11-03 11:30:00+07', 'CHECKED_OUT'),
(2, 3, 2, NULL, '2026-11-19 14:10:00+07', NULL,                    'IN_HOUSE');

INSERT INTO stay_room (stay_room_id, stay_id, reservation_room_id, room_id, assigned_from, assigned_to) VALUES
(1, 1, 2, 201, '2026-11-01 14:00:00+07', '2026-11-03 11:30:00+07'),
(2, 2, 3, 202, '2026-11-19 14:10:00+07', NULL);

INSERT INTO folio (folio_id, stay_id, status, opened_at, closed_at) VALUES
(1, 1, 'CLOSED', '2026-11-01 14:00:00+07', '2026-11-03 11:30:00+07'),
(2, 2, 'OPEN',   '2026-11-19 14:10:00+07', NULL);

INSERT INTO folio_item (folio_item_id, folio_id, entry_type, description, quantity, unit_price, source_key, occurred_at) VALUES
(4, 2, 'CHARGE', 'Tien phong Suite 202', 1.00, 2500000.00, 'ROOM:3:2026-11-19', '2026-11-19 14:10:00+07');

-- 06_financial_fixture (#20: 2 rooms, 3 services [2 COMPLETED, 1 IN_PROGRESS], WELCOME10, 2 payments)
INSERT INTO reservation (reservation_id, booked_by_guest_id, status, created_at, cancelled_at, note)
VALUES (20, 1, 'CHECKED_OUT', '2026-11-20 10:00:00+07', NULL, 'Don 20');
INSERT INTO reservation_guest (reservation_id, guest_id, is_primary) VALUES (20, 1, TRUE), (20, 2, FALSE);
INSERT INTO reservation_room (reservation_room_id, reservation_id, room_id, check_in_date, check_out_date, adults, children, nightly_price, is_cancelled) VALUES
(20, 20, 101, '2026-12-05', '2026-12-08', 2, 0,  800000.00, FALSE),
(21, 20, 201, '2026-12-05', '2026-12-08', 2, 1, 1200000.00, FALSE);
INSERT INTO reservation_discount (reservation_id, discount_id, discount_amount) VALUES (20, 1, 634000.00);

INSERT INTO stay (stay_id, reservation_id, checked_in_by, checked_out_by, actual_check_in, actual_check_out, status)
VALUES (20, 20, 2, 2, '2026-12-05 14:00:00+07', '2026-12-08 11:00:00+07', 'CHECKED_OUT');
INSERT INTO stay_room (stay_room_id, stay_id, reservation_room_id, room_id, assigned_from, assigned_to) VALUES
(20, 20, 20, 101, '2026-12-05 14:00:00+07', '2026-12-08 11:00:00+07'),
(21, 20, 21, 201, '2026-12-05 14:00:00+07', '2026-12-08 11:00:00+07');

INSERT INTO folio (folio_id, stay_id, status, opened_at, closed_at)
VALUES (20, 20, 'CLOSED', '2026-12-05 14:00:00+07', '2026-12-08 11:00:00+07');
INSERT INTO folio_item (folio_item_id, folio_id, entry_type, description, quantity, unit_price, source_key, occurred_at) VALUES
(20, 20, 'CHARGE',   'Phong 101', 3.00,  800000.00, 'ROOM:20:2026-12-05', '2026-12-05 14:00:00+07'),
(21, 20, 'CHARGE',   'Phong 201', 3.00, 1200000.00, 'ROOM:21:2026-12-05', '2026-12-05 14:00:00+07'),
(22, 20, 'CHARGE',   'Giat do',   2.00,   50000.00, 'SOI:20',             '2026-12-06 09:30:00+07'),
(23, 20, 'CHARGE',   'Minibar',   3.00,   80000.00, 'SOI:21',             '2026-12-07 20:15:00+07'),
(24, 20, 'DISCOUNT', 'WELCOME10', 1.00, -634000.00, 'DISC:20:1',          '2026-12-08 11:00:00+07');

INSERT INTO service_order (service_order_id, stay_room_id, assigned_to, status, ordered_at, completed_at) VALUES
(20, 20, 3, 'COMPLETED',   '2026-12-06 09:00:00+07', '2026-12-06 09:30:00+07'),
(21, 20, 3, 'COMPLETED',   '2026-12-07 20:00:00+07', '2026-12-07 20:15:00+07'),
(22, 21, 3, 'IN_PROGRESS', '2026-12-08 07:30:00+07', NULL);
INSERT INTO service_order_item (service_order_item_id, service_order_id, service_id, quantity, unit_price, folio_item_id) VALUES
(20, 20, 1, 2.00,  50000.00, 22),
(21, 21, 3, 3.00,  80000.00, 23),
(22, 22, 2, 4.00, 120000.00, NULL);

INSERT INTO invoice (invoice_id, folio_id, invoice_number, subtotal, discount_total, tax_amount, issued_at, status)
VALUES (20, 20, 'INV-202612-0020', 6340000.00, 634000.00, 456480.00, '2026-12-08 11:05:00+07', 'PAID');
INSERT INTO payment (payment_id, invoice_id, recorded_by, amount, method, transaction_ref, paid_at) VALUES
(20, 20, 2, 3000000.00, 'CASH',     NULL,                '2026-12-08 10:00:00+07'),
(21, 20, 2, 3162480.00, 'TRANSFER', 'TRF-20261208-0001', '2026-12-08 11:00:00+07');

INSERT INTO housekeeping_task (task_id, room_id, assigned_to, scheduled_at, completed_at, status) VALUES
(20, 101, 3, '2026-12-08 12:00:00+07', '2026-12-08 12:40:00+07', 'COMPLETED'),
(21, 201, 3, '2026-12-08 12:00:00+07', NULL,                      'PENDING');
INSERT INTO maintenance_ticket (ticket_id, room_id, reported_by, assigned_to, description, status, reported_at, closed_at)
VALUES (20, 101, 2, 4, 'Voi nuoc', 'CLOSED', '2026-12-06 08:00:00+07', '2026-12-06 10:00:00+07');
INSERT INTO guest_review (review_id, stay_id, guest_id, rating, comment, created_at)
VALUES (20, 20, 1, 4, 'Tot', '2026-12-08 15:00:00+07');
"""

REPORT_ENDPOINTS = (
    "/api/v1/reports/r01-occupancy",
    "/api/v1/reports/r02-revenue",
    "/api/v1/reports/r03-billing-cashflow",
    "/api/v1/reports/r04-booking-funnel",
    "/api/v1/reports/r05-services",
    "/api/v1/reports/r06-operations-csat",
)


def _strip_tx_wrappers(script: str) -> str:
    lines = []
    for line in script.splitlines():
        s = line.strip().upper()
        if s in ("BEGIN;", "COMMIT;", "CREATE EXTENSION IF NOT EXISTS BTREE_GIST;"):
            continue
        lines.append(line)
    return "\n".join(lines)


class Week5WithoutDbTests(unittest.TestCase):
    def client(self):
        return TestClient(create_app(Settings(database_url=UNAVAILABLE, auth_secret=SECRET)))

    def test_reports_require_token_before_db(self):
        with self.client() as client:
            openapi = client.get("/openapi.json")
            self.assertEqual(openapi.status_code, 200)
            self.assertIn("/api/v1/reports/r01-occupancy", openapi.json()["paths"])
            for path in REPORT_ENDPOINTS:
                with self.subTest(path=path):
                    r = client.get(path, params={"from_date": "2026-12-05", "to_date": "2026-12-09"})
                    self.assertEqual(r.status_code, 401)


@unittest.skipUnless(TEST_DATABASE_URL, "Set HMS_TEST_DATABASE_URL for PostgreSQL cases.")
class PostgreSqlWeek5ReportsTests(unittest.TestCase):
    def setUp(self):
        self.schema = "hms_w5_test_" + uuid4().hex
        admin = psycopg.connect(TEST_DATABASE_URL, autocommit=True)
        self.addCleanup(admin.close)
        admin.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")
        admin.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
        self.addCleanup(
            lambda: admin.execute(
                sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(self.schema))
            )
        )
        self.url = make_conninfo(
            TEST_DATABASE_URL, options=f"-csearch_path={self.schema},public"
        )
        v001 = MIGRATIONS_DIR / "V001__init_hms_schema.sql"
        v002 = MIGRATIONS_DIR / "V002__hardening_constraints.sql"
        s01 = SEEDS_DIR / "01_master_seed.sql"
        s02 = SEEDS_DIR / "02_dev_fixture.sql"
        s06 = SEEDS_DIR / "06_financial_fixture.sql"

        with psycopg.connect(self.url) as conn:
            if v001.is_file():
                conn.execute(_strip_tx_wrappers(v001.read_text(encoding="utf-8-sig")))
                if v002.is_file():
                    conn.execute(_strip_tx_wrappers(v002.read_text(encoding="utf-8-sig")))
            else:
                conn.execute(SCHEMA_PATH.read_text(encoding="utf-8-sig"))
                conn.execute("ALTER TABLE role ALTER COLUMN code TYPE VARCHAR(15)")

            if s01.is_file() and s02.is_file() and s06.is_file():
                for seed_file in (s01, s02, s06):
                    conn.execute(_strip_tx_wrappers(seed_file.read_text(encoding="utf-8-sig")))
            else:
                conn.execute(BUILTIN_FIXTURE_SQL)

            pw = hash_password("pass12345")
            conn.execute("UPDATE app_user SET password_hash = %s", (pw,))

        self.client = TestClient(create_app(Settings(database_url=self.url, auth_secret=SECRET)))
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)

        # Look up actual user_ids by role so the test works with any seed user_id numbering
        with psycopg.connect(self.url) as conn:
            role_users = {
                r[0]: r[1]
                for r in conn.execute(
                    "SELECT r.code, MIN(ur.user_id) FROM user_role ur "
                    "JOIN role r ON r.role_id = ur.role_id GROUP BY r.code"
                ).fetchall()
            }
        self.admin_headers = self._auth_for(role_users["ADMIN"])
        self.reception_headers = self._auth_for(role_users["RECEPTION"])
        self.hk_headers = self._auth_for(role_users["HOUSEKEEPING"])
        self.guest_headers = self._auth_for(role_users["GUEST"])

    def _auth_for(self, user_id: int) -> dict[str, str]:
        return {"Authorization": "Bearer " + create_token(user_id, SECRET, 3600)}

    def test_only_admin_can_access_all_six_reports(self):
        params = {"from_date": "2026-12-05", "to_date": "2026-12-09"}
        for path in REPORT_ENDPOINTS:
            for label, hdr in (
                ("guest", self.guest_headers),
                ("reception", self.reception_headers),
                ("housekeeping", self.hk_headers),
            ):
                with self.subTest(path=path, role=label):
                    r = self.client.get(path, params=params, headers=hdr)
                    self.assertEqual(r.status_code, 403, r.text)
            ok = self.client.get(path, params=params, headers=self.admin_headers)
            self.assertEqual(ok.status_code, 200, ok.text)

    def test_invalid_date_filters_and_bounds_are_rejected(self):
        bad_periods = (
            {"from_date": "2026-12-09", "to_date": "2026-12-09"},
            {"from_date": "2026-12-10", "to_date": "2026-12-05"},
            {"from_date": "2025-01-01", "to_date": "2026-12-31"},  # > 366 days
        )
        for params in bad_periods:
            for path in REPORT_ENDPOINTS:
                with self.subTest(path=path, params=params):
                    r = self.client.get(path, params=params, headers=self.admin_headers)
                    self.assertEqual(r.status_code, 422)
                    self.assertEqual(r.json()["detail"]["code"], "INVALID_REPORT_PERIOD")

        bad_gran = self.client.get(
            "/api/v1/reports/r02-revenue",
            params={"from_date": "2026-12-05", "to_date": "2026-12-09", "granularity": "YEAR"},
            headers=self.admin_headers,
        )
        self.assertEqual(bad_gran.status_code, 422)

    def test_r01_to_r06_match_trang_expected_results_to_the_cent(self):
        p_dec = {"from_date": "2026-12-05", "to_date": "2026-12-09"}

        # R01: 5 active rooms * 4 nights = 20 total, 6 occupied, 14 available, 30.00%
        r01 = self.client.get(
            "/api/v1/reports/r01-occupancy", params=p_dec, headers=self.admin_headers
        ).json()
        self.assertEqual(
            r01["summary"],
            {
                "active_rooms": 5,
                "total_room_nights": 20,
                "occupied_room_nights": 6,
                "available_room_nights": 14,
                "occupancy_rate_pct": 30.0,
            },
        )
        by_rt = {row["room_type_id"]: row for row in r01["breakdown_by_room_type"]}
        self.assertEqual(by_rt[1]["occupancy_rate_pct"], 37.5)
        self.assertEqual(by_rt[2]["occupancy_rate_pct"], 37.5)
        self.assertEqual(by_rt[3]["occupancy_rate_pct"], 0.0)

        # R02: 1 invoice, room 6M, service 340k, subtotal 6.34M, discount 634k, net 5.706M, tax 456.48k, gross 6,162,480, ADR 1M, RevPAR 300k
        r02 = self.client.get(
            "/api/v1/reports/r02-revenue", params=p_dec, headers=self.admin_headers
        ).json()
        self.assertEqual(
            r02["summary"],
            {
                "invoice_count": 1,
                "room_revenue": 6000000.0,
                "service_revenue": 340000.0,
                "other_charge_revenue": 0.0,
                "subtotal": 6340000.0,
                "discount_total": 634000.0,
                "net_revenue": 5706000.0,
                "tax_amount": 456480.0,
                "gross_revenue": 6162480.0,
                "adr": 1000000.0,
                "revpar": 300000.0,
            },
        )
        self.assertEqual(len(r02["series"]), 1)
        self.assertEqual(r02["series"][0]["gross_revenue"], 6162480.0)

        # R03: billed 6,162,480; collected 6,162,480 (CASH 3M + TRANSFER 3,162,480); A/R 0; open folio 2,500,000
        r03 = self.client.get(
            "/api/v1/reports/r03-billing-cashflow", params=p_dec, headers=self.admin_headers
        ).json()
        self.assertEqual(
            r03["summary"],
            {
                "billed_gross_total": 6162480.0,
                "collected_total": 6162480.0,
                "outstanding_ar_balance": 0.0,
                "unbilled_open_folio_total": 2500000.0,
            },
        )
        methods = {m["method"]: m["amount"] for m in r03["collections_by_method"]}
        self.assertEqual(methods["CASH"], 3000000.0)
        self.assertEqual(methods["TRANSFER"], 3162480.0)
        self.assertEqual(methods["CARD"], 0.0)

        # R04 ([2026-11-01, 2026-12-09)): 3 reservations, lead_time 14.00, ALOS 2.75
        r04 = self.client.get(
            "/api/v1/reports/r04-booking-funnel",
            params={"from_date": "2026-11-01", "to_date": "2026-12-09"},
            headers=self.admin_headers,
        ).json()
        self.assertEqual(r04["summary"]["total_reservations"], 3)
        self.assertEqual(r04["summary"]["cancellation_rate_pct"], 0.0)
        self.assertEqual(r04["summary"]["no_show_rate_pct"], 0.0)
        self.assertEqual(r04["summary"]["avg_lead_time_days"], 14.0)
        self.assertEqual(r04["summary"]["avg_length_of_stay_nights"], 2.75)

        # R05: 3 orders, 2 completed, 1 in_progress, 340k sales, 22.50 min SLA, 100.00% attach rate
        r05 = self.client.get(
            "/api/v1/reports/r05-services", params=p_dec, headers=self.admin_headers
        ).json()
        self.assertEqual(
            r05["summary"],
            {
                "total_orders": 3,
                "completed_orders": 2,
                "in_progress_orders": 1,
                "cancelled_orders": 0,
                "total_service_sales": 340000.0,
                "avg_fulfillment_minutes": 22.5,
                "service_attach_rate_pct": 100.0,
            },
        )

        # R06: HK 2 active / 1 completed / 50% / 40 min; Maint 1 closed / MTTR 2.00 hr; CSAT 1 review / 4.00
        r06 = self.client.get(
            "/api/v1/reports/r06-operations-csat", params=p_dec, headers=self.admin_headers
        ).json()
        self.assertEqual(r06["housekeeping"]["total_active_tasks"], 2)
        self.assertEqual(r06["housekeeping"]["completed_tasks"], 1)
        self.assertEqual(r06["housekeeping"]["completion_rate_pct"], 50.0)
        self.assertEqual(r06["housekeeping"]["avg_turnaround_minutes"], 40.0)
        self.assertEqual(r06["maintenance"]["total_tickets"], 1)
        self.assertEqual(r06["maintenance"]["resolved_or_closed"], 1)
        self.assertEqual(r06["maintenance"]["mttr_hours"], 2.0)
        self.assertEqual(r06["guest_satisfaction"]["review_count"], 1)
        self.assertEqual(r06["guest_satisfaction"]["avg_rating"], 4.0)

        # Alias /api/reports/... works identically
        alias_r01 = self.client.get(
            "/api/reports/r01-occupancy", params=p_dec, headers=self.admin_headers
        )
        self.assertEqual(alias_r01.status_code, 200)
        self.assertEqual(alias_r01.json()["summary"]["occupancy_rate_pct"], 30.0)

    def test_pagination_and_large_deterministic_dataset(self):
        gen_file = SEEDS_DIR / "07_deterministic_generator.sql"
        s01 = SEEDS_DIR / "01_master_seed.sql"
        v001 = MIGRATIONS_DIR / "V001__init_hms_schema.sql"
        v002 = MIGRATIONS_DIR / "V002__hardening_constraints.sql"
        if gen_file.is_file() and s01.is_file() and v001.is_file():
            # Run on a fresh schema with Trang's 60-room / 300-reservation deterministic dataset!
            gen_schema = "hms_w5_gen_" + uuid4().hex
            admin = psycopg.connect(TEST_DATABASE_URL, autocommit=True)
            self.addCleanup(admin.close)
            admin.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(gen_schema)))
            self.addCleanup(
                lambda: admin.execute(
                    sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(gen_schema))
                )
            )
            gen_url = make_conninfo(
                TEST_DATABASE_URL, options=f"-csearch_path={gen_schema},public"
            )
            with psycopg.connect(gen_url) as conn:
                conn.execute(_strip_tx_wrappers(v001.read_text(encoding="utf-8-sig")))
                if v002.is_file():
                    conn.execute(_strip_tx_wrappers(v002.read_text(encoding="utf-8-sig")))
                conn.execute(_strip_tx_wrappers(s01.read_text(encoding="utf-8-sig")))
                conn.execute(_strip_tx_wrappers(gen_file.read_text(encoding="utf-8-sig")))

            with TestClient(
                create_app(Settings(database_url=gen_url, auth_secret=SECRET))
            ) as gen_client:
                hdr = self._auth_for(1)
                p1 = gen_client.get(
                    "/api/reservations", params={"limit": 15, "offset": 0}, headers=hdr
                ).json()
                p2 = gen_client.get(
                    "/api/reservations", params={"limit": 15, "offset": 15}, headers=hdr
                ).json()
                self.assertEqual(len(p1), 15)
                self.assertEqual(len(p2), 15)
                self.assertTrue(
                    {r["reservation_id"] for r in p1}.isdisjoint(
                        {r["reservation_id"] for r in p2}
                    )
                )

                for path in REPORT_ENDPOINTS:
                    rep = gen_client.get(
                        path,
                        params={"from_date": "2023-01-01", "to_date": "2023-02-01"},
                        headers=hdr,
                    )
                    self.assertEqual(rep.status_code, 200, f"{path}: {rep.text}")
        else:
            # Fallback pagination check on the built-in fixture
            p1 = self.client.get(
                "/api/reservations", params={"limit": 2, "offset": 0}, headers=self.admin_headers
            ).json()
            p2 = self.client.get(
                "/api/reservations", params={"limit": 2, "offset": 2}, headers=self.admin_headers
            ).json()
            self.assertEqual(len(p1), 2)
            self.assertGreaterEqual(len(p2), 1)
            self.assertTrue(
                {r["reservation_id"] for r in p1}.isdisjoint({r["reservation_id"] for r in p2})
            )


if __name__ == "__main__":
    unittest.main()
