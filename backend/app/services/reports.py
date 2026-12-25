"""Week 5 Admin Reports (R01 – R06).

Implements the exact SQL & JSON contracts specified in:
  - docs/REPORT_FORMULAS_R01_R06.md
  - database/reports/r01_r06_reports.sql (HMS-W4-TRANG)
  - docs/evidence/w04/r01_r06_expected_results.sql / .md

Anti-fan-out rule: child tables (`folio_item`, `payment`, `stay_room`) are
ALWAYS aggregated in isolated CTEs by `folio_id` / `invoice_id` / `stay_id`
before joining across 1-to-many boundaries.
"""

from datetime import date
from decimal import Decimal

from app.errors import invalid

MAX_REPORT_DAYS = 366
PAYMENT_METHODS = ("CASH", "CARD", "TRANSFER", "EWALLET")
SERVICE_CATEGORIES = ("FOOD", "LAUNDRY", "BEVERAGE", "SPA", "TRANSPORT", "OTHER")
RESERVATION_STATUSES = (
    "PENDING",
    "CONFIRMED",
    "CHECKED_IN",
    "CHECKED_OUT",
    "CANCELLED",
    "NO_SHOW",
)
GRANULARITY_MAP = {"DAY": "day", "WEEK": "week", "MONTH": "month"}


def validate_report_period(from_date: date, to_date: date) -> int:
    if to_date <= from_date:
        raise invalid("INVALID_REPORT_PERIOD", "Ngày kết thúc báo cáo phải lớn hơn ngày bắt đầu.")
    days = (to_date - from_date).days
    if days > MAX_REPORT_DAYS:
        raise invalid(
            "INVALID_REPORT_PERIOD",
            f"Khoảng thời gian báo cáo không vượt quá {MAX_REPORT_DAYS} ngày.",
        )
    return days


def _prepare_tz(connection) -> None:
    # Aligns all date/timestamptz boundaries with hotel.timezone (Asia/Ho_Chi_Minh),
    # safe on read-only connections.
    connection.execute("SELECT set_config('TimeZone', 'Asia/Ho_Chi_Minh', true)")


def _num(val) -> float:
    if val is None:
        return 0.0
    if isinstance(val, Decimal):
        return float(round(val, 2))
    return round(float(val), 2)


def _period(from_date: date, to_date: date) -> dict[str, str]:
    return {"from_date": from_date.isoformat(), "to_date": to_date.isoformat()}


# ============================================================================
# R01 — Occupancy Report
# ============================================================================


def r01_occupancy(
    connection, from_date: date, to_date: date, room_type_id: int | None = None
) -> dict:
    validate_report_period(from_date, to_date)
    _prepare_tz(connection)

    rows = connection.execute(
        """
        WITH active_rooms AS (
            SELECT r.room_id, r.room_type_id, rt.name AS room_type_name
            FROM room r
            JOIN room_type rt ON rt.room_type_id = r.room_type_id
            WHERE r.is_active IS TRUE
              AND r.maintenance_status <> 'OUT_OF_ORDER'
              AND (%(room_type_id)s::bigint IS NULL OR r.room_type_id = %(room_type_id)s)
        ),
        valid_bookings AS (
            SELECT rr.room_id, rr.check_in_date, rr.check_out_date
            FROM reservation_room rr
            JOIN reservation res ON res.reservation_id = rr.reservation_id
            WHERE rr.is_cancelled IS FALSE
              AND res.status IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT')
              AND rr.check_in_date < %(to_date)s::date
              AND rr.check_out_date > %(from_date)s::date
        ),
        occupied AS (
            SELECT
                ar.room_type_id,
                COALESCE(SUM(
                    GREATEST(
                        0,
                        LEAST(vb.check_out_date, %(to_date)s::date)
                        - GREATEST(vb.check_in_date, %(from_date)s::date)
                    )
                ), 0) AS occupied_nights
            FROM active_rooms ar
            JOIN valid_bookings vb ON vb.room_id = ar.room_id
            GROUP BY ar.room_type_id
        )
        SELECT
            rt.room_type_id,
            rt.name AS room_type_name,
            COUNT(ar.room_id) AS active_room_count,
            COUNT(ar.room_id) * (%(to_date)s::date - %(from_date)s::date) AS total_room_nights,
            COALESCE(o.occupied_nights, 0) AS occupied_room_nights
        FROM active_rooms ar
        JOIN room_type rt ON rt.room_type_id = ar.room_type_id
        LEFT JOIN occupied o ON o.room_type_id = rt.room_type_id
        GROUP BY rt.room_type_id, rt.name, o.occupied_nights
        ORDER BY rt.room_type_id
        """,
        {"from_date": from_date, "to_date": to_date, "room_type_id": room_type_id},
    ).fetchall()

    breakdown = []
    active_rooms_total = 0
    total_rn = 0
    occupied_rn = 0
    for r in rows:
        trn = int(r["total_room_nights"])
        orn = int(r["occupied_room_nights"])
        arn = max(0, trn - orn)
        pct = round((orn * 100.0 / trn), 2) if trn > 0 else 0.0
        active_rooms_total += int(r["active_room_count"])
        total_rn += trn
        occupied_rn += orn
        breakdown.append(
            {
                "room_type_id": r["room_type_id"],
                "room_type_name": r["room_type_name"],
                "total_room_nights": trn,
                "occupied_room_nights": orn,
                "available_room_nights": arn,
                "occupancy_rate_pct": pct,
            }
        )

    available_rn = max(0, total_rn - occupied_rn)
    total_pct = round((occupied_rn * 100.0 / total_rn), 2) if total_rn > 0 else 0.0
    return {
        "report_code": "R01",
        "period": _period(from_date, to_date),
        "summary": {
            "active_rooms": active_rooms_total,
            "total_room_nights": total_rn,
            "occupied_room_nights": occupied_rn,
            "available_room_nights": available_rn,
            "occupancy_rate_pct": total_pct,
        },
        "breakdown_by_room_type": breakdown,
    }


