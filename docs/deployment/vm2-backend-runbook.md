# Hướng dẫn vận hành Backend VM2 & Phối hợp 3 VM (HMS-W5-MINH)

- **Mã công việc / Issue:** HMS-W5-MINH / [#18](https://github.com/NMinZ17/Hotel-Management-System---HMS/issues/18)
- **Người phụ trách:** Nguyễn Nhật Minh (`NMinZ17`) — phối hợp VM1/NGINX với Thư (`thanhthu-1666`, [vm-deploy-guide.md](vm-deploy-guide.md)) và VM3/PostgreSQL với Trang (`maitrang1112`).
- **Tệp cấu hình đi kèm:** [`infra/vm2/hms-api.service`](../../infra/vm2/hms-api.service), [`infra/vm2/backend.env.example`](../../infra/vm2/backend.env.example), [`infra/vm2/ops.sh`](../../infra/vm2/ops.sh).

---

## 1. Sơ đồ kết nối 3 VM & Trạng thái hạ tầng thực tế

| Máy ảo | Vai trò | Địa chỉ mẫu | Cổng mở | Kết nối tới |
| --- | --- | --- | --- | --- |
| **VM1** | React tĩnh + NGINX Reverse Proxy (Thư) | `192.168.56.103` | `80/tcp` | Chuyển tiếp `/api/*` tới `192.168.56.102:8000` (`infra/nginx/hms.conf`) |
| **VM2** | FastAPI + Uvicorn systemd (Minh) | `192.168.56.102` | `8000/tcp` (chỉ từ VM1) | Kết nối PostgreSQL `192.168.56.101:5432` |
| **VM3** | PostgreSQL 18 (Trang + Minh) | `192.168.56.101` | `5432/tcp` (chỉ từ VM2) | Lưu trữ 28 bảng (`V001` + `V002`) |

> **Ghi chú trung thực về môi trường VM dùng chung:**  
> Như đã ghi nhận đồng bộ tại `docs/deployment/vm-deploy-guide.md`, nhóm hiện chưa được cấp cụm 3 VM dùng chung có IP tĩnh truy cập chéo qua Internet. Toàn bộ cấu hình `systemd`, script `ops.sh`, template `.env` (không chứa bí mật) đã hoàn tất để dựng ngay trên 3 VM Host-only/Cloud; toàn bộ transaction, khóa đồng thời, phân trang dữ liệu lớn (`07_deterministic_generator.sql`) và 6 báo cáo `R01`–`R06` đã được chạy kiểm chứng thực tế trên PostgreSQL 18.6.

---

## 2. Thiết lập lần đầu trên VM2 (`192.168.56.102`)

```bash
# 1. Tải mã nguồn về /opt/hms và chốt ở commit bản ứng viên (Release Candidate)
sudo mkdir -p /opt/hms /etc/hms /var/log/hms
sudo git clone https://github.com/NMinZ17/Hotel-Management-System---HMS.git /opt/hms
cd /opt/hms/backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 2. Tạo file cấu hình bí mật NGOÀI repository (không bao giờ commit file này)
sudo cp /opt/hms/infra/vm2/backend.env.example /etc/hms/backend.env
sudo chmod 600 /etc/hms/backend.env
sudo chown www-data:www-data /etc/hms/backend.env
# Sửa DATABASE_URL trỏ tới VM3 (192.168.56.101:5432), CORS_ORIGINS=http://192.168.56.103
# Sinh AUTH_SECRET: python3 -c "import secrets; print(secrets.token_urlsafe(48))"

# 3. Cài đặt và kích hoạt systemd unit
sudo cp /opt/hms/infra/vm2/hms-api.service /etc/systemd/system/hms-api.service
sudo systemctl daemon-reload
sudo systemctl enable --now hms-api
```

---

## 3. Quy trình Start / Restart / Health Check / Rollback trên VM2

Sử dụng script vận hành [`infra/vm2/ops.sh`](../../infra/vm2/ops.sh):

```bash
chmod +x /opt/hms/infra/vm2/ops.sh

# Khởi động / khởi động lại và kiểm tra kết nối tới VM3
sudo /opt/hms/infra/vm2/ops.sh start
sudo /opt/hms/infra/vm2/ops.sh restart
/opt/hms/infra/vm2/ops.sh health

# Quay lui (rollback) khẩn cấp về commit hoặc tag ổn định trước đó
sudo /opt/hms/infra/vm2/ops.sh rollback <commit-hoac-tag-truoc>
```

Khi `ops.sh health` trả `{"status":"ok","service":"hms-api"}` ở `/api/health` và mảng JSON phòng ở `/api/rooms?limit=1`, luồng kết nối **VM2 → VM3** đã thông suốt. Từ **VM1**, kiểm tra xuyên suốt 3 tầng bằng `curl -fsS http://192.168.56.103/api/rooms?limit=1`.

---

## 4. Phối hợp Backup / Restore với VM3 (Trang)

1. **Trước khi nâng cấp migration hoặc cắt bản phát hành (trên VM3):**
   ```bash
   pg_dump -Fc -h 127.0.0.1 -U hms_admin -d hms_prod \
     -f "/var/backups/hms/hms_prod_$(date +%Y%m%d_%H%M%S).dump"
   ```
   *(Tuyệt đối không commit file `.dump` / `.backup` vào Git; `.gitignore` đã chặn `*.dump`, `*.backup`, `*.sql.gz`).*
2. **Khi cần diễn tập Restore / Rollback dữ liệu:**
   - Tạm dừng ghi từ VM2: `sudo /opt/hms/infra/vm2/ops.sh stop`
   - Khôi phục trên database thử hoặc database đích tại VM3:
     ```bash
     createdb -h 127.0.0.1 -U hms_admin hms_restore_verify
     pg_restore -h 127.0.0.1 -U hms_admin -d hms_restore_verify --clean --if-exists /var/backups/hms/<file>.dump
     ```
   - Rollback mã nguồn VM2 về commit tương ứng schema, bật lại `hms-api` và chạy `ops.sh health`.

---

## 5. Kiểm tra lại Transaction trên môi trường triển khai

Từ `/opt/hms/backend` trên VM2 (trỏ `HMS_TEST_DATABASE_URL` vào database kiểm thử trên VM3 — mỗi ca chỉ tạo và xóa schema ngẫu nhiên riêng, không đụng dữ liệu thật):

```bash
HMS_TEST_DATABASE_URL="postgresql://hms_test:<PASS>@192.168.56.101:5432/hms_test" \
  .venv/bin/python -m unittest discover -s tests -v
```
