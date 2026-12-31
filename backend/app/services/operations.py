"""Week 4 workflows: service orders, housekeeping, maintenance and post-checkout reviews.

Key invariants enforced in single transactions:
  - Completing a service order ALWAYS locks `folio` FOR UPDATE BEFORE locking
    `service_order` FOR UPDATE to prevent deadlocks with concurrent check-out /
    invoice issuance.
  - Each billed item uses deterministic `source_key = SOI:<service_order_item_id>`
    backed by `uq_folio_item_folio_source_key` + `uq_service_order_item_folio_item`,
    and closed/void folios reject any new order or charge posting (T06, T08).
  - Staff ownership is enforced at the API layer (T07): non-assigned staff get 403.
  - `room.housekeeping_status` and `room.maintenance_status` are updated strictly
    independently — cleaning never alters maintenance, repair never alters cleaning.
"""

from decimal import Decimal

from app.deps import CurrentUser
from app.errors import conflict, forbidden, invalid, not_found
from app.services import billing
from app.services.booking import ID_LOCK, audit, next_id, quantize_money


def _verify_active_employee(connection, employee_id: int) -> dict:
    emp = connection.execute(
        "SELECT employee_id, full_name FROM employee WHERE employee_id = %s AND is_active IS TRUE",
        (employee_id,),
    ).fetchone()
    if emp is None:
        raise not_found("EMPLOYEE_NOT_FOUND", "Không tìm thấy nhân viên đang hoạt động.")
    return emp


def _verify_active_room(connection, room_id: int, lock: bool = False) -> dict:
    room = connection.execute(
        "SELECT room_id, room_number, housekeeping_status, maintenance_status, is_active "
        "FROM room WHERE room_id = %s" + (" FOR UPDATE" if lock else ""),
        (room_id,),
    ).fetchone()
    if room is None:
        raise not_found("ROOM_NOT_FOUND", "Không tìm thấy phòng.")
    return room


# ============================================================================
# 1. SERVICE CATALOG & SERVICE ORDERS
# ============================================================================


def list_services(
    connection,
    category: str | None = None,
    include_inactive: bool = False,
    limit: int = 100,
    offset: int = 0,
) -> list[dict]:
    return connection.execute(
        """
        SELECT service_id, name, category, unit_price, is_active
        FROM service
        WHERE (%(include_inactive)s OR is_active IS TRUE)
          AND (%(category)s::varchar IS NULL OR category = %(category)s)
        ORDER BY service_id
        LIMIT %(limit)s OFFSET %(offset)s
        """,
        {
            "include_inactive": include_inactive,
            "category": category.strip().upper() if category else None,
            "limit": limit,
            "offset": offset,
        },
    ).fetchall()


ORDER_ITEMS_SQL = """
    SELECT soi.service_order_id, soi.service_order_item_id, soi.service_id,
           sv.name AS service_name, sv.category, sv.is_active AS service_is_active,
           soi.quantity, soi.unit_price, soi.folio_item_id,
           fi.source_key
    FROM service_order_item soi
    JOIN service sv ON sv.service_id = soi.service_id
    LEFT JOIN folio_item fi ON fi.folio_item_id = soi.folio_item_id
    WHERE soi.service_order_id = ANY(%s)
    ORDER BY soi.service_order_id, soi.service_order_item_id
"""


def fetch_service_orders(connection, order_ids: list[int]) -> list[dict]:
    if not order_ids:
        return []
    heads = connection.execute(
        """
        SELECT so.service_order_id, so.stay_room_id, sr.stay_id, sr.room_id, r.room_number,
               so.assigned_to, e.full_name AS assignee_name,
               so.status, so.ordered_at, so.completed_at
        FROM service_order so
        JOIN stay_room sr ON sr.stay_room_id = so.stay_room_id
        JOIN room r ON r.room_id = sr.room_id
        LEFT JOIN employee e ON e.employee_id = so.assigned_to
        WHERE so.service_order_id = ANY(%s)
        ORDER BY so.ordered_at DESC NULLS LAST, so.service_order_id DESC
        """,
        (order_ids,),
    ).fetchall()

    items_by_order: dict[int, list[dict]] = {}
    first_catalog_by_order: dict[int, dict] = {}
    for row in connection.execute(ORDER_ITEMS_SQL, (order_ids,)).fetchall():
        qty = Decimal(row["quantity"])
        price = quantize_money(Decimal(row["unit_price"]))
        line_total = quantize_money(qty * price)
        oid = row["service_order_id"]
        items_by_order.setdefault(oid, []).append(
            {
                "service_order_item_id": row["service_order_item_id"],
                "service_id": row["service_id"],
                "service_name": row["service_name"],
                "name": row["service_name"],
                "category": row["category"],
                "quantity": qty,
                "unit_price": price,
                "line_total": line_total,
                "folio_item_id": row["folio_item_id"],
                "source_key": row["source_key"],
            }
        )
        if oid not in first_catalog_by_order:
            first_catalog_by_order[oid] = {
                "service_id": row["service_id"],
                "name": row["service_name"],
                "category": row["category"],
                "unit_price": price,
                "is_active": bool(row["service_is_active"]),
            }

    result = []
    for head in heads:
        oid = head["service_order_id"]
        items = items_by_order.get(oid, [])
        first = items[0] if items else None
        total_price = sum((i["line_total"] for i in items), Decimal("0.00"))
        total_qty = sum((i["quantity"] for i in items), Decimal("0.00"))
        result.append(
            {
                **head,
                "service_id": first["service_id"] if first else None,
                "service_name": first["service_name"] if first else None,
                "category": first["category"] if first else None,
                "quantity": first["quantity"] if len(items) == 1 else total_qty,
                "unit_price": first["unit_price"] if first else Decimal("0.00"),
                "line_total": total_price,
                "total_price": total_price,
                "folio_item_id": first["folio_item_id"] if first else None,
                "source_key": first["source_key"] if first else None,
                "service": first_catalog_by_order.get(oid),
                "items": items,
            }
        )
    return result