# ============================================================================
# R02 — Revenue, ADR & RevPAR Report
# ============================================================================


def r02_revenue(
    connection,
    from_date: date,
    to_date: date,
    room_type_id: int | None = None,
    granularity: str = "DAY",
    limit: int = 366,
) -> dict:
    validate_report_period(from_date, to_date)
    trunc_unit = GRANULARITY_MAP.get(granularity.upper())
    if trunc_unit is None:
        raise invalid("INVALID_GRANULARITY", "Chu kỳ gom nhóm chỉ nhận DAY, WEEK hoặc MONTH.")
    _prepare_tz(connection)

    params = {
        "from_date": from_date,
        "to_date": to_date,
        "room_type_id": room_type_id,
        "trunc_unit": trunc_unit,
        "limit": limit,
    }

    summary_row = connection.execute(
        """
        WITH valid_invoices AS (
            SELECT i.invoice_id, i.folio_id, i.subtotal, i.discount_total, i.tax_amount, i.issued_at
            FROM invoice i
            WHERE i.status IN ('ISSUED', 'PARTIAL', 'PAID')
              AND i.issued_at >= %(from_date)s::date::timestamptz
              AND i.issued_at <  %(to_date)s::date::timestamptz
              AND (
                  %(room_type_id)s::bigint IS NULL
                  OR EXISTS (
                      SELECT 1
                      FROM folio f
                      JOIN stay s ON s.stay_id = f.stay_id
                      JOIN reservation_room rr ON rr.reservation_id = s.reservation_id
                      JOIN room rm ON rm.room_id = rr.room_id
                      WHERE f.folio_id = i.folio_id
                        AND rr.is_cancelled IS FALSE
                        AND rm.room_type_id = %(room_type_id)s
                  )
              )
        ),
        folio_revenue AS (
            SELECT
                fi.folio_id,
                SUM(CASE WHEN fi.source_key LIKE 'ROOM:%%' THEN fi.quantity * fi.unit_price ELSE 0 END) AS room_revenue,
                SUM(CASE WHEN fi.source_key LIKE 'SO%%'    THEN fi.quantity * fi.unit_price ELSE 0 END) AS service_revenue,
                SUM(CASE WHEN COALESCE(fi.source_key, '') NOT LIKE 'ROOM:%%'
                          AND COALESCE(fi.source_key, '') NOT LIKE 'SO%%'
                         THEN fi.quantity * fi.unit_price ELSE 0 END) AS other_charge_revenue
            FROM folio_item fi
            WHERE fi.entry_type = 'CHARGE'
            GROUP BY fi.folio_id
        ),
        occupied_nights_total AS (
            SELECT COALESCE(SUM(
                GREATEST(
                    0,
                    LEAST(rr.check_out_date, %(to_date)s::date)
                    - GREATEST(rr.check_in_date, %(from_date)s::date)
                )
            ), 0) AS total_occ
            FROM reservation_room rr
            JOIN reservation res ON res.reservation_id = rr.reservation_id
            JOIN room rm ON rm.room_id = rr.room_id
            WHERE rr.is_cancelled IS FALSE
              AND res.status IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT')
              AND rr.check_in_date < %(to_date)s::date
              AND rr.check_out_date > %(from_date)s::date
              AND (%(room_type_id)s::bigint IS NULL OR rm.room_type_id = %(room_type_id)s)
        ),
        total_room_nights AS (
            SELECT COUNT(r.room_id) * (%(to_date)s::date - %(from_date)s::date) AS trn
            FROM room r
            WHERE r.is_active IS TRUE
              AND r.maintenance_status <> 'OUT_OF_ORDER'
              AND (%(room_type_id)s::bigint IS NULL OR r.room_type_id = %(room_type_id)s)
        )
        SELECT
            COUNT(vi.invoice_id) AS invoice_count,
            COALESCE(ROUND(SUM(COALESCE(fr.room_revenue, 0)), 2), 0.00) AS room_revenue,
            COALESCE(ROUND(SUM(COALESCE(fr.service_revenue, 0)), 2), 0.00) AS service_revenue,
            COALESCE(ROUND(SUM(COALESCE(fr.other_charge_revenue, 0)), 2), 0.00) AS other_charge_revenue,
            COALESCE(ROUND(SUM(vi.subtotal), 2), 0.00) AS subtotal,
            COALESCE(ROUND(SUM(vi.discount_total), 2), 0.00) AS discount_total,
            COALESCE(ROUND(SUM(vi.subtotal - vi.discount_total), 2), 0.00) AS net_revenue,
            COALESCE(ROUND(SUM(vi.tax_amount), 2), 0.00) AS tax_amount,
            COALESCE(ROUND(SUM(vi.subtotal - vi.discount_total + vi.tax_amount), 2), 0.00) AS gross_revenue,
            COALESCE(ROUND(SUM(COALESCE(fr.room_revenue, 0)) / NULLIF(MAX(ont.total_occ), 0), 2), 0.00) AS adr,
            COALESCE(ROUND(SUM(COALESCE(fr.room_revenue, 0)) / NULLIF(MAX(trn.trn), 0), 2), 0.00) AS revpar
        FROM valid_invoices vi
        LEFT JOIN folio_revenue fr ON fr.folio_id = vi.folio_id
        CROSS JOIN occupied_nights_total ont
        CROSS JOIN total_room_nights trn
        """,
        params,
    ).fetchone()

    series_rows = connection.execute(
        """
        WITH valid_invoices AS (
            SELECT i.invoice_id, i.folio_id, i.subtotal, i.discount_total, i.tax_amount, i.issued_at
            FROM invoice i
            WHERE i.status IN ('ISSUED', 'PARTIAL', 'PAID')
              AND i.issued_at >= %(from_date)s::date::timestamptz
              AND i.issued_at <  %(to_date)s::date::timestamptz
              AND (
                  %(room_type_id)s::bigint IS NULL
                  OR EXISTS (
                      SELECT 1
                      FROM folio f
                      JOIN stay s ON s.stay_id = f.stay_id
                      JOIN reservation_room rr ON rr.reservation_id = s.reservation_id
                      JOIN room rm ON rm.room_id = rr.room_id
                      WHERE f.folio_id = i.folio_id
                        AND rr.is_cancelled IS FALSE
                        AND rm.room_type_id = %(room_type_id)s
                  )
              )
        ),
        folio_revenue AS (
            SELECT
                fi.folio_id,
                SUM(CASE WHEN fi.source_key LIKE 'ROOM:%%' THEN fi.quantity * fi.unit_price ELSE 0 END) AS room_revenue,
                SUM(CASE WHEN fi.source_key LIKE 'SO%%'    THEN fi.quantity * fi.unit_price ELSE 0 END) AS service_revenue
            FROM folio_item fi
            WHERE fi.entry_type = 'CHARGE'
            GROUP BY fi.folio_id
        )
        SELECT
            to_char(date_trunc(%(trunc_unit)s, vi.issued_at), 'YYYY-MM-DD') AS bucket,
            COALESCE(ROUND(SUM(COALESCE(fr.room_revenue, 0)), 2), 0.00) AS room_revenue,
            COALESCE(ROUND(SUM(COALESCE(fr.service_revenue, 0)), 2), 0.00) AS service_revenue,
            COALESCE(ROUND(SUM(vi.subtotal - vi.discount_total), 2), 0.00) AS net_revenue,
            COALESCE(ROUND(SUM(vi.subtotal - vi.discount_total + vi.tax_amount), 2), 0.00) AS gross_revenue
        FROM valid_invoices vi
        LEFT JOIN folio_revenue fr ON fr.folio_id = vi.folio_id
        GROUP BY date_trunc(%(trunc_unit)s, vi.issued_at)
        ORDER BY date_trunc(%(trunc_unit)s, vi.issued_at)
        LIMIT %(limit)s
        """,
        params,
    ).fetchall()

    return {
        "report_code": "R02",
        "period": _period(from_date, to_date),
        "currency": "VND",
        "summary": {
            "invoice_count": int(summary_row["invoice_count"]),
            "room_revenue": _num(summary_row["room_revenue"]),
            "service_revenue": _num(summary_row["service_revenue"]),
            "other_charge_revenue": _num(summary_row["other_charge_revenue"]),
            "subtotal": _num(summary_row["subtotal"]),
            "discount_total": _num(summary_row["discount_total"]),
            "net_revenue": _num(summary_row["net_revenue"]),
            "tax_amount": _num(summary_row["tax_amount"]),
            "gross_revenue": _num(summary_row["gross_revenue"]),
            "adr": _num(summary_row["adr"]),
            "revpar": _num(summary_row["revpar"]),
        },
        "series": [
            {
                "bucket": s["bucket"],
                "room_revenue": _num(s["room_revenue"]),
                "service_revenue": _num(s["service_revenue"]),
                "net_revenue": _num(s["net_revenue"]),
                "gross_revenue": _num(s["gross_revenue"]),
            }
            for s in series_rows
        ],
    }


