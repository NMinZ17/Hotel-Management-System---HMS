#!/usr/bin/env bash
set -euo pipefail

# Script kiểm tra nhanh VM1 (NGINX SPA routing, reverse proxy /api, restart & RBAC 3 vai trò)
# Sử dụng: bash infra/nginx/verify-vm1.sh [BASE_URL]
BASE_URL="${1:-http://localhost}"

echo "=== 1. Kiểm tra cấu hình & reload NGINX ==="
nginx -t
if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet nginx; then
  systemctl reload nginx
  systemctl status nginx --no-pager -l | head -n 5
elif pgrep -x nginx >/dev/null 2>&1; then
  nginx -s reload
  echo "NGINX reloaded (non-systemd)"
else
  echo "WARN: NGINX chưa chạy"
fi

echo "=== 2. Kiểm tra SPA fallback & URL sâu ==="
for path in "/" "/admin" "/admin/reports" "/staff/services" "/rooms/101"; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "${BASE_URL}${path}")
  echo "GET ${path} -> HTTP ${code}"
done

echo "=== 3. Kiểm tra Reverse Proxy /api/ -> VM2 ==="
for api_path in "/api/health" "/api/v1/health" "/api/rooms"; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "${BASE_URL}${api_path}")
  echo "GET ${api_path} -> HTTP ${code}"
done

echo "=== 4. Kiểm tra chặn truy cập chưa đăng nhập (RBAC smoke) ==="
code_report=$(curl -s -o /dev/null -w "%{http_code}" "${BASE_URL}/api/v1/reports/r01-occupancy")
echo "GET /api/v1/reports/r01-occupancy (no token) -> HTTP ${code_report} (kỳ vọng 401)"
