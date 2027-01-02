"""Admin & Staff CRUD management services for HMS catalog and people entities.

Covers:
  - Room types (`room_type`)
  - Rooms (`room`) & room amenities (`room_amenity`)
  - Amenities (`amenity`)
  - Services catalog (`service`)
  - Guests (`guest`)
  - Employees (`employee` + `app_user` + `user_role`)

All write paths run inside a caller-supplied transaction (`get_tx`), serialize ID
allocation with `ID_LOCK`, enforce business invariants & FK safety before writing,
and record changes in `audit_event`.
"""

from app.deps import CurrentUser
from app.errors import ApiError, conflict, not_found
from app.security import hash_password
from app.services.booking import ID_LOCK, audit, next_id, quantize_money


# ============================================================================
# 1. ROOM TYPES
# ============================================================================


def _fetch_room_type(connection, room_type_id: int) -> dict | None:
    return connection.execute(
        """
        SELECT rt.room_type_id, rt.name, rt.max_guests, rt.base_price, rt.is_active,
               COUNT(r.room_id)::int AS room_count,
               COUNT(r.room_id) FILTER (WHERE r.is_active IS TRUE)::int AS active_room_count
        FROM room_type rt
        LEFT JOIN room r ON r.room_type_id = rt.room_type_id
        WHERE rt.room_type_id = %s
        GROUP BY rt.room_type_id, rt.name, rt.max_guests, rt.base_price, rt.is_active
        """,
        (room_type_id,),
    ).fetchone()


def list_room_types(
    connection, include_inactive: bool = False, limit: int = 100, offset: int = 0
) -> list[dict]:
    return connection.execute(
        """
        SELECT rt.room_type_id, rt.name, rt.max_guests, rt.base_price, rt.is_active,
               COUNT(r.room_id)::int AS room_count,
               COUNT(r.room_id) FILTER (WHERE r.is_active IS TRUE)::int AS active_room_count
        FROM room_type rt
        LEFT JOIN room r ON r.room_type_id = rt.room_type_id
        WHERE (%(include_inactive)s OR rt.is_active IS TRUE)
        GROUP BY rt.room_type_id, rt.name, rt.max_guests, rt.base_price, rt.is_active
        ORDER BY rt.room_type_id
        LIMIT %(limit)s OFFSET %(offset)s
        """,
        {"include_inactive": include_inactive, "limit": limit, "offset": offset},
    ).fetchall()


