# Bộ kết quả kỳ vọng R01–R06 (Tuần 4 — HMS-W4-TRANG)

- **Người thực hiện:** Phan Thị Mai Trang (`maitrang1112`)
- **File SQL chuẩn:** [`database/reports/r01_r06_reports.sql`](../../../database/reports/r01_r06_reports.sql)
- **Tập fixture đầu vào:** `01_master_seed.sql` → `02_dev_fixture.sql` → `06_financial_fixture.sql`
- **Đặc tả tham chiếu:** [`docs/REPORT_FORMULAS_R01_R06.md`](../../REPORT_FORMULAS_R01_R06.md) (khoảng nửa mở `[from_date, to_date)`)

---

## 1. Bảng đáp án kỳ vọng (Fixture nhiều `folio_item` & nhiều `payment`)

> Kỳ mặc định: `[2026-12-05, 2026-12-09)` (`4` ngày) cho R01, R02, R03, R05, R06; `[2026-11-01, 2026-12-09)` cho R04.

### R01 — Công suất phòng (`[2026-12-05, 2026-12-09)`)
- Phòng khả dụng: 5 phòng (`101`, `102` Standard; `201`, `301` Deluxe; `202` Suite). Không phòng nào `OUT_OF_ORDER`.
- Tổng đêm phòng khả dụng: $5 \times 4 = 20$.
- Đêm phòng đã bán: Đơn #20 (`101` 3 đêm + `201` 3 đêm) = **6 đêm**.

| `room_type_id` | `room_type_name` | `total_room_nights` | `occupied_room_nights` | `available_room_nights` | `occupancy_rate_pct` |
|---:|---|---:|---:|---:|---:|
| 1 | Standard | 8 | 3 | 5 | `37.50` |
| 2 | Deluxe | 8 | 3 | 5 | `37.50` |
| 3 | Suite | 4 | 0 | 4 | `0.00` |
| **Tổng** | — | **20** | **6** | **14** | **`30.00`** |

### R02 — Doanh thu, ADR & RevPAR (`[2026-12-05, 2026-12-09)`)
- Hóa đơn hợp lệ trong kỳ: `INV-202612-0020` (`folio_id = 20`, 5 dòng `folio_item`, 2 dòng `payment`).

| Chỉ tiêu | Giá trị kỳ vọng | Ghi chú tính tay |
|---|---:|---|
| `invoice_count` | `1` | Chỉ có `invoice #20` |
| `room_revenue` | `6000000.00` | `101` (`3 × 800k`) + `201` (`3 × 1.200k`) |
| `service_revenue` | `340000.00` | Giặt (`2 × 50k`) + Minibar (`3 × 80k`); Ăn sáng `IN_PROGRESS` chưa ghi folio |
| `other_charge_revenue` | `0.00` | — |
| `subtotal` | `6340000.00` | `6.000.000 + 340.000` |
| `discount_total` | `634000.00` | `WELCOME10` (`10% × 6.340.000`) |
| `net_revenue` | `5706000.00` | `6.340.000 - 634.000` |
| `tax_amount` | `456480.00` | `8% × 5.706.000` |
| `gross_revenue` | `6162480.00` | `5.706.000 + 456.480` |
| `adr` | `1000000.00` | `6.000.000 / 6` |
| `revpar` | `300000.00` | `6.000.000 / 20` |

### R03 — Công nợ & Dòng tiền thực thu (`[2026-12-05, 2026-12-09)`)

| Chỉ tiêu | Giá trị kỳ vọng | Ghi chú |
|---|---:|---|
| `billed_gross_total` | `6162480.00` | Từ `invoice #20` |
| `collected_total` | `6162480.00` | `3.000.000` (`CASH`) + `3.162.480` (`TRANSFER`) |
| `outstanding_ar_balance` | `0.00` | `invoice #20` đã `PAID` |
| `unbilled_open_folio_total` | `2500000.00` | `folio #2` (`IN_HOUSE` phòng 202 từ `02_dev_fixture`) |

### R04 — Đặt phòng, Hủy & Khuyến mãi (`[2026-11-01, 2026-12-09)`)
- Đơn tạo trong kỳ: `#1` (`CONFIRMED`, `2026-11-15`), `#3` (`CHECKED_IN`, `2026-11-18`), `#20` (`CHECKED_OUT`, `2026-11-20`). Đơn `#2` tạo `2026-10-25` nên ngoài kỳ.