# ============================================================================
# R03 — Billing & Cashflow Report
# ============================================================================


def r03_billing_cashflow(
    connection, from_date: date, to_date: date, limit: int = 100
) -> dict:
    validate_report_period(from_date, to_date)
    _prepare_tz(connection)

    params = {"from_date": from_date, "to_date": to_date, "limit": limit}
    summary = connection.execute(
        """
        WITH paid_per_invoice AS (
            SELECT invoice_id, SUM(amount) AS paid_sum
            FROM payment
            GROUP BY invoice_id
        )
        SELECT
            (SELECT COALESCE(ROUND(SUM(i.subtotal - i.discount_total + i.tax_amount), 2), 0.00)
             FROM invoice i
             WHERE i.status IN ('ISSUED', 'PARTIAL', 'PAID')
               AND i.issued_at >= %(from_date)s::date::timestamptz
               AND i.issued_at <  %(to_date)s::date::timestamptz) AS billed_gross_total,

            (SELECT COALESCE(ROUND(SUM(pm.amount), 2), 0.00)
             FROM payment pm
             WHERE pm.paid_at >= %(from_date)s::date::timestamptz
               AND pm.paid_at <  %(to_date)s::date::timestamptz) AS collected_total,

            (SELECT COALESCE(ROUND(SUM(GREATEST(0, (i.subtotal - i.discount_total + i.tax_amount) - COALESCE(ppi.paid_sum, 0))), 2), 0.00)
             FROM invoice i
             LEFT JOIN paid_per_invoice ppi ON ppi.invoice_id = i.invoice_id
             WHERE i.status IN ('ISSUED', 'PARTIAL')) AS outstanding_ar_balance,

            (SELECT COALESCE(ROUND(SUM(fi.quantity * fi.unit_price), 2), 0.00)
             FROM folio f
             JOIN folio_item fi ON fi.folio_id = f.folio_id
             WHERE f.status = 'OPEN') AS unbilled_open_folio_total
        """,
        params,
    ).fetchone()

    method_rows = {
        r["method"]: r
        for r in connection.execute(
            """
            SELECT pm.method, COUNT(*) AS tx_count, COALESCE(ROUND(SUM(pm.amount), 2), 0.00) AS amount
            FROM payment pm
            WHERE pm.paid_at >= %(from_date)s::date::timestamptz
              AND pm.paid_at <  %(to_date)s::date::timestamptz
            GROUP BY pm.method
            """,
            params,
        ).fetchall()
    }
    collections_by_method = [
        {
            "method": m,
            "tx_count": int(method_rows[m]["tx_count"]) if m in method_rows else 0,
            "amount": _num(method_rows[m]["amount"]) if m in method_rows else 0.0,
        }
        for m in PAYMENT_METHODS
    ]

    # Separate CTEs for stay_room and folio_item prevent multiplication on multi-room stays!
    open_folio_rows = connection.execute(
        """
        WITH folio_accrued AS (
            SELECT folio_id, COALESCE(ROUND(SUM(quantity * unit_price), 2), 0.00) AS accrued_amount
            FROM folio_item
            GROUP BY folio_id
        ),
        stay_rooms_agg AS (
            SELECT sr.stay_id, string_agg(r.room_number, ', ' ORDER BY r.room_number) AS room_numbers
            FROM stay_room sr
            JOIN room r ON r.room_id = sr.room_id
            GROUP BY sr.stay_id
        )
        SELECT
            f.folio_id,
            f.stay_id,
            g.full_name AS guest_name,
            COALESCE(sra.room_numbers, '-') AS room_number,
            COALESCE(fa.accrued_amount, 0.00) AS accrued_amount
        FROM folio f
        JOIN stay st ON st.stay_id = f.stay_id
        JOIN reservation res ON res.reservation_id = st.reservation_id
        LEFT JOIN guest g ON g.guest_id = res.booked_by_guest_id
        LEFT JOIN folio_accrued fa ON fa.folio_id = f.folio_id
        LEFT JOIN stay_rooms_agg sra ON sra.stay_id = f.stay_id
        WHERE f.status = 'OPEN'
        ORDER BY f.folio_id
        LIMIT %(limit)s
        """,
        params,
    ).fetchall()

    return {
        "report_code": "R03",
        "period": _period(from_date, to_date),
        "currency": "VND",
        "summary": {
            "billed_gross_total": _num(summary["billed_gross_total"]),
            "collected_total": _num(summary["collected_total"]),
            "outstanding_ar_balance": _num(summary["outstanding_ar_balance"]),
            "unbilled_open_folio_total": _num(summary["unbilled_open_folio_total"]),
        },
        "collections_by_method": collections_by_method,
        "open_folios": [
            {
                "folio_id": r["folio_id"],
                "stay_id": r["stay_id"],
                "guest_name": r["guest_name"],
                "room_number": r["room_number"],
                "accrued_amount": _num(r["accrued_amount"]),
            }
            for r in open_folio_rows
        ],
    }


