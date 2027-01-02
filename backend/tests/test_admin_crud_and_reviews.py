"""Admin/Staff CRUD management & full Guest Review lifecycle tests.

Run from backend/:
    python -m unittest tests.test_admin_crud_and_reviews -v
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
MIGRATIONS_DIR = REPO_ROOT / "database" / "migrations"
SECRET = "test-admin-crud-secret-" + "a" * 32

SEED = """
INSERT INTO hotel (hotel_id, name, address, phone, timezone)
VALUES (1, 'HMS Test Hotel', '1 Demo St', '0240000000', 'Asia/Ho_Chi_Minh');

INSERT INTO room_type (room_type_id, name, max_guests, base_price, is_active) VALUES
(1, 'Standard', 2,  800000.00, TRUE),
(2, 'Deluxe',   3, 1200000.00, TRUE);

INSERT INTO amenity (amenity_id, name) VALUES
(1, 'Wi-Fi'),
(2, 'TV');

INSERT INTO room (room_id, room_type_id, room_number, floor, housekeeping_status, maintenance_status, is_active) VALUES
(101, 1, '101', 1, 'CLEAN', 'OK', TRUE),
(201, 2, '201', 2, 'CLEAN', 'OK', TRUE);

INSERT INTO room_amenity (room_id, amenity_id) VALUES (101, 1), (101, 2);

INSERT INTO role (role_id, code, name) VALUES
(1, 'ADMIN',        'Quan tri'),
(2, 'RECEPTION',    'Le tan'),
(3, 'GUEST',        'Khach'),
(4, 'HOUSEKEEPING', 'Buong phong'),
(5, 'MAINTENANCE',  'Ky thuat'),
(6, 'ACCOUNTANT',   'Ke toan');

INSERT INTO app_user (user_id, email, password_hash, is_active, created_at) VALUES
(1, 'admin@hms.example', '__HASH__', TRUE, now()),
(2, 'letan@hms.example', '__HASH__', TRUE, now());

INSERT INTO user_role (user_id, role_id) VALUES (1, 1), (2, 2);

INSERT INTO employee (employee_id, user_id, full_name, job_title, is_active) VALUES
(1, 1, 'Nguyen Van Quan', 'Manager',      TRUE),
(2, 2, 'Tran Thi Le',     'Receptionist', TRUE);

