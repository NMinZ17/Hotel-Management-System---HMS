-- Truy vấn đối chiếu số liệu R01–R06 (tham chiếu từ origin/trang/checkpoint_1: database/reports/r01_r06_reports.sql)
-- Chạy trên PostgreSQL (VM3) để đối chiếu với kết quả API /api/v1/reports/* trên Admin Dashboard.

-- 1. Kiểm tra công suất phòng (R01) theo khoảng ngày
-- Tham số mẫu: :from_date = '2026-12-01', :to_date = '2026-12-31'
SELECT COUNT(*) AS active_rooms
FROM rooms
WHERE status <> 'MAINTENANCE';

-- 2. Kiểm tra doanh thu hóa đơn (R02) theo ngày phát hành
SELECT
  COUNT(*) AS invoice_count,
  COALESCE(SUM(total_amount), 0) AS gross_revenue
FROM invoices
WHERE issued_at::date BETWEEN '2026-12-01' AND '2026-12-31';

-- 3. Kiểm tra dòng tiền thực thu (R03) theo hình thức thanh toán
SELECT
  payment_method,
  COUNT(*) AS tx_count,
  COALESCE(SUM(amount), 0) AS collected_total
FROM payments
WHERE paid_at::date BETWEEN '2026-12-01' AND '2026-12-31'
GROUP BY payment_method;
