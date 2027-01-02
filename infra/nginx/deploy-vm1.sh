#!/usr/bin/env bash
set -euo pipefail

# Script triển khai cấu hình NGINX + static build lên VM1 (Docker hoặc Cloud VM1)
DIST_DIR="${1:-/var/www/hms/dist}"
CONF_SRC="${2:-/tmp/hms.conf}"
CONF_DST="/etc/nginx/sites-available/hms.conf"
CONF_LINK="/etc/nginx/sites-enabled/hms.conf"

mkdir -p "$DIST_DIR"
cp "$CONF_SRC" "$CONF_DST"
ln -sf "$CONF_DST" "$CONF_LINK"
rm -f /etc/nginx/sites-enabled/default

nginx -t
if pgrep -x nginx >/dev/null 2>&1; then
  nginx -s reload
else
  nginx
fi

echo "NGINX đã sẵn sàng phục vụ $DIST_DIR và proxy /api/ -> http://vm2:8000"
