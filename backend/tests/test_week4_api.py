"""Week 4 API tests: services (T06/T08), housekeeping/maintenance independence, reviews and RBAC (T07).

Run from backend/:
    python -m unittest tests.test_week4_api -v
"""

import os
import unittest
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app.config import Settings
from app.main import create_app
from app.security import hash_password

TEST_DATABASE_URL = os.environ.get("HMS_TEST_DATABASE_URL", "")
REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = REPO_ROOT / "database" / "schema.sql"
MIGRATIONS_DIR = Path(
    os.environ.get("HMS_TEST_MIGRATIONS_DIR", str(REPO_ROOT / "database" / "migrations"))
)
SECRET = "test-week4-secret-" + "z" * 32
UNAVAILABLE = "postgresql://u_w4:p_w4@127.0.0.1:1/hms_w4?connect_timeout=1"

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
ALTER TABLE housekeeping_task ALTER COLUMN scheduled_at SET NOT NULL;
ALTER TABLE maintenance_ticket ALTER COLUMN reported_by SET NOT NULL;
ALTER TABLE guest_review ADD CONSTRAINT uq_review_stay_guest UNIQUE (stay_id, guest_id);
"""

SEED = """
INSERT INTO hotel (hotel_id, name, address, phone, timezone)
VALUES (1, 'HMS Test Hotel', '1 Demo St', '0240000000', 'Asia/Ho_Chi_Minh');

INSERT INTO room_type (room_type_id, name, max_guests, base_price, is_active) VALUES
(1, 'Standard', 2,  800000.00, TRUE),
(2, 'Deluxe',   3, 1200000.00, TRUE);

INSERT INTO room (room_id, room_type_id, room_number, floor, housekeeping_status, maintenance_status, is_active) VALUES
(101, 1, '101', 1, 'CLEAN', 'OK', TRUE),
(102, 1, '102', 1, 'CLEAN', 'OK', TRUE),
(201, 2, '201', 2, 'CLEAN', 'OK', TRUE);

INSERT INTO role (role_id, code, name) VALUES
(1, 'ADMIN',        'Quan tri'),
(2, 'RECEPTION',    'Le tan'),
(3, 'GUEST',        'Khach'),
(4, 'HOUSEKEEPING', 'Buong phong'),
(5, 'MAINTENANCE',  'Ky thuat');

INSERT INTO app_user (user_id, email, password_hash, is_active, created_at) VALUES
(1, 'admin@hms.example',  '__HASH__', TRUE, now()),
(2, 'letan@hms.example',  '__HASH__', TRUE, now()),
(3, 'hk1@hms.example',    '__HASH__', TRUE, now()),
(4, 'hk2@hms.example',    '__HASH__', TRUE, now()),
(5, 'tech1@hms.example',  '__HASH__', TRUE, now());

INSERT INTO user_role (user_id, role_id) VALUES
(1, 1), (2, 2), (3, 4), (4, 4), (5, 5);

INSERT INTO employee (employee_id, user_id, full_name, job_title, is_active) VALUES
(1, 1, 'Nguyen Van Quan', 'Manager',      TRUE),
(2, 2, 'Tran Thi Le',     'Receptionist', TRUE),
(3, 3, 'Le Thi Buong 1',  'Housekeeper',  TRUE),
(4, 4, 'Pham Van Buong 2','Housekeeper',  TRUE),
(5, 5, 'Hoang Ky Thuat',  'Technician',   TRUE);

INSERT INTO discount (discount_id, code, discount_type, value, valid_from, valid_to, is_active) VALUES
(1, 'WELCOME10', 'PERCENT', 10.00, '2026-01-01', '2028-12-31', TRUE);

INSERT INTO service (service_id, name, category, unit_price, is_active) VALUES
(1, 'Giat ui', 'LAUNDRY',   50000.00, TRUE),
(2, 'An sang', 'FOOD',     120000.00, TRUE),
(3, 'Minibar', 'BEVERAGE',  80000.00, TRUE),
(4, 'Spa cu',  'SPA',      300000.00, FALSE);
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


