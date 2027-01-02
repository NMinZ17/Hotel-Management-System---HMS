"""Reservation deposit management: record (PENDING for guest, PAID for staff), confirm, apply, settle."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP

from app.errors import ApiError, conflict, invalid, not_found

DEPOSIT_RATE = Decimal("0.30")  # 30% tổng tiền đơn đặt phòng
REFUND_MIN_DAYS_BEFORE_CHECKIN = 3
MONEY_Q = Decimal("0.01")
HOTEL_TZ = timezone(timedelta(hours=7))


def is_deposit_refundable(earliest_check_in: date | None, today_value: date | None = None) -> bool:
    """Refund paid deposit only when cancelled at least 3 days before check-in."""
    if earliest_check_in is None:
        return False
    ref_today = today_value or datetime.now(HOTEL_TZ).date()
    return (earliest_check_in - ref_today).days >= REFUND_MIN_DAYS_BEFORE_CHECKIN


def _q(amount: Decimal) -> Decimal:
    return amount.quantize(MONEY_Q, rounding=ROUND_HALF_UP)


def _table_exists(connection) -> bool:
    # Respect active search_path instead of hardcoding public schema.
    row = connection.execute(
        "SELECT to_regclass('reservation_deposit') AS tbl"
    ).fetchone()
    return row is not None and row["tbl"] is not None


def _require_deposit_table(connection) -> None:
    if not _table_exists(connection):
        raise ApiError(
            503,
            "DEPOSIT_MIGRATION_MISSING",
            "Cơ sở dữ liệu chưa chạy migration V004__deposit_and_email_otp.sql.",
        )


def required_deposit_amount(total_price: Decimal) -> Decimal:
    if total_price <= 0:
        return Decimal("0.00")
    return _q(total_price * DEPOSIT_RATE)


def fetch_deposits_map(connection, reservation_ids: list[int]) -> dict[int, list[dict]]:
    if not reservation_ids or not _table_exists(connection):
        return {}
    rows = connection.execute(
        """
        SELECT deposit_id, reservation_id, amount, method, status,
               transaction_ref, paid_at, settled_at, note
        FROM reservation_deposit
        WHERE reservation_id = ANY(%s)
        ORDER BY deposit_id
        """,
        (reservation_ids,),
    ).fetchall()
    grouped: dict[int, list[dict]] = {}
    for row in rows:
        grouped.setdefault(row["reservation_id"], []).append(dict(row))
    return grouped


def summarize_deposits(total_price: Decimal, deposits: list[dict], res_status: str) -> dict:
    required = required_deposit_amount(total_price)
    paid_sum = _q(
        sum(
            (Decimal(d["amount"]) for d in deposits if d["status"] in ("PAID", "APPLIED")),
            Decimal("0.00"),
        )
    )
    if not deposits:
        dep_status = "UNPAID"
    elif any(d["status"] == "APPLIED" for d in deposits):
        dep_status = "APPLIED"
    elif any(d["status"] == "REFUNDED" for d in deposits):
        dep_status = "REFUNDED"
    elif any(d["status"] == "FORFEITED" for d in deposits):
        dep_status = "FORFEITED"
    elif paid_sum >= required and required > 0:
        dep_status = "PAID"
    elif paid_sum > 0:
        dep_status = "PARTIAL"
    elif any(d["status"] == "PENDING" for d in deposits):
        dep_status = "PENDING"
    else:
        dep_status = "UNPAID"

    if res_status == "CANCELLED" and dep_status == "UNPAID":
        required = Decimal("0.00")
    return {
        "deposit_required": required,
        "deposit_paid": paid_sum,
        "deposit_status": dep_status,
        "deposits": deposits,
    }


def record_deposit(
    connection,
    reservation_id: int,
    total_price: Decimal,
    amount: Decimal | None,
    method: str,
    transaction_ref: str | None,
    note: str | None,
    actor_user_id: int,
    audit_fn,
    confirm_immediately: bool = False,
) -> dict:
    """Record a deposit request (`PENDING` for guests, `PAID` when recorded by reception/admin)."""
    _require_deposit_table(connection)
    if not confirm_immediately and method == "CASH":
        raise invalid(
            "INVALID_DEPOSIT_METHOD",
            "Khách hàng đặt cọc trực tuyến chỉ được chọn TRANSFER, CARD hoặc EWALLET.",
        )

    required = required_deposit_amount(total_price)
    existing = connection.execute(
        """
        SELECT COALESCE(SUM(amount), 0) AS committed
        FROM reservation_deposit
        WHERE reservation_id = %s AND status IN ('PENDING', 'PAID', 'APPLIED')
        """,
        (reservation_id,),
    ).fetchone()
    already_committed = _q(Decimal(existing["committed"]))
    remaining_total = max(Decimal("0.00"), _q(total_price - already_committed))
    if remaining_total <= 0:
        raise conflict("DEPOSIT_ALREADY_FULL", "Đơn đặt phòng này đã có khoản thanh toán/chờ xác nhận đủ tiền.")

    target_amount = _q(amount) if amount is not None else max(Decimal("0.00"), required - already_committed)
    if target_amount <= 0:
        raise invalid("INVALID_DEPOSIT_AMOUNT", "Số tiền đặt cọc phải lớn hơn 0.")
    if already_committed == 0 and required > 0 and target_amount < required:
        raise invalid(
            "DEPOSIT_BELOW_MINIMUM",
            f"Tiền cọc tối thiểu là 30% tổng đơn ({required:,.0f} VNĐ).",
        )
    if target_amount > remaining_total:
        raise invalid(
            "DEPOSIT_EXCEEDS_TOTAL",
            "Số tiền cọc vượt quá tổng giá trị đơn đặt phòng.",
        )

    cleaned_ref = transaction_ref.strip() if transaction_ref and transaction_ref.strip() else None
    if cleaned_ref is not None:
        dup = connection.execute(
            "SELECT 1 FROM reservation_deposit WHERE transaction_ref = %s",
            (cleaned_ref,),
        ).fetchone()
        if dup is not None:
            raise conflict("DUPLICATE_TRANSACTION_REF", "Mã giao dịch đặt cọc này đã tồn tại.")

    initial_status = "PAID" if confirm_immediately else "PENDING"
    row = connection.execute(
        """
        INSERT INTO reservation_deposit
            (reservation_id, amount, method, status, transaction_ref, paid_at, note, created_at)
        VALUES (%s, %s, %s, %s, %s, CASE WHEN %s = 'PAID' THEN now() ELSE NULL END, %s, now())
        RETURNING deposit_id, reservation_id, amount, method, status,
                  transaction_ref, paid_at, settled_at, note
        """,
        (reservation_id, target_amount, method, initial_status, cleaned_ref, initial_status, note),
    ).fetchone()

    audit_action = "RESERVATION_DEPOSIT_PAID" if confirm_immediately else "RESERVATION_DEPOSIT_SUBMITTED"
    audit_fn(
        connection,
        actor_user_id,
        reservation_id,
        audit_action,
        {
            "deposit_id": row["deposit_id"],
            "amount": str(target_amount),
            "method": method,
            "status": initial_status,
            "transaction_ref": cleaned_ref,
        },
    )
    return dict(row)


def confirm_deposit(
    connection,
    reservation_id: int,
    deposit_id: int,
    actor_user_id: int,
    audit_fn,
) -> dict:
    """Confirm a PENDING deposit as PAID (reception/admin only)."""
    _require_deposit_table(connection)
    row = connection.execute(
        """
        SELECT deposit_id, reservation_id, amount, method, status, transaction_ref
        FROM reservation_deposit
        WHERE deposit_id = %s AND reservation_id = %s
        FOR UPDATE
        """,
        (deposit_id, reservation_id),
    ).fetchone()
    if row is None:
        raise not_found("DEPOSIT_NOT_FOUND", "Không tìm thấy khoản đặt cọc.")
    if row["status"] == "PAID":
        return dict(row)
    if row["status"] != "PENDING":
        raise conflict("DEPOSIT_NOT_CONFIRMABLE", "Chỉ có thể xác nhận khoản cọc đang ở trạng thái PENDING.")

    updated = connection.execute(
        """
        UPDATE reservation_deposit
        SET status = 'PAID', paid_at = now()
        WHERE deposit_id = %s
        RETURNING deposit_id, reservation_id, amount, method, status,
                  transaction_ref, paid_at, settled_at, note
        """,
        (deposit_id,),
    ).fetchone()
    audit_fn(
        connection,
        actor_user_id,
        reservation_id,
        "RESERVATION_DEPOSIT_CONFIRMED",
        {"deposit_id": deposit_id, "amount": str(updated["amount"])},
    )
    return dict(updated)


def apply_deposits_on_checkin(connection, reservation_id: int) -> Decimal:
    if not _table_exists(connection):
        return Decimal("0.00")
    rows = connection.execute(
        """
        UPDATE reservation_deposit
        SET status = 'APPLIED', settled_at = now()
        WHERE reservation_id = %s AND status = 'PAID'
        RETURNING amount
        """,
        (reservation_id,),
    ).fetchall()
    return _q(sum((Decimal(r["amount"]) for r in rows), Decimal("0.00")))


def settle_deposits_on_cancel(
    connection,
    reservation_id: int,
    earliest_check_in: date | None,
    actor_user_id: int,
    audit_fn,
) -> str | None:
    if not _table_exists(connection):
        return None
    # Unconfirmed PENDING deposits are simply voided/removed since no money was confirmed.
    connection.execute(
        "DELETE FROM reservation_deposit WHERE reservation_id = %s AND status = 'PENDING'",
        (reservation_id,),
    )
    new_status = "REFUNDED" if is_deposit_refundable(earliest_check_in) else "FORFEITED"
    rows = connection.execute(
        """
        UPDATE reservation_deposit
        SET status = %s, settled_at = now()
        WHERE reservation_id = %s AND status = 'PAID'
        RETURNING deposit_id, amount
        """,
        (new_status, reservation_id),
    ).fetchall()
    if not rows:
        return None
    total_settled = _q(sum((Decimal(r["amount"]) for r in rows), Decimal("0.00")))
    audit_fn(
        connection,
        actor_user_id,
        reservation_id,
        f"RESERVATION_DEPOSIT_{new_status}",
        {"amount": str(total_settled), "count": len(rows)},
    )
    return new_status


def sync_deposit_payments_to_invoice(
    connection,
    invoice_id: int,
    reservation_id: int,
    recorded_by_employee_id: int | None,
    next_id_fn,
) -> Decimal:
    """Post confirmed APPLIED/PAID deposits as idempotent payments on the issued invoice."""
    if not _table_exists(connection):
        return Decimal("0.00")
    deposits = connection.execute(
        """
        SELECT deposit_id, amount, method, paid_at
        FROM reservation_deposit
        WHERE reservation_id = %s AND status IN ('APPLIED', 'PAID')
        ORDER BY deposit_id
        """,
        (reservation_id,),
    ).fetchall()
    if not deposits:
        return Decimal("0.00")

    emp_id = recorded_by_employee_id
    if emp_id is None:
        stay_emp = connection.execute(
            "SELECT checked_in_by FROM stay WHERE reservation_id = %s",
            (reservation_id,),
        ).fetchone()
        emp_id = stay_emp["checked_in_by"] if stay_emp else None
    if emp_id is None:
        any_emp = connection.execute(
            "SELECT employee_id FROM employee ORDER BY employee_id LIMIT 1"
        ).fetchone()
        emp_id = any_emp["employee_id"] if any_emp else None
    if emp_id is None:
        return Decimal("0.00")

    posted = Decimal("0.00")
    for dep in deposits:
        tx_ref = f"DEPOSIT-{dep['deposit_id']}"
        already = connection.execute(
            "SELECT 1 FROM payment WHERE transaction_ref = %s",
            (tx_ref,),
        ).fetchone()
        if already is not None:
            continue
        pay_id = next_id_fn(connection, "payment", "payment_id")
        connection.execute(
            """
            INSERT INTO payment
                (payment_id, invoice_id, recorded_by, amount, method, transaction_ref, paid_at)
            VALUES (%s, %s, %s, %s, %s, %s, COALESCE(%s, now()))
            """,
            (
                pay_id,
                invoice_id,
                emp_id,
                dep["amount"],
                dep["method"],
                tx_ref,
                dep["paid_at"],
            ),
        )
        posted += Decimal(dep["amount"])
    return _q(posted)