def list_service_orders(
    connection,
    user: CurrentUser,
    stay_id: int | None = None,
    stay_room_id: int | None = None,
    status: str | None = None,
    assigned_to: int | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[dict]:
    if not user.is_staff and user.guest_id is None:
        raise forbidden()
    guest_filter = None if user.is_staff else user.guest_id
    ids = [
        row["service_order_id"]
        for row in connection.execute(
            """
            SELECT so.service_order_id
            FROM service_order so
            JOIN stay_room sr ON sr.stay_room_id = so.stay_room_id
            JOIN stay st ON st.stay_id = sr.stay_id
            JOIN reservation res ON res.reservation_id = st.reservation_id
            WHERE (%(guest_id)s::bigint IS NULL OR res.booked_by_guest_id = %(guest_id)s)
              AND (%(stay_id)s::bigint IS NULL OR sr.stay_id = %(stay_id)s)
              AND (%(stay_room_id)s::bigint IS NULL OR so.stay_room_id = %(stay_room_id)s)
              AND (%(status)s::varchar IS NULL OR so.status = %(status)s)
              AND (%(assigned_to)s::bigint IS NULL OR so.assigned_to = %(assigned_to)s)
            ORDER BY so.ordered_at DESC NULLS LAST, so.service_order_id DESC
            LIMIT %(limit)s OFFSET %(offset)s
            """,
            {
                "guest_id": guest_filter,
                "stay_id": stay_id,
                "stay_room_id": stay_room_id,
                "status": status.strip().upper() if status else None,
                "assigned_to": assigned_to,
                "limit": limit,
                "offset": offset,
            },
        ).fetchall()
    ]
    return fetch_service_orders(connection, ids)


def create_service_order(connection, user: CurrentUser, body) -> dict:
    """Create a PENDING service order on an active IN_HOUSE stay with an OPEN folio."""
    if not user.is_staff and user.guest_id is None:
        raise forbidden()

    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))

    if body.stay_room_id is not None:
        target = connection.execute(
            """
            SELECT sr.stay_room_id, sr.stay_id, sr.assigned_to AS room_released_at,
                   st.status AS stay_status, st.reservation_id,
                   res.booked_by_guest_id, f.folio_id, f.status AS folio_status
            FROM stay_room sr
            JOIN stay st ON st.stay_id = sr.stay_id
            JOIN reservation res ON res.reservation_id = st.reservation_id
            LEFT JOIN folio f ON f.stay_id = st.stay_id
            WHERE sr.stay_room_id = %s
            """,
            (body.stay_room_id,),
        ).fetchone()
        if target is not None and body.stay_id is not None and target["stay_id"] != body.stay_id:
            raise invalid("STAY_MISMATCH", "`stay_room_id` không thuộc `stay_id` đã chọn.")
    else:
        target = connection.execute(
            """
            SELECT sr.stay_room_id, sr.stay_id, sr.assigned_to AS room_released_at,
                   st.status AS stay_status, st.reservation_id,
                   res.booked_by_guest_id, f.folio_id, f.status AS folio_status
            FROM stay st
            JOIN reservation res ON res.reservation_id = st.reservation_id
            LEFT JOIN folio f ON f.stay_id = st.stay_id
            LEFT JOIN stay_room sr ON sr.stay_id = st.stay_id
            WHERE st.stay_id = %s
            ORDER BY (sr.assigned_to IS NOT NULL), sr.stay_room_id
            LIMIT 1
            """,
            (body.stay_id,),
        ).fetchone()

    if target is None or target["stay_room_id"] is None or (
        not user.is_staff and target["booked_by_guest_id"] != user.guest_id
    ):
        raise not_found("STAY_NOT_FOUND", "Không tìm thấy lượt lưu trú hợp lệ để đặt dịch vụ.")

    if target["folio_id"] is None:
        raise conflict("FOLIO_MISSING", "Lượt lưu trú chưa có folio.")

    # Lock folio first so a concurrent check-out cannot close it under us.
    folio = connection.execute(
        "SELECT folio_id, status FROM folio WHERE folio_id = %s FOR UPDATE",
        (target["folio_id"],),
    ).fetchone()
    if target["stay_status"] != "IN_HOUSE" or folio["status"] != "OPEN":
        raise conflict(
            "FOLIO_CLOSED",
            "Lượt lưu trú hoặc folio đã chốt, không thể đặt thêm dịch vụ.",
        )

    assigned_to = None
    if body.assigned_to is not None:
        if not user.is_staff:
            raise forbidden("Khách không thể chỉ định nhân viên thực hiện.")
        _verify_active_employee(connection, body.assigned_to)
        assigned_to = body.assigned_to

    req_items = body.normalized_items()
    svc_ids = sorted({i.service_id for i in req_items})
    svc_rows = connection.execute(
        "SELECT service_id, name, unit_price, is_active FROM service WHERE service_id = ANY(%s)",
        (svc_ids,),
    ).fetchall()
    svc_map = {r["service_id"]: r for r in svc_rows}
    for item in req_items:
        svc = svc_map.get(item.service_id)
        if svc is None or svc["is_active"] is not True:
            raise not_found("SERVICE_NOT_FOUND", "Dịch vụ không tồn tại hoặc đã ngừng phục vụ.")

    order_id = next_id(connection, "service_order", "service_order_id")
    connection.execute(
        """
        INSERT INTO service_order (service_order_id, stay_room_id, assigned_to, status, ordered_at)
        VALUES (%s, %s, %s, 'PENDING', now())
        """,
        (order_id, target["stay_room_id"], assigned_to),
    )

    audit_items = []
    for item in req_items:
        svc = svc_map[item.service_id]
        soi_id = next_id(connection, "service_order_item", "service_order_item_id")
        unit_price = quantize_money(Decimal(svc["unit_price"]))
        qty = Decimal(item.quantity).quantize(Decimal("0.01"))
        connection.execute(
            """
            INSERT INTO service_order_item
                (service_order_item_id, service_order_id, service_id, quantity, unit_price, folio_item_id)
            VALUES (%s, %s, %s, %s, %s, NULL)
            """,
            (soi_id, order_id, item.service_id, qty, unit_price),
        )
        audit_items.append(
            {"service_id": item.service_id, "quantity": str(qty), "unit_price": str(unit_price)}
        )

    audit(
        connection,
        user.user_id,
        target["reservation_id"],
        "SERVICE_ORDER_CREATED",
        {"items": audit_items, "note": body.note},
        service_order_id=order_id,
    )
    return fetch_service_orders(connection, [order_id])[0]


