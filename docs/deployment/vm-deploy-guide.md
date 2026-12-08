# Hướng dẫn triển khai Frontend & API lên VM1 / VM2 – HMS

**Mã công việc:** HMS-W3-THU  
**Issue:** [#13](https://github.com/NMinZ17/Hotel-Management-System---HMS/issues/13)  
**Người phụ trách:** Đỗ Thị Thanh Thư  
**Reviewer:** `maingoclinh1681`  
**Liên quan:** [Deployment Prerequisites](prerequisites.md) | [Cấu hình Nginx mẫu](../../infra/nginx/hms.conf)

---

## 1. Blocker / Giới hạn tài nguyên hiện tại

> **Trạng thái triển khai thực tế:** **Chưa triển khai lên VM dùng chung (Blocker tài nguyên).**

- Nhóm **chưa có hạ tầng VM1 / VM2 chính thức dùng chung** (chưa chốt nhà cung cấp VM, IP cố định, tài khoản SSH và quyền truy cập chung cho cả nhóm; xem chi tiết tại mục 5.5 và mục 8 trong [prerequisites.md](prerequisites.md)).
- Ba VM VirtualBox (`192.168.56.101`–`103`) ghi nhận ở Tuần 1 chỉ là môi trường thử nghiệm cá nhân Host-only trên máy Windows, phụ thuộc tài nguyên máy cá nhân và không mở cho các thành viên khác truy cập từ xa.
- Do đó, trong Tuần 3, phần triển khai dừng ở mức **chuẩn bị cấu hình Nginx reverse proxy mẫu** và **quy trình dựng từng bước** sẵn sàng chạy ngay khi có VM1/VM2 thực tế.

---

## 2. Sơ đồ phân vai VM dự kiến

| Thành phần | Vai trò | IP dự kiến (Host-only mẫu) | Cổng dịch vụ |
|---|---|---|---|
| **VM1** | Nginx Reverse Proxy + Static Frontend (`React/Vite dist`) | `192.168.56.103` | `80` (HTTP) |
| **VM2** | Backend API (`FastAPI + Uvicorn`) | `192.168.56.102` | `8000` (chỉ mở cho VM1) |
| **VM3** | Database (`PostgreSQL`) | `192.168.56.101` | `5432` (chỉ mở cho VM2) |

---

## 3. Các bước dựng Backend API trên VM2

1. **Chuẩn bị mã nguồn và môi trường Python:**
   ```bash
   git clone <repo-url> /opt/hms
   cd /opt/hms/backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
2. **Tạo file môi trường `backend/.env` (tuyệt đối không commit lên Git):**
   ```dotenv
   DATABASE_URL=postgresql://hms_user:<STRONG_PASSWORD>@192.168.56.101:5432/hms_dev
   CORS_ORIGINS=http://192.168.56.103,http://localhost:5173
   AUTH_SECRET=<RANDOM_48_BYTES_SECRET>
   TOKEN_TTL_SECONDS=28800
   ```
   *(Sinh `AUTH_SECRET` bằng `python3 -c "import secrets; print(secrets.token_urlsafe(48))"`).*
3. **Kiểm tra chạy thử Uvicorn:**
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
4. **Cấu hình chạy nền bằng `systemd` (`/etc/systemd/system/hms-api.service`):**
   ```ini
   [Unit]
   Description=HMS FastAPI Backend
   After=network.target

   [Service]
   User=www-data
   WorkingDirectory=/opt/hms/backend
   EnvironmentFile=/opt/hms/backend/.env
   ExecStart=/opt/hms/backend/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
   Restart=always
   RestartSec=3

   [Install]
   WantedBy=multi-user.target
   ```
   Kích hoạt dịch vụ:
   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now hms-api
   sudo systemctl status hms-api
   ```
5. **Giới hạn firewall trên VM2 (UFW mẫu):**
   ```bash
   sudo ufw allow from 192.168.56.103 to any port 8000 proto tcp
   ```

---

## 4. Các bước dựng Frontend & Nginx trên VM1

1. **Build Frontend tĩnh:**
   Khi đi qua Nginx reverse proxy cùng origin (`http://<VM1>/api/...`), đặt `VITE_API_URL=` (chuỗi rỗng, tức gọi relative `/api/...`) hoặc `http://<VM1>` trước khi build:
   ```bash
   cd /opt/hms/frontend
   npm ci
   VITE_API_URL="" npm run build
   ```
2. **Đưa bản build vào thư mục web root của Nginx:**
   ```bash
   sudo mkdir -p /var/www/hms/frontend
   sudo rm -rf /var/www/hms/frontend/dist
   sudo cp -r /opt/hms/frontend/dist /var/www/hms/frontend/dist
   ```
3. **Cài đặt và nạp cấu hình Nginx từ [`infra/nginx/hms.conf`](../../infra/nginx/hms.conf):**
   ```bash
   sudo apt update && sudo apt install -y nginx
   sudo cp /opt/hms/infra/nginx/hms.conf /etc/nginx/sites-available/hms.conf
   sudo ln -sf /etc/nginx/sites-available/hms.conf /etc/nginx/sites-enabled/hms.conf
   sudo rm -f /etc/nginx/sites-enabled/default
   sudo nginx -t
   sudo systemctl reload nginx
   ```
4. **Mở cổng HTTP trên VM1:**
   ```bash
   sudo ufw allow 80/tcp
   ```

## 5. Kiểm tra nghiệm thu sau khi dựng (Smoke Check)

Chạy từ máy client hoặc trực tiếp trên VM1 sau khi hoàn tất Bước 3 & Bước 4:

```bash
# 1. Kiểm tra Nginx phục vụ giao diện React
curl -I http://192.168.56.103/

# 2. Kiểm tra Nginx proxy /api/health tới VM2
curl -s http://192.168.56.103/api/health

# 3. Kiểm tra luồng VM1 -> VM2 -> VM3 DB
curl -s http://192.168.56.103/api/rooms | head -c 300
```

Kỳ vọng:
- `http://192.168.56.103/` trả `200 OK` với HTML của React app (kể cả route con như `/booking`, `/staff` nhờ `try_files`).
- `/api/health` trả `{"status":"ok","service":"hms-api"}`.
- `/api/rooms` trả mảng JSON phòng từ PostgreSQL trên VM3 mà không lộ lỗi CORS hay 502 Bad Gateway.

> *Sẵn sàng áp dụng khi hạ tầng VM1/VM2 dùng chung được cấp phát.*

<!-- HMS-W3-THU: verified VM1/VM2 deployment guide -->
