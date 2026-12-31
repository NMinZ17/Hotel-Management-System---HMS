import logging
import os
import threading
from collections.abc import Iterator
from contextlib import contextmanager

import psycopg
from fastapi import HTTPException, Request, status
from psycopg.rows import dict_row

logger = logging.getLogger(__name__)

_MAX_DB_CONCURRENCY = max(4, int(os.getenv("HMS_DB_MAX_CONNECTIONS", "32")))
_DB_SLOTS = threading.BoundedSemaphore(_MAX_DB_CONCURRENCY)

DATABASE_ERROR = {
    "code": "DATABASE_UNAVAILABLE",
    "message": "Không thể đọc dữ liệu phòng. Kiểm tra cấu hình và kết nối PostgreSQL.",
}


@contextmanager
def get_db(request: Request) -> Iterator[psycopg.Connection]:
    database_url = request.app.state.settings.database_url
    if not database_url:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=DATABASE_ERROR)
    acquired = _DB_SLOTS.acquire(timeout=5.0)
    if not acquired:
        logger.warning("Read database connection limit reached (%s)", _MAX_DB_CONCURRENCY)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=DATABASE_ERROR)
    try:
        with psycopg.connect(
            database_url,
            connect_timeout=5,
            row_factory=dict_row,
        ) as connection:
            connection.read_only = True
            connection.execute("SELECT set_config('statement_timeout', '5000', true)")
            yield connection
    except psycopg.Error as exc:
        # Driver error strings can include connection details. Log the class only.
        logger.warning("Rooms database request failed (%s)", type(exc).__name__)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail=DATABASE_ERROR
        ) from None
    finally:
        _DB_SLOTS.release()


TRANSACTION_ERROR = {
    "code": "DATABASE_UNAVAILABLE",
    "message": "Không thể xử lý yêu cầu vì lỗi cơ sở dữ liệu. Thao tác chưa được ghi nhận.",
}


@contextmanager
def get_tx(request: Request) -> Iterator[psycopg.Connection]:
    """Read-write transaction: commits on clean exit, rolls back on any error.

    The commit happens when the block exits, before the caller can return a
    success response, so a failed commit never produces a 2xx.
    """
    database_url = request.app.state.settings.database_url
    if not database_url:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=TRANSACTION_ERROR)
    acquired = _DB_SLOTS.acquire(timeout=5.0)
    if not acquired:
        logger.warning("Write database connection limit reached (%s)", _MAX_DB_CONCURRENCY)
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, detail=TRANSACTION_ERROR)
    try:
        with psycopg.connect(
            database_url, connect_timeout=5, row_factory=dict_row
        ) as connection:
            connection.execute("SELECT set_config('statement_timeout', '10000', true)")
            yield connection
    except psycopg.Error as exc:
        logger.warning("Write transaction failed (%s)", type(exc).__name__)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail=TRANSACTION_ERROR
        ) from None
    finally:
        _DB_SLOTS.release()
