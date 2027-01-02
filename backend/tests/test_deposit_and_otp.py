"""Unit and integration tests for Email OTP registration and reservation deposits."""

from datetime import date, timedelta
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
from app.security import clear_rate_limits, hash_password
from app.services import deposit as deposit_service
from app.services.email_otp import _hash_otp, _verify_otp_hash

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

    def test_deposit_refund_requires_at_least_3_days_before_checkin(self):
        ref_today = date(2027, 1, 2)
        self.assertTrue(deposit_service.is_deposit_refundable(date(2027, 1, 5), ref_today))
        self.assertTrue(deposit_service.is_deposit_refundable(date(2027, 1, 6), ref_today))
        self.assertFalse(deposit_service.is_deposit_refundable(date(2027, 1, 4), ref_today))
        self.assertFalse(deposit_service.is_deposit_refundable(date(2027, 1, 2), ref_today))
        self.assertFalse(deposit_service.is_deposit_refundable(None, ref_today))

    def test_summarize_deposits_states(self):
        total = Decimal("1000000.00")
        unpaid = deposit_service.summarize_deposits(total, [], "CONFIRMED")
        self.assertEqual(unpaid["deposit_status"], "UNPAID")
        self.assertEqual(unpaid["deposit_required"], Decimal("300000.00"))

        pending = deposit_service.summarize_deposits(
            total,
            [{"amount": Decimal("300000.00"), "status": "PENDING"}],
            "CONFIRMED",
        )
        self.assertEqual(pending["deposit_status"], "PENDING")
        self.assertEqual(pending["deposit_paid"], Decimal("0.00"))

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

    def test_otp_schema_and_salted_hmac_verification(self):
        req = RegisterWithOtpRequest(
            email="Guest@Example.COM ",
            password="GuestPassword123",
            full_name="Nguyen Van A",
            phone="0901234567",
            otp_code="123456",
        )
        self.assertEqual(req.otp_code, "123456")
        stored_1 = _hash_otp("Guest@Example.COM", "123456", SECRET)
        stored_2 = _hash_otp("Guest@Example.COM", "123456", SECRET)
        self.assertNotEqual(stored_1, stored_2)  # random salt per hash
        self.assertTrue(_verify_otp_hash("guest@example.com ", "123456 ", stored_1, SECRET))
        self.assertFalse(_verify_otp_hash("guest@example.com", "654321", stored_1, SECRET))
        self.assertFalse(_verify_otp_hash("guest@example.com", "123456", stored_1, "wrong-secret"))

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