# ============================================================================
# R04 — Booking Funnel & Promo Performance Report
# ============================================================================


def r04_booking_funnel(
    connection, from_date: date, to_date: date, room_type_id: int | None = None
) -> dict:
    validate_report_period(from_date, to_date)
    _prepare_tz(connection)

    params = {"from_date": from_date, "to_date": to_date, "room_type_id": room_type_id}
    row = connection.execute(
        """
        WITH res_in_period AS (
            SELECT r.reservation_id, r.status, r.created_at
            FROM reservation r
            WHERE r.created_at >= %(from_date)s::date::timestamptz
              AND r.created_at <  %(to_date)s::date::timestamptz
              AND (
                  %(room_type_id)s::bigint IS NULL
                  OR EXISTS (
                      SELECT 1
                      FROM reservation_room rr
                      JOIN room rm ON rm.room_id = rr.room_id
                      WHERE rr.reservation_id = r.reservation_id
                        AND rm.room_type_id = %(room_type_id)s
                  )
              )
        ),
        booking_stats AS (
            SELECT
                COUNT(*) AS total_reservations,
                COUNT(*) FILTER (WHERE status = 'PENDING')     AS pending_count,
                COUNT(*) FILTER (WHERE status = 'CONFIRMED')   AS confirmed_count,
                COUNT(*) FILTER (WHERE status = 'CHECKED_IN')  AS checked_in_count,
                COUNT(*) FILTER (WHERE status = 'CHECKED_OUT') AS checked_out_count,
                COUNT(*) FILTER (WHERE status = 'CANCELLED')   AS cancelled_count,
                COUNT(*) FILTER (WHERE status = 'NO_SHOW')     AS no_show_count,
                COALESCE(ROUND(COUNT(*) FILTER (WHERE status = 'CANCELLED')::numeric * 100 / NULLIF(COUNT(*), 0), 2), 0.00) AS cancellation_rate_pct,
                COALESCE(ROUND(COUNT(*) FILTER (WHERE status = 'NO_SHOW')::numeric * 100   / NULLIF(COUNT(*), 0), 2), 0.00) AS no_show_rate_pct
            FROM res_in_period
        ),
        lead_alos AS (
            SELECT
                COALESCE(ROUND(AVG(rr.check_in_date - r.created_at::date), 2), 0.00) AS avg_lead_time_days,
                COALESCE(ROUND(AVG(rr.check_out_date - rr.check_in_date), 2), 0.00)  AS avg_length_of_stay_nights
            FROM res_in_period r
            JOIN reservation_room rr ON rr.reservation_id = r.reservation_id
            JOIN room rm ON rm.room_id = rr.room_id
            WHERE rr.is_cancelled IS FALSE
              AND (%(room_type_id)s::bigint IS NULL OR rm.room_type_id = %(room_type_id)s)
        )
        SELECT bs.*, la.avg_lead_time_days, la.avg_length_of_stay_nights
        FROM booking_stats bs
        CROSS JOIN lead_alos la
        """,
        params,
    ).fetchone()

    promo_rows = connection.execute(
        """
        SELECT
            d.discount_id,
            d.code,
            d.discount_type,
            COUNT(rd.reservation_id) AS usage_count,
            COALESCE(ROUND(SUM(rd.discount_amount), 2), 0.00) AS total_discount_amount
        FROM reservation r
        JOIN reservation_discount rd ON rd.reservation_id = r.reservation_id
        JOIN discount d ON d.discount_id = rd.discount_id
        WHERE r.created_at >= %(from_date)s::date::timestamptz
          AND r.created_at <  %(to_date)s::date::timestamptz
          AND r.status <> 'CANCELLED'
          AND (
              %(room_type_id)s::bigint IS NULL
              OR EXISTS (
                  SELECT 1
                  FROM reservation_room rr
                  JOIN room rm ON rm.room_id = rr.room_id
                  WHERE rr.reservation_id = r.reservation_id
                    AND rm.room_type_id = %(room_type_id)s
              )
          )
        GROUP BY d.discount_id, d.code, d.discount_type
        ORDER BY d.discount_id
        """,
        params,
    ).fetchall()

    return {
        "report_code": "R04",
        "period": _period(from_date, to_date),
        "summary": {
            "total_reservations": int(row["total_reservations"]),
            "status_breakdown": {
                "PENDING": int(row["pending_count"]),
                "CONFIRMED": int(row["confirmed_count"]),
                "CHECKED_IN": int(row["checked_in_count"]),
                "CHECKED_OUT": int(row["checked_out_count"]),
                "CANCELLED": int(row["cancelled_count"]),
                "NO_SHOW": int(row["no_show_count"]),
            },
            "cancellation_rate_pct": _num(row["cancellation_rate_pct"]),
            "no_show_rate_pct": _num(row["no_show_rate_pct"]),
            "avg_lead_time_days": _num(row["avg_lead_time_days"]),
            "avg_length_of_stay_nights": _num(row["avg_length_of_stay_nights"]),
        },
        "promo_performance": [
            {
                "discount_id": p["discount_id"],
                "code": p["code"],
                "discount_type": p["discount_type"],
                "usage_count": int(p["usage_count"]),
                "total_discount_amount": _num(p["total_discount_amount"]),
            }
            for p in promo_rows
        ],
    }