def _load_order_context(connection, order_id: int) -> dict:
    ctx = connection.execute(
        """
        SELECT so.service_order_id, sr.stay_id, st.reservation_id,
               res.booked_by_guest_id, f.folio_id
        FROM service_order so
        JOIN stay_room sr ON sr.stay_room_id = so.stay_room_id
        JOIN stay st ON st.stay_id = sr.stay_id
        JOIN reservation res ON res.reservation_id = st.reservation_id
        LEFT JOIN folio f ON f.stay_id = st.stay_id
        WHERE so.service_order_id = %s
        """,
        (order_id,),
    ).fetchone()
    if ctx is None:
        raise not_found("SERVICE_ORDER_NOT_FOUND", "Không tìm thấy đơn dịch vụ.")
    return ctx


def assign_service_order(connection, order_id: int, assigned_to: int, user: CurrentUser) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    ctx = _load_order_context(connection, order_id)
    order = connection.execute(
        "SELECT service_order_id, assigned_to, status FROM service_order "
        "WHERE service_order_id = %s FOR UPDATE",
        (order_id,),
    ).fetchone()
    if order["status"] in ("COMPLETED", "CANCELLED"):
        raise conflict("ORDER_CLOSED", "Đơn dịch vụ đã kết thúc, không thể phân công lại.")
    if (
        order["assigned_to"] is not None
        and order["assigned_to"] != user.employee_id
        and not user.is_supervisor
    ):
        raise forbidden("Đơn dịch vụ đang thuộc nhân viên khác; chỉ quản lý/lễ tân mới đổi phân công.")

    _verify_active_employee(connection, assigned_to)
    connection.execute(
        "UPDATE service_order SET assigned_to = %s WHERE service_order_id = %s",
        (assigned_to, order_id),
    )
    audit(
        connection,
        user.user_id,
        ctx["reservation_id"],
        "SERVICE_ORDER_ASSIGNED",
        {"assigned_to": assigned_to},
        service_order_id=order_id,
    )
    return fetch_service_orders(connection, [order_id])[0]


def claim_service_order(connection, order_id: int, user: CurrentUser) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    ctx = _load_order_context(connection, order_id)
    order = connection.execute(
        "SELECT service_order_id, assigned_to, status FROM service_order "
        "WHERE service_order_id = %s FOR UPDATE",
        (order_id,),
    ).fetchone()
    if order["assigned_to"] is not None and order["assigned_to"] != user.employee_id:
        raise forbidden("Đơn dịch vụ đã giao cho nhân viên khác, bạn không thể nhận xử lý.")
    if order["status"] == "IN_PROGRESS" and order["assigned_to"] == user.employee_id:
        return fetch_service_orders(connection, [order_id])[0]
    if order["status"] in ("COMPLETED", "CANCELLED"):
        raise conflict("ORDER_CLOSED", "Đơn dịch vụ đã kết thúc, không thể nhận xử lý.")

    connection.execute(
        "UPDATE service_order SET assigned_to = %s, status = 'IN_PROGRESS' "
        "WHERE service_order_id = %s",
        (user.employee_id, order_id),
    )
    audit(
        connection,
        user.user_id,
        ctx["reservation_id"],
        "SERVICE_ORDER_CLAIMED",
        {"assigned_to": user.employee_id},
        service_order_id=order_id,
    )
    return fetch_service_orders(connection, [order_id])[0]


def complete_service_order(connection, order_id: int, user: CurrentUser) -> dict:
    """Lock folio BEFORE service_order, post SOI:<id> charges once, update status & audit."""
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    ctx = _load_order_context(connection, order_id)
    if ctx["folio_id"] is None:
        raise conflict("FOLIO_MISSING", "Lượt lưu trú chưa có folio để ghi phí.")

    # Lock 1: ALWAYS lock folio first to avoid deadlocking with check-out / invoice issuance.
    folio = connection.execute(
        "SELECT folio_id, status FROM folio WHERE folio_id = %s FOR UPDATE",
        (ctx["folio_id"],),
    ).fetchone()

    # Lock 2: lock service_order second.
    order = connection.execute(
        "SELECT service_order_id, assigned_to, status, ordered_at FROM service_order "
        "WHERE service_order_id = %s FOR UPDATE",
        (order_id,),
    ).fetchone()

    # T06 idempotency: repeating complete returns existing completed order with 0 extra charges.
    if order["status"] == "COMPLETED":
        return fetch_service_orders(connection, [order_id])[0]
    if order["status"] == "CANCELLED":
        raise conflict("ORDER_NOT_COMPLETABLE", "Đơn dịch vụ đã hủy, không thể hoàn thành.")

    # T07 ownership: only the assigned employee may complete the order.
    if order["assigned_to"] is None:
        raise conflict("ORDER_UNASSIGNED", "Đơn dịch vụ chưa có người nhận xử lý.")
    if order["assigned_to"] != user.employee_id:
        raise forbidden("Chỉ nhân viên được phân công mới được hoàn thành đơn dịch vụ này.")

    # T08 post-close guard: never post charges to a CLOSED or VOID folio.
    if folio["status"] != "OPEN":
        raise conflict(
            "FOLIO_CLOSED",
            "Folio đã chốt hoặc đã hủy, không thể ghi thêm phí dịch vụ.",
        )

    items = connection.execute(
        """
        SELECT soi.service_order_item_id, soi.service_id, soi.quantity, soi.unit_price,
               soi.folio_item_id, sv.name AS service_name
        FROM service_order_item soi
        JOIN service sv ON sv.service_id = soi.service_id
        WHERE soi.service_order_id = %s
        ORDER BY soi.service_order_item_id
        FOR UPDATE OF soi
        """,
        (order_id,),
    ).fetchall()

    posted_folio_items = []
    for item in items:
        if item["folio_item_id"] is not None:
            continue
        soi_id = item["service_order_item_id"]
        source_key = f"SOI:{soi_id}"
        folio_item_id = next_id(connection, "folio_item", "folio_item_id")
        qty = Decimal(item["quantity"])
        unit_price = quantize_money(Decimal(item["unit_price"]))
        desc = f"{item['service_name']} ({qty}) – {source_key}"
        connection.execute(
            """
            INSERT INTO folio_item
                (folio_item_id, folio_id, entry_type, description, quantity, unit_price, source_key, occurred_at)
            VALUES (%s, %s, 'CHARGE', %s, %s, %s, %s, now())
            """,
            (folio_item_id, folio["folio_id"], desc[:200], qty, unit_price, source_key),
        )
        connection.execute(
            "UPDATE service_order_item SET folio_item_id = %s WHERE service_order_item_id = %s",
            (folio_item_id, soi_id),
        )
        posted_folio_items.append(folio_item_id)

    # Keep percentage/fixed reservation discount synchronized with new CHARGE subtotal.
    billing.sync_discount_item(connection, folio["folio_id"], ctx["reservation_id"])

    connection.execute(
        """
        UPDATE service_order
        SET status = 'COMPLETED',
            completed_at = GREATEST(clock_timestamp(), ordered_at)
        WHERE service_order_id = %s
        """,
        (order_id,),
    )

    audit(
        connection,
        user.user_id,
        ctx["reservation_id"],
        "SERVICE_ORDER_COMPLETED",
        {"folio_id": folio["folio_id"], "folio_item_ids": posted_folio_items},
        service_order_id=order_id,
    )
    return fetch_service_orders(connection, [order_id])[0]