class Week4WithoutDbTests(unittest.TestCase):
    def client(self):
        return TestClient(create_app(Settings(database_url=UNAVAILABLE, auth_secret=SECRET)))

    def test_protected_week4_routes_require_token_and_cors_allows_patch(self):
        with self.client() as client:
            for method, path, body in (
                ("GET", "/api/reservations", None),
                ("GET", "/api/service-orders", None),
                ("POST", "/api/service-orders", {"stay_id": 1, "service_id": 1, "quantity": 1}),
                ("POST", "/api/service-orders/1/claim", None),
                ("POST", "/api/service-orders/1/complete", None),
                ("GET", "/api/housekeeping-tasks", None),
                ("PATCH", "/api/rooms/101/housekeeping-status", {"housekeeping_status": "CLEAN"}),
                ("GET", "/api/maintenance-tickets", None),
                ("POST", "/api/reviews", {"stay_id": 1, "rating": 5}),
            ):
                with self.subTest(method=method, path=path):
                    self.assertEqual(client.request(method, path, json=body).status_code, 401)

            preflight = client.options(
                "/api/rooms/101/housekeeping-status",
                headers={
                    "Origin": "http://localhost:5173",
                    "Access-Control-Request-Method": "PATCH",
                },
            )
            self.assertEqual(preflight.status_code, 200)
            self.assertIn("PATCH", preflight.headers.get("access-control-allow-methods", ""))

            openapi = client.get("/openapi.json")
            self.assertEqual(openapi.status_code, 200)
            paths = openapi.json()["paths"]
            self.assertIn("/api/service-orders/{order_id}/complete", paths)
            self.assertIn("/api/housekeeping-tasks/{task_id}/complete", paths)
            self.assertIn("/api/maintenance-tickets/{ticket_id}/close", paths)
            self.assertIn("/api/reviews", paths)