| Chỉ tiêu | Giá trị kỳ vọng | Ghi chú |
|---|---:|---|
| `total_reservations` | `3` | `#1`, `#3`, `#20` |
| `cancellation_rate_pct` | `0.00` | `0` đơn hủy |
| `no_show_rate_pct` | `0.00` | `0` đơn no-show |
| `avg_lead_time_days` | `14.00` | `(25 + 1 + 15 + 15) / 4 = 14.00` |
| `avg_length_of_stay_nights` | `2.75` | `(2 + 3 + 3 + 3) / 4 = 2.75` |

### R05 — Doanh thu & SLA Dịch vụ (`[2026-12-05, 2026-12-09)`)

| Chỉ tiêu | Giá trị kỳ vọng | Ghi chú |
|---|---:|---|
| `total_orders` | `3` | `#20`, `#21`, `#22` |
| `completed_orders` | `2` | `#20` (30 phút), `#21` (15 phút) |
| `in_progress_orders` | `1` | `#22` (Ăn sáng, chưa tính doanh thu/SLA) |
| `total_service_sales` | `340000.00` | `100.000 + 240.000` |
| `avg_fulfillment_minutes` | `22.50` | `(30 + 15) / 2` |
| `service_attach_rate_pct` | `100.00` | `1 / 1` lượt stay check-in trong kỳ có đơn `COMPLETED` |

### R06 — Buồng phòng, Bảo trì & CSAT (`[2026-12-05, 2026-12-09)`)

| Chỉ tiêu | Giá trị kỳ vọng | Ghi chú |
|---|---:|---|
| `total_active_tasks` | `2` | `#20` (`COMPLETED`), `#21` (`PENDING`) |
| `completed_tasks` | `1` | `#20` |
| `completion_rate_pct` | `50.00` | `1 / 2 × 100` |
| `avg_turnaround_minutes` | `40.00` | Task `#20`: `12:00 → 12:40` |
| `total_tickets` / `resolved_or_closed` | `1` / `1` | Ticket `#20` |
| `mttr_hours` | `2.00` | `08:00 → 10:00` |
| `review_count` / `avg_rating` | `1` / `4.00` | Review `#20`: 4 sao |

---

## 2. Phát hiện & Chống nhân bản tổng tiền (`SUM` Multiplication)

Khi `folio #20` có **4 dòng `CHARGE`** (`5` dòng `folio_item`) và `invoice #20` có **2 dòng `payment`**:
- **Nếu `JOIN invoice` trực tiếp với `folio_item` rồi `SUM(i.subtotal)`:** `subtotal` bị nhân lên 4 lần thành `25,360,000.00` (sai).
- **Nếu `JOIN invoice` với cả `folio_item` và `payment`:** `SUM(p.amount)` bị nhân lên theo số dòng `folio_item` (sai).
- **Giải pháp áp dụng trong `r01_r06_reports.sql`:** luôn `GROUP BY folio_id` (với `folio_item`) và `GROUP BY invoice_id` (với `payment`) trong CTE riêng trước khi `JOIN`.

---

## 3. Giới hạn chỉ tiêu cần lưu ý

1. **R01 (Công suất phòng):** Mẫu số dùng trạng thái hiện tại của `room` (`is_active = TRUE` và `maintenance_status <> 'OUT_OF_ORDER'`), chưa khôi phục lịch sử đóng/mở phòng hoặc bảo trì theo từng ngày quá khứ.
2. **R02 vs R03:** R02 ghi nhận theo ngày phát hành hóa đơn (`invoice.issued_at`), còn R03 ghi nhận dòng tiền theo ngày thu thực tế (`payment.paid_at`) — hai chỉ tiêu khác thời điểm ghi nhận, không cộng gộp thành một tổng doanh thu.
3. **R03 (Công nợ):** Luồng check-out v1 yêu cầu thu đủ nên `outstanding_ar_balance = 0.00` trên fixture check-out; muốn test công nợ dương cần dùng hóa đơn `ISSUED` hoặc `PARTIAL`.
