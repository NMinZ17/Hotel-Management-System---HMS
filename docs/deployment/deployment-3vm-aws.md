# Tài liệu Triển khai & Vận hành Hệ thống 3 VM trên AWS EC2 (HTTPS / Pentest-ready)

Tài liệu này mô tả kiến trúc, thông tin hạ tầng thực tế, hướng dẫn kiểm thử và quy trình đồng bộ/bảo trì hệ thống **Hotel Management System (HMS)** trên 3 máy ảo AWS EC2 (Region `ap-south-1`, Ubuntu).

> **Lưu ý bảo mật:** Tuyệt đối không lưu mật khẩu database, `AUTH_SECRET`, khóa bí mật hoặc nội dung file `.pem` vào Git. Mọi ví dụ dưới đây dùng placeholder `<DB_PASSWORD>`, `<AUTH_SECRET>`, `<KEY_FILE.pem>`.

---

## 1. Kiến trúc 3 tầng & Bảng thông số Hạ tầng

```mermaid
flowchart LR
    Client["Client / Trình duyệt"] -->|"HTTPS :443 (TLS Let's Encrypt)"| VM1["VM1: hms-vm1-web\nNGINX + React Dist\nElastic IP: 65.1.186.2\nhms-project.duckdns.org"]
    VM1 -->|"Proxy /api/ -> HTTP :8000"| VM2["VM2: hms-vm2-api\nFastAPI (hms-backend.service)\nPrivate IP: 172.31.2.246"]
    VM2 -->|"PostgreSQL :5432"| VM3["VM3: hms-vm3-db\nPostgreSQL (hms_prod)\nPrivate IP: 172.31.6.29"]
```

| Máy ảo | Tên Instance | Vai trò | IP / Domain | Port & Security Group |
|---|---|---|---|---|
| **VM1** | `hms-vm1-web` | Frontend React (`/home/ubuntu/hms/frontend/dist`) + NGINX Reverse Proxy | Elastic IP: `65.1.186.2`<br>Domain: `https://hms-project.duckdns.org` | `launch-wizard-1` (`sg-0458099ac215e5e9c`)<br>Mở `80`, `443`, `22` ra `0.0.0.0/0` |
| **VM2** | `hms-vm2-api` | Backend FastAPI (`systemd`: `hms-backend.service`, `/home/ubuntu/hms/backend`) | Public IP (SSH): `15.207.55.76`<br>Private IP: `172.31.2.246` | `launch-wizard-2` (`sg-08619cd9cac65dc74`)<br>Port `8000` **chỉ mở cho `sg-0458099ac215e5e9c` (VM1)**, kèm `22` (SSH) |
| **VM3** | `hms-vm3-db` | PostgreSQL Database (`hms_prod`) | Private IP: `172.31.6.29` | `launch-wizard-3` (`sg-04bd372f461e5544e`)<br>Port `5432` **chỉ mở cho `sg-08619cd9cac65dc74` (VM2)**, kèm `22` (SSH) |

- **Nhánh đang deploy:** `merge`
- **File cấu hình mẫu NGINX HTTPS:** [`infra/nginx/hms-aws-https.conf`](../../infra/nginx/hms-aws-https.conf)

---

## 2. Hướng dẫn cho Thành viên Nhóm Kiểm tra Nhanh

### 2.1. Kiểm tra trực tiếp trên trình duyệt (không cần cài đặt)
- **Trang chủ / Đặt phòng (Guest):** `https://hms-project.duckdns.org`
- **Đăng nhập:** `https://hms-project.duckdns.org/login`
- **Khu vực Quản trị (Admin):** `https://hms-project.duckdns.org/admin`
- **Khu vực Nhân viên (Staff):** `https://hms-project.duckdns.org/staff`

**5 tài khoản mẫu đã kích hoạt scrypt hash trên `hms_prod`:**
- `admin@hms.example` (`ADMIN`)
- `letan@hms.example` (`RECEPTION`)
- `buongphong@hms.example` (`HOUSEKEEPING`)
- `kythuat@hms.example` (`MAINTENANCE`)
- `khach1@hms.example` (`GUEST`)
*(Mật khẩu demo được chia sẻ nội bộ nhóm, không lưu trong tài liệu.)*