def create_room_type(connection, user: CurrentUser, body) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    dup = connection.execute(
        "SELECT 1 FROM room_type WHERE lower(name) = lower(%s)", (body.name,)
    ).fetchone()
    if dup is not None:
        raise conflict("ROOM_TYPE_EXISTS", "Tên loại phòng này đã tồn tại.")

    rt_id = next_id(connection, "room_type", "room_type_id")
    price = quantize_money(body.base_price)
    connection.execute(
        """
        INSERT INTO room_type (room_type_id, name, max_guests, base_price, is_active)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (rt_id, body.name, body.max_guests, price, body.is_active),
    )
    audit(
        connection,
        user.user_id,
        None,
        "ROOM_TYPE_CREATED",
        {"room_type_id": rt_id, "name": body.name, "base_price": str(price)},
    )
    return _fetch_room_type(connection, rt_id)


def update_room_type(connection, room_type_id: int, user: CurrentUser, body) -> dict:
    row = connection.execute(
        "SELECT room_type_id, name, max_guests, base_price, is_active "
        "FROM room_type WHERE room_type_id = %s FOR UPDATE",
        (room_type_id,),
    ).fetchone()
    if row is None:
        raise not_found("ROOM_TYPE_NOT_FOUND", "Không tìm thấy loại phòng.")

    new_name = body.name if body.name is not None else row["name"]
    if new_name.lower() != row["name"].lower():
        dup = connection.execute(
            "SELECT 1 FROM room_type WHERE lower(name) = lower(%s) AND room_type_id <> %s",
            (new_name, room_type_id),
        ).fetchone()
        if dup is not None:
            raise conflict("ROOM_TYPE_EXISTS", "Tên loại phòng này đã tồn tại.")

    new_max_guests = body.max_guests if body.max_guests is not None else row["max_guests"]
    new_price = (
        quantize_money(body.base_price) if body.base_price is not None else row["base_price"]
    )
    new_active = body.is_active if body.is_active is not None else row["is_active"]

    connection.execute(
        """
        UPDATE room_type
        SET name = %s, max_guests = %s, base_price = %s, is_active = %s
        WHERE room_type_id = %s
        """,
        (new_name, new_max_guests, new_price, new_active, room_type_id),
    )
    audit(
        connection,
        user.user_id,
        None,
        "ROOM_TYPE_UPDATED",
        {
            "room_type_id": room_type_id,
            "name": new_name,
            "base_price": str(new_price),
            "is_active": new_active,
        },
    )
    return _fetch_room_type(connection, room_type_id)


def delete_room_type(connection, room_type_id: int, user: CurrentUser) -> dict:
    row = connection.execute(
        "SELECT room_type_id, name FROM room_type WHERE room_type_id = %s FOR UPDATE",
        (room_type_id,),
    ).fetchone()
    if row is None:
        raise not_found("ROOM_TYPE_NOT_FOUND", "Không tìm thấy loại phòng.")

    active_rooms = connection.execute(
        "SELECT COUNT(*)::int AS cnt FROM room WHERE room_type_id = %s AND is_active IS TRUE",
        (room_type_id,),
    ).fetchone()["cnt"]
    if active_rooms > 0:
        raise conflict(
            "ROOM_TYPE_IN_USE",
            "Loại phòng đang có phòng hoạt động; hãy chuyển hoặc ngừng hoạt động các phòng đó trước.",
        )

    any_rooms = connection.execute(
        "SELECT COUNT(*)::int AS cnt FROM room WHERE room_type_id = %s",
        (room_type_id,),
    ).fetchone()["cnt"]
    if any_rooms > 0:
        connection.execute(
            "UPDATE room_type SET is_active = FALSE WHERE room_type_id = %s",
            (room_type_id,),
        )
        soft_deleted = True
    else:
        connection.execute(
            "DELETE FROM room_type WHERE room_type_id = %s",
            (room_type_id,),
        )
        soft_deleted = False

    audit(
        connection,
        user.user_id,
        None,
        "ROOM_TYPE_DELETED",
        {"room_type_id": room_type_id, "soft_deleted": soft_deleted},
    )
    return {"deleted": True, "soft_deleted": soft_deleted, "id": room_type_id}


# ============================================================================
# 2. ROOMS & ROOM AMENITIES
# ============================================================================


def _fetch_room_out(connection, room_id: int) -> dict:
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
    if row is None:
        raise not_found("ROOM_NOT_FOUND", "Không tìm thấy phòng.")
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


def _sync_room_amenities(connection, room_id: int, amenity_ids: list[int]) -> None:
    unique_ids = sorted(set(amenity_ids))
    if unique_ids:
        found = connection.execute(
            "SELECT amenity_id FROM amenity WHERE amenity_id = ANY(%s)",
            (unique_ids,),
        ).fetchall()
        if len(found) != len(unique_ids):
            raise not_found("AMENITY_NOT_FOUND", "Một hoặc nhiều tiện nghi không tồn tại.")

    connection.execute("DELETE FROM room_amenity WHERE room_id = %s", (room_id,))
    for aid in unique_ids:
        connection.execute(
            "INSERT INTO room_amenity (room_id, amenity_id) VALUES (%s, %s)",
            (room_id, aid),
        )


def create_room(connection, user: CurrentUser, body) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    rt = connection.execute(
        "SELECT room_type_id, is_active FROM room_type WHERE room_type_id = %s",
        (body.room_type_id,),
    ).fetchone()
    if rt is None or rt["is_active"] is not True:
        raise not_found("ROOM_TYPE_NOT_FOUND", "Loại phòng không tồn tại hoặc đã ngừng hoạt động.")

    dup = connection.execute(
        "SELECT 1 FROM room WHERE lower(room_number) = lower(%s)", (body.room_number,)
    ).fetchone()
    if dup is not None:
        raise conflict("ROOM_NUMBER_EXISTS", "Số phòng này đã tồn tại trong hệ thống.")

    room_id = next_id(connection, "room", "room_id")
    connection.execute(
        """
        INSERT INTO room
            (room_id, room_type_id, room_number, floor, housekeeping_status, maintenance_status, is_active)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        (
            room_id,
            body.room_type_id,
            body.room_number,
            body.floor,
            body.housekeeping_status,
            body.maintenance_status,
            body.is_active,
        ),
    )
    if body.amenity_ids:
        _sync_room_amenities(connection, room_id, body.amenity_ids)

    audit(
        connection,
        user.user_id,
        None,
        "ROOM_CREATED",
        {"room_id": room_id, "room_number": body.room_number, "room_type_id": body.room_type_id},
    )
    return _fetch_room_out(connection, room_id)


