"""Unit and integration tests for Email OTP registration and reservation deposits."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import os
from pathlib import Path
import unittest
from uuid import uuid4

import psycopg
try:
    from fastapi.testclient import TestClient
except RuntimeError:
    TestClient = None
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app.config import Settings
from app.main import create_app
from app.schemas import RegisterWithOtpRequest, ReservationRequest
from app.services import deposit as deposit_service
from app.services.email_otp import _hash_otp

TEST_DATABASE_URL = os.environ.get("HMS_TEST_DATABASE_URL", "")
MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "database" / "migrations"
SECRET = "test-deposit-otp-secret-" + "x" * 24


def _strip_tx(sql_text: str) -> str:
    lines = []
    for line in sql_text.splitlines():
        if line.strip().upper() in ("BEGIN;", "COMMIT;"):
            continue
        lines.append(line)
    return "\n".join(lines)


class PureDepositAndOtpTests(unittest.TestCase):
    def test_required_deposit_is_30_percent(self):
        self.assertEqual(
            deposit_service.required_deposit_amount(Decimal("2000000.00")),
            Decimal("600000.00"),
        )
        self.assertEqual(
            deposit_service.required_deposit_amount(Decimal("0.00")),
            Decimal("0.00"),
        )

    def test_summarize_deposits_states(self):
        total = Decimal("1000000.00")
        unpaid = deposit_service.summarize_deposits(total, [], "CONFIRMED")
        self.assertEqual(unpaid["deposit_status"], "UNPAID")
        self.assertEqual(unpaid["deposit_required"], Decimal("300000.00"))

        paid = deposit_service.summarize_deposits(
            total,
            [{"amount": Decimal("300000.00"), "status": "PAID"}],
            "CONFIRMED",
        )
        self.assertEqual(paid["deposit_status"], "PAID")
        self.assertEqual(paid["deposit_paid"], Decimal("300000.00"))

        applied = deposit_service.summarize_deposits(
            total,
            [{"amount": Decimal("300000.00"), "status": "APPLIED"}],
            "CHECKED_IN",
        )
        self.assertEqual(applied["deposit_status"], "APPLIED")

    def test_otp_schema_and_hash_normalization(self):
        req = RegisterWithOtpRequest(
            email="Guest@Example.COM ",
            password="GuestPassword123",
            full_name="Nguyen Van A",
            phone="0901234567",
            otp_code="123456",
        )
        self.assertEqual(req.otp_code, "123456")
        self.assertEqual(
            _hash_otp("Guest@Example.COM", "123456"),
            _hash_otp("guest@example.com ", "123456 "),
        )

    def test_reservation_request_accepts_deposit_fields(self):
        req = ReservationRequest(
            room_type_id=1,
            check_in=date.today() + timedelta(days=2),
            check_out=date.today() + timedelta(days=4),
            adults=2,
            pay_deposit_now=True,
            deposit_method="TRANSFER",
            deposit_transaction_ref="VCB-001",
        )
        self.assertTrue(req.pay_deposit_now)
        self.assertEqual(req.deposit_method, "TRANSFER")


@unittest.skipUnless(TEST_DATABASE_URL and TestClient is not None, "Set HMS_TEST_DATABASE_URL (and install httpx2) to run PostgreSQL integration tests")
class DepositAndOtpIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.schema = f"hms_test_{uuid4().hex[:10]}"
        with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as conn:
            conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
            conn.execute(sql.SQL("SET search_path TO {}, public").format(sql.Identifier(self.schema)))
            for fname in (
                "V001__init_hms_schema.sql",
                "V002__hardening_constraints.sql",
                "V003__deposit_and_email_otp.sql",
            ):
                conn.execute(_strip_tx((MIGRATIONS_DIR / fname).read_text(encoding="utf-8-sig")))
            conn.execute(
                """
                INSERT INTO room_type (room_type_id, name, max_guests, base_price, is_active)
                VALUES (1, 'Standard', 2, 1000000.00, TRUE);
                INSERT INTO room (room_id, room_type_id, room_number, floor, housekeeping_status, maintenance_status, is_active)
                VALUES (101, 1, '101', 1, 'CLEAN', 'OK', TRUE);
                INSERT INTO role (role_id, code, name)
                VALUES (1, 'ADMIN', 'Admin'), (2, 'RECEPTION', 'Reception'), (3, 'GUEST', 'Guest');
                INSERT INTO app_user (user_id, email, password_hash, is_active)
                VALUES (1, 'letan@hms.example', 'x', TRUE);
                INSERT INTO user_role (user_id, role_id) VALUES (1, 2);
                INSERT INTO employee (employee_id, user_id, full_name, job_title, is_active)
                VALUES (1, 1, 'Le Tan', 'Receptionist', TRUE);
                """
            )
        self.db_url = make_conninfo(TEST_DATABASE_URL, options=f"-c search_path={self.schema},public")
        self.app = create_app(Settings(database_url=self.db_url, auth_secret=SECRET, app_env="development"))
        self.client = TestClient(self.app)

    def tearDown(self):
        with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as conn:
            conn.execute(sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(self.schema)))

    def test_otp_register_and_deposit_full_lifecycle(self):
        # 1. Send OTP (dev mode logs and returns dev_otp)
        r_otp = self.client.post("/api/auth/register/send-otp", json={"email": "otpuser@example.com"})
        self.assertEqual(r_otp.status_code, 200, r_otp.text)
        dev_otp = r_otp.json()["dev_otp"]
        self.assertRegex(dev_otp, r"^\d{6}$")

        # 2. Wrong OTP fails with 422
        r_bad = self.client.post(
            "/api/auth/register/complete",
            json={
                "email": "otpuser@example.com",
                "password": "GuestPass123",
                "full_name": "OTP User",
                "phone": "0901234567",
                "otp_code": "000000" if dev_otp != "000000" else "999999",
            },
        )
        self.assertEqual(r_bad.status_code, 422)

        # 3. Valid OTP succeeds
        r_ok = self.client.post(
            "/api/auth/register/complete",
            json={
                "email": "otpuser@example.com",
                "password": "GuestPass123",
                "full_name": "OTP User",
                "phone": "0901234567",
                "otp_code": dev_otp,
            },
        )
        self.assertEqual(r_ok.status_code, 201, r_ok.text)

        # 4. Login and book with 30% deposit
        r_login = self.client.post(
            "/api/auth/login",
            json={"email": "otpuser@example.com", "password": "GuestPass123"},
        )
        token = r_login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        ci = (date.today() + timedelta(days=3)).isoformat()
        co = (date.today() + timedelta(days=5)).isoformat()
        r_book = self.client.post(
            "/api/reservations",
            headers=headers,
            json={
                "room_type_id": 1,
                "check_in": ci,
                "check_out": co,
                "adults": 2,
                "pay_deposit_now": True,
                "deposit_method": "TRANSFER",
                "deposit_transaction_ref": "VCB-TEST-001",
            },
        )
        self.assertEqual(r_book.status_code, 201, r_book.text)
        res_data = r_book.json()
        self.assertEqual(Decimal(res_data["deposit_paid"]), Decimal("600000.00"))
        self.assertEqual(res_data["deposit_status"], "PAID")

        # 5. Cancel refunds deposit because check_in is >= 1 day in the future
        r_cancel = self.client.post(f"/api/reservations/{res_data['reservation_id']}/cancel", headers=headers)
        self.assertEqual(r_cancel.status_code, 200, r_cancel.text)
        self.assertEqual(r_cancel.json()["deposit_status"], "REFUNDED")
