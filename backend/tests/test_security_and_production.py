"""Tests for production hardening, release tracking, read-only mode, logout revocation, rate limit & BFLA RBAC.

Run from backend/:
    python -m unittest tests.test_security_and_production -v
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
from app.security import clear_rate_limits, clear_revoked_tokens, hash_password

TEST_DATABASE_URL = os.environ.get("HMS_TEST_DATABASE_URL", "")
REPO_ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS_DIR = REPO_ROOT / "database" / "migrations"
STRONG_SECRET = "prod-hardening-secret-key-" + "x" * 32
UNAVAILABLE = "postgresql://u_sec:p_sec@127.0.0.1:1/hms_sec?connect_timeout=1"


class ProductionHardeningWithoutDbTests(unittest.TestCase):
    def tearDown(self) -> None:
        clear_rate_limits()
        clear_revoked_tokens()

    def test_version_endpoint_and_security_headers(self) -> None:
        app = create_app(
            Settings(
                database_url=UNAVAILABLE,
                auth_secret=STRONG_SECRET,
                app_env="production",
                release_version="1.0.1",
                commit_sha="abc123def456",
                public_read_only=False,
            )
        )
        with TestClient(app) as client:
            for path in ("/api/version", "/api/v1/version"):
                r = client.get(path)
                self.assertEqual(r.status_code, 200)
                self.assertEqual(
                    r.json(),
                    {
                        "service": "hms-api",
                        "version": "1.0.1",
                        "commit_sha": "abc123def456",
                        "env": "production",
                        "public_read_only": False,
                    },
                )
                self.assertEqual(r.headers.get("x-content-type-options"), "nosniff")
                self.assertEqual(r.headers.get("x-frame-options"), "DENY")
                self.assertEqual(
                    r.headers.get("referrer-policy"), "strict-origin-when-cross-origin"
                )

            # Production hides Swagger / OpenAPI docs
            self.assertEqual(client.get("/docs").status_code, 404)
            self.assertEqual(client.get("/redoc").status_code, 404)
            self.assertEqual(client.get("/openapi.json").status_code, 404)
            self.assertEqual(client.get("/").status_code, 200)

    def test_production_rejects_weak_or_placeholder_auth_secret(self) -> None:
        for bad_secret in ("short", "CHANGE_ME_RANDOM_48_BYTE_SECRET_1234567890"):
            app = create_app(
                Settings(
                    database_url=UNAVAILABLE,
                    auth_secret=bad_secret,
                    app_env="production",
                )
            )
            with TestClient(app) as client:
                r = client.post(
                    "/api/auth/login",
                    json={"email": "admin@hms.example", "password": "Password123!"},
                )
                self.assertEqual(r.status_code, 503)
                self.assertEqual(r.json()["detail"]["code"], "AUTH_NOT_CONFIGURED")

    def test_public_readonly_blocks_mutations_but_allows_login_and_get(self) -> None:
        app = create_app(
            Settings(
                database_url=UNAVAILABLE,
                auth_secret=STRONG_SECRET,
                public_read_only=True,
            )
        )
        with TestClient(app) as client:
            self.assertEqual(client.get("/api/health").status_code, 200)
            self.assertTrue(client.get("/api/version").json()["public_read_only"])

            for method, path, body in (
                ("POST", "/api/reservations", {}),
                ("POST", "/api/rooms", {}),
                ("PATCH", "/api/auth/me", {"full_name": "X"}),
                ("DELETE", "/api/reviews/1", None),
            ):
                r = client.request(method, path, json=body)
                self.assertEqual(r.status_code, 403, f"{method} {path}: {r.text}")
                self.assertEqual(r.json()["detail"]["code"], "PUBLIC_READ_ONLY")

            # Login is still reachable (not blocked by PUBLIC_READ_ONLY -> reaches DB 503)
            r_login = client.post(
                "/api/auth/login",
                json={"email": "admin@hms.example", "password": "Password123!"},
            )
            self.assertEqual(r_login.status_code, 503)

    def test_login_rate_limiting_returns_429(self) -> None:
        clear_rate_limits()
        app = create_app(
            Settings(
                database_url=UNAVAILABLE,
                auth_secret=STRONG_SECRET,
                rate_limit_login_per_min=2,
            )
        )
        with TestClient(app) as client:
            payload = {"email": "admin@hms.example", "password": "Password123!"}
            self.assertEqual(client.post("/api/auth/login", json=payload).status_code, 503)
            self.assertEqual(client.post("/api/auth/login", json=payload).status_code, 503)
            third = client.post("/api/auth/login", json=payload)
            self.assertEqual(third.status_code, 429)
            self.assertEqual(third.json()["detail"]["code"], "RATE_LIMITED")


SEED_RBAC = """
INSERT INTO hotel (hotel_id, name, address, phone, timezone)
VALUES (1, 'HMS Test Hotel', '1 Demo St', '0240000000', 'Asia/Ho_Chi_Minh');
INSERT INTO role (role_id, code, name) VALUES
(1, 'ADMIN', 'Admin'),
(2, 'RECEPTION', 'Reception'),
(3, 'GUEST', 'Guest'),
(4, 'HOUSEKEEPING', 'Housekeeping'),
(5, 'MAINTENANCE', 'Maintenance'),
(6, 'ACCOUNTANT', 'Accountant');
INSERT INTO app_user (user_id, email, password_hash, is_active, created_at) VALUES
(1, 'admin@hms.example', '__HASH__', TRUE, now()),
(2, 'letan@hms.example', '__HASH__', TRUE, now()),
(3, 'hk@hms.example', '__HASH__', TRUE, now()),
(4, 'tech@hms.example', '__HASH__', TRUE, now()),
(5, 'acc@hms.example', '__HASH__', TRUE, now());
INSERT INTO user_role (user_id, role_id) VALUES
(1, 1), (2, 2), (3, 4), (4, 5), (5, 6);
INSERT INTO employee (employee_id, user_id, full_name, job_title, is_active) VALUES
(1, 1, 'Admin User', 'Admin', TRUE),
(2, 2, 'Reception User', 'Receptionist', TRUE),
(3, 3, 'HK User', 'Housekeeper', TRUE),
(4, 4, 'Tech User', 'Technician', TRUE),
(5, 5, 'Acc User', 'Accountant', TRUE);
"""


def _strip_tx(text: str) -> str:
    return "\n".join(
        line for line in text.splitlines() if line.strip().upper() not in ("BEGIN;", "COMMIT;")
    )


@unittest.skipUnless(TEST_DATABASE_URL, "set HMS_TEST_DATABASE_URL for PostgreSQL tests")
class PostgreSqlLogoutAndBflaTests(unittest.TestCase):
    def setUp(self) -> None:
        clear_rate_limits()
        clear_revoked_tokens()
        self.schema = f"hms_sec_{uuid4().hex[:10]}"
        self.db_url = make_conninfo(TEST_DATABASE_URL, options=f"-c search_path={self.schema},public")
        self.pw = "StrongPass123!"
        admin = psycopg.connect(TEST_DATABASE_URL, autocommit=True)
        try:
            admin.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
        finally:
            admin.close()
        with psycopg.connect(self.db_url) as conn:
            conn.execute(_strip_tx((MIGRATIONS_DIR / "V001__init_hms_schema.sql").read_text(encoding="utf-8-sig")))
            conn.execute(_strip_tx((MIGRATIONS_DIR / "V002__hardening_constraints.sql").read_text(encoding="utf-8-sig")))
            conn.execute(SEED_RBAC.replace("__HASH__", hash_password(self.pw)))
        self.client = TestClient(create_app(Settings(database_url=self.db_url, auth_secret=STRONG_SECRET)))

    def tearDown(self) -> None:
        self.client.close()
        clear_revoked_tokens()
        admin = psycopg.connect(TEST_DATABASE_URL, autocommit=True)
        try:
            admin.execute(sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(self.schema)))
        finally:
            admin.close()

    def _login(self, email: str) -> dict[str, str]:
        r = self.client.post("/api/auth/login", json={"email": email, "password": self.pw})
        self.assertEqual(r.status_code, 200, r.text)
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    def test_logout_revokes_token_immediately(self) -> None:
        hdr = self._login("letan@hms.example")
        self.assertEqual(self.client.get("/api/auth/me", headers=hdr).status_code, 200)
        out = self.client.post("/api/auth/logout", headers=hdr)
        self.assertEqual(out.status_code, 200)
        self.assertTrue(out.json()["logged_out"])
        self.assertEqual(self.client.get("/api/auth/me", headers=hdr).status_code, 401)

    def test_bfla_blocks_housekeeping_and_maintenance_from_reception_and_billing(self) -> None:
        hk_hdr = self._login("hk@hms.example")
        tech_hdr = self._login("tech@hms.example")
        acc_hdr = self._login("acc@hms.example")
        rec_hdr = self._login("letan@hms.example")

        for hdr in (hk_hdr, tech_hdr):
            self.assertEqual(self.client.get("/api/reservations", headers=hdr).status_code, 403)
            self.assertEqual(self.client.get("/api/guests", headers=hdr).status_code, 403)
            self.assertEqual(self.client.get("/api/employees", headers=hdr).status_code, 403)
            self.assertEqual(
                self.client.post("/api/reservations/999/check-in", headers=hdr).status_code, 403
            )
            self.assertEqual(
                self.client.post("/api/stays/999/check-out", headers=hdr).status_code, 403
            )
            self.assertEqual(
                self.client.post("/api/folios/999/invoices", headers=hdr).status_code, 403
            )
            self.assertEqual(
                self.client.post(
                    "/api/invoices/999/payments",
                    json={"amount": "100.00", "method": "CASH"},
                    headers=hdr,
                ).status_code,
                403,
            )

        # Accountant can reach billing (404 not found, NOT 403!) but NOT reception check-in
        self.assertEqual(
            self.client.post("/api/folios/999/invoices", headers=acc_hdr).status_code, 404
        )
        self.assertEqual(
            self.client.post("/api/reservations/999/check-in", headers=acc_hdr).status_code, 403
        )
        # Reception can list reservations, guests & employees
        self.assertEqual(self.client.get("/api/reservations", headers=rec_hdr).status_code, 200)
        self.assertEqual(self.client.get("/api/guests", headers=rec_hdr).status_code, 200)
        self.assertEqual(self.client.get("/api/employees", headers=rec_hdr).status_code, 200)


if __name__ == "__main__":
    unittest.main()
