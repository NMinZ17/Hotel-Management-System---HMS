"""Set real scrypt password hashes on seeded `@hms.example` demo accounts for local testing.

Seed files (`database/seed.sql` and `database/seeds/02_dev_fixture.sql`) deliberately
store `'demo_hash'` so seeded accounts cannot log in until explicitly initialized on a
local/demo environment.

Usage (from `backend/`):
    .venv/Scripts/python.exe scripts/seed_demo_accounts.py --password DemoPassword123!
"""

import argparse
import os
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

DEMO_EMAILS = (
    "admin@hms.example",
    "letan@hms.example",
    "buongphong@hms.example",
    "kythuat@hms.example",
    "khach1@hms.example",
)


def init_demo_passwords(connection, password: str) -> list[str]:
    from app.security import hash_password

    if len(password) < 8:
        raise ValueError("Mật khẩu demo phải có ít nhất 8 ký tự.")

    updated: list[str] = []
    for email in DEMO_EMAILS:
        row = connection.execute(
            "UPDATE app_user SET password_hash = %s, is_active = TRUE "
            "WHERE lower(email) = %s RETURNING email",
            (hash_password(password), email),
        ).fetchone()
        if row is not None:
            updated.append(row[0])
    return updated


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--password",
        required=True,
        help="Mật khẩu chung (>= 8 ký tự) gán cho các tài khoản @hms.example trong DB local/demo.",
    )
    args = parser.parse_args()

    from dotenv import load_dotenv
    import psycopg

    load_dotenv(BACKEND_DIR / ".env", override=False)
    database_url = os.environ.get("DATABASE_URL", "").strip()
    if not database_url:
        print("Thiếu DATABASE_URL trong môi trường hoặc backend/.env.", file=sys.stderr)
        return 1

    try:
        with psycopg.connect(database_url, connect_timeout=5) as conn:
            updated = init_demo_passwords(conn, args.password)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except psycopg.Error as exc:
        print(f"Không cập nhật được tài khoản demo ({type(exc).__name__}).", file=sys.stderr)
        return 1

    if not updated:
        print("Không tìm thấy tài khoản @hms.example nào (hãy nạp seed trước).", file=sys.stderr)
        return 1

    print(f"[OK] Đã kích hoạt scrypt hash cho {len(updated)} tài khoản demo: {', '.join(updated)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