INSERT INTO service (service_id, name, category, unit_price, is_active) VALUES
(1, 'Giat ui', 'LAUNDRY', 50000.00, TRUE);
"""


def _strip_tx_control(sql_text: str) -> str:
    return "\n".join(
        line
        for line in sql_text.splitlines()
        if line.strip().upper() not in ("BEGIN;", "COMMIT;")
    )


def _schema_url(base_url: str, schema: str) -> str:
    return make_conninfo(base_url, options=f"-c search_path={schema},public")


@unittest.skipUnless(TEST_DATABASE_URL, "set HMS_TEST_DATABASE_URL for PostgreSQL tests")
class PostgreSqlAdminCrudAndReviewsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.schema = f"hms_crud_{uuid4().hex[:10]}"
        self.db_url = _schema_url(TEST_DATABASE_URL, self.schema)
        self.staff_pw = "StaffPass123!"

        admin = psycopg.connect(TEST_DATABASE_URL, autocommit=True)
        try:
            admin.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
        finally:
            admin.close()

        v1 = MIGRATIONS_DIR / "V001__init_hms_schema.sql"
        v2 = MIGRATIONS_DIR / "V002__hardening_constraints.sql"
        with psycopg.connect(self.db_url) as conn:
            conn.execute(_strip_tx_control(v1.read_text(encoding="utf-8-sig")))
            conn.execute(_strip_tx_control(v2.read_text(encoding="utf-8-sig")))
            conn.execute(SEED.replace("__HASH__", hash_password(self.staff_pw)))

        app = create_app(Settings(database_url=self.db_url, auth_secret=SECRET))
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.client.close()
        admin = psycopg.connect(TEST_DATABASE_URL, autocommit=True)
        try:
            admin.execute(
                sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(self.schema))
            )
        finally:
            admin.close()

    def _login(self, email: str, password: str) -> dict[str, str]:
        r = self.client.post("/api/auth/login", json={"email": email, "password": password})
        self.assertEqual(r.status_code, 200, r.text)
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    def _register_guest(self, email: str, name: str = "Khach Test", phone: str = "0901234567") -> dict[str, str]:
        pw = "GuestPass123!"
        r = self.client.post(
            "/api/auth/register",
            json={"email": email, "password": pw, "full_name": name, "phone": phone},
        )
        self.assertEqual(r.status_code, 201, r.text)
        return self._login(email, pw)

    def test_room_types_rooms_amenities_and_services_crud(self) -> None:
        admin_hdr = self._login("admin@hms.example", self.staff_pw)
        staff_hdr = self._login("letan@hms.example", self.staff_pw)
        guest_hdr = self._register_guest("g1@example.com")

        # RBAC: non-admin cannot mutate catalog
        self.assertEqual(
            self.client.post(
                "/api/room-types",
                json={"name": "Suite", "max_guests": 4, "base_price": "2500000.00"},
                headers=staff_hdr,
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post("/api/amenities", json={"name": "Mini Bar"}, headers=guest_hdr).status_code,
            403,
        )

        # 1. Room Types CRUD
        rt_list = self.client.get("/api/room-types").json()
        self.assertEqual(len(rt_list), 2)
        rt_created = self.client.post(
            "/api/room-types",
            json={"name": "Executive Suite", "max_guests": 4, "base_price": "2500000.00"},
            headers=admin_hdr,
        )
        self.assertEqual(rt_created.status_code, 201, rt_created.text)
        rt_id = rt_created.json()["room_type_id"]

        # Duplicate room type name -> 409
        self.assertEqual(
            self.client.post(
                "/api/room-types",
                json={"name": "executive suite", "max_guests": 2, "base_price": "1000000"},
                headers=admin_hdr,
            ).status_code,
            409,
        )

        rt_upd = self.client.patch(
            f"/api/room-types/{rt_id}",
            json={"base_price": "2800000.00", "max_guests": 5},
            headers=admin_hdr,
        )
        self.assertEqual(rt_upd.status_code, 200)
        self.assertEqual(rt_upd.json()["max_guests"], 5)

        # 2. Amenities CRUD
        am_created = self.client.post("/api/amenities", json={"name": "Bathtub"}, headers=admin_hdr)
        self.assertEqual(am_created.status_code, 201)
        am_id = am_created.json()["amenity_id"]
        am_upd = self.client.patch(f"/api/amenities/{am_id}", json={"name": "Jacuzzi"}, headers=admin_hdr)
        self.assertEqual(am_upd.status_code, 200)
        self.assertEqual(am_upd.json()["name"], "Jacuzzi")

        # 3. Rooms CRUD + Room Amenities
        rm_created = self.client.post(
            "/api/rooms",
            json={
                "room_number": "301",
                "room_type_id": rt_id,
                "floor": 3,
                "amenity_ids": [1, am_id],
            },
            headers=admin_hdr,
        )
        self.assertEqual(rm_created.status_code, 201, rm_created.text)
        room_id = rm_created.json()["room_id"]
        self.assertEqual(rm_created.json()["room_number"], "301")

        # Duplicate room number -> 409
        self.assertEqual(
            self.client.post(
                "/api/rooms",
                json={"room_number": "301", "room_type_id": rt_id, "floor": 3},
                headers=admin_hdr,
            ).status_code,
            409,
        )

        # Cannot delete room type while active room 301 uses it
        self.assertEqual(self.client.delete(f"/api/room-types/{rt_id}", headers=admin_hdr).status_code, 409)

        # Room amenities GET & PUT
        r_ams = self.client.get(f"/api/rooms/{room_id}/amenities")
        self.assertEqual(r_ams.status_code, 200)
        self.assertEqual({a["amenity_id"] for a in r_ams.json()}, {1, am_id})

        put_ams = self.client.put(
            f"/api/rooms/{room_id}/amenities", json={"amenity_ids": [2]}, headers=admin_hdr
        )
        self.assertEqual(put_ams.status_code, 200)
        self.assertEqual([a["amenity_id"] for a in put_ams.json()], [2])

        # Update room & delete room, then delete unused room type & amenity
        rm_upd = self.client.patch(
            f"/api/rooms/{room_id}",
            json={"floor": 4, "housekeeping_status": "INSPECTED"},
            headers=admin_hdr,
        )
        self.assertEqual(rm_upd.status_code, 200)
        self.assertEqual(rm_upd.json()["floor"], 4)

        rm_del = self.client.delete(f"/api/rooms/{room_id}", headers=admin_hdr)
        self.assertEqual(rm_del.status_code, 200)
        self.assertFalse(rm_del.json()["soft_deleted"])

        rt_del = self.client.delete(f"/api/room-types/{rt_id}", headers=admin_hdr)
        self.assertEqual(rt_del.status_code, 200)

        am_del = self.client.delete(f"/api/amenities/{am_id}", headers=admin_hdr)
        self.assertEqual(am_del.status_code, 200)

        # 4. Services Catalog CRUD
        sv_created = self.client.post(
            "/api/services",
            json={"name": "Massage 60p", "category": "SPA", "unit_price": "350000.00"},
            headers=admin_hdr,
        )
        self.assertEqual(sv_created.status_code, 201)
        sv_id = sv_created.json()["service_id"]
        sv_upd = self.client.patch(
            f"/api/services/{sv_id}", json={"unit_price": "400000.00"}, headers=admin_hdr
        )
        self.assertEqual(sv_upd.status_code, 200)
        sv_del = self.client.delete(f"/api/services/{sv_id}", headers=admin_hdr)
        self.assertEqual(sv_del.status_code, 200)

    def test_guests_and_employees_crud(self) -> None:
        admin_hdr = self._login("admin@hms.example", self.staff_pw)
        staff_hdr = self._login("letan@hms.example", self.staff_pw)
        guest_hdr = self._register_guest("g2@example.com")

        # Guest cannot list guests/employees
        self.assertEqual(self.client.get("/api/guests", headers=guest_hdr).status_code, 403)
        self.assertEqual(self.client.get("/api/employees", headers=guest_hdr).status_code, 403)

        # Staff can create, list & update walk-in guest, but cannot delete
        g_create = self.client.post(
            "/api/guests",
            json={"full_name": "Tran Walkin", "phone": "0912345678", "email": "walkin@example.com"},
            headers=staff_hdr,
        )
        self.assertEqual(g_create.status_code, 201)
        gid = g_create.json()["guest_id"]

        g_search = self.client.get("/api/guests", params={"q": "Walkin"}, headers=staff_hdr)
        self.assertEqual(g_search.status_code, 200)
        self.assertEqual(len(g_search.json()), 1)

        g_upd = self.client.patch(
            f"/api/guests/{gid}", json={"full_name": "Tran Walkin Updated"}, headers=staff_hdr
        )
        self.assertEqual(g_upd.status_code, 200)
        self.assertEqual(g_upd.json()["full_name"], "Tran Walkin Updated")

        self.assertEqual(self.client.delete(f"/api/guests/{gid}", headers=staff_hdr).status_code, 403)
        self.assertEqual(self.client.delete(f"/api/guests/{gid}", headers=admin_hdr).status_code, 200)

        # Employees CRUD (Admin only for write)
        emp_create = self.client.post(
            "/api/employees",
            json={
                "email": "acc@hms.example",
                "password": "AccPassword123!",
                "full_name": "Le Ke Toan",
                "job_title": "Accountant",
                "role_code": "ACCOUNTANT",
            },
            headers=admin_hdr,
        )
        self.assertEqual(emp_create.status_code, 201, emp_create.text)
        emp_id = emp_create.json()["employee_id"]
        self.assertEqual(emp_create.json()["roles"], ["ACCOUNTANT"])

        # Newly created employee can actually log in
        self._login("acc@hms.example", "AccPassword123!")

        # Update employee role & job title
        emp_upd = self.client.patch(
            f"/api/employees/{emp_id}",
            json={"job_title": "Senior Accountant", "role_code": "RECEPTION"},
            headers=admin_hdr,
        )
        self.assertEqual(emp_upd.status_code, 200)
        self.assertEqual(emp_upd.json()["roles"], ["RECEPTION"])

        # Admin cannot deactivate self
        self.assertEqual(self.client.delete("/api/employees/1", headers=admin_hdr).status_code, 409)

        # Deactivate created employee -> login is now rejected with 401
        emp_del = self.client.delete(f"/api/employees/{emp_id}", headers=admin_hdr)
        self.assertEqual(emp_del.status_code, 200)
        self.assertTrue(emp_del.json()["soft_deleted"])
        r_login = self.client.post(
            "/api/auth/login", json={"email": "acc@hms.example", "password": "AccPassword123!"}
        )
        self.assertEqual(r_login.status_code, 401)

    def test_guest_review_auto_stay_edit_and_delete_rbac(self) -> None:
        admin_hdr = self._login("admin@hms.example", self.staff_pw)
        staff_hdr = self._login("letan@hms.example", self.staff_pw)
        g1_hdr = self._register_guest("reviewer1@example.com", "Nguyen Review")
        g2_hdr = self._register_guest("reviewer2@example.com", "Tran Other")

        # Without any checked-out stay, omitting stay_id returns clear 409 (not 422!)
        no_stay = self.client.post(
            "/api/reviews", json={"rating": 5, "comment": "Tuyet voi"}, headers=g1_hdr
        )
        self.assertEqual(no_stay.status_code, 409, no_stay.text)
        self.assertEqual(no_stay.json()["detail"]["code"], "STAY_NOT_CHECKED_OUT")

        # Create booking -> check-in -> check-out
        ci = date.today()
        co = ci + timedelta(days=1)
        res = self.client.post(
            "/api/reservations",
            json={"room_type_id": 1, "check_in": ci.isoformat(), "check_out": co.isoformat(), "adults": 1},
            headers=g1_hdr,
        )
        self.assertEqual(res.status_code, 201, res.text)
        res_id = res.json()["reservation_id"]

        stay = self.client.post(f"/api/reservations/{res_id}/check-in", headers=staff_hdr)
        self.assertEqual(stay.status_code, 200, stay.text)
        stay_id = stay.json()["stay_id"]
        folio_id = stay.json()["folio_id"]

        inv = self.client.post(f"/api/folios/{folio_id}/invoices", headers=staff_hdr)
        self.assertEqual(inv.status_code, 200, inv.text)
        pay = self.client.post(
            f"/api/invoices/{inv.json()['invoice_id']}/payments",
            json={"amount": inv.json()["balance_due"], "method": "CASH"},
            headers=staff_hdr,
        )
        self.assertEqual(pay.status_code, 200, pay.text)

        co_res = self.client.post(f"/api/stays/{stay_id}/check-out", headers=staff_hdr)
        self.assertEqual(co_res.status_code, 200, co_res.text)

        # Eligible stays lists this stay as unreviewed
        eligible = self.client.get("/api/reviews/eligible-stays", headers=g1_hdr)
        self.assertEqual(eligible.status_code, 200)
        self.assertEqual(len(eligible.json()), 1)
        self.assertEqual(eligible.json()[0]["stay_id"], stay_id)
        self.assertFalse(eligible.json()[0]["already_reviewed"])

        # Submit review WITHOUT stay_id -> auto-picks checked-out stay_id and succeeds 201
        created = self.client.post(
            "/api/reviews", json={"rating": 4, "comment": "Phong sach se"}, headers=g1_hdr
        )
        self.assertEqual(created.status_code, 201, created.text)
        review_id = created.json()["review_id"]
        self.assertEqual(created.json()["stay_id"], stay_id)

        # Second review without stay_id -> 409 REVIEW_ALREADY_EXISTS
        dup = self.client.post(
            "/api/reviews", json={"rating": 5, "comment": "Gui lai"}, headers=g1_hdr
        )
        self.assertEqual(dup.status_code, 409)
        self.assertEqual(dup.json()["detail"]["code"], "REVIEW_ALREADY_EXISTS")

        # Author can PATCH review; other guest gets 403
        self.assertEqual(
            self.client.patch(
                f"/api/reviews/{review_id}", json={"rating": 1}, headers=g2_hdr
            ).status_code,
            403,
        )
        updated = self.client.patch(
            f"/api/reviews/{review_id}",
            json={"rating": 5, "comment": "Cap nhat 5 sao!"},
            headers=g1_hdr,
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["rating"], 5)
        self.assertEqual(updated.json()["comment"], "Cap nhat 5 sao!")

        # Non-owner guest and non-admin staff cannot DELETE review
        self.assertEqual(self.client.delete(f"/api/reviews/{review_id}", headers=g2_hdr).status_code, 403)
        self.assertEqual(self.client.delete(f"/api/reviews/{review_id}", headers=staff_hdr).status_code, 403)

        # Admin can moderate/delete review
        deleted = self.client.delete(f"/api/reviews/{review_id}", headers=admin_hdr)
        self.assertEqual(deleted.status_code, 200)
        self.assertTrue(deleted.json()["deleted"])
        self.assertEqual(self.client.get("/api/reviews", params={"stay_id": stay_id}).json(), [])


if __name__ == "__main__":
    unittest.main()