def cancel_service_order(
    connection, order_id: int, user: CurrentUser, reason: str | None = None
) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    ctx = _load_order_context(connection, order_id)
    if not user.is_staff and ctx["booked_by_guest_id"] != user.guest_id:
        raise not_found("SERVICE_ORDER_NOT_FOUND", "Không tìm thấy đơn dịch vụ.")

    order = connection.execute(
        "SELECT service_order_id, assigned_to, status FROM service_order "
        "WHERE service_order_id = %s FOR UPDATE",
        (order_id,),
    ).fetchone()
    if order["status"] == "CANCELLED":
        return fetch_service_orders(connection, [order_id])[0]
    if order["status"] == "COMPLETED":
        raise conflict("ORDER_NOT_CANCELLABLE", "Đơn dịch vụ đã hoàn thành và ghi phí, không thể hủy.")

    if user.is_staff:
        if (
            order["assigned_to"] is not None
            and order["assigned_to"] != user.employee_id
            and not user.is_supervisor
        ):
            raise forbidden("Đơn dịch vụ đang thuộc nhân viên khác, bạn không có quyền hủy.")
    else:
        if order["status"] != "PENDING":
            raise conflict(
                "ORDER_IN_PROGRESS",
                "Đơn dịch vụ đang được nhân viên xử lý, vui lòng liên hệ lễ tân để hủy.",
            )

    connection.execute(
        "UPDATE service_order SET status = 'CANCELLED' WHERE service_order_id = %s",
        (order_id,),
    )
    audit(
        connection,
        user.user_id,
        ctx["reservation_id"],
        "SERVICE_ORDER_CANCELLED",
        {"reason": reason},
        service_order_id=order_id,
    )
    return fetch_service_orders(connection, [order_id])[0]


# ============================================================================
# 2. HOUSEKEEPING TASKS (strictly independent from maintenance_status)
# ============================================================================

HK_SELECT = """
    SELECT ht.task_id, ht.room_id, r.room_number,
           ht.assigned_to, e.full_name AS assignee_name,
           ht.scheduled_at, ht.completed_at, ht.status
    FROM housekeeping_task ht
    JOIN room r ON r.room_id = ht.room_id
    LEFT JOIN employee e ON e.employee_id = ht.assigned_to
"""


def _fetch_hk_task(connection, task_id: int) -> dict:
    row = connection.execute(HK_SELECT + " WHERE ht.task_id = %s", (task_id,)).fetchone()
    if row is None:
        raise not_found("TASK_NOT_FOUND", "Không tìm thấy nhiệm vụ dọn phòng.")
    return row