# ============================================================================
# R05 — Services Revenue & SLA Report
# ============================================================================


def r05_services(connection, from_date: date, to_date: date) -> dict:
    validate_report_period(from_date, to_date)
    _prepare_tz(connection)

    params = {"from_date": from_date, "to_date": to_date}
    summary = connection.execute(
        """
        WITH orders_in_period AS (
            SELECT so.*
            FROM service_order so
            WHERE so.ordered_at >= %(from_date)s::date::timestamptz
              AND so.ordered_at <  %(to_date)s::date::timestamptz
        ),
        sales AS (
            SELECT COALESCE(ROUND(SUM(soi.quantity * soi.unit_price), 2), 0.00) AS total_service_sales
            FROM orders_in_period op
            JOIN service_order_item soi ON soi.service_order_id = op.service_order_id
            WHERE op.status = 'COMPLETED'
        ),
        sla AS (
            SELECT COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (op.completed_at - op.ordered_at)) / 60), 2), 0.00)
                   AS avg_fulfillment_minutes
            FROM orders_in_period op
            WHERE op.status = 'COMPLETED'
        ),
        attach AS (
            SELECT COALESCE(ROUND(
                COUNT(DISTINCT sr.stay_id) FILTER (WHERE op_c.service_order_id IS NOT NULL)::numeric * 100
                / NULLIF(COUNT(DISTINCT sr.stay_id), 0),
                2
            ), 0.00) AS service_attach_rate_pct
            FROM stay_room sr
            JOIN stay st ON st.stay_id = sr.stay_id
            LEFT JOIN orders_in_period op_c
                ON op_c.stay_room_id = sr.stay_room_id
               AND op_c.status = 'COMPLETED'
            WHERE st.actual_check_in >= %(from_date)s::date::timestamptz
              AND st.actual_check_in <  %(to_date)s::date::timestamptz
        )
        SELECT
            (SELECT COUNT(*) FROM orders_in_period) AS total_orders,
            (SELECT COUNT(*) FROM orders_in_period WHERE status = 'COMPLETED') AS completed_orders,
            (SELECT COUNT(*) FROM orders_in_period WHERE status = 'IN_PROGRESS') AS in_progress_orders,
            (SELECT COUNT(*) FROM orders_in_period WHERE status = 'CANCELLED') AS cancelled_orders,
            (SELECT total_service_sales FROM sales) AS total_service_sales,
            (SELECT avg_fulfillment_minutes FROM sla) AS avg_fulfillment_minutes,
            (SELECT service_attach_rate_pct FROM attach) AS service_attach_rate_pct
        """,
        params,
    ).fetchone()

    cat_rows = {
        r["category"]: r
        for r in connection.execute(
            """
            SELECT
                sv.category,
                COUNT(soi.service_order_item_id) AS order_items,
                COALESCE(ROUND(SUM(soi.quantity), 2), 0.00) AS quantity,
                COALESCE(ROUND(SUM(soi.quantity * soi.unit_price), 2), 0.00) AS revenue
            FROM service_order so
            JOIN service_order_item soi ON soi.service_order_id = so.service_order_id
            JOIN service sv ON sv.service_id = soi.service_id
            WHERE so.ordered_at >= %(from_date)s::date::timestamptz
              AND so.ordered_at <  %(to_date)s::date::timestamptz
              AND so.status = 'COMPLETED'
            GROUP BY sv.category
            """,
            params,
        ).fetchall()
    }

    return {
        "report_code": "R05",
        "period": _period(from_date, to_date),
        "currency": "VND",
        "summary": {
            "total_orders": int(summary["total_orders"]),
            "completed_orders": int(summary["completed_orders"]),
            "in_progress_orders": int(summary["in_progress_orders"]),
            "cancelled_orders": int(summary["cancelled_orders"]),
            "total_service_sales": _num(summary["total_service_sales"]),
            "avg_fulfillment_minutes": _num(summary["avg_fulfillment_minutes"]),
            "service_attach_rate_pct": _num(summary["service_attach_rate_pct"]),
        },
        "breakdown_by_category": [
            {
                "category": cat,
                "order_items": int(cat_rows[cat]["order_items"]) if cat in cat_rows else 0,
                "quantity": _num(cat_rows[cat]["quantity"]) if cat in cat_rows else 0.0,
                "revenue": _num(cat_rows[cat]["revenue"]) if cat in cat_rows else 0.0,
            }
            for cat in SERVICE_CATEGORIES
        ],
    }


