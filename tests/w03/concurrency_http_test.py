"""Independent HTTP concurrency & booking test suite for W3 (T01-T05).

Reads API URL from HMS_API_BASE_URL (default http://127.0.0.1:8000) and
optional DATABASE_URL from env / backend/.env for read-only SQL verification.
Does not modify backend source code or database schema/seed files.
"""

from __future__ import annotations

import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

TZ_VN = timezone(timedelta(hours=7))
REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BASE_URL = os.environ.get("HMS_API_BASE_URL", "http://127.0.0.1:8000").rstrip("/")


def now_str() -> str:
    return datetime.now(TZ_VN).strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]


def mask_secret(value: str | None) -> str:
    if not value:
        return "<none>"
    if len(value) <= 10:
        return "***"
    return f"{value[:6]}...<masked>"


def load_database_url() -> str:
    if os.environ.get("DATABASE_URL"):
        return os.environ["DATABASE_URL"]
    env_path = REPO_ROOT / "backend" / ".env"
    if env_path.exists():
        for raw in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            if key.strip() == "DATABASE_URL":
                return val.strip().strip('"').strip("'")
    return ""


def http_json(
    method: str,
    url: str,
    payload: dict[str, Any] | None = None,
    token: str | None = None,
    timeout: int = 15,
) -> tuple[int, Any]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Accept": "application/json"}
    if payload is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url=url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body_text = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(body_text) if body_text else None
    except urllib.error.HTTPError as exc:
        body_text = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(body_text) if body_text else None
        except json.JSONDecodeError:
            parsed = body_text
        return exc.code, parsed


def register_and_login(
    base_url: str, email: str, password: str, full_name: str, phone: str
) -> tuple[str, dict[str, Any]]:
    reg_status, reg_body = http_json(
        "POST",
        f"{base_url}/api/auth/register",
        {"email": email, "password": password, "full_name": full_name, "phone": phone},
    )
    if reg_status not in (201, 409):
        raise RuntimeError(f"Register failed for {email}: HTTP {reg_status} {reg_body}")

    login_status, login_body = http_json(
        "POST",
        f"{base_url}/api/auth/login",
        {"email": email, "password": password},
    )
    if login_status != 200 or not isinstance(login_body, dict) or not login_body.get("access_token"):
        raise RuntimeError(f"Login failed for {email}: HTTP {login_status} {login_body}")
    return login_body["access_token"], login_body["user"]


def run_sql_verification(database_url: str, target_room_id: int, ci: str, co: str) -> list[str]:
    lines: list[str] = []
    if not database_url:
        lines.append("[SQL] Skipped: DATABASE_URL not configured.")
        return lines
    try:
        import psycopg
    except ImportError:
        lines.append("[SQL] Skipped: psycopg not installed in current Python interpreter.")
        return lines

    with psycopg.connect(database_url) as conn:
        overlaps = conn.execute(
            """
            SELECT a.room_id, a.reservation_room_id AS rr1, b.reservation_room_id AS rr2
            FROM reservation_room AS a
            JOIN reservation_room AS b
              ON a.room_id = b.room_id
             AND a.reservation_room_id < b.reservation_room_id
             AND a.is_cancelled IS NOT TRUE AND b.is_cancelled IS NOT TRUE
             AND a.check_in_date < b.check_out_date
             AND a.check_out_date > b.check_in_date
            """
        ).fetchall()
        lines.append(f"[SQL-1] Overlapping active reservation_room pairs (expect 0): {len(overlaps)}")

        active_rows = conn.execute(
            """
            SELECT rr.reservation_room_id, rr.reservation_id, r.status,
                   rr.room_id, rr.check_in_date, rr.check_out_date, rr.is_cancelled
            FROM reservation_room AS rr
            JOIN reservation AS r ON r.reservation_id = rr.reservation_id
            WHERE rr.room_id = %s
              AND rr.check_in_date < %s::date
              AND rr.check_out_date > %s::date
            ORDER BY rr.reservation_id
            """,
            (target_room_id, co, ci),
        ).fetchall()
        lines.append(f"[SQL-2] Rows for room_id={target_room_id} in [{ci}, {co}): {len(active_rows)}")
        for row in active_rows:
            lines.append(f"        {row}")

        orphan_check = conn.execute(
            """
            SELECT COUNT(*) FROM reservation_room
            WHERE room_id = %s AND check_in_date = '2026-12-26' AND check_out_date = '2026-12-28'
              AND is_cancelled IS NOT TRUE
            """,
            (target_room_id,),
        ).fetchone()
        lines.append(f"[SQL-3] T04 rollback orphan count in [2026-12-26, 2026-12-28) (expect 0): {orphan_check[0]}")
    return lines