def list_housekeeping_tasks(
    connection,
    status: str | None = None,
    room_id: int | None = None,
    assigned_to: int | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[dict]:
    return connection.execute(
        HK_SELECT
        + """
        WHERE (%(status)s::varchar IS NULL OR ht.status = %(status)s)
          AND (%(room_id)s::bigint IS NULL OR ht.room_id = %(room_id)s)
          AND (%(assigned_to)s::bigint IS NULL OR ht.assigned_to = %(assigned_to)s)
        ORDER BY ht.scheduled_at DESC, ht.task_id DESC
        LIMIT %(limit)s OFFSET %(offset)s
        """,
        {
            "status": status.strip().upper() if status else None,
            "room_id": room_id,
            "assigned_to": assigned_to,
            "limit": limit,
            "offset": offset,
        },
    ).fetchall()


def create_housekeeping_task(connection, user: CurrentUser, body) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    _verify_active_room(connection, body.room_id)
    if body.assigned_to is not None:
        _verify_active_employee(connection, body.assigned_to)
    task_id = next_id(connection, "housekeeping_task", "task_id")
    connection.execute(
        """
        INSERT INTO housekeeping_task
            (task_id, room_id, assigned_to, scheduled_at, completed_at, status)
        VALUES (%s, %s, %s, COALESCE(%s, now()), NULL, 'PENDING')
        """,
        (task_id, body.room_id, body.assigned_to, body.scheduled_at),
    )
    audit(
        connection,
        user.user_id,
        None,
        "HOUSEKEEPING_CREATED",
        {"task_id": task_id, "room_id": body.room_id, "assigned_to": body.assigned_to},
    )
    return _fetch_hk_task(connection, task_id)


def assign_housekeeping_task(
    connection, task_id: int, assigned_to: int, user: CurrentUser
) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    task = connection.execute(
        "SELECT task_id, room_id, assigned_to, status FROM housekeeping_task "
        "WHERE task_id = %s FOR UPDATE",
        (task_id,),
    ).fetchone()
    if task is None:
        raise not_found("TASK_NOT_FOUND", "Không tìm thấy nhiệm vụ dọn phòng.")
    if task["status"] in ("COMPLETED", "CANCELLED"):
        raise conflict("TASK_CLOSED", "Nhiệm vụ dọn phòng đã kết thúc, không thể phân công lại.")
    if (
        task["assigned_to"] is not None
        and task["assigned_to"] != user.employee_id
        and not user.is_supervisor
    ):
        raise forbidden("Nhiệm vụ đang giao cho nhân viên khác; chỉ quản lý/lễ tân mới đổi phân công.")

    _verify_active_employee(connection, assigned_to)
    connection.execute(
        "UPDATE housekeeping_task SET assigned_to = %s WHERE task_id = %s",
        (assigned_to, task_id),
    )
    audit(
        connection,
        user.user_id,
        None,
        "HOUSEKEEPING_ASSIGNED",
        {"task_id": task_id, "assigned_to": assigned_to},
    )
    return _fetch_hk_task(connection, task_id)


def start_housekeeping_task(connection, task_id: int, user: CurrentUser) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    task = connection.execute(
        "SELECT task_id, assigned_to, status FROM housekeeping_task WHERE task_id = %s FOR UPDATE",
        (task_id,),
    ).fetchone()
    if task is None:
        raise not_found("TASK_NOT_FOUND", "Không tìm thấy nhiệm vụ dọn phòng.")
    if task["assigned_to"] is None:
        raise conflict("TASK_UNASSIGNED", "Nhiệm vụ chưa được phân công.")
    if task["assigned_to"] != user.employee_id:
        raise forbidden("Chỉ nhân viên được phân công mới được bắt đầu nhiệm vụ này.")
    if task["status"] == "IN_PROGRESS":
        return _fetch_hk_task(connection, task_id)
    if task["status"] != "PENDING":
        raise conflict("TASK_CLOSED", "Nhiệm vụ không ở trạng thái có thể bắt đầu.")

    connection.execute(
        "UPDATE housekeeping_task SET status = 'IN_PROGRESS' WHERE task_id = %s",
        (task_id,),
    )
    return _fetch_hk_task(connection, task_id)


def complete_housekeeping_task(connection, task_id: int, user: CurrentUser) -> dict:
    """Complete cleaning and mark ONLY room.housekeeping_status = CLEAN."""
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    task = connection.execute(
        "SELECT task_id, room_id, assigned_to, status, scheduled_at "
        "FROM housekeeping_task WHERE task_id = %s FOR UPDATE",
        (task_id,),
    ).fetchone()
    if task is None:
        raise not_found("TASK_NOT_FOUND", "Không tìm thấy nhiệm vụ dọn phòng.")
    if task["status"] == "COMPLETED":
        return _fetch_hk_task(connection, task_id)
    if task["status"] == "CANCELLED":
        raise conflict("TASK_CLOSED", "Nhiệm vụ đã hủy, không thể hoàn thành.")
    if task["assigned_to"] is None:
        raise conflict("TASK_UNASSIGNED", "Nhiệm vụ chưa được phân công.")
    if task["assigned_to"] != user.employee_id:
        raise forbidden("Chỉ nhân viên được phân công mới được hoàn thành nhiệm vụ này.")

    _verify_active_room(connection, task["room_id"], lock=True)
    connection.execute(
        """
        UPDATE housekeeping_task
        SET status = 'COMPLETED',
            completed_at = GREATEST(clock_timestamp(), scheduled_at)
        WHERE task_id = %s
        """,
        (task_id,),
    )
    # Strictly update housekeeping_status ONLY; maintenance_status stays untouched.
    connection.execute(
        "UPDATE room SET housekeeping_status = 'CLEAN' WHERE room_id = %s",
        (task["room_id"],),
    )
    audit(
        connection,
        user.user_id,
        None,
        "HOUSEKEEPING_COMPLETED",
        {"task_id": task_id, "room_id": task["room_id"]},
    )
    return _fetch_hk_task(connection, task_id)


def cancel_housekeeping_task(connection, task_id: int, user: CurrentUser) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    task = connection.execute(
        "SELECT task_id, assigned_to, status FROM housekeeping_task WHERE task_id = %s FOR UPDATE",
        (task_id,),
    ).fetchone()
    if task is None:
        raise not_found("TASK_NOT_FOUND", "Không tìm thấy nhiệm vụ dọn phòng.")
    if task["status"] == "CANCELLED":
        return _fetch_hk_task(connection, task_id)
    if task["status"] == "COMPLETED":
        raise conflict("TASK_NOT_CANCELLABLE", "Nhiệm vụ đã hoàn thành, không thể hủy.")
    if (
        task["assigned_to"] is not None
        and task["assigned_to"] != user.employee_id
        and not user.is_supervisor
    ):
        raise forbidden("Nhiệm vụ đang giao cho nhân viên khác, bạn không có quyền hủy.")

    connection.execute(
        "UPDATE housekeeping_task SET status = 'CANCELLED' WHERE task_id = %s",
        (task_id,),
    )
    return _fetch_hk_task(connection, task_id)


def update_room_housekeeping_status(
    connection, room_id: int, new_status: str, user: CurrentUser
) -> dict:
    """Update ONLY housekeeping_status; maintenance_status remains untouched."""
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    _verify_active_room(connection, room_id, lock=True)
    connection.execute(
        "UPDATE room SET housekeeping_status = %s WHERE room_id = %s",
        (new_status, room_id),
    )
    row = connection.execute(
        """
        SELECT r.room_id, r.room_number, r.room_type_id, r.floor,
               r.housekeeping_status, r.maintenance_status,
               rt.name, rt.max_guests, rt.base_price
        FROM room r
        JOIN room_type rt ON rt.room_type_id = r.room_type_id
        WHERE r.room_id = %s
        """,
        (room_id,),
    ).fetchone()
    audit(
        connection,
        user.user_id,
        None,
        "ROOM_HK_STATUS_UPDATED",
        {"room_id": room_id, "housekeeping_status": new_status},
    )
    return {
        "room_id": row["room_id"],
        "room_number": row["room_number"],
        "room_type_id": row["room_type_id"],
        "floor": row["floor"],
        "housekeeping_status": row["housekeeping_status"],
        "maintenance_status": row["maintenance_status"],
        "room_type": {
            "room_type_id": row["room_type_id"],
            "name": row["name"],
            "max_guests": row["max_guests"],
            "base_price": row["base_price"],
        },
    }


# ============================================================================
# 3. MAINTENANCE TICKETS (strictly independent from housekeeping_status)
# ============================================================================

MT_SELECT = """
    SELECT mt.ticket_id, mt.room_id, r.room_number,
           mt.reported_by, rep.full_name AS reported_by_name,
           mt.assigned_to, asg.full_name AS assignee_name,
           mt.description, mt.status, mt.reported_at, mt.closed_at
    FROM maintenance_ticket mt
    JOIN room r ON r.room_id = mt.room_id
    LEFT JOIN employee rep ON rep.employee_id = mt.reported_by
    LEFT JOIN employee asg ON asg.employee_id = mt.assigned_to
"""


def _fetch_ticket(connection, ticket_id: int) -> dict:
    row = connection.execute(MT_SELECT + " WHERE mt.ticket_id = %s", (ticket_id,)).fetchone()
    if row is None:
        raise not_found("TICKET_NOT_FOUND", "Không tìm thấy phiếu bảo trì.")
    return row


def list_maintenance_tickets(
    connection,
    status: str | None = None,
    room_id: int | None = None,
    assigned_to: int | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[dict]:
    return connection.execute(
        MT_SELECT
        + """
        WHERE (%(status)s::varchar IS NULL OR mt.status = %(status)s)
          AND (%(room_id)s::bigint IS NULL OR mt.room_id = %(room_id)s)
          AND (%(assigned_to)s::bigint IS NULL OR mt.assigned_to = %(assigned_to)s)
        ORDER BY mt.reported_at DESC, mt.ticket_id DESC
        LIMIT %(limit)s OFFSET %(offset)s
        """,
        {
            "status": status.strip().upper() if status else None,
            "room_id": room_id,
            "assigned_to": assigned_to,
            "limit": limit,
            "offset": offset,
        },
    ).fetchall()


def create_maintenance_ticket(connection, user: CurrentUser, body) -> dict:
    """Create OPEN ticket and update ONLY room.maintenance_status."""
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    room = _verify_active_room(connection, body.room_id, lock=True)
    if body.assigned_to is not None:
        _verify_active_employee(connection, body.assigned_to)

    ticket_id = next_id(connection, "maintenance_ticket", "ticket_id")
    connection.execute(
        """
        INSERT INTO maintenance_ticket
            (ticket_id, room_id, reported_by, assigned_to, description, status, reported_at, closed_at)
        VALUES (%s, %s, %s, %s, %s, 'OPEN', now(), NULL)
        """,
        (ticket_id, body.room_id, user.employee_id, body.assigned_to, body.description),
    )

    # Never downgrade OUT_OF_ORDER to MINOR_ISSUE; never touch housekeeping_status.
    target_maint = (
        "OUT_OF_ORDER"
        if room["maintenance_status"] == "OUT_OF_ORDER" or body.maintenance_status == "OUT_OF_ORDER"
        else "MINOR_ISSUE"
    )
    connection.execute(
        "UPDATE room SET maintenance_status = %s WHERE room_id = %s",
        (target_maint, body.room_id),
    )
    audit(
        connection,
        user.user_id,
        None,
        "MAINTENANCE_REPORTED",
        {"ticket_id": ticket_id, "room_id": body.room_id, "maintenance_status": target_maint},
    )
    return _fetch_ticket(connection, ticket_id)


def assign_maintenance_ticket(
    connection, ticket_id: int, assigned_to: int, user: CurrentUser
) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    ticket = connection.execute(
        "SELECT ticket_id, assigned_to, status FROM maintenance_ticket "
        "WHERE ticket_id = %s FOR UPDATE",
        (ticket_id,),
    ).fetchone()
    if ticket is None:
        raise not_found("TICKET_NOT_FOUND", "Không tìm thấy phiếu bảo trì.")
    if ticket["status"] == "CLOSED":
        raise conflict("TICKET_CLOSED", "Phiếu bảo trì đã đóng, không thể phân công lại.")
    if (
        ticket["assigned_to"] is not None
        and ticket["assigned_to"] != user.employee_id
        and not user.is_supervisor
    ):
        raise forbidden("Phiếu đang giao cho nhân viên khác; chỉ quản lý/lễ tân mới đổi phân công.")

    _verify_active_employee(connection, assigned_to)
    connection.execute(
        "UPDATE maintenance_ticket SET assigned_to = %s WHERE ticket_id = %s",
        (assigned_to, ticket_id),
    )
    audit(
        connection,
        user.user_id,
        None,
        "MAINTENANCE_ASSIGNED",
        {"ticket_id": ticket_id, "assigned_to": assigned_to},
    )
    return _fetch_ticket(connection, ticket_id)


def start_maintenance_ticket(connection, ticket_id: int, user: CurrentUser) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    ticket = connection.execute(
        "SELECT ticket_id, assigned_to, status FROM maintenance_ticket "
        "WHERE ticket_id = %s FOR UPDATE",
        (ticket_id,),
    ).fetchone()
    if ticket is None:
        raise not_found("TICKET_NOT_FOUND", "Không tìm thấy phiếu bảo trì.")
    if ticket["assigned_to"] is None:
        raise conflict("TICKET_UNASSIGNED", "Phiếu bảo trì chưa được phân công.")
    if ticket["assigned_to"] != user.employee_id:
        raise forbidden("Chỉ kỹ thuật viên được phân công mới được bắt đầu xử lý phiếu này.")
    if ticket["status"] == "IN_PROGRESS":
        return _fetch_ticket(connection, ticket_id)
    if ticket["status"] != "OPEN":
        raise conflict("TICKET_CLOSED", "Phiếu bảo trì không ở trạng thái OPEN.")

    connection.execute(
        "UPDATE maintenance_ticket SET status = 'IN_PROGRESS' WHERE ticket_id = %s",
        (ticket_id,),
    )
    return _fetch_ticket(connection, ticket_id)


def resolve_maintenance_ticket(
    connection, ticket_id: int, user: CurrentUser, note: str | None = None
) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    ticket = connection.execute(
        "SELECT ticket_id, assigned_to, status FROM maintenance_ticket "
        "WHERE ticket_id = %s FOR UPDATE",
        (ticket_id,),
    ).fetchone()
    if ticket is None:
        raise not_found("TICKET_NOT_FOUND", "Không tìm thấy phiếu bảo trì.")
    if ticket["status"] in ("RESOLVED", "CLOSED"):
        return _fetch_ticket(connection, ticket_id)
    if ticket["assigned_to"] is None:
        raise conflict("TICKET_UNASSIGNED", "Phiếu bảo trì chưa được phân công.")
    if ticket["assigned_to"] != user.employee_id:
        raise forbidden("Chỉ kỹ thuật viên được phân công mới được xác nhận xử lý xong.")

    connection.execute(
        "UPDATE maintenance_ticket SET status = 'RESOLVED' WHERE ticket_id = %s",
        (ticket_id,),
    )
    audit(
        connection,
        user.user_id,
        None,
        "MAINTENANCE_RESOLVED",
        {"ticket_id": ticket_id, "note": note},
    )
    return _fetch_ticket(connection, ticket_id)


def close_maintenance_ticket(connection, ticket_id: int, user: CurrentUser) -> dict:
    """Close ticket and restore room.maintenance_status = OK when no open tickets remain."""
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    ticket = connection.execute(
        "SELECT ticket_id, room_id, assigned_to, status, reported_at "
        "FROM maintenance_ticket WHERE ticket_id = %s FOR UPDATE",
        (ticket_id,),
    ).fetchone()
    if ticket is None:
        raise not_found("TICKET_NOT_FOUND", "Không tìm thấy phiếu bảo trì.")
    if ticket["status"] == "CLOSED":
        return _fetch_ticket(connection, ticket_id)
    if (
        ticket["assigned_to"] is not None
        and ticket["assigned_to"] != user.employee_id
        and not user.is_supervisor
    ):
        raise forbidden("Bạn không có quyền đóng phiếu bảo trì của nhân viên khác.")
    if ticket["assigned_to"] is None and not user.is_supervisor:
        raise conflict("TICKET_UNASSIGNED", "Phiếu bảo trì chưa được phân công.")

    _verify_active_room(connection, ticket["room_id"], lock=True)
    connection.execute(
        """
        UPDATE maintenance_ticket
        SET status = 'CLOSED',
            closed_at = GREATEST(clock_timestamp(), reported_at)
        WHERE ticket_id = %s
        """,
        (ticket_id,),
    )
    remaining = connection.execute(
        """
        SELECT COUNT(*) AS cnt FROM maintenance_ticket
        WHERE room_id = %s AND status <> 'CLOSED'
        """,
        (ticket["room_id"],),
    ).fetchone()["cnt"]
    if remaining == 0:
        # Strictly restore maintenance_status ONLY; housekeeping_status stays untouched.
        connection.execute(
            "UPDATE room SET maintenance_status = 'OK' WHERE room_id = %s",
            (ticket["room_id"],),
        )
    audit(
        connection,
        user.user_id,
        None,
        "MAINTENANCE_CLOSED",
        {"ticket_id": ticket_id, "room_id": ticket["room_id"], "remaining_open": remaining},
    )
    return _fetch_ticket(connection, ticket_id)


# ============================================================================
# 4. POST-CHECKOUT GUEST REVIEWS
# ============================================================================


def list_reviews(
    connection, stay_id: int | None = None, limit: int = 50, offset: int = 0
) -> list[dict]:
    return connection.execute(
        """
        SELECT gr.review_id, gr.stay_id, gr.guest_id, g.full_name AS guest_name,
               gr.rating, gr.comment, gr.created_at
        FROM guest_review gr
        LEFT JOIN guest g ON g.guest_id = gr.guest_id
        WHERE (%(stay_id)s::bigint IS NULL OR gr.stay_id = %(stay_id)s)
        ORDER BY gr.created_at DESC NULLS LAST, gr.review_id DESC
        LIMIT %(limit)s OFFSET %(offset)s
        """,
        {"stay_id": stay_id, "limit": limit, "offset": offset},
    ).fetchall()


def list_eligible_review_stays(connection, user: CurrentUser) -> list[dict]:
    """List CHECKED_OUT stays belonging to the guest so they can pick a stay to review."""
    rows = connection.execute(
        """
        SELECT s.stay_id, s.reservation_id, s.actual_check_in, s.actual_check_out,
               COALESCE(
                   (SELECT array_agg(r.room_number ORDER BY r.room_number)
                    FROM stay_room sr
                    JOIN room r ON r.room_id = sr.room_id
                    WHERE sr.stay_id = s.stay_id),
                   ARRAY[]::varchar[]
               ) AS room_numbers,
               EXISTS (
                   SELECT 1 FROM guest_review gr
                   WHERE gr.stay_id = s.stay_id AND gr.guest_id = %(guest_id)s
               ) AS already_reviewed
        FROM stay s
        JOIN reservation res ON res.reservation_id = s.reservation_id
        WHERE s.status = 'CHECKED_OUT'
          AND (
              res.booked_by_guest_id = %(guest_id)s
              OR EXISTS (
                  SELECT 1 FROM reservation_guest rg
                  WHERE rg.reservation_id = res.reservation_id AND rg.guest_id = %(guest_id)s
              )
          )
        ORDER BY s.actual_check_out DESC NULLS LAST, s.stay_id DESC
        """,
        {"guest_id": user.guest_id},
    ).fetchall()
    return [
        {
            **row,
            "room_numbers": list(row["room_numbers"] or []),
            "already_reviewed": bool(row["already_reviewed"]),
        }
        for row in rows
    ]


def _fetch_review_by_id(connection, review_id: int) -> dict | None:
    return connection.execute(
        """
        SELECT gr.review_id, gr.stay_id, gr.guest_id, g.full_name AS guest_name,
               gr.rating, gr.comment, gr.created_at
        FROM guest_review gr
        LEFT JOIN guest g ON g.guest_id = gr.guest_id
        WHERE gr.review_id = %s
        """,
        (review_id,),
    ).fetchone()


def create_review(connection, user: CurrentUser, body) -> dict:
    """Allow a guest on the reservation to submit one review AFTER check-out.

    If `body.stay_id` is omitted, automatically picks the guest's latest
    CHECKED_OUT stay that has not been reviewed yet.
    """
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))

    target_stay_id = body.stay_id
    if target_stay_id is None:
        checked_out = connection.execute(
            """
            SELECT s.stay_id,
                   EXISTS (
                       SELECT 1 FROM guest_review gr
                       WHERE gr.stay_id = s.stay_id AND gr.guest_id = %(guest_id)s
                   ) AS already_reviewed
            FROM stay s
            JOIN reservation res ON res.reservation_id = s.reservation_id
            WHERE s.status = 'CHECKED_OUT'
              AND (
                  res.booked_by_guest_id = %(guest_id)s
                  OR EXISTS (
                      SELECT 1 FROM reservation_guest rg
                      WHERE rg.reservation_id = res.reservation_id
                        AND rg.guest_id = %(guest_id)s
                  )
              )
            ORDER BY s.actual_check_out DESC NULLS LAST, s.stay_id DESC
            """,
            {"guest_id": user.guest_id},
        ).fetchall()
        if not checked_out:
            raise conflict(
                "STAY_NOT_CHECKED_OUT",
                "Chỉ có thể gửi đánh giá sau khi bạn đã hoàn tất lưu trú (check-out).",
            )
        unreviewed = next((row for row in checked_out if not row["already_reviewed"]), None)
        if unreviewed is None:
            raise conflict(
                "REVIEW_ALREADY_EXISTS",
                "Bạn đã gửi đánh giá cho tất cả các lượt lưu trú đã check-out của mình.",
            )
        target_stay_id = unreviewed["stay_id"]

    stay = connection.execute(
        """
        SELECT s.stay_id, s.status, s.reservation_id, res.booked_by_guest_id,
               EXISTS (
                   SELECT 1 FROM reservation_guest rg
                   WHERE rg.reservation_id = s.reservation_id AND rg.guest_id = %(guest_id)s
               ) AS in_party
        FROM stay s
        JOIN reservation res ON res.reservation_id = s.reservation_id
        WHERE s.stay_id = %(stay_id)s
        FOR UPDATE OF s
        """,
        {"stay_id": target_stay_id, "guest_id": user.guest_id},
    ).fetchone()
    if stay is None or (
        stay["booked_by_guest_id"] != user.guest_id and not stay["in_party"]
    ):
        raise not_found("STAY_NOT_FOUND", "Không tìm thấy lượt lưu trú của bạn.")

    if stay["status"] != "CHECKED_OUT":
        raise conflict(
            "STAY_NOT_CHECKED_OUT",
            "Chỉ có thể gửi đánh giá sau khi lượt lưu trú đã check-out.",
        )

    dup = connection.execute(
        "SELECT 1 FROM guest_review WHERE stay_id = %s AND guest_id = %s",
        (target_stay_id, user.guest_id),
    ).fetchone()
    if dup is not None:
        raise conflict("REVIEW_ALREADY_EXISTS", "Bạn đã gửi đánh giá cho lượt lưu trú này.")

    review_id = next_id(connection, "guest_review", "review_id")
    cleaned_comment = body.comment.strip() if body.comment else None
    connection.execute(
        """
        INSERT INTO guest_review (review_id, stay_id, guest_id, rating, comment, created_at)
        VALUES (%s, %s, %s, %s, %s, now())
        """,
        (review_id, target_stay_id, user.guest_id, body.rating, cleaned_comment),
    )
    audit(
        connection,
        user.user_id,
        stay["reservation_id"],
        "REVIEW_CREATED",
        {"review_id": review_id, "stay_id": target_stay_id, "rating": body.rating},
    )
    return _fetch_review_by_id(connection, review_id)


