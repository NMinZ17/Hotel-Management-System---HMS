# Báo cáo nghiệm thu Tuần 5 (`HMS-W5-THU` — Refs #21)

## 1. Phạm vi đã hoàn thành
1. **Hoàn thiện 6 báo cáo `R01–R06` (`frontend/src/pages/Admin/views/ReportsPage.jsx`):**
   - Đầy đủ 6 báo cáo `R01–R06`, bộ lọc ngày (`from_date`, `to_date`), hạng phòng (`room_type_id`), chu kỳ (`granularity`) và fallback an toàn khi endpoint chưa sẵn sàng.
   - Bổ sung ghi chú tiếng Việt tự nhiên cho quản lý:
     - **R01 & R02:** giải thích sự khác nhau về mốc thời gian ghi nhận (đêm lưu trú thực tế vs thời điểm xuất hóa đơn).
     - **R03:** giải thích dòng tiền thực thu (tiền mặt/chuyển khoản) & công nợ phải thu, không phản ánh công suất phòng đang có khách ở.
2. **Cấu hình NGINX VM1 & Endpoint Frontend (`infra/nginx/`, `frontend/src/lib/api.js`):**
   - `frontend/src/lib/api.js`: mặc định dùng đường dẫn tương đối `/api` trong bản build production (`import.meta.env.DEV ? 'http://localhost:8000' : ''`), không hardcode `localhost`.
   - `infra/nginx/hms.conf` & `infra/nginx/deploy-vm1.sh`: phục vụ `frontend/dist`, SPA fallback `try_files $uri $uri/ /index.html;`, cache `/assets/`, reverse proxy `/api/` sang `http://vm2:8000`.
3. **Kiểm thử thực tế trên cụm Docker 3 VM (`vm1` NGINX -> `vm2:8000`):**
   - `nginx -t` thành công.
   - `curl -I` trả về `200 OK` cho `/`, `/Admin`, `/staff/services`, `/rooms/101`, và `/assets/index-_ZtPCkyz.js`.
   - Reverse proxy `/api/v1/health` và `/api/v1/reports/r01-occupancy` từ `vm1` sang `vm2:8000` thành công.
4. **Tài liệu vận hành:** `docs/deployment/vm1.md`.

## 2. Ghi nhận Blocker
- **API báo cáo thật & dữ liệu DB trên VM2:** Nhánh `origin/Minh-Nhật` đã có `backend/app/routers/reports.py` nhưng chưa merge vào nhánh hiện tại (`Thanh-Thư`) / chưa chạy dịch vụ FastAPI + PostgreSQL thật trên `vm2`. Do đó, kiểm thử proxy `/api/` được thực hiện với dịch vụ HTTP mô phỏng trên `vm2:8000`; đối chiếu số liệu thật 3 vai trò (Guest, Staff, Admin) với SQL của Trang (`database/reports/r01_r06_reports.sql`) sẽ chạy ngay khi backend `origin/Minh-Nhật` được bật trên `vm2`.
