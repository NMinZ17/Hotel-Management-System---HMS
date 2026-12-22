"""Week 6 release verification: integration fixes, clean-install 3-role walkthrough & DB integrity.

Run from backend/:
    python -m unittest tests.test_week6_release -v
"""

from datetime import date, timedelta
import os
from pathlib import Path
import unittest
from uuid import uuid4

from fastapi.testclient import TestClient
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app.config import Settings
from app.main import create_app
from scripts.seed_demo_accounts import init_demo_passwords

TEST_DATABASE_URL = os.environ.get("HMS_TEST_DATABASE_URL", "")
REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = REPO_ROOT / "database" / "schema.sql"
MIGRATIONS_DIR = Path(
    os.environ.get("HMS_TEST_MIGRATIONS_DIR", str(REPO_ROOT / "database" / "migrations"))
)
SEEDS_DIR = Path(
    os.environ.get("HMS_TEST_SEEDS_DIR", str(REPO_ROOT / "database" / "seeds"))
)
SECRET = "test-week6-release-secret-" + "r" * 32
UNAVAILABLE = "postgresql://u_w6:p_w6@127.0.0.1:1/hms_w6?connect_timeout=1"

FALLBACK_HARDENING = """
ALTER TABLE role ALTER COLUMN code TYPE VARCHAR(15);
ALTER TABLE guest ALTER COLUMN full_name SET NOT NULL, ALTER COLUMN phone SET NOT NULL;
ALTER TABLE stay ALTER COLUMN checked_in_by SET NOT NULL;
ALTER TABLE stay ADD CONSTRAINT uq_stay_res UNIQUE (reservation_id);
ALTER TABLE folio ADD CONSTRAINT uq_folio_stay UNIQUE (stay_id);
ALTER TABLE folio_item ADD CONSTRAINT ck_fi_price CHECK (
    (entry_type IN ('CHARGE', 'TAX') AND unit_price >= 0)
    OR (entry_type = 'DISCOUNT' AND unit_price <= 0)
    OR (entry_type = 'ADJUSTMENT')
);
CREATE UNIQUE INDEX uq_fi_source ON folio_item(folio_id, source_key) WHERE source_key IS NOT NULL;
CREATE UNIQUE INDEX uq_soi_fi ON service_order_item(folio_item_id) WHERE folio_item_id IS NOT NULL;
CREATE UNIQUE INDEX uq_pay_ref ON payment(transaction_ref) WHERE transaction_ref IS NOT NULL;
ALTER TABLE housekeeping_task ALTER COLUMN scheduled_at SET NOT NULL;
ALTER TABLE maintenance_ticket ALTER COLUMN reported_by SET NOT NULL;
ALTER TABLE guest_review ADD CONSTRAINT uq_review_stay_guest UNIQUE (stay_id, guest_id);
"""

FALLBACK_DEMO_SEED = """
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
(202, 3, '202', 2, 'CLEAN', 'OK', TRUE);

INSERT INTO role (role_id, code, name) VALUES
(1, 'ADMIN',        'Quan tri'),
(2, 'RECEPTION',    'Le tan'),
(3, 'GUEST',        'Khach'),
(4, 'HOUSEKEEPING', 'Buong phong'),
(5, 'MAINTENANCE',  'Ky thuat');

INSERT INTO app_user (user_id, email, password_hash, is_active, created_at) VALUES
(1, 'admin@hms.example',      'demo_hash', TRUE, now()),
(2, 'letan@hms.example',      'demo_hash', TRUE, now()),
(3, 'khach1@hms.example',     'demo_hash', TRUE, now()),
(4, 'buongphong@hms.example', 'demo_hash', TRUE, now()),
(5, 'kythuat@hms.example',    'demo_hash', TRUE, now());

INSERT INTO user_role (user_id, role_id) VALUES (1,1),(2,2),(3,3),(4,4),(5,5);

INSERT INTO employee (employee_id, user_id, full_name, job_title, is_active) VALUES
(1, 1, 'Nguyen Van Quan', 'Manager',      TRUE),
(2, 2, 'Tran Thi Le',     'Receptionist', TRUE),
(3, 4, 'Le Thi Hoa',      'Housekeeper',  TRUE),
(4, 5, 'Pham Van Ky',     'Technician',   TRUE);

INSERT INTO guest (guest_id, user_id, full_name, phone, email) VALUES
(1, 3, 'Pham Thu Ha', '0900000001', 'ha@example.com');

INSERT INTO service (service_id, name, category, unit_price, is_active) VALUES
(1, 'Giat ui', 'LAUNDRY',  50000.00, TRUE),
(2, 'An sang', 'FOOD',    120000.00, TRUE);

INSERT INTO discount (discount_id, code, discount_type, value, valid_from, valid_to, is_active) VALUES
(1, 'WELCOME10', 'PERCENT', 10.00, '2026-01-01', '2028-12-31', TRUE);
"""