def update_room(connection, room_id: int, user: CurrentUser, body) -> dict:
    row = connection.execute(
        """
        SELECT room_id, room_type_id, room_number, floor,
               housekeeping_status, maintenance_status, is_active
        FROM room
        WHERE room_id = %s
        FOR UPDATE
        """,
        (room_id,),
    ).fetchone()
    if row is None:
        raise not_found("ROOM_NOT_FOUND", "Không tìm thấy phòng.")

    new_type_id = body.room_type_id if body.room_type_id is not None else row["room_type_id"]
    if new_type_id != row["room_type_id"]:
        rt = connection.execute(
            "SELECT room_type_id, is_active FROM room_type WHERE room_type_id = %s",
            (new_type_id,),
        ).fetchone()
        if rt is None or rt["is_active"] is not True:
            raise not_found("ROOM_TYPE_NOT_FOUND", "Loại phòng không tồn tại hoặc đã ngừng hoạt động.")

    new_number = body.room_number if body.room_number is not None else row["room_number"]
    if new_number.lower() != row["room_number"].lower():
        dup = connection.execute(
            "SELECT 1 FROM room WHERE lower(room_number) = lower(%s) AND room_id <> %s",
            (new_number, room_id),
        ).fetchone()
        if dup is not None:
            raise conflict("ROOM_NUMBER_EXISTS", "Số phòng này đã tồn tại trong hệ thống.")

    new_floor = body.floor if body.floor is not None else row["floor"]
    new_hk = (
        body.housekeeping_status
        if body.housekeeping_status is not None
        else row["housekeeping_status"]
    )
    new_mt = (
        body.maintenance_status
        if body.maintenance_status is not None
        else row["maintenance_status"]
    )
    new_active = body.is_active if body.is_active is not None else row["is_active"]

    connection.execute(
        """
        UPDATE room
        SET room_type_id = %s, room_number = %s, floor = %s,
            housekeeping_status = %s, maintenance_status = %s, is_active = %s
        WHERE room_id = %s
        """,
        (new_type_id, new_number, new_floor, new_hk, new_mt, new_active, room_id),
    )
    if body.amenity_ids is not None:
        _sync_room_amenities(connection, room_id, body.amenity_ids)

    audit(
        connection,
        user.user_id,
        None,
        "ROOM_UPDATED",
        {"room_id": room_id, "room_number": new_number, "is_active": new_active},
    )
    return _fetch_room_out(connection, room_id)


def delete_room(connection, room_id: int, user: CurrentUser) -> dict:
    row = connection.execute(
        "SELECT room_id, room_number FROM room WHERE room_id = %s FOR UPDATE",
        (room_id,),
    ).fetchone()
    if row is None:
        raise not_found("ROOM_NOT_FOUND", "Không tìm thấy phòng.")

    active_stay = connection.execute(
        """
        SELECT 1
        FROM stay_room sr
        JOIN stay s ON s.stay_id = sr.stay_id
        WHERE sr.room_id = %s AND s.status = 'IN_HOUSE'
        LIMIT 1
        """,
        (room_id,),
    ).fetchone()
    if active_stay is not None:
        raise conflict("ROOM_IN_USE", "Phòng đang có khách lưu trú, không thể xóa.")

    active_res = connection.execute(
        """
        SELECT 1
        FROM reservation_room rr
        JOIN reservation res ON res.reservation_id = rr.reservation_id
        WHERE rr.room_id = %s
          AND rr.is_cancelled IS NOT TRUE
          AND res.status IN ('PENDING', 'CONFIRMED', 'CHECKED_IN')
        LIMIT 1
        """,
        (room_id,),
    ).fetchone()
    if active_res is not None:
        raise conflict("ROOM_IN_USE", "Phòng đang thuộc đơn đặt phòng còn hiệu lực, không thể xóa.")

    has_history = connection.execute(
        """
        SELECT (
            EXISTS (SELECT 1 FROM reservation_room WHERE room_id = %(rid)s)
            OR EXISTS (SELECT 1 FROM stay_room WHERE room_id = %(rid)s)
            OR EXISTS (SELECT 1 FROM housekeeping_task WHERE room_id = %(rid)s)
            OR EXISTS (SELECT 1 FROM maintenance_ticket WHERE room_id = %(rid)s)
        ) AS has_hist
        """,
        {"rid": room_id},
    ).fetchone()["has_hist"]

    if has_history:
        connection.execute("UPDATE room SET is_active = FALSE WHERE room_id = %s", (room_id,))
        soft_deleted = True
    else:
        connection.execute("DELETE FROM room WHERE room_id = %s", (room_id,))
        soft_deleted = False

    audit(
        connection,
        user.user_id,
        None,
        "ROOM_DELETED",
        {"room_id": room_id, "room_number": row["room_number"], "soft_deleted": soft_deleted},
    )
    return {"deleted": True, "soft_deleted": soft_deleted, "id": room_id}


