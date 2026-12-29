# Dữ liệu HMS

`schema.sql` và `seed.sql` giữ nguyên nội dung của Phan Thị Mai Trang tại [PR #26](https://github.com/NMinZ17/Hotel-Management-System---HMS/pull/26), commit `82f9a4339cb54b96ecb3a07a0c518ea395365eb2`. Chúng được dùng để dựng database và kiểm tra kết nối backend.

- Schema: 28 bảng, bao gồm `room_type` và `room`.
- Seed: 3 loại phòng và 4 phòng; phòng 101/102 là Standard, 201 là Deluxe, 202 là Suite.
- Chạy schema trước, seed sau, trên database phát triển rỗng.

```powershell
createdb -h 127.0.0.1 -U postgres hms_dev
psql -h 127.0.0.1 -U postgres -d hms_dev -v ON_ERROR_STOP=1 -f database/schema.sql
psql -h 127.0.0.1 -U postgres -d hms_dev -v ON_ERROR_STOP=1 -f database/seed.sql
```

Đổi tài khoản và cổng theo PostgreSQL trên máy. Database phát triển hiện tại của Minh dùng cổng `55441` và đã có dữ liệu; không cần nạp lại. Xem [cài và chạy backend](../docs/backend-week1.md).

## Database design and SQL queries

- [ERD for all 28 tables](ERD.md) and the [data dictionary](../docs/data_dictionary.md) describe the current schema.
- [Eight business queries](queries.sql) cover availability, revenue, guest activity, occupancy, ranking, pagination, operations, and reconciliation.
- [Query catalog](QUERY_CATALOG.md) records the purpose, inputs, and output shape for each query.
- The reservation API in `backend/app/services/booking.py` reads `v_reservation_overview`. V001 creates it for fresh databases; V003 adds it to existing databases without resetting data. Roll back only V003 with `migrations/V003__reservation_overview_view_rollback.sql`.

For a database that already applied V001/V002, run this migration in place:

```powershell
psql -h 127.0.0.1 -p 5432 -U postgres -d hms_dev -v ON_ERROR_STOP=1 -f database/migrations/V003__reservation_overview_view.sql
```