def future(days: int) -> date:
    return date.today() + timedelta(days=days)


def _strip_tx_wrappers(script: str) -> str:
    lines = []
    for line in script.splitlines():
        s = line.strip().upper()
        if s in ("BEGIN;", "COMMIT;", "CREATE EXTENSION IF NOT EXISTS BTREE_GIST;"):
            continue
        lines.append(line)
    return "\n".join(lines)


class Week6ReleaseWithoutDbTests(unittest.TestCase):
    def test_v1_health_alias_and_release_version(self):
        with TestClient(
            create_app(Settings(database_url=UNAVAILABLE, auth_secret=SECRET))
        ) as client:
            for path in ("/api/health", "/api/v1/health"):
                r = client.get(path)
                self.assertEqual(r.status_code, 200)
                self.assertEqual(r.json(), {"status": "ok", "service": "hms-api"})
            spec = client.get("/openapi.json").json()
            self.assertEqual(spec["info"]["version"], "1.0.0")


@unittest.skipUnless(TEST_DATABASE_URL, "Set HMS_TEST_DATABASE_URL for PostgreSQL cases.")
class PostgreSqlWeek6ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.schema = "hms_w6_rel_" + uuid4().hex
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

        with psycopg.connect(self.url) as conn:
            if v001.is_file():
                conn.execute(_strip_tx_wrappers(v001.read_text(encoding="utf-8-sig")))
                if v002.is_file():
                    conn.execute(_strip_tx_wrappers(v002.read_text(encoding="utf-8-sig")))
            else:
                conn.execute(SCHEMA_PATH.read_text(encoding="utf-8-sig"))
                conn.execute(FALLBACK_HARDENING)

            if s01.is_file() and s02.is_file():
                conn.execute(_strip_tx_wrappers(s01.read_text(encoding="utf-8-sig")))
                conn.execute(_strip_tx_wrappers(s02.read_text(encoding="utf-8-sig")))
                # Ensure WELCOME10 covers dynamic future() test dates after Dec 31, 2026
                conn.execute("UPDATE discount SET valid_to = '2028-12-31' WHERE code = 'WELCOME10'")
            else:
                conn.execute(FALLBACK_DEMO_SEED)

        self.client = TestClient(create_app(Settings(database_url=self.url, auth_secret=SECRET)))
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)

    def _login(self, email: str, password: str = "DemoPass2026!") -> dict[str, str]:
        r = self.client.post("/api/auth/login", json={"email": email, "password": password})
        self.assertEqual(r.status_code, 200, f"{email}: {r.text}")
        return {"Authorization": "Bearer " + r.json()["access_token"]}

    def scalar(self, query: str, *params):
        with psycopg.connect(self.url) as conn:
            return conn.execute(query, params).fetchone()[0]

    def test_clean_install_three_roles_three_flows_and_db_integrity(self):
        # 1. Verify all 28 tables exist in fresh install
        table_count = self.scalar(
            "SELECT COUNT(*) FROM information_schema.tables "
            "WHERE table_schema = %s AND table_type = 'BASE TABLE'",
            self.schema,
        )
        self.assertEqual(table_count, 28)

        # 2. Seeded demo_hash cannot log in before explicit bootstrap
        pre = self.client.post(
            "/api/auth/login", json={"email": "admin@hms.example", "password": "demo_hash"}
        )
        self.assertEqual(pre.status_code, 401)

        with psycopg.connect(self.url) as conn:
            updated = init_demo_passwords(conn, "DemoPass2026!")
        self.assertEqual(len(updated), 5)

        admin_hdr = self._login("admin@hms.example")
        reception_hdr = self._login("letan@hms.example")
        hk_hdr = self._login("buongphong@hms.example")
        tech_hdr = self._login("kythuat@hms.example")
        guest_hdr = self._login("khach1@hms.example")

        # 3. Test cancel with optional {"reason": "..."} from MyReservationsPage
        temp_book = self.client.post(
            "/api/reservations",
            headers=guest_hdr,
            json={"room_type_id": 1, "check_in": str(future(25)), "check_out": str(future(27)), "adults": 2},
        )
        self.assertEqual(temp_book.status_code, 201, temp_book.text)
        temp_rid = temp_book.json()["reservation_id"]
        cancel_res = self.client.post(
            f"/api/reservations/{temp_rid}/cancel",
            headers=guest_hdr,
            json={"reason": "Doi lich cong tac"},
        )
        self.assertEqual(cancel_res.status_code, 200, cancel_res.text)
        self.assertEqual(
            self.scalar(
                "SELECT details->>'reason' FROM audit_event "
                "WHERE reservation_id = %s AND action = 'RESERVATION_CANCELLED'",
                temp_rid,
            ),
            "Doi lich cong tac",
        )

        # 4. Flow 1 + Flow 2: Guest books -> Reception checks in -> Guest orders service ->
        #    Housekeeping claims & completes -> Reception bills, collects CARD + CASH, checks out ->
        #    Guest posts 5-star review.
        ci_date, co_date = future(30), future(32)
        book = self.client.post(
            "/api/reservations",
            headers=guest_hdr,
            json={
                "room_type_id": 1,
                "check_in": str(ci_date),
                "check_out": str(co_date),
                "adults": 2,
                "discount_code": "WELCOME10",
            },
        )
        self.assertEqual(book.status_code, 201, book.text)
        rid = book.json()["reservation_id"]

        stay = self.client.post(
            f"/api/reservations/{rid}/check-in", headers=reception_hdr
        )
        self.assertEqual(stay.status_code, 200, stay.text)
        stay_id = stay.json()["stay_id"]
        folio_id = stay.json()["folio_id"]
        room_id = stay.json()["rooms"][0]["room_id"]

        svc_ord = self.client.post(
            "/api/service-orders",
            headers=guest_hdr,
            json={"stay_id": stay_id, "service_id": 1, "quantity": 2},
        )
        self.assertEqual(svc_ord.status_code, 201, svc_ord.text)
        oid = svc_ord.json()["service_order_id"]

        self.assertEqual(
            self.client.post(f"/api/service-orders/{oid}/claim", headers=hk_hdr).status_code, 200
        )
        self.assertEqual(
            self.client.post(f"/api/service-orders/{oid}/complete", headers=hk_hdr).status_code, 200
        )

        inv = self.client.post(
            f"/api/folios/{folio_id}/invoices", headers=reception_hdr
        ).json()
        inv_id = inv["invoice_id"]
        # 2 nights * 800k + 2 * 50k = 1,700,000; WELCOME10 = 170,000; net = 1,530,000; VAT 8% = 122,400; gross = 1,652,400
        self.assertEqual(inv["gross_total"], "1652400.00")

        p_card = self.client.post(
            f"/api/invoices/{inv_id}/payments",
            headers=reception_hdr,
            json={"amount": "1000000.00", "method": "CARD", "transaction_ref": "POS-W6-0001"},
        )
        self.assertEqual(p_card.status_code, 200, p_card.text)
        p_cash = self.client.post(
            f"/api/invoices/{inv_id}/payments",
            headers=reception_hdr,
            json={"amount": "652400.00", "method": "CASH"},
        )
        self.assertEqual(p_cash.status_code, 200, p_cash.text)
        self.assertEqual(p_cash.json()["invoice"]["status"], "PAID")

        co = self.client.post(f"/api/stays/{stay_id}/check-out", headers=reception_hdr)
        self.assertEqual(co.status_code, 200, co.text)
        hk_task_id = co.json()["housekeeping_task_ids"][0]

        rev = self.client.post(
            "/api/reviews",
            headers=guest_hdr,
            json={"stay_id": stay_id, "rating": 5, "comment": "Trai nghiem tuyet voi"},
        )
        self.assertEqual(rev.status_code, 201, rev.text)

        # 5. Flow 3: Housekeeping cleans post-checkout room + Maintenance opens/closes ticket + Admin checks R01-R06
        hk_emp_id = self.client.get("/api/auth/me", headers=hk_hdr).json()["employee_id"]
        tech_emp_id = self.client.get("/api/auth/me", headers=tech_hdr).json()["employee_id"]

        self.assertEqual(
            self.client.post(
                f"/api/housekeeping-tasks/{hk_task_id}/assign",
                headers=reception_hdr,
                json={"assigned_to": hk_emp_id},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/api/housekeeping-tasks/{hk_task_id}/complete", headers=hk_hdr).status_code,
            200,
        )
        self.assertEqual(
            self.scalar("SELECT housekeeping_status FROM room WHERE room_id = %s", room_id), "CLEAN"
        )

        mt = self.client.post(
            "/api/maintenance-tickets",
            headers=reception_hdr,
            json={"room_id": room_id, "description": "Thay bong den", "assigned_to": tech_emp_id},
        )
        self.assertEqual(mt.status_code, 201, mt.text)
        tid = mt.json()["ticket_id"]
        self.assertEqual(
            self.client.post(f"/api/maintenance-tickets/{tid}/resolve", headers=tech_hdr).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/api/maintenance-tickets/{tid}/close", headers=tech_hdr).status_code,
            200,
        )
        self.assertEqual(
            self.scalar("SELECT maintenance_status FROM room WHERE room_id = %s", room_id), "OK"
        )

        today_str = date.today().isoformat()
        tomorrow_str = (date.today() + timedelta(days=1)).isoformat()
        for code_path in (
            "r01-occupancy",
            "r02-revenue",
            "r03-billing-cashflow",
            "r04-booking-funnel",
            "r05-services",
            "r06-operations-csat",
        ):
            rep = self.client.get(
                f"/api/v1/reports/{code_path}",
                params={"from_date": today_str, "to_date": tomorrow_str},
                headers=admin_hdr,
            )
            self.assertEqual(rep.status_code, 200, f"{code_path}: {rep.text}")

        # 6. Execute Trang's week6_acceptance_and_durability.sql P2 + P4 integrity assertions
        self.assertEqual(
            self.scalar(
                "SELECT COUNT(*) FROM reservation_room rr "
                "LEFT JOIN reservation r ON r.reservation_id = rr.reservation_id "
                "WHERE r.reservation_id IS NULL"
            ),
            0,
        )
        self.assertEqual(
            self.scalar(
                "SELECT COUNT(*) FROM folio_item fi "
                "LEFT JOIN folio f ON f.folio_id = fi.folio_id WHERE f.folio_id IS NULL"
            ),
            0,
        )
        self.assertEqual(
            self.scalar(
                "SELECT COUNT(*) FROM folio f JOIN stay s ON s.stay_id = f.stay_id "
                "WHERE s.status = 'CHECKED_OUT' AND f.status = 'OPEN'"
            ),
            0,
        )
        self.assertEqual(
            self.scalar(
                "SELECT COUNT(*) FROM ("
                "  SELECT folio_item_id FROM service_order_item "
                "  WHERE folio_item_id IS NOT NULL GROUP BY folio_item_id HAVING COUNT(*) > 1"
                ") dup"
            ),
            0,
        )
        self.assertEqual(
            self.scalar(
                """
                WITH paid_sum AS (
                    SELECT invoice_id, SUM(amount) AS total_paid FROM payment GROUP BY invoice_id
                )
                SELECT COUNT(*)
                FROM invoice i
                LEFT JOIN paid_sum ps ON ps.invoice_id = i.invoice_id
                WHERE i.status = 'PAID'
                  AND (i.subtotal - i.discount_total + i.tax_amount) <> COALESCE(ps.total_paid, 0.00)
                """
            ),
            0,
        )


if __name__ == "__main__":
    unittest.main()