def main() -> int:
    base_url = DEFAULT_BASE_URL
    room_type_id = int(os.environ.get("HMS_TEST_ROOM_TYPE_ID", "2"))  # Deluxe (room 201 only)
    t01_ci = os.environ.get("HMS_T01_CHECK_IN", "2026-12-20")
    t01_co = os.environ.get("HMS_T01_CHECK_OUT", "2026-12-22")
    t02_ci, t02_co = t01_co, "2026-12-24"
    t04_ci, t04_co = "2026-12-26", "2026-12-28"

    logs: list[str] = []

    def log(msg: str) -> None:
        line = f"[{now_str()}] {msg}"
        logs.append(line)
        print(line)

    log(f"Target API: {base_url} | room_type_id={room_type_id} | T01=[{t01_ci}, {t01_co})")

    # 0. Health & availability pre-check
    h_status, h_body = http_json("GET", f"{base_url}/api/health")
    log(f"Health: HTTP {h_status} -> {h_body}")
    if h_status != 200:
        log("ABORT: Backend health check failed.")
        return 2

    avail_qs = urllib.parse.urlencode(
        {"check_in": t01_ci, "check_out": t01_co, "guests": 1, "room_type_id": room_type_id}
    )
    av_status, av_body = http_json("GET", f"{base_url}/api/availability?{avail_qs}")
    log(f"Availability pre-check: HTTP {av_status} -> {av_body}")
    if av_status != 200 or not av_body:
        log("ABORT: Target room_type_id has no availability for T01 range.")
        return 2
    if av_body[0].get("available_rooms") != 1:
        log(
            f"WARNING: Expected available_rooms=1 for clean T01 contention, got {av_body[0].get('available_rooms')}."
        )

    # Register & login 2 isolated guest users
    suffix = int(time.time())
    pw_a = "TestPass@12345"
    pw_b = "TestPass@67890"
    token_a, user_a = register_and_login(
        base_url, f"thu_t01_a_{suffix}@example.com", pw_a, "Thu Test Guest A", "0901000001"
    )
    token_b, user_b = register_and_login(
        base_url, f"thu_t01_b_{suffix}@example.com", pw_b, "Thu Test Guest B", "0901000002"
    )
    log(f"Guest A logged in: user_id={user_a['user_id']}, token={mask_secret(token_a)}")
    log(f"Guest B logged in: user_id={user_b['user_id']}, token={mask_secret(token_b)}")

    # ---------------- T01: Concurrent contention ----------------
    log("=== T01: Concurrent room contention (2 threads via Barrier) ===")
    barrier = threading.Barrier(2)
    t01_payload = {
        "room_type_id": room_type_id,
        "check_in": t01_ci,
        "check_out": t01_co,
        "adults": 2,
        "children": 0,
        "note": "W3 T01 concurrency test",
    }

    def worker(label: str, tok: str) -> dict[str, Any]:
        barrier.wait(timeout=10)
        t_start = now_str()
        st, body = http_json("POST", f"{base_url}/api/reservations", t01_payload, token=tok)
        t_end = now_str()
        return {"label": label, "start": t_start, "end": t_end, "status": st, "body": body}

    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_a = pool.submit(worker, "Thread-A", token_a)
        fut_b = pool.submit(worker, "Thread-B", token_b)
        res_a, res_b = fut_a.result(), fut_b.result()

    for r in (res_a, res_b):
        log(f"T01 {r['label']} [{r['start']} -> {r['end']}]: HTTP {r['status']} -> {json.dumps(r['body'], ensure_ascii=False)}")

    statuses_t01 = sorted([res_a["status"], res_b["status"]])
    assert statuses_t01 == [201, 409], f"T01 FAILED: expected [201, 409], got {statuses_t01}"
    winner = res_a if res_a["status"] == 201 else res_b
    winner_room_id = winner["body"]["rooms"][0]["room_id"]
    log(f"T01 PASS: 1 success (reservation_id={winner['body']['reservation_id']}, room_id={winner_room_id}), 1 conflict (409).")

    # ---------------- T02: Adjacent dates ----------------
    log("=== T02: Adjacent dates [check_in == previous check_out] ===")
    t02_payload = {
        "room_type_id": room_type_id,
        "check_in": t02_ci,
        "check_out": t02_co,
        "adults": 2,
        "children": 0,
        "note": "W3 T02 adjacent date test",
    }
    t02_st, t02_body = http_json("POST", f"{base_url}/api/reservations", t02_payload, token=token_b)
    log(f"T02 response: HTTP {t02_st} -> {json.dumps(t02_body, ensure_ascii=False)}")
    assert t02_st == 201, f"T02 FAILED: expected 201, got {t02_st}"
    t02_res_id = t02_body["reservation_id"]
    log(f"T02 PASS: Adjacent booking succeeded (reservation_id={t02_res_id}, room_id={t02_body['rooms'][0]['room_id']}).")

    # ---------------- T03: Invalid dates ----------------
    log("=== T03: Invalid dates (check_out <= check_in & past check_in) ===")
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    today_str = date.today().isoformat()
    t03_cases = [
        ("equal_dates", {"room_type_id": room_type_id, "check_in": "2026-12-25", "check_out": "2026-12-25", "adults": 1}),
        ("reversed_dates", {"room_type_id": room_type_id, "check_in": "2026-12-26", "check_out": "2026-12-25", "adults": 1}),
        ("past_check_in", {"room_type_id": room_type_id, "check_in": yesterday, "check_out": today_str, "adults": 1}),
    ]
    for name, payload in t03_cases:
        st, body = http_json("POST", f"{base_url}/api/reservations", payload, token=token_a)
        log(f"T03 ({name}): HTTP {st} -> {json.dumps(body, ensure_ascii=False)}")
        assert st == 422, f"T03 ({name}) FAILED: expected 422, got {st}"
    log("T03 PASS: All invalid date cases rejected with HTTP 422.")

    # ---------------- T04: Mid-transaction failure & rollback ----------------
    log("=== T04: Mid-transaction failure rollback verification ===")
    # Case 4a: Multi-room request where 1st room exists but 2nd room lacks availability -> 409 rollback
    t04_multi_payload = {
        "rooms": [
            {"room_type_id": room_type_id, "check_in": t04_ci, "check_out": t04_co, "adults": 1, "children": 0},
            {"room_type_id": room_type_id, "check_in": t04_ci, "check_out": t04_co, "adults": 1, "children": 0},
        ],
        "note": "W3 T04 rollback multi-room",
    }
    st_4a, body_4a = http_json("POST", f"{base_url}/api/reservations", t04_multi_payload, token=token_a)
    log(f"T04a (multi-room partial shortage): HTTP {st_4a} -> {json.dumps(body_4a, ensure_ascii=False)}")
    assert st_4a == 409, f"T04a FAILED: expected 409, got {st_4a}"

    # Case 4b: Missing companion_guest_ids -> 404 GUEST_NOT_FOUND rollback
    t04_guest_payload = {
        "room_type_id": room_type_id,
        "check_in": t04_ci,
        "check_out": t04_co,
        "adults": 1,
        "companion_guest_ids": [999999999],
    }
    st_4b, body_4b = http_json("POST", f"{base_url}/api/reservations", t04_guest_payload, token=token_a)
    log(f"T04b (invalid companion guest): HTTP {st_4b} -> {json.dumps(body_4b, ensure_ascii=False)}")
    assert st_4b == 404, f"T04b FAILED: expected 404, got {st_4b}"

    # Verify via GET /api/availability that [t04_ci, t04_co) is still 100% free (no partial booking persisted)
    av4_qs = urllib.parse.urlencode(
        {"check_in": t04_ci, "check_out": t04_co, "guests": 1, "room_type_id": room_type_id}
    )
    av4_st, av4_body = http_json("GET", f"{base_url}/api/availability?{av4_qs}")
    log(f"T04 availability after rollback: HTTP {av4_st} -> {av4_body}")
    assert av4_st == 200 and av4_body[0]["available_rooms"] == 1
    log("T04 PASS: Transaction rolled back cleanly; no partial reservation persisted.")

    # ---------------- T05: Idempotent cancel & re-book ----------------
    log("=== T05: Idempotent cancel & re-book ===")
    c1_st, c1_body = http_json("POST", f"{base_url}/api/reservations/{t02_res_id}/cancel", token=token_b)
    log(f"T05 cancel #1: HTTP {c1_st} -> status={c1_body.get('status')}, cancelled_at={c1_body.get('cancelled_at')}")
    assert c1_st == 200 and c1_body["status"] == "CANCELLED"

    c2_st, c2_body = http_json("POST", f"{base_url}/api/reservations/{t02_res_id}/cancel", token=token_b)
    log(f"T05 cancel #2 (idempotent): HTTP {c2_st} -> status={c2_body.get('status')}, cancelled_at={c2_body.get('cancelled_at')}")
    assert c2_st == 200 and c2_body["status"] == "CANCELLED"
    assert c2_body["cancelled_at"] == c1_body["cancelled_at"], "cancelled_at changed on repeated cancel!"

    rebook_st, rebook_body = http_json("POST", f"{base_url}/api/reservations", t02_payload, token=token_a)
    log(f"T05 re-book after cancel: HTTP {rebook_st} -> {json.dumps(rebook_body, ensure_ascii=False)}")
    assert rebook_st == 201, f"T05 re-book FAILED: expected 201, got {rebook_st}"
    log(f"T05 PASS: Idempotent cancel preserved cancelled_at and freed room for re-booking (new id={rebook_body['reservation_id']}).")

    # ---------------- Read-only SQL verification ----------------
    db_url = load_database_url()
    for sql_line in run_sql_verification(db_url, winner_room_id, t01_ci, t01_co):
        log(sql_line)

    log("ALL T01-T05 CASES PASSED.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

# Verified T01-T05 execution log in docs/evidence/w03/

# HMS-W3-THU: verified concurrency test suite (T01-T05)