# ============================================================================
# R06 — Housekeeping, Maintenance & Guest CSAT Report
# ============================================================================


def r06_operations_csat(connection, from_date: date, to_date: date) -> dict:
    validate_report_period(from_date, to_date)
    _prepare_tz(connection)

    params = {"from_date": from_date, "to_date": to_date}
    row = connection.execute(
        """
        WITH hk AS (
            SELECT
                COUNT(*) FILTER (WHERE status <> 'CANCELLED')                AS total_active_tasks,
                COUNT(*) FILTER (WHERE status = 'COMPLETED')                 AS completed_tasks,
                COUNT(*) FILTER (WHERE status IN ('PENDING', 'IN_PROGRESS')) AS pending_or_in_progress,
                COALESCE(ROUND(
                    COUNT(*) FILTER (WHERE status = 'COMPLETED')::numeric * 100
                    / NULLIF(COUNT(*) FILTER (WHERE status <> 'CANCELLED'), 0),
                    2
                ), 0.00) AS completion_rate_pct,
                COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - scheduled_at)) / 60)
                    FILTER (WHERE status = 'COMPLETED'), 2), 0.00) AS avg_turnaround_minutes
            FROM housekeeping_task
            WHERE scheduled_at >= %(from_date)s::date::timestamptz
              AND scheduled_at <  %(to_date)s::date::timestamptz
        ),
        maint AS (
            SELECT
                COUNT(*) AS total_tickets,
                COUNT(*) FILTER (WHERE status IN ('OPEN', 'IN_PROGRESS')) AS open_or_in_progress,
                COUNT(*) FILTER (WHERE status IN ('RESOLVED', 'CLOSED'))  AS resolved_or_closed,
                COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (closed_at - reported_at)) / 3600)
                    FILTER (WHERE closed_at IS NOT NULL), 2), 0.00) AS mttr_hours,
                (SELECT COUNT(*) FROM room WHERE maintenance_status = 'OUT_OF_ORDER') AS out_of_order_rooms_now
            FROM maintenance_ticket
            WHERE reported_at >= %(from_date)s::date::timestamptz
              AND reported_at <  %(to_date)s::date::timestamptz
        ),
        csat AS (
            SELECT
                COUNT(*) AS review_count,
                COALESCE(ROUND(AVG(rating), 2), 0.00) AS avg_rating,
                COALESCE(ROUND(COUNT(*) FILTER (WHERE rating = 5)::numeric * 100 / NULLIF(COUNT(*), 0), 2), 0.00) AS five_star_share_pct,
                COUNT(*) FILTER (WHERE rating = 5) AS r5,
                COUNT(*) FILTER (WHERE rating = 4) AS r4,
                COUNT(*) FILTER (WHERE rating = 3) AS r3,
                COUNT(*) FILTER (WHERE rating = 2) AS r2,
                COUNT(*) FILTER (WHERE rating = 1) AS r1
            FROM guest_review
            WHERE created_at >= %(from_date)s::date::timestamptz
              AND created_at <  %(to_date)s::date::timestamptz
        )
        SELECT
            hk.total_active_tasks, hk.completed_tasks, hk.pending_or_in_progress,
            hk.completion_rate_pct, hk.avg_turnaround_minutes,
            maint.total_tickets, maint.open_or_in_progress, maint.resolved_or_closed,
            maint.mttr_hours, maint.out_of_order_rooms_now,
            csat.review_count, csat.avg_rating, csat.five_star_share_pct,
            csat.r5, csat.r4, csat.r3, csat.r2, csat.r1
        FROM hk CROSS JOIN maint CROSS JOIN csat
        """,
        params,
    ).fetchone()

    return {
        "report_code": "R06",
        "period": _period(from_date, to_date),
        "housekeeping": {
            "total_active_tasks": int(row["total_active_tasks"]),
            "completed_tasks": int(row["completed_tasks"]),
            "pending_or_in_progress": int(row["pending_or_in_progress"]),
            "completion_rate_pct": _num(row["completion_rate_pct"]),
            "avg_turnaround_minutes": _num(row["avg_turnaround_minutes"]),
        },
        "maintenance": {
            "total_tickets": int(row["total_tickets"]),
            "open_or_in_progress": int(row["open_or_in_progress"]),
            "resolved_or_closed": int(row["resolved_or_closed"]),
            "mttr_hours": _num(row["mttr_hours"]),
            "out_of_order_rooms_now": int(row["out_of_order_rooms_now"]),
        },
        "guest_satisfaction": {
            "review_count": int(row["review_count"]),
            "avg_rating": _num(row["avg_rating"]),
            "five_star_share_pct": _num(row["five_star_share_pct"]),
            "rating_distribution": {
                "5": int(row["r5"]),
                "4": int(row["r4"]),
                "3": int(row["r3"]),
                "2": int(row["r2"]),
                "1": int(row["r1"]),
            },
        },
    }