@unittest.skipUnless(TEST_DATABASE_URL, "Set HMS_TEST_DATABASE_URL for PostgreSQL cases.")
class PostgreSqlWeek4Tests(unittest.TestCase):
    def setUp(self):
        self.schema = "hms_w4_test_" + uuid4().hex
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
        seed_sql = SEED.replace("__HASH__", hash_password("staffpass1"))
        with psycopg.connect(self.url) as conn:
            if v001.is_file():
                conn.execute(_strip_tx_wrappers(v001.read_text(encoding="utf-8-sig")))
                if v002.is_file():
                    conn.execute(_strip_tx_wrappers(v002.read_text(encoding="utf-8-sig")))
            else:
                conn.execute(SCHEMA_PATH.read_text(encoding="utf-8-sig"))
                conn.execute(FALLBACK_HARDENING)
            conn.execute(seed_sql)

        self.client = TestClient(create_app(Settings(database_url=self.url, auth_secret=SECRET)))
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)

        self.admin = self._login("admin@hms.example")
        self.reception = self._login("letan@hms.example")
        self.hk1 = self._login("hk1@hms.example")  # employee_id = 3
        self.hk2 = self._login("hk2@hms.example")  # employee_id = 4
        self.tech = self._login("tech1@hms.example")  # employee_id = 5

    def _login(self, email: str, password: str = "staffpass1") -> dict[str, str]:
        r = self.client.post("/api/auth/login", json={"email": email, "password": password})
        self.assertEqual(r.status_code, 200, r.text)
        return {"Authorization": "Bearer " + r.json()["access_token"]}

    def register_guest(self, email="g1@example.com") -> dict[str, str]:
        r = self.client.post(
            "/api/auth/register",
            json={
                "email": email,
                "password": "password123",
                "full_name": "Khach Luu Tru",
                "phone": "0901234567",
            },
        )
        self.assertEqual(r.status_code, 201, r.text)
        return self._login(email, "password123")

    def scalar(self, query: str, *params):
        with psycopg.connect(self.url) as conn:
            return conn.execute(query, params).fetchone()[0]

    def _book_and_checkin(self, guest_headers, discount_code=None):
        payload = {
            "room_type_id": 1,
            "check_in": str(future(2)),
            "check_out": str(future(4)),
            "adults": 2,
        }
        if discount_code:
            payload["discount_code"] = discount_code
        res = self.client.post("/api/reservations", headers=guest_headers, json=payload).json()
        stay = self.client.post(
            f"/api/reservations/{res['reservation_id']}/check-in", headers=self.reception
        ).json()
        return res, stay

    # ---- T06, T07, T08: Service orders, charge idempotency, rollback & post-close guard ----
    def test_t06_t07_t08_service_order_flow_idempotency_rollback_and_post_close(self):
        g1 = self.register_guest("g1@example.com")
        g2 = self.register_guest("g2@example.com")
        res, stay = self._book_and_checkin(g1, discount_code="WELCOME10")
        stay_id, folio_id = stay["stay_id"], stay["folio_id"]

        # Catalog hides inactive services by default
        catalog = self.client.get("/api/services").json()
        self.assertEqual([s["service_id"] for s in catalog], [1, 2, 3])

        # Staff reservation search returns stay_id & folio_id; guest is forbidden (403)
        self.assertEqual(self.client.get("/api/reservations", headers=g1).status_code, 403)
        staff_res_list = self.client.get("/api/reservations", headers=self.reception).json()
        self.assertEqual(staff_res_list[0]["stay_id"], stay_id)
        self.assertEqual(staff_res_list[0]["folio_id"], folio_id)

        # Guest 1 orders Laundry x2 via Guest UI payload {stay_id, service_id, quantity}
        created = self.client.post(
            "/api/service-orders",
            headers=g1,
            json={"stay_id": stay_id, "service_id": 1, "quantity": 2, "note": "Giat nhanh"},
        )
        self.assertEqual(created.status_code, 201, created.text)
        oid = created.json()["service_order_id"]
        self.assertEqual(created.json()["status"], "PENDING")
        self.assertIsNone(created.json()["folio_item_id"])

        # T07: Guest 2 cannot see or order on Guest 1's stay
        self.assertEqual(self.client.get("/api/service-orders", headers=g2).json(), [])
        self.assertEqual(
            self.client.post(
                "/api/service-orders",
                headers=g2,
                json={"stay_id": stay_id, "service_id": 1, "quantity": 1},
            ).status_code,
            404,
        )

        # Unassigned complete rejected (409 ORDER_UNASSIGNED)
        self.assertEqual(
            self.client.post(f"/api/service-orders/{oid}/complete", headers=self.hk1).status_code,
            409,
        )

        # hk1 claims the order -> IN_PROGRESS, assigned_to = 3
        claimed = self.client.post(f"/api/service-orders/{oid}/claim", headers=self.hk1)
        self.assertEqual(claimed.status_code, 200, claimed.text)
        self.assertEqual(claimed.json()["status"], "IN_PROGRESS")
        self.assertEqual(claimed.json()["assigned_to"], 3)

        # T07: hk2 (not assigned, non-supervisor) cannot claim, reassign, complete, or cancel!
        self.assertEqual(
            self.client.post(f"/api/service-orders/{oid}/claim", headers=self.hk2).status_code, 403
        )
        self.assertEqual(
            self.client.post(
                f"/api/service-orders/{oid}/assign", headers=self.hk2, json={"assigned_to": 4}
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(f"/api/service-orders/{oid}/complete", headers=self.hk2).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(f"/api/service-orders/{oid}/cancel", headers=self.hk2).status_code,
            403,
        )

        # T06 Part B: Force failure when writing folio_item -> status MUST rollback to IN_PROGRESS!
        with psycopg.connect(self.url) as conn:
            conn.execute(
                f"""
                CREATE OR REPLACE FUNCTION {self.schema}.fail_fi() RETURNS trigger AS $$
                BEGIN
                    RAISE EXCEPTION 'simulated charge posting failure';
                END;
                $$ LANGUAGE plpgsql;
                CREATE TRIGGER trg_fail_fi BEFORE INSERT ON {self.schema}.folio_item
                FOR EACH ROW EXECUTE FUNCTION {self.schema}.fail_fi();
                """
            )
        failed_complete = self.client.post(f"/api/service-orders/{oid}/complete", headers=self.hk1)
        self.assertEqual(failed_complete.status_code, 503)
        self.assertEqual(
            self.scalar("SELECT status FROM service_order WHERE service_order_id = %s", oid),
            "IN_PROGRESS",
        )
        self.assertIsNone(
            self.scalar("SELECT folio_item_id FROM service_order_item WHERE service_order_id = %s", oid)
        )
        with psycopg.connect(self.url) as conn:
            conn.execute(f"DROP TRIGGER trg_fail_fi ON {self.schema}.folio_item")

        # T06 Part A: Complete succeeds once and syncs WELCOME10 discount; repeating complete posts NO duplicate!
        c1 = self.client.post(f"/api/service-orders/{oid}/complete", headers=self.hk1)
        self.assertEqual(c1.status_code, 200, c1.text)
        self.assertEqual(c1.json()["status"], "COMPLETED")
        self.assertIsNotNone(c1.json()["folio_item_id"])
        self.assertTrue(c1.json()["source_key"].startswith("SOI:"))
        fi_count_after_first = self.scalar(
            "SELECT count(*) FROM folio_item WHERE folio_id = %s", folio_id
        )

        c2 = self.client.post(f"/api/service-orders/{oid}/complete", headers=self.hk1)
        self.assertEqual(c2.status_code, 200)
        self.assertEqual(
            self.scalar("SELECT count(*) FROM folio_item WHERE folio_id = %s", folio_id),
            fi_count_after_first,
        )
        self.assertEqual(
            self.scalar("SELECT count(*) FROM audit_event WHERE action = 'SERVICE_ORDER_COMPLETED'"),
            1,
        )

        # Room 2 nights * 800k = 1,600,000 + Laundry 2 * 50k = 100,000 -> subtotal 1,700,000; WELCOME10 = 170,000
        folio = self.client.get(f"/api/folios/{folio_id}", headers=g1).json()
        self.assertEqual(folio["subtotal"], "1700000.00")
        self.assertEqual(folio["discount_total"], "170000.00")

        # Pay & check-out to close folio, then verify T08 (no new order or charge after close!)
        inv = self.client.post(f"/api/folios/{folio_id}/invoices", headers=self.reception).json()
        self.client.post(
            f"/api/invoices/{inv['invoice_id']}/payments",
            headers=self.reception,
            json={"amount": inv["gross_total"], "method": "CASH"},
        )
        co = self.client.post(f"/api/stays/{stay_id}/check-out", headers=self.reception)
        self.assertEqual(co.status_code, 200, co.text)

        # T08: Ordering a service after check-out / closed folio is rejected with 409 FOLIO_CLOSED
        post_close = self.client.post(
            "/api/service-orders",
            headers=g1,
            json={"stay_id": stay_id, "service_id": 2, "quantity": 1},
        )
        self.assertEqual(post_close.status_code, 409)
        self.assertEqual(post_close.json()["detail"]["code"], "FOLIO_CLOSED")

    # ---- Housekeeping & Maintenance strict independence + T07 ownership ----
    def test_housekeeping_and_maintenance_statuses_stay_strictly_independent(self):
        # Mark room 101 DIRTY via PATCH
        patch_r = self.client.patch(
            "/api/rooms/101/housekeeping-status",
            headers=self.hk1,
            json={"housekeeping_status": "DIRTY"},
        )
        self.assertEqual(patch_r.status_code, 200, patch_r.text)
        self.assertEqual(patch_r.json()["housekeeping_status"], "DIRTY")
        self.assertEqual(patch_r.json()["maintenance_status"], "OK")

        # File an OUT_OF_ORDER maintenance ticket on room 101 -> maintenance_status=OUT_OF_ORDER, housekeeping STAYS DIRTY!
        mt = self.client.post(
            "/api/maintenance-tickets",
            headers=self.reception,
            json={"room_id": 101, "description": "Hong dieu hoa", "assigned_to": 5},
        )
        self.assertEqual(mt.status_code, 201, mt.text)
        tid = mt.json()["ticket_id"]
        self.assertEqual(self.scalar("SELECT housekeeping_status FROM room WHERE room_id = 101"), "DIRTY")
        self.assertEqual(self.scalar("SELECT maintenance_status FROM room WHERE room_id = 101"), "OUT_OF_ORDER")

        # Create & complete housekeeping task on room 101 -> housekeeping becomes CLEAN, maintenance STAYS OUT_OF_ORDER!
        hk = self.client.post(
            "/api/housekeeping-tasks",
            headers=self.reception,
            json={"room_id": 101, "assigned_to": 3},
        ).json()
        task_id = hk["task_id"]

        # T07: hk2 cannot start or complete hk1's task; hk1 cannot start tech's maintenance ticket
        self.assertEqual(
            self.client.post(f"/api/housekeeping-tasks/{task_id}/start", headers=self.hk2).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(f"/api/housekeeping-tasks/{task_id}/complete", headers=self.hk2).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(f"/api/maintenance-tickets/{tid}/start", headers=self.hk1).status_code,
            403,
        )

        self.assertEqual(
            self.client.post(f"/api/housekeeping-tasks/{task_id}/start", headers=self.hk1).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/api/housekeeping-tasks/{task_id}/complete", headers=self.hk1).status_code,
            200,
        )
        self.assertEqual(self.scalar("SELECT housekeeping_status FROM room WHERE room_id = 101"), "CLEAN")
        self.assertEqual(self.scalar("SELECT maintenance_status FROM room WHERE room_id = 101"), "OUT_OF_ORDER")

        # Now mark room 101 DIRTY again, resolve & close maintenance -> maintenance becomes OK, housekeeping STAYS DIRTY!
        self.client.patch(
            "/api/rooms/101/housekeeping-status",
            headers=self.hk1,
            json={"housekeeping_status": "DIRTY"},
        )
        self.assertEqual(
            self.client.post(f"/api/maintenance-tickets/{tid}/start", headers=self.tech).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/maintenance-tickets/{tid}/resolve", headers=self.tech, json={"note": "Da thay"}
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/api/maintenance-tickets/{tid}/close", headers=self.tech).status_code,
            200,
        )
        self.assertEqual(self.scalar("SELECT maintenance_status FROM room WHERE room_id = 101"), "OK")
        self.assertEqual(self.scalar("SELECT housekeeping_status FROM room WHERE room_id = 101"), "DIRTY")

    # ---- Post-checkout guest review rules ----------------------------------
    def test_guest_review_requires_checked_out_and_prevents_duplicates(self):
        g1 = self.register_guest("rev1@example.com")
        g2 = self.register_guest("rev2@example.com")
        _, stay = self._book_and_checkin(g1)
        stay_id, folio_id = stay["stay_id"], stay["folio_id"]

        # Cannot review while still IN_HOUSE
        early = self.client.post(
            "/api/reviews",
            headers=g1,
            json={"stay_id": stay_id, "rating": 5, "comment": "Rat tot"},
        )
        self.assertEqual(early.status_code, 409)
        self.assertEqual(early.json()["detail"]["code"], "STAY_NOT_CHECKED_OUT")

        # Pay & check-out
        inv = self.client.post(f"/api/folios/{folio_id}/invoices", headers=self.reception).json()
        self.client.post(
            f"/api/invoices/{inv['invoice_id']}/payments",
            headers=self.reception,
            json={"amount": inv["gross_total"], "method": "CASH"},
        )
        self.client.post(f"/api/stays/{stay_id}/check-out", headers=self.reception)

        # Other guest cannot review g1's stay (404); staff cannot post review (403)
        self.assertEqual(
            self.client.post("/api/reviews", headers=g2, json={"stay_id": stay_id, "rating": 4}).status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                "/api/reviews", headers=self.reception, json={"stay_id": stay_id, "rating": 4}
            ).status_code,
            403,
        )

        # Owner guest reviews once -> 201; duplicate review -> 409
        ok = self.client.post(
            "/api/reviews",
            headers=g1,
            json={"stay_id": stay_id, "rating": 5, "comment": "Phong sach, phuc vu chu dao."},
        )
        self.assertEqual(ok.status_code, 201, ok.text)
        self.assertEqual(ok.json()["rating"], 5)

        dup = self.client.post(
            "/api/reviews",
            headers=g1,
            json={"stay_id": stay_id, "rating": 4, "comment": "Danh gia lan 2"},
        )
        self.assertEqual(dup.status_code, 409)
        self.assertEqual(dup.json()["detail"]["code"], "REVIEW_ALREADY_EXISTS")

        listed = self.client.get("/api/reviews", params={"stay_id": stay_id}).json()
        self.assertEqual(len(listed), 1)
        self.assertEqual(listed[0]["rating"], 5)


if __name__ == "__main__":
    unittest.main()