def list_room_amenities(connection, room_id: int) -> list[dict]:
    exists = connection.execute("SELECT 1 FROM room WHERE room_id = %s", (room_id,)).fetchone()
    if exists is None:
        raise not_found("ROOM_NOT_FOUND", "Không tìm thấy phòng.")
    return connection.execute(
        """
        SELECT a.amenity_id, a.name,
               (SELECT COUNT(*)::int FROM room_amenity ra2 WHERE ra2.amenity_id = a.amenity_id) AS room_count
        FROM room_amenity ra
        JOIN amenity a ON a.amenity_id = ra.amenity_id
        WHERE ra.room_id = %s
        ORDER BY a.amenity_id
        """,
        (room_id,),
    ).fetchall()


def set_room_amenities(connection, room_id: int, amenity_ids: list[int], user: CurrentUser) -> list[dict]:
    exists = connection.execute(
        "SELECT room_id FROM room WHERE room_id = %s FOR UPDATE", (room_id,)
    ).fetchone()
    if exists is None:
        raise not_found("ROOM_NOT_FOUND", "Không tìm thấy phòng.")
    _sync_room_amenities(connection, room_id, amenity_ids)
    audit(
        connection,
        user.user_id,
        None,
        "ROOM_AMENITIES_UPDATED",
        {"room_id": room_id, "amenity_ids": sorted(set(amenity_ids))},
    )
    return list_room_amenities(connection, room_id)


# ============================================================================
# 3. AMENITIES
# ============================================================================


def _fetch_amenity(connection, amenity_id: int) -> dict | None:
    return connection.execute(
        """
        SELECT a.amenity_id, a.name, COUNT(ra.room_id)::int AS room_count
        FROM amenity a
        LEFT JOIN room_amenity ra ON ra.amenity_id = a.amenity_id
        WHERE a.amenity_id = %s
        GROUP BY a.amenity_id, a.name
        """,
        (amenity_id,),
    ).fetchone()


def list_amenities(connection, limit: int = 200, offset: int = 0) -> list[dict]:
    return connection.execute(
        """
        SELECT a.amenity_id, a.name, COUNT(ra.room_id)::int AS room_count
        FROM amenity a
        LEFT JOIN room_amenity ra ON ra.amenity_id = a.amenity_id
        GROUP BY a.amenity_id, a.name
        ORDER BY a.amenity_id
        LIMIT %(limit)s OFFSET %(offset)s
        """,
        {"limit": limit, "offset": offset},
    ).fetchall()


def create_amenity(connection, user: CurrentUser, body) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    dup = connection.execute(
        "SELECT 1 FROM amenity WHERE lower(name) = lower(%s)", (body.name,)
    ).fetchone()
    if dup is not None:
        raise conflict("AMENITY_EXISTS", "Tiện nghi này đã tồn tại.")

    amenity_id = next_id(connection, "amenity", "amenity_id")
    connection.execute(
        "INSERT INTO amenity (amenity_id, name) VALUES (%s, %s)",
        (amenity_id, body.name),
    )
    audit(
        connection,
        user.user_id,
        None,
        "AMENITY_CREATED",
        {"amenity_id": amenity_id, "name": body.name},
    )
    return _fetch_amenity(connection, amenity_id)