### 2.2. Xem 3 máy ảo trên AWS Console & Truy cập Terminal
1. Đăng nhập AWS Console → chọn đúng Region **`ap-south-1`** → mở **EC2** → **Instances** để xem trạng thái `hms-vm1-web`, `hms-vm2-api`, `hms-vm3-db`.
2. **Truy cập terminal:**
   - **Cách 1 (Khuyên dùng cho thành viên):** Chọn Instance trên AWS Console → bấm **Connect** → chọn tab **EC2 Instance Connect** để mở shell trực tiếp trên trình duyệt.
   - **Cách 2 (SSH từ máy cá nhân bằng file key được cấp riêng):**
     ```bash
     # VM1
     ssh -i <KEY_FILE.pem> ubuntu@65.1.186.2
     # VM2
     ssh -i <KEY_FILE.pem> ubuntu@15.207.55.76
     ```

### 2.3. Lệnh kiểm tra nhanh trạng thái dịch vụ
- **Trên VM1 (`hms-vm1-web`):**
  ```bash
  sudo nginx -t
  sudo systemctl status nginx --no-pager
  curl -sI https://hms-project.duckdns.org/admin | head -n 5
  ```
- **Trên VM2 (`hms-vm2-api`):**
  ```bash
  sudo systemctl status hms-backend --no-pager
  sudo journalctl -u hms-backend -n 30 --no-pager
  curl -s http://127.0.0.1:8000/api/health
  ```
- **Kiểm tra từ bên ngoài qua HTTPS Reverse Proxy:**
  ```bash
  curl -s https://hms-project.duckdns.org/api/health
  ```

---

## 3. Quy trình Đồng bộ DB `hms_prod` Chuẩn 100% theo `origin/merge`

Không dùng file dump từ máy local để tránh lẫn dữ liệu test cục bộ. Khi cần đưa `hms_prod` về trạng thái chuẩn theo nhánh `merge` (kỳ vọng: **5 phòng**, **4 đơn đặt**, **2 hóa đơn**), thực hiện từ **VM2** (sử dụng `DATABASE_URL` trong `~/hms/backend/.env` trỏ tới `172.31.6.29:5432/hms_prod`):

```bash
cd ~/hms
git fetch origin && git checkout merge && git pull origin merge

DB_URL=$(grep -E "^DATABASE_URL=" ~/hms/backend/.env | head -n 1 | cut -d= -f2- | tr -d "\r")

# 1. Làm sạch schema
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"

# 2. Chạy migrations V001 -> V003
psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/migrations/V001__init_hms_schema.sql
psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/migrations/V002__hardening_constraints.sql
psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/migrations/V003__reservation_overview_view.sql

# 3. Chạy seeds chuẩn
psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/seeds/01_master_seed.sql
psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/seeds/02_dev_fixture.sql
psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/seeds/06_financial_fixture.sql

# 4. Kích hoạt mật khẩu scrypt cho 5 tài khoản mẫu & khởi động lại backend
source ~/hms/backend/.venv/bin/activate
python ~/hms/backend/scripts/seed_demo_accounts.py --password <DEMO_PASSWORD>
sudo systemctl restart hms-backend

# 5. Đối chiếu số lượng bản ghi chuẩn (5 rooms | 4 reservations | 2 invoices)
psql "$DB_URL" -c "SELECT (SELECT count(*) FROM room) AS rooms, (SELECT count(*) FROM reservation) AS reservations, (SELECT count(*) FROM invoice) AS invoices;"
```

---

## 4. Cập nhật Frontend & NGINX trên VM1 sau khi Merge Code Mới

Sau khi các nhánh (như `Ngọc-Linh`, `Thanh-Thư`) đã merge vào `origin/merge`, SSH vào **VM1 (`hms-vm1-web`)** và chạy:

```bash
cd ~/hms
git fetch origin && git checkout merge && git pull origin merge
npm --prefix frontend install
npm --prefix frontend run build
sudo nginx -t && sudo systemctl reload nginx
```
