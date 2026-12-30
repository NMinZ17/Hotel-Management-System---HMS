# Hướng dẫn vận hành VM1 (NGINX Reverse Proxy & Frontend Build)

> **Tài liệu hạ tầng AWS 3 VM (HTTPS / Pentest-ready):** Xem chi tiết IP, Security Group, domain `https://hms-project.duckdns.org` và quy trình vận hành thực tế tại [`deployment-3vm-aws.md`](deployment-3vm-aws.md) kèm cấu hình mẫu [`infra/nginx/hms-aws-https.conf`](../../infra/nginx/hms-aws-https.conf).

Tài liệu này hướng dẫn cách dựng, cấu hình, kiểm tra và vận hành NGINX trên **VM1** (áp dụng cho cả môi trường giả lập Docker `vm1` và Cloud VM1 thực tế) để phục vụ bản build React (`frontend/dist`) và reverse proxy `/api/` sang **VM2** (`vm2:8000`).

---

## 1. Kiến trúc kết nối
- **Client (Trình duyệt)** $\rightarrow$ **VM1 (NGINX cổng 80)**:
  - `/` và các URL sâu (`/Admin`, `/staff/services`, `/rooms/...`): phục vụ static build từ `/var/www/hms/dist` với SPA fallback (`try_files $uri $uri/ /index.html;`).
  - `/assets/`: phục vụ file JS/CSS tĩnh kèm header cache dài hạn.
  - `/api/`: reverse proxy sang `http://vm2:8000` (kèm `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`).

---

## 2. Triển khai bản build & cấu hình NGINX

### Bước 1: Build Frontend
```bash
npm --prefix frontend run build
```
*(Mặc định khi build production, `frontend/src/lib/api.js` sử dụng đường dẫn tương đối `/api`, không hardcode `localhost`.)*

### Bước 2: Nạp lên Docker VM1 (hoặc Cloud VM1)
```bash
# Tạo thư mục đích trên VM1
docker exec vm1 mkdir -p /var/www/hms/dist

# Copy bản build và file cấu hình NGINX
docker cp frontend/dist/. vm1:/var/www/hms/dist/
docker cp infra/nginx/hms.conf vm1:/etc/nginx/sites-available/hms.conf
docker cp infra/nginx/deploy-vm1.sh vm1:/tmp/deploy-vm1.sh

# Kích hoạt site và kiểm tra cấu hình
docker exec vm1 bash /tmp/deploy-vm1.sh /var/www/hms/dist /etc/nginx/sites-available/hms.conf
```

*(Trên Cloud VM1, chạy trực tiếp `sudo bash infra/nginx/deploy-vm1.sh /var/www/hms/dist infra/nginx/hms.conf` và đảm bảo `/etc/hosts` hoặc DNS nội bộ trỏ `vm2` về IP private của VM2.)*

---

## 3. Các lệnh vận hành NGINX thường dùng
```bash
# Kiểm tra cú pháp cấu hình trước khi reload
nginx -t

# Khởi động NGINX
nginx

# Reload cấu hình không ngắt kết nối
nginx -s reload

# Khởi động lại dịch vụ (trên Cloud VM1 dùng systemd)
sudo systemctl restart nginx
sudo systemctl status nginx
```

---

## 4. Kiểm tra log
```bash
# Xem access log
tail -f /var/log/nginx/access.log

# Xem error log
tail -f /var/log/nginx/error.log
```

---

## 5. Kịch bản demo nhanh (Smoke Test)
1. **Trang chủ:** `curl -I http://localhost/` $\rightarrow$ `HTTP/1.1 200 OK`
2. **Tải lại URL sâu (SPA fallback):**
   - `curl -I http://localhost/Admin` $\rightarrow$ `HTTP/1.1 200 OK`
   - `curl -I http://localhost/staff/services` $\rightarrow$ `HTTP/1.1 200 OK`
3. **Asset tĩnh:** `curl -I http://localhost/assets/<ten-file>.js` $\rightarrow$ `HTTP/1.1 200 OK`
4. **Reverse proxy `/api/` sang VM2:**
   - `curl http://localhost/api/v1/health` $\rightarrow$ trả về JSON từ `vm2:8000`