def update_review(connection, review_id: int, user: CurrentUser, body) -> dict:
    """Allow the review's guest author to update rating and/or comment."""
    row = connection.execute(
        """
        SELECT gr.review_id, gr.stay_id, gr.guest_id, gr.rating, gr.comment, s.reservation_id
        FROM guest_review gr
        JOIN stay s ON s.stay_id = gr.stay_id
        WHERE gr.review_id = %s
        FOR UPDATE OF gr
        """,
        (review_id,),
    ).fetchone()
    if row is None:
        raise not_found("REVIEW_NOT_FOUND", "Không tìm thấy đánh giá.")
    if row["guest_id"] != user.guest_id:
        raise forbidden("Bạn chỉ có thể chỉnh sửa đánh giá do chính mình gửi.")

    new_rating = body.rating if body.rating is not None else row["rating"]
    if body.comment is not None:
        new_comment = body.comment.strip() or None
    else:
        new_comment = row["comment"]

    connection.execute(
        "UPDATE guest_review SET rating = %s, comment = %s WHERE review_id = %s",
        (new_rating, new_comment, review_id),
    )
    audit(
        connection,
        user.user_id,
        row["reservation_id"],
        "REVIEW_UPDATED",
        {"review_id": review_id, "stay_id": row["stay_id"], "rating": new_rating},
    )
    return _fetch_review_by_id(connection, review_id)


def delete_review(connection, review_id: int, user: CurrentUser) -> dict:
    """Allow either the review's guest author or ADMIN to delete a review."""
    row = connection.execute(
        """
        SELECT gr.review_id, gr.stay_id, gr.guest_id, s.reservation_id
        FROM guest_review gr
        JOIN stay s ON s.stay_id = gr.stay_id
        WHERE gr.review_id = %s
        FOR UPDATE OF gr
        """,
        (review_id,),
    ).fetchone()
    if row is None:
        raise not_found("REVIEW_NOT_FOUND", "Không tìm thấy đánh giá.")
    if not user.is_admin and row["guest_id"] != user.guest_id:
        raise forbidden("Chỉ chủ đánh giá hoặc quản trị viên (ADMIN) mới được xóa đánh giá này.")

    connection.execute("DELETE FROM guest_review WHERE review_id = %s", (review_id,))
    audit(
        connection,
        user.user_id,
        row["reservation_id"],
        "REVIEW_DELETED",
        {"review_id": review_id, "stay_id": row["stay_id"]},
    )
    return {"deleted": True, "soft_deleted": False, "id": review_id}