def update_amenity(connection, amenity_id: int, user: CurrentUser, body) -> dict:
    row = connection.execute(
        "SELECT amenity_id, name FROM amenity WHERE amenity_id = %s FOR UPDATE",
        (amenity_id,),
    ).fetchone()
    if row is None:
        raise not_found("AMENITY_NOT_FOUND", "Không tìm thấy tiện nghi.")

    if body.name.lower() != row["name"].lower():
        dup = connection.execute(
            "SELECT 1 FROM amenity WHERE lower(name) = lower(%s) AND amenity_id <> %s",
            (body.name, amenity_id),
        ).fetchone()
        if dup is not None:
            raise conflict("AMENITY_EXISTS", "Tên tiện nghi này đã tồn tại.")

    connection.execute(
        "UPDATE amenity SET name = %s WHERE amenity_id = %s",
        (body.name, amenity_id),
    )
    audit(
        connection,
        user.user_id,
        None,
        "AMENITY_UPDATED",
        {"amenity_id": amenity_id, "name": body.name},
    )
    return _fetch_amenity(connection, amenity_id)


def delete_amenity(connection, amenity_id: int, user: CurrentUser) -> dict:
    row = connection.execute(
        "SELECT amenity_id, name FROM amenity WHERE amenity_id = %s FOR UPDATE",
        (amenity_id,),
    ).fetchone()
    if row is None:
        raise not_found("AMENITY_NOT_FOUND", "Không tìm thấy tiện nghi.")
    connection.execute("DELETE FROM amenity WHERE amenity_id = %s", (amenity_id,))
    audit(
        connection,
        user.user_id,
        None,
        "AMENITY_DELETED",
        {"amenity_id": amenity_id, "name": row["name"]},
    )
    return {"deleted": True, "soft_deleted": False, "id": amenity_id}


# ============================================================================
# 4. SERVICES CATALOG
# ============================================================================


def _fetch_service(connection, service_id: int) -> dict | None:
    return connection.execute(
        "SELECT service_id, name, category, unit_price, is_active "
        "FROM service WHERE service_id = %s",
        (service_id,),
    ).fetchone()