@unittest.skipUnless(
    TEST_DATABASE_URL and TestClient is not None,
    "Set HMS_TEST_DATABASE_URL (and install httpx) to run PostgreSQL integration tests",
)
class DepositAndOtpIntegrationTests(unittest.TestCase):
    def setUp(self):
        clear_rate_limits()
        self.schema = f"hms_test_{uuid4().hex[:10]}"
        with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as conn:
            conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
            conn.execute(sql.SQL("SET search_path TO {}, public").format(sql.Identifier(self.schema)))
            for fname in (
                "V001__init_hms_schema.sql",
                "V002__hardening_constraints.sql",
                "V003__reservation_overview_view.sql",
                "V004__deposit_and_email_otp.sql",
                "V005__sync_vn_phone_and_reset_otp.sql",
            ):
                conn.execute(_strip_tx((MIGRATIONS_DIR / fname).read_text(encoding="utf-8-sig")))
            conn.execute(
                """
                INSERT INTO room_type (room_type_id, name, max_guests, base_price, is_active)
                VALUES (1, 'Standard', 2, 1000000.00, TRUE);
                INSERT INTO room (room_id, room_type_id, room_number, floor, housekeeping_status, maintenance_status, is_active)
                VALUES (101, 1, '101', 1, 'CLEAN', 'OK', TRUE);
                INSERT INTO role (role_id, code, name)
                VALUES (1, 'ADMIN', 'Admin'), (2, 'RECEPTION', 'Reception'), (3, 'GUEST', 'Guest'), (4, 'HOUSEKEEPING', 'HK');
                """
            )
        self.db_url = make_conninfo(TEST_DATABASE_URL, options=f"-c search_path={self.schema},public")
        self.app = create_app(
            Settings(
                database_url=self.db_url,
                auth_secret=SECRET,
                app_env="development",
                require_email_otp=True,
                rate_limit_otp_per_min=20,
            )
        )
        self.client = TestClient(self.app)

    def tearDown(self):
        clear_rate_limits()
        with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as conn:
            conn.execute(sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(self.schema)))

    def test_otp_register_and_deposit_full_lifecycle(self):
        # 1. Direct /register bypass is blocked when OTP is required
        r_bypass = self.client.post(
            "/api/auth/register",
            json={
                "email": "bypass@example.com",
                "password": "GuestPass123",
                "full_name": "Bypass",
                "phone": "0901234567",
            },
        )
        self.assertEqual(r_bypass.status_code, 403)

        # 2. Send OTP
        r_otp = self.client.post("/api/auth/register/send-otp", json={"email": "otpuser@example.com"})
        self.assertEqual(r_otp.status_code, 200, r_otp.text)
        dev_otp = r_otp.json()["dev_otp"]
        self.assertRegex(dev_otp, r"^\d{6}$")

        # 3. Valid OTP registers guest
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

        # 4. User enumeration check: existing email still returns 200 with dev_otp=None
        r_enum = self.client.post("/api/auth/register/send-otp", json={"email": "otpuser@example.com"})
        self.assertEqual(r_enum.status_code, 200)
        self.assertIsNone(r_enum.json()["dev_otp"])

        # 5. Guest login and attempt CASH deposit -> 422
        r_login = self.client.post(
            "/api/auth/login",
            json={"email": "otpuser@example.com", "password": "GuestPass123"},
        )
        headers = {"Authorization": f"Bearer {r_login.json()['access_token']}"}
        ci = (date.today() + timedelta(days=3)).isoformat()
        co = (date.today() + timedelta(days=5)).isoformat()
        r_cash = self.client.post(
            "/api/reservations",
            headers=headers,
            json={
                "room_type_id": 1,
                "check_in": ci,
                "check_out": co,
                "adults": 2,
                "pay_deposit_now": True,
                "deposit_method": "CASH",
            },
        )
        self.assertEqual(r_cash.status_code, 422)

        # 6. Guest books with TRANSFER deposit -> created as PENDING (not self-confirmed PAID)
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
        self.assertEqual(res_data["deposit_status"], "PENDING")
        self.assertEqual(Decimal(res_data["deposit_paid"]), Decimal("0.00"))
        dep_id = res_data["deposits"][0]["deposit_id"]

        # 7. Guest cannot self-confirm deposit -> 403
        r_self_confirm = self.client.post(
            f"/api/reservations/{res_data['reservation_id']}/deposits/{dep_id}/confirm",
            headers=headers,
        )
        self.assertEqual(r_self_confirm.status_code, 403)

    def test_forgot_password_otp_lifecycle_and_anti_enumeration(self):
        # Seed a real guest user with a real scrypt password hash in PostgreSQL
        with psycopg.connect(self.db_url) as conn:
            conn.execute(
                "INSERT INTO app_user (user_id, email, password_hash, is_active) VALUES (50, 'resetuser@example.com', %s, TRUE)",
                (hash_password("OldPass123!"),),
            )
            conn.execute("INSERT INTO user_role (user_id, role_id) VALUES (50, 3)")
            conn.execute(
                "INSERT INTO guest (guest_id, user_id, full_name, phone, email) VALUES (50, 50, 'Reset User', '0912345678', 'resetuser@example.com')"
            )

        # 1. Existing email returns uniform delivery="ACCEPTED" (never leaks "SMTP"/"DEV_LOG")
        r_exist = self.client.post(
            "/api/auth/forgot-password/send-otp", json={"email": "resetuser@example.com"}
        )
        self.assertEqual(r_exist.status_code, 200, r_exist.text)
        self.assertEqual(r_exist.json()["delivery"], "ACCEPTED")
        otp_code = r_exist.json()["dev_otp"]
        self.assertRegex(otp_code, r"^\d{6}$")

        # 2. Non-existent email returns identical delivery="ACCEPTED" and dev_otp=None
        r_missing = self.client.post(
            "/api/auth/forgot-password/send-otp", json={"email": "nobody@example.com"}
        )
        self.assertEqual(r_missing.status_code, 200, r_missing.text)
        self.assertEqual(r_missing.json()["delivery"], "ACCEPTED")
        self.assertIsNone(r_missing.json()["dev_otp"])

        # 3. Immediate resend triggers uniform 429 OTP_COOLDOWN for BOTH existing and non-existent emails
        r_cool_exist = self.client.post(
            "/api/auth/forgot-password/send-otp", json={"email": "resetuser@example.com"}
        )
        r_cool_missing = self.client.post(
            "/api/auth/forgot-password/send-otp", json={"email": "nobody@example.com"}
        )
        self.assertEqual(r_cool_exist.status_code, 429)
        self.assertEqual(r_cool_missing.status_code, 429)
        self.assertEqual(r_cool_exist.json()["detail"]["code"], "OTP_COOLDOWN")
        self.assertEqual(r_cool_missing.json()["detail"]["code"], "OTP_COOLDOWN")

        # 4. Wrong OTP rejected
        r_bad = self.client.post(
            "/api/auth/forgot-password/complete",
            json={
                "email": "resetuser@example.com",
                "otp_code": "000000" if otp_code != "000000" else "999999",
                "new_password": "NewPassword123!",
            },
        )
        self.assertEqual(r_bad.status_code, 422)
        self.assertEqual(r_bad.json()["detail"]["code"], "OTP_INVALID")

        # 5. Valid OTP resets password; old password fails and new password succeeds
        r_reset = self.client.post(
            "/api/auth/forgot-password/complete",
            json={
                "email": "resetuser@example.com",
                "otp_code": otp_code,
                "new_password": "NewPassword123!",
            },
        )
        self.assertEqual(r_reset.status_code, 200, r_reset.text)
        self.assertTrue(r_reset.json()["reset"])

        r_old_login = self.client.post(
            "/api/auth/login", json={"email": "resetuser@example.com", "password": "OldPass123!"}
        )
        self.assertEqual(r_old_login.status_code, 401)

        r_new_login = self.client.post(
            "/api/auth/login", json={"email": "resetuser@example.com", "password": "NewPassword123!"}
        )
        self.assertEqual(r_new_login.status_code, 200, r_new_login.text)

        # 6. Replay of verified OTP is rejected
        r_replay = self.client.post(
            "/api/auth/forgot-password/complete",
            json={
                "email": "resetuser@example.com",
                "otp_code": otp_code,
                "new_password": "AnotherPass123!",
            },
        )
        self.assertEqual(r_replay.status_code, 422)

    def test_production_without_smtp_returns_uniform_503_for_existing_and_missing_emails(self):
        with psycopg.connect(self.db_url) as conn:
            conn.execute(
                "INSERT INTO app_user (user_id, email, password_hash, is_active) VALUES (51, 'produser@example.com', %s, TRUE)",
                (hash_password("ProdPass123!"),),
            )
        prod_app = create_app(
            Settings(
                database_url=self.db_url,
                auth_secret=SECRET,
                app_env="production",
                require_email_otp=True,
                smtp_host="",
                rate_limit_otp_per_min=20,
            )
        )
        prod_client = TestClient(prod_app)
        for endpoint in ("/api/auth/register/send-otp", "/api/auth/forgot-password/send-otp"):
            r_existing = prod_client.post(endpoint, json={"email": "produser@example.com"})
            r_missing = prod_client.post(endpoint, json={"email": "doesnotexist@example.com"})
            self.assertEqual(r_existing.status_code, 503, f"{endpoint} existing: {r_existing.text}")
            self.assertEqual(r_missing.status_code, 503, f"{endpoint} missing: {r_missing.text}")
            self.assertEqual(r_existing.json()["detail"]["code"], "SMTP_NOT_CONFIGURED")
            self.assertEqual(r_missing.json()["detail"]["code"], "SMTP_NOT_CONFIGURED")

    def test_v005_migration_upgrades_legacy_v004_and_enforces_vietnam_phone(self):
        # Simulate a legacy DB that ran old V004 (REGISTER only) and old V001 phone regex
        with psycopg.connect(self.db_url, autocommit=True) as conn:
            conn.execute(
                "ALTER TABLE email_otp DROP CONSTRAINT ck_email_otp_purpose, "
                "ADD CONSTRAINT ck_email_otp_purpose CHECK (purpose IN ('REGISTER'))"
            )
            conn.execute(
                "ALTER TABLE guest DROP CONSTRAINT ck_guest_phone_vietnam, "
                "ADD CONSTRAINT ck_guest_phone_vietnam CHECK (phone ~ '^(0|\\+84)([ .()-]*[0-9]){9}$' AND length(phone) BETWEEN 10 AND 20)"
            )
            # Re-apply V005 idempotently
            conn.execute(_strip_tx((MIGRATIONS_DIR / "V005__sync_vn_phone_and_reset_otp.sql").read_text(encoding="utf-8-sig")))
            # Now RESET_PASSWORD is accepted
            conn.execute(
                "INSERT INTO email_otp (email, purpose, otp_hash, expires_at) "
                "VALUES ('upgrade@example.com', 'RESET_PASSWORD', 'salt:digest', now() + interval '5 minutes')"
            )
            # Non-VN mobile head is rejected by PostgreSQL CHECK constraint
            with self.assertRaises(psycopg.errors.CheckViolation):
                conn.execute(
                    "INSERT INTO guest (guest_id, full_name, phone) VALUES (777, 'Invalid Head', '0123456789')"
                )
