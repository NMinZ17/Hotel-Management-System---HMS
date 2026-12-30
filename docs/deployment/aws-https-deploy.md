# Hướng dẫn Triển khai 3-VM AWS HTTPS, CI/CD, Rollback & Monitoring (Bonus +5 điểm)

Tài liệu này hướng dẫn triển khai hoàn chỉnh hệ thống **Hotel Management System (HMS)** lên **3 máy ảo AWS EC2 (`ap-south-1b`)** của nhóm với **URL HTTPS công khai (Let's Encrypt + DuckDNS miễn phí)**, **CI/CD GitHub Actions gắn commit/release**, **quy trình Rollback < 5 giây**, **Monitoring** và **bảo mật chuẩn Pentest**.

---

## 1. Kiến trúc 3 máy ảo AWS EC2 của nhóm

| Máy ảo AWS | Instance ID | Kiểu máy | Vai trò | Cổng mở trong Security Group |
| :--- | :--- | :---: | :--- | :--- |
| **`hms-vm1-web`** | `i-07d0b0bf384114d36` | `t3.micro` | NGINX Reverse Proxy + HTTPS TLS 1.2/1.3 + React `dist/` + Rate Limit + Security Headers | `80 (HTTP)`, `443 (HTTPS)` từ `0.0.0.0/0`; `22 (SSH)` |
| **`hms-vm2-api`** | `i-07e56789c19ed53bd` | `t3.micro` | FastAPI Backend (`uvicorn` + `systemd`), `/opt/hms/releases/<SHA>` | `8000` **CHỈ** từ Private IP / SG của `hms-vm1-web`; `22 (SSH)` |
| **`hms-vm3-db`** | `i-0386cfb1f299db6e9` | `t3.micro` | PostgreSQL (`hms_prod` với data demo giả `V001–V003` + `01_master_seed` + `02_dev_fixture`) | `5432` **CHỈ** từ Private IP / SG của `hms-vm2-api`; `22 (SSH)` |

> **Nguyên tắc bảo mật bắt buộc:**
> - Giao tiếp nội bộ `VM1 → VM2 → VM3` đi hoàn toàn qua **Private IPv4** (`172.31.x.x`).
> - **Tuyệt đối không** mở cổng `5432` (PostgreSQL) hay `8000` (FastAPI) ra `0.0.0.0/0`.
> - Dữ liệu trên môi trường public chỉ dùng **data demo giả** (`@hms.example`), không chứa thông tin cá nhân thật.

---

## 2. Bước chuẩn bị Custom Domain miễn phí (DuckDNS)

1. *(Khuyến nghị)* Trên AWS EC2 → **Network & Security → Elastic IPs**: tạo 1 Elastic IP miễn phí và gắn vào **`hms-vm1-web`** để IP Public không đổi khi khởi động lại máy.
2. Đăng nhập [https://www.duckdns.org](https://www.duckdns.org) (miễn phí 100%) → tạo subdomain, ví dụ: **`hms-nminz.duckdns.org`**.
3. Dán **Public IPv4 của `hms-vm1-web`** (hiện tại là `3.108.220.157`, hoặc Elastic IP vừa gắn) vào ô `current ip` → bấm **update ip**.
4. Kiểm tra DNS đã nhận:
   ```bash
   nslookup hms-nminz.duckdns.org
   ```

---

## 3. Triển khai lần đầu trên 3 máy EC2 (chỉ chạy 1 lần)

> Có thể SSH bằng file `.pem` hoặc bấm trực tiếp nút **Connect → EC2 Instance Connect** trên AWS Console.
> Ghi lại **Private IPv4** của cả 3 máy (xem trong tab *Details* của từng instance):
> - `VM1_PRIVATE_IP` (Private IP của `hms-vm1-web`)
> - `VM2_PRIVATE_IP` (Private IP của `hms-vm2-api`)
> - `VM3_PRIVATE_IP` (Private IP của `hms-vm3-db`)

### 3.1. Cài đặt VM3 (`hms-vm3-db` — PostgreSQL + Data demo giả)

```bash
curl -fsSL https://raw.githubusercontent.com/NMinZ17/Hotel-Management-System---HMS/merge/infra/aws/setup-vm3-db.sh -o setup-vm3-db.sh
sudo VM2_PRIVATE_IP="<PRIVATE_IP_CUA_VM2>" \
     HMS_DB_PASS="<MAT_KHAU_DB_MANH_TU_DAT>" \
     bash setup-vm3-db.sh
```

Script sẽ tự động:
- Cài PostgreSQL, tạo user `hms_app` và DB `hms_prod`.
- Chạy migration `V001`, `V002`, `V003` và nạp data demo giả (`01_master_seed.sql`, `02_dev_fixture.sql`).
- Khóa `pg_hba.conf` chỉ cho phép `<PRIVATE_IP_CUA_VM2>/32` kết nối bằng `scram-sha-256`.
- Đặt lịch backup tự động `pg_dump -Fc` lúc 02:00 mỗi ngày vào `/var/backups/hms/`.

### 3.2. Cài đặt VM2 (`hms-vm2-api` — FastAPI + Release Symlink + Systemd)

```bash
curl -fsSL https://raw.githubusercontent.com/NMinZ17/Hotel-Management-System---HMS/merge/infra/aws/setup-vm2-api.sh -o setup-vm2-api.sh
sudo DATABASE_URL="postgresql://hms_app:<MAT_KHAU_DB_MANH_TU_DAT>@<PRIVATE_IP_CUA_VM3>:5432/hms_prod" \
     HMS_DOMAIN="hms-nminz.duckdns.org" \
     VM1_PRIVATE_IP="<PRIVATE_IP_CUA_VM1>" \
     DEMO_ACCOUNT_PASS="DemoHms2026!" \
     bash setup-vm2-api.sh
```

Script sẽ tự động:
- Sinh `AUTH_SECRET` ngẫu nhiên 48 byte vào `/etc/hms/backend.env` (`chmod 640`, `HMS_ENV=production`, `HMS_RATE_LIMIT_LOGIN_PER_MIN=10`, ẩn Swagger `/docs`).
- Deploy bản đầu tiên vào `/opt/hms/releases/<SHA>` và trỏ symlink `/opt/hms/current`.
- Khởi động dịch vụ `hms-api` qua `systemd` và kích hoạt 5 tài khoản demo `@hms.example` với mật khẩu hash `scrypt`.
- Kiểm tra `http://127.0.0.1:8000/api/version` trả về `commit_sha` thực tế.

### 3.3. Cài đặt VM1 (`hms-vm1-web` — NGINX HTTPS Let's Encrypt + Frontend)

```bash
curl -fsSL https://raw.githubusercontent.com/NMinZ17/Hotel-Management-System---HMS/merge/infra/aws/setup-vm1-web.sh -o setup-vm1-web.sh
sudo HMS_DOMAIN="hms-nminz.duckdns.org" \
     CERTBOT_EMAIL="<EMAIL_CUA_BAN>" \
     VM2_PRIVATE_IP="<PRIVATE_IP_CUA_VM2>" \
     bash setup-vm1-web.sh
```

Script sẽ tự động:
- Tạo 2 GB swap (đảm bảo `t3.micro` 1 GB RAM build Vite mượt mà).
- Cài NGINX, Node.js 22, Certbot và build React `frontend/dist` vào `/opt/hms/web-releases/<SHA>` → `/var/www/hms/current`.
- Xin chứng chỉ **HTTPS Let's Encrypt** miễn phí (tự gia hạn qua `certbot.timer`).
- Kích hoạt cấu hình NGINX bảo mật cao (`TLS 1.2/1.3`, HTTP→HTTPS `301`, HTTP/2, Gzip, 6 Security Headers, `server_tokens off`, `client_max_body_size 1m`, Rate Limiting cho `/api/auth/` và `/api/`).
- Tự chạy `verify-public-https.sh` xác nhận toàn bộ route & API công khai.

---

## 4. CI/CD lặp lại được & Quy trình Rollback (+1 điểm)

### 4.1. Cấu hình GitHub Actions Secrets
Trong GitHub Repository → **Settings → Secrets and variables → Actions → New repository secret**, thêm 5 biến:

| Tên Secret | Giá trị |
| :--- | :--- |
| `AWS_VM1_HOST` | Public IPv4 (hoặc Elastic IP) của `hms-vm1-web` |
| `AWS_VM2_HOST` | Public IPv4 của `hms-vm2-api` |
| `AWS_SSH_USER` | `ubuntu` *(hoặc `ec2-user` nếu dùng Amazon Linux)* |
| `AWS_SSH_PRIVATE_KEY` | Toàn bộ nội dung file `.pem` dùng để SSH vào EC2 |
| `HMS_PUBLIC_DOMAIN` | Tên miền DuckDNS (ví dụ `hms-nminz.duckdns.org`) |

### 4.2. Quy trình Release gắn commit/tag
Workflow [ci-and-deploy-aws.yml](../../.github/workflows/ci-and-deploy-aws.yml) sẽ:
1. Chạy **CI** tự động trên mọi push/PR (kiểm tra Python, unit tests không DB, build Vite `dist`).
2. Khi bạn đẩy tag phát hành (ví dụ `git tag v1.0.1 && git push origin v1.0.1`) hoặc bấm **Run workflow (`action: deploy`)**:
   - Tự động deploy VM2 Backend và VM1 Frontend vào thư mục riêng gắn mã commit (`/opt/hms/releases/<SHA>`).
   - Cập nhật `/etc/hms/release.env` (`HMS_COMMIT_SHA`, `HMS_RELEASE_VERSION`).
   - Tự động chạy `verify-public-https.sh` kiểm chứng HTTP 301 → HTTPS 200, `/api/version` khớp đúng `commit_sha`, `GET /api/rooms` trả `200`, và các endpoint nhạy cảm trả `401`.

### 4.3. Quy trình Rollback (< 5 giây) & Quản trị Rủi ro
- **Tự động rollback khi lỗi deploy:** Trong `deploy-vm2.sh`, nếu bản mới không vượt qua kiểm tra `http://127.0.0.1:8000/api/health` trong 15 giây, script tự động trả symlink `/opt/hms/current` về `/opt/hms/previous` và restart `hms-api`.
- **Rollback chủ động 1 lệnh (hoặc qua GitHub Actions `action: rollback`):**
  ```bash
  # Trên hms-vm2-api:
  sudo bash /opt/hms/scripts/rollback-vm2.sh
  # Trên hms-vm1-web:
  sudo bash /opt/hms/scripts/rollback-vm1.sh
  ```
- **Bảng rủi ro triển khai & biện pháp kiểm soát:**

| Rủi ro | Ảnh hưởng | Biện pháp giảm thiểu đã cài sẵn |
| :--- | :--- | :--- |
| Bản build mới lỗi khởi động hoặc sai cấu hình | Gián đoạn API | Deploy nguyên tử bằng symlink + auto-rollback trong `deploy-vm2.sh` + `rollback-vm2.sh`/`rollback-vm1.sh` < 5 giây |
| Đổi Public IP khi reboot EC2 | Domain DuckDNS mất trỏ | Gắn **Elastic IP** cho `hms-vm1-web` |
| Cạn RAM khi build Vite trên `t3.micro` (1 GB) | Lỗi OOM | Tự tạo 2 GB `/swapfile` trong `setup-vm1-web.sh` |
| Tấn công Brute Force / Spam phá dữ liệu demo | Đầy DB / sai lệch dữ liệu | NGINX `limit_req` + FastAPI login rate limit (`10/phút`) + công tắc `HMS_PUBLIC_READONLY=true` |
| Mất dữ liệu hoặc hỏng DB | Không khôi phục được | Backup tự động `pg_dump -Fc` hàng ngày lúc 02:00 vào `/var/backups/hms/` (lưu 7 ngày) |

---

## 5. Kiểm chứng Kỹ thuật Nâng cao (+1 điểm)

### 5.1. Chế độ Kiểm soát Public Read-Only (`HMS_PUBLIC_READONLY`)
Để tránh người lạ trên Internet chỉnh sửa/phá dữ liệu demo khi để link công khai dài ngày, chỉ cần bật trên `hms-vm2-api`:
```bash
sudo sed -i 's/^HMS_PUBLIC_READONLY=.*/HMS_PUBLIC_READONLY=true/' /etc/hms/backend.env
sudo systemctl restart hms-api
```
Khi bật:
- Toàn bộ luồng **GET** từ Frontend đến API thật (`/api/rooms`, `/api/availability`, `/api/services`, `/api/reviews`, `/api/version`, `/api/health`) và đăng nhập xem giao diện vẫn hoạt động `200 OK`.
- Mọi thao tác ghi (`POST`/`PATCH`/`DELETE`, ngoại trừ `/api/auth/login` và `/api/auth/logout`) tự động trả `403 PUBLIC_READ_ONLY` bảo vệ dữ liệu demo.

### 5.2. Monitoring & Logs
- **GitHub Actions Uptime Monitor:** Workflow [uptime-monitor.yml](../../.github/workflows/uptime-monitor.yml) tự động kiểm tra HTTPS (`/` + `/api/health` + `/api/version` + `/api/rooms`) mỗi 30 phút và xuất artifact `hms-monitor-log-*` kèm thời gian phản hồi & trạng thái SSL.
- **AWS CloudWatch:** Xem trực tiếp biểu đồ CPU/Network tại **EC2 → Instances → Monitoring**.
- **UptimeRobot (tùy chọn miễn phí):** Thêm monitor HTTPS cho `https://hms-nminz.duckdns.org/api/health` chu kỳ 5 phút.
- **Trích xuất log sạch (không lộ mật khẩu) để nộp minh chứng:**
  ```bash
  # Trên hms-vm1-web (NGINX access log):
  sudo tail -n 30 /var/log/nginx/hms-access.log

  # Trên hms-vm2-api (FastAPI & Security logs):
  sudo journalctl -u hms-api -n 40 --no-pager
  ```

---

## 6. Checklist Minh chứng Nộp để lấy trọn +5/5 điểm

- [ ] **(+3đ)** URL HTTPS public sống (`https://<domain>.duckdns.org`), ảnh chụp trình duyệt có ổ khóa HTTPS + DevTools Network cho thấy `GET /api/rooms` trả `200 OK` từ API thật + data demo giả + trích log `hms-access.log` & `journalctl -u hms-api` + tài liệu này.
- [ ] **(+1đ)** Ảnh chụp GitHub Actions `ci-and-deploy-aws.yml` chạy xanh gắn tag/commit (`v1.0.1`), output `GET /api/version` trước khi rollback → log chạy `rollback-vm2.sh` → output `GET /api/version` sau rollback chứng minh `commit_sha` đã quay về bản cũ.
- [ ] **(+1đ)** Output chạy `bash infra/aws/verify-public-https.sh https://<domain>` (chứng minh custom domain miễn phí + HTTP 301 → HTTPS 200 + 5 Security Headers + chặn `401` endpoint bảo vệ) + ảnh Monitoring (`uptime-monitor.yml` / CloudWatch / UptimeRobot) + test kiểm soát `HMS_PUBLIC_READONLY` hoặc Rate Limiting.