def create_service(connection, user: CurrentUser, body) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    dup = connection.execute(
        "SELECT 1 FROM service WHERE lower(name) = lower(%s)", (body.name,)
    ).fetchone()
    if dup is not None:
        raise conflict("SERVICE_EXISTS", "Tên dịch vụ này đã tồn tại.")

    service_id = next_id(connection, "service", "service_id")
    price = quantize_money(body.unit_price)
    connection.execute(
        """
        INSERT INTO service (service_id, name, category, unit_price, is_active)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (service_id, body.name, body.category, price, body.is_active),
    )
    audit(
        connection,
        user.user_id,
        None,
        "SERVICE_CREATED",
        {"service_id": service_id, "name": body.name, "unit_price": str(price)},
    )
    return _fetch_service(connection, service_id)


def update_service(connection, service_id: int, user: CurrentUser, body) -> dict:
    row = connection.execute(
        "SELECT service_id, name, category, unit_price, is_active "
        "FROM service WHERE service_id = %s FOR UPDATE",
        (service_id,),
    ).fetchone()
    if row is None:
        raise not_found("SERVICE_NOT_FOUND", "Không tìm thấy dịch vụ.")

    new_name = body.name if body.name is not None else row["name"]
    if new_name.lower() != row["name"].lower():
        dup = connection.execute(
            "SELECT 1 FROM service WHERE lower(name) = lower(%s) AND service_id <> %s",
            (new_name, service_id),
        ).fetchone()
        if dup is not None:
            raise conflict("SERVICE_EXISTS", "Tên dịch vụ này đã tồn tại.")

    new_cat = body.category if body.category is not None else row["category"]
    new_price = (
        quantize_money(body.unit_price) if body.unit_price is not None else row["unit_price"]
    )
    new_active = body.is_active if body.is_active is not None else row["is_active"]

    connection.execute(
        """
        UPDATE service
        SET name = %s, category = %s, unit_price = %s, is_active = %s
        WHERE service_id = %s
        """,
        (new_name, new_cat, new_price, new_active, service_id),
    )
    audit(
        connection,
        user.user_id,
        None,
        "SERVICE_UPDATED",
        {"service_id": service_id, "name": new_name, "is_active": new_active},
    )
    return _fetch_service(connection, service_id)


def delete_service(connection, service_id: int, user: CurrentUser) -> dict:
    row = connection.execute(
        "SELECT service_id, name FROM service WHERE service_id = %s FOR UPDATE",
        (service_id,),
    ).fetchone()
    if row is None:
        raise not_found("SERVICE_NOT_FOUND", "Không tìm thấy dịch vụ.")

    used = connection.execute(
        "SELECT 1 FROM service_order_item WHERE service_id = %s LIMIT 1",
        (service_id,),
    ).fetchone()
    if used is not None:
        connection.execute(
            "UPDATE service SET is_active = FALSE WHERE service_id = %s",
            (service_id,),
        )
        soft_deleted = True
    else:
        connection.execute("DELETE FROM service WHERE service_id = %s", (service_id,))
        soft_deleted = False

    audit(
        connection,
        user.user_id,
        None,
        "SERVICE_DELETED",
        {"service_id": service_id, "soft_deleted": soft_deleted},
    )
    return {"deleted": True, "soft_deleted": soft_deleted, "id": service_id}


# ============================================================================
# 5. GUESTS MANAGEMENT
# ============================================================================


def _fetch_guest(connection, guest_id: int) -> dict | None:
    return connection.execute(
        """
        SELECT g.guest_id, g.user_id, g.full_name, g.phone, g.email,
               (SELECT COUNT(*)::int FROM reservation res WHERE res.booked_by_guest_id = g.guest_id)
                   AS reservation_count,
               (SELECT COUNT(*)::int
                FROM stay s
                JOIN reservation res ON res.reservation_id = s.reservation_id
                WHERE res.booked_by_guest_id = g.guest_id) AS stay_count,
               EXISTS (
                   SELECT 1
                   FROM stay s
                   JOIN reservation res ON res.reservation_id = s.reservation_id
                   WHERE res.booked_by_guest_id = g.guest_id AND s.status = 'IN_HOUSE'
               ) AS in_house
        FROM guest g
        WHERE g.guest_id = %s
        """,
        (guest_id,),
    ).fetchone()


def list_guests(
    connection, q: str | None = None, limit: int = 100, offset: int = 0
) -> list[dict]:
    pattern = f"%{q.strip()}%" if q and q.strip() else None
    return connection.execute(
        """
        SELECT g.guest_id, g.user_id, g.full_name, g.phone, g.email,
               (SELECT COUNT(*)::int FROM reservation res WHERE res.booked_by_guest_id = g.guest_id)
                   AS reservation_count,
               (SELECT COUNT(*)::int
                FROM stay s
                JOIN reservation res ON res.reservation_id = s.reservation_id
                WHERE res.booked_by_guest_id = g.guest_id) AS stay_count,
               EXISTS (
                   SELECT 1
                   FROM stay s
                   JOIN reservation res ON res.reservation_id = s.reservation_id
                   WHERE res.booked_by_guest_id = g.guest_id AND s.status = 'IN_HOUSE'
               ) AS in_house
        FROM guest g
        WHERE (
            %(pattern)s::text IS NULL
            OR g.full_name ILIKE %(pattern)s
            OR g.phone ILIKE %(pattern)s
            OR COALESCE(g.email, '') ILIKE %(pattern)s
        )
        ORDER BY g.guest_id DESC
        LIMIT %(limit)s OFFSET %(offset)s
        """,
        {"pattern": pattern, "limit": limit, "offset": offset},
    ).fetchall()


def create_guest(connection, user: CurrentUser, body) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    guest_id = next_id(connection, "guest", "guest_id")
    email = body.email.lower() if body.email else None
    connection.execute(
        "INSERT INTO guest (guest_id, user_id, full_name, phone, email) "
        "VALUES (%s, NULL, %s, %s, %s)",
        (guest_id, body.full_name, body.phone, email),
    )
    audit(
        connection,
        user.user_id,
        None,
        "GUEST_CREATED",
        {"guest_id": guest_id, "full_name": body.full_name},
    )
    return _fetch_guest(connection, guest_id)


def update_guest(connection, guest_id: int, user: CurrentUser, body) -> dict:
    row = connection.execute(
        "SELECT guest_id, full_name, phone, email FROM guest WHERE guest_id = %s FOR UPDATE",
        (guest_id,),
    ).fetchone()
    if row is None:
        raise not_found("GUEST_NOT_FOUND", "Không tìm thấy khách hàng.")

    new_name = body.full_name if body.full_name is not None else row["full_name"]
    new_phone = body.phone if body.phone is not None else row["phone"]
    new_email = body.email.lower() if body.email is not None else row["email"]
    connection.execute(
        "UPDATE guest SET full_name = %s, phone = %s, email = %s WHERE guest_id = %s",
        (new_name, new_phone, new_email, guest_id),
    )
    audit(
        connection,
        user.user_id,
        None,
        "GUEST_UPDATED",
        {"guest_id": guest_id, "full_name": new_name},
    )
    return _fetch_guest(connection, guest_id)


def delete_guest(connection, guest_id: int, user: CurrentUser) -> dict:
    row = connection.execute(
        "SELECT guest_id, full_name FROM guest WHERE guest_id = %s FOR UPDATE",
        (guest_id,),
    ).fetchone()
    if row is None:
        raise not_found("GUEST_NOT_FOUND", "Không tìm thấy khách hàng.")

    has_res = connection.execute(
        "SELECT 1 FROM reservation WHERE booked_by_guest_id = %s LIMIT 1",
        (guest_id,),
    ).fetchone()
    if has_res is not None:
        raise conflict(
            "GUEST_IN_USE",
            "Khách hàng đã có lịch sử đặt phòng, không thể xóa khỏi cơ sở dữ liệu.",
        )

    connection.execute("DELETE FROM guest WHERE guest_id = %s", (guest_id,))
    audit(
        connection,
        user.user_id,
        None,
        "GUEST_DELETED",
        {"guest_id": guest_id, "full_name": row["full_name"]},
    )
    return {"deleted": True, "soft_deleted": False, "id": guest_id}


# ============================================================================
# 6. EMPLOYEES / STAFF MANAGEMENT
# ============================================================================


def _fetch_employee(connection, employee_id: int) -> dict | None:
    row = connection.execute(
        """
        SELECT e.employee_id, e.user_id, u.email, e.full_name, e.job_title, e.is_active,
               COALESCE(
                   (SELECT array_agg(r.code ORDER BY r.code)
                    FROM user_role ur
                    JOIN role r ON r.role_id = ur.role_id
                    WHERE ur.user_id = e.user_id),
                   ARRAY[]::varchar[]
               ) AS roles
        FROM employee e
        JOIN app_user u ON u.user_id = e.user_id
        WHERE e.employee_id = %s
        """,
        (employee_id,),
    ).fetchone()
    if row is None:
        return None
    return {**row, "roles": list(row["roles"] or [])}


def list_employees(
    connection,
    include_inactive: bool = False,
    q: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[dict]:
    pattern = f"%{q.strip()}%" if q and q.strip() else None
    rows = connection.execute(
        """
        SELECT e.employee_id, e.user_id, u.email, e.full_name, e.job_title, e.is_active,
               COALESCE(
                   (SELECT array_agg(r.code ORDER BY r.code)
                    FROM user_role ur
                    JOIN role r ON r.role_id = ur.role_id
                    WHERE ur.user_id = e.user_id),
                   ARRAY[]::varchar[]
               ) AS roles
        FROM employee e
        JOIN app_user u ON u.user_id = e.user_id
        WHERE (%(include_inactive)s OR e.is_active IS TRUE)
          AND (
              %(pattern)s::text IS NULL
              OR e.full_name ILIKE %(pattern)s
              OR e.job_title ILIKE %(pattern)s
              OR u.email ILIKE %(pattern)s
          )
        ORDER BY e.employee_id
        LIMIT %(limit)s OFFSET %(offset)s
        """,
        {
            "include_inactive": include_inactive,
            "pattern": pattern,
            "limit": limit,
            "offset": offset,
        },
    ).fetchall()
    return [{**r, "roles": list(r["roles"] or [])} for r in rows]


def create_employee(connection, user: CurrentUser, body) -> dict:
    connection.execute("SELECT pg_advisory_xact_lock(%s)", (ID_LOCK,))
    email = body.email.lower()
    dup = connection.execute(
        "SELECT 1 FROM app_user WHERE lower(email) = %s", (email,)
    ).fetchone()
    if dup is not None:
        raise conflict("EMAIL_TAKEN", "Email nhân viên này đã được đăng ký.")

    role = connection.execute(
        "SELECT role_id FROM role WHERE code = %s", (body.role_code,)
    ).fetchone()
    if role is None:
        raise ApiError(503, "ROLE_MISSING", f"Hệ thống chưa có vai trò {body.role_code}.")

    user_id = next_id(connection, "app_user", "user_id")
    employee_id = next_id(connection, "employee", "employee_id")
    password_hash = hash_password(body.password)

    connection.execute(
        "INSERT INTO app_user (user_id, email, password_hash, is_active, created_at) "
        "VALUES (%s, %s, %s, TRUE, now())",
        (user_id, email, password_hash),
    )
    connection.execute(
        "INSERT INTO user_role (user_id, role_id) VALUES (%s, %s)",
        (user_id, role["role_id"]),
    )
    connection.execute(
        "INSERT INTO employee (employee_id, user_id, full_name, job_title, is_active) "
        "VALUES (%s, %s, %s, %s, TRUE)",
        (employee_id, user_id, body.full_name, body.job_title),
    )
    audit(
        connection,
        user.user_id,
        None,
        "EMPLOYEE_CREATED",
        {"employee_id": employee_id, "role_code": body.role_code, "job_title": body.job_title},
    )
    return _fetch_employee(connection, employee_id)


def update_employee(connection, employee_id: int, user: CurrentUser, body) -> dict:
    row = connection.execute(
        "SELECT employee_id, user_id, full_name, job_title, is_active "
        "FROM employee WHERE employee_id = %s FOR UPDATE",
        (employee_id,),
    ).fetchone()
    if row is None:
        raise not_found("EMPLOYEE_NOT_FOUND", "Không tìm thấy nhân viên.")

    if body.is_active is False and row["user_id"] == user.user_id:
        raise conflict("CANNOT_DEACTIVATE_SELF", "Không thể tự khóa tài khoản đang đăng nhập.")

    new_name = body.full_name if body.full_name is not None else row["full_name"]
    new_title = body.job_title if body.job_title is not None else row["job_title"]
    new_active = body.is_active if body.is_active is not None else row["is_active"]

    connection.execute(
        "UPDATE employee SET full_name = %s, job_title = %s, is_active = %s WHERE employee_id = %s",
        (new_name, new_title, new_active, employee_id),
    )
    if body.is_active is not None:
        connection.execute(
            "UPDATE app_user SET is_active = %s WHERE user_id = %s",
            (new_active, row["user_id"]),
        )
    if body.password is not None:
        connection.execute(
            "UPDATE app_user SET password_hash = %s WHERE user_id = %s",
            (hash_password(body.password), row["user_id"]),
        )
    if body.role_code is not None:
        role = connection.execute(
            "SELECT role_id FROM role WHERE code = %s", (body.role_code,)
        ).fetchone()
        if role is None:
            raise ApiError(503, "ROLE_MISSING", f"Hệ thống chưa có vai trò {body.role_code}.")
        connection.execute("DELETE FROM user_role WHERE user_id = %s", (row["user_id"],))
        connection.execute(
            "INSERT INTO user_role (user_id, role_id) VALUES (%s, %s)",
            (row["user_id"], role["role_id"]),
        )

    audit(
        connection,
        user.user_id,
        None,
        "EMPLOYEE_UPDATED",
        {
            "employee_id": employee_id,
            "job_title": new_title,
            "role_code": body.role_code,
            "is_active": new_active,
        },
    )
    return _fetch_employee(connection, employee_id)


def delete_employee(connection, employee_id: int, user: CurrentUser) -> dict:
    row = connection.execute(
        "SELECT employee_id, user_id, full_name FROM employee WHERE employee_id = %s FOR UPDATE",
        (employee_id,),
    ).fetchone()
    if row is None:
        raise not_found("EMPLOYEE_NOT_FOUND", "Không tìm thấy nhân viên.")
    if row["user_id"] == user.user_id:
        raise conflict("CANNOT_DEACTIVATE_SELF", "Không thể tự xóa hoặc khóa tài khoản của chính mình.")

    connection.execute(
        "UPDATE employee SET is_active = FALSE WHERE employee_id = %s",
        (employee_id,),
    )
    connection.execute(
        "UPDATE app_user SET is_active = FALSE WHERE user_id = %s",
        (row["user_id"],),
    )
    audit(
        connection,
        user.user_id,
        None,
        "EMPLOYEE_DEACTIVATED",
        {"employee_id": employee_id, "full_name": row["full_name"]},
    )
    return {"deleted": True, "soft_deleted": True, "id": employee_id}
