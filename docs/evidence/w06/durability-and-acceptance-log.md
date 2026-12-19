# Nhật ký Nghiệm thu DB, Restore & Durability (Tuần 6 — HMS-W6-TRANG)

- **Người thực hiện:** Phan Thị Mai Trang (`maitrang1112`), phối hợp Nguyễn Nhật Minh (`NMinZ17`).
- **Issue:** `#23` (`HMS-W6-TRANG`).
- **Bài test nghiệm thu liên quan:** **B04** (Durability sau restart dịch vụ/DB thử & Backup/Restore sang DB riêng) và đối chiếu **B03** (R01–R06).
- **Script kiểm tra:** [`database/checks/week6_acceptance_and_durability.sql`](../../../database/checks/week6_acceptance_and_durability.sql).

---

## 1. Thông tin môi trường & Commit chốt

| Mục | Giá trị thực tế |
|---|---|
| Commit chạy kiểm thử | `db32c1b` (nhánh `trang/checkpoint_1`) |
| Phiên bản PostgreSQL | PostgreSQL `17.11`, cổng `5433` |
| Hệ điều hành / VM | Local Windows (`HMS Local PostgreSQL`) |
| Ngày chạy nghiệm thu | `19/12/2026` |

---

## 2. Kiểm tra dựng mới DB từ Migration + Seed bàn giao

Lệnh chạy trên DB mới (`hms_w6_verify`):
```powershell
dropdb -h 127.0.0.1 -p 5433 -U postgres --if-exists hms_w6_verify
createdb -h 127.0.0.1 -p 5433 -U postgres hms_w6_verify
psql -h 127.0.0.1 -p 5433 -U postgres -d hms_w6_verify -v ON_ERROR_STOP=1 -f database/migrations/V001__init_hms_schema.sql
psql -h 127.0.0.1 -p 5433 -U postgres -d hms_w6_verify -v ON_ERROR_STOP=1 -f database/migrations/V002__hardening_constraints.sql
psql -h 127.0.0.1 -p 5433 -U postgres -d hms_w6_verify -v ON_ERROR_STOP=1 -f database/seeds/01_master_seed.sql
psql -h 127.0.0.1 -p 5433 -U postgres -d hms_w6_verify -v ON_ERROR_STOP=1 -f database/seeds/02_dev_fixture.sql
psql -h 127.0.0.1 -p 5433 -U postgres -d hms_w6_verify -v ON_ERROR_STOP=1 -f database/seeds/06_financial_fixture.sql
```

- **Kết quả kiểm tra Phần 1, 2 & 4 (`week6_acceptance_and_durability.sql`):**
  - `so_bang = 28`: **Đạt** (`28` bảng trong schema `public`)
  - `btree_gist` (`v1.7`) & `2` ràng buộc `EXCLUDE USING gist` (`ex_reservation_room_no_overlap`, `ex_stay_room_no_overlap`): **Đạt**
  - Trigger `trg_sync_reservation_room_cancel` trên bảng `reservation` (`tgenabled = 'O'`): **Đạt**
  - `4` partial unique index (`uq_folio_item_folio_source_key`, `uq_payment_transaction_ref`, `uq_reservation_guest_one_primary`, `uq_service_order_item_folio_item`): **Đạt**
  - Toàn vẹn & không mồ côi (`P2-A`..`P2-D` = `0` dòng, `P4` đối chiếu tiền `invoice` vs `payment` = `0` dòng sai lệch): **Đạt**

---

## 3. Kiểm tra Durability sau khi Restart dịch vụ PostgreSQL (B04)

### Quy trình thực hiện:
1. Chạy Phần 3 của [`week6_acceptance_and_durability.sql`](../../../database/checks/week6_acceptance_and_durability.sql) trên `hms_w6_verify` để ghi 1 bản ghi `W6_DURABILITY_PROBE` đã `COMMIT` và lưu bảng đếm `[TRƯỚC RESTART]`.
2. Khởi động lại dịch vụ PostgreSQL:
   - **Windows (PowerShell Run as Administrator):**
     ```powershell
     Restart-Service -Name "postgresql*" -Force
     Get-Service -Name "postgresql*"
     ```
     *(Hoặc mở `services.msc` → chuột phải **postgresql-x64-17** → **Restart**.)*
3. Kết nối lại `hms_w6_verify` và chạy lại câu `SELECT` đối chứng `[SAU RESTART]` (không chạy lại câu `INSERT`).

### Kết quả đối chứng Trước / Sau Restart:

| Chỉ tiêu | Trước Restart | Sau Restart | Khớp 100%? |
|---|---:|---:|---|
| `cnt_reservation` | `4` | `4` | **Có** |
| `cnt_stay` | `3` | `3` | **Có** |
| `cnt_folio` | `3` | `3` | **Có** |
| `cnt_folio_item` | `9` | `9` | **Có** |
| `cnt_invoice` | `2` | `2` | **Có** |
| `cnt_payment` | `3` | `3` | **Có** |
| `sum_payment_amount` | `8754480.00` | `8754480.00` | **Có** |
| `cnt_durability_probes` | `1` | `1` | **Có** |

- **Kết luận bài test B04 (Durability):** **Đạt** — Toàn bộ dữ liệu và giao dịch đã `COMMIT` giữ nguyên 100% sau khi restart dịch vụ `postgresql-x64-17`.

---

## 4. Log Backup & Restore (`hms_bench` → `hms_bench_restore`)

- **Phiên bản công cụ:** `pg_dump` / `pg_restore` **17.x** (khớp server `17.11` trên cổng `5433`).
- **Tóm tắt log `pg_dump` & `pg_restore`:** Đã backup thành công `hms_bench` ra `C:\temp\hms_backup\hms_bench_w5.dump` (`-Fc -v`) và restore sang DB trống `hms_bench_restore`.
- **Đối chiếu sau restore (`hms_bench_restore` vs `hms_bench`):**
  - Số dòng `folio_item` (`120000`), `housekeeping_task` (`30000`), `service_order_item` (`25000`), `reservation` (`12000`), `stay` (`11040`), `folio` (`11040`), `invoice` (`10980`), `payment` (`10980`), `room` (`60`): **Khớp 100% — Đạt**.
  - 5 hóa đơn mẫu (`1, 100, 1000, 5000, 10980`) khớp `gross = paid_total`: **Đạt**.
  - `orphan_folio_items = 0`: **Đạt**.

---

## 5. Xác nhận bàn giao chéo theo README

- **Thành viên khác chạy thử theo hướng dẫn:** *(Tên thành viên kiểm tra & ngày chạy)*
- **Chỗ chưa rõ đã sửa (nếu có):** *(Ghi chú hoặc "Không có")*
