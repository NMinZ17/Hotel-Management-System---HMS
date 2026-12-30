#!/usr/bin/env bash
# First-time setup script for AWS EC2 hms-vm1-web (NGINX + HTTPS Let's Encrypt + React Frontend)
# Usage:
#   sudo HMS_DOMAIN="hms-nminz.duckdns.org" \
#        CERTBOT_EMAIL="your-email@example.com" \
#        VM2_PRIVATE_IP="172.31.x.x" \
#        bash setup-vm1-web.sh
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/NMinZ17/Hotel-Management-System---HMS.git}"
REPO_BRANCH="${REPO_BRANCH:-merge}"
HMS_DOMAIN="${HMS_DOMAIN:?Set HMS_DOMAIN (e.g. hms-nminz.duckdns.org)}"
CERTBOT_EMAIL="${CERTBOT_EMAIL:?Set CERTBOT_EMAIL for Let's Encrypt notifications}"
VM2_PRIVATE_IP="${VM2_PRIVATE_IP:?Set VM2_PRIVATE_IP (private IPv4 of hms-vm2-api)}"

echo "[1/6] Ensuring 2GB swap exists (prevents OOM during Vite build on t3.micro)..."
if [ ! -f /swapfile ] && [ "$(swapon --show | wc -l)" -eq 0 ]; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "[2/6] Installing NGINX, Certbot, git, curl and Node.js 22..."
if command -v apt-get >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y nginx certbot python3-certbot-nginx git curl ca-certificates gnupg ufw
  if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
    apt-get install -y nodejs
  fi
  NGINX_CONF_DST="/etc/nginx/sites-available/hms.conf"
  NGINX_ENABLED_LINK="/etc/nginx/sites-enabled/hms.conf"
  rm -f /etc/nginx/sites-enabled/default
elif command -v dnf >/dev/null 2>&1; then
  dnf install -y nginx certbot python3-certbot-nginx git curl nodejs npm
  NGINX_CONF_DST="/etc/nginx/conf.d/hms.conf"
  NGINX_ENABLED_LINK=""
else
  echo "Unsupported Linux distribution." >&2
  exit 1
fi

mkdir -p /var/www/hms /var/www/certbot /opt/hms/web-releases /opt/hms/scripts

echo "[3/6] Installing deploy & rollback scripts on VM1..."
TMP_INIT="/tmp/hms-vm1-init"
rm -rf "${TMP_INIT}"
git clone --depth 1 --branch "${REPO_BRANCH}" "${REPO_URL}" "${TMP_INIT}"
cp "${TMP_INIT}/infra/aws/deploy-vm1.sh" /opt/hms/scripts/deploy-vm1.sh
cp "${TMP_INIT}/infra/aws/rollback-vm1.sh" /opt/hms/scripts/rollback-vm1.sh
cp "${TMP_INIT}/infra/aws/verify-public-https.sh" /opt/hms/scripts/verify-public-https.sh
cp "${TMP_INIT}/infra/aws/hms-https.conf.template" /opt/hms/scripts/hms-https.conf.template
chmod 755 /opt/hms/scripts/*.sh
rm -rf "${TMP_INIT}"

echo "[4/6] Building and publishing initial Frontend release..."
REPO_URL="${REPO_URL}" bash /opt/hms/scripts/deploy-vm1.sh "${REPO_BRANCH}"

echo "[5/6] Bootstrapping temporary HTTP vhost to issue Let's Encrypt HTTPS certificate..."
cat >"${NGINX_CONF_DST}" <<NGINX
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name ${HMS_DOMAIN};

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        root /var/www/hms/current;
        try_files \$uri \$uri/ /index.html;
    }
}
NGINX
if [ -n "${NGINX_ENABLED_LINK}" ]; then
  ln -sfn "${NGINX_CONF_DST}" "${NGINX_ENABLED_LINK}"
fi
nginx -t
systemctl enable --now nginx
systemctl reload nginx

certbot certonly --webroot \
  -w /var/www/certbot \
  -d "${HMS_DOMAIN}" \
  --email "${CERTBOT_EMAIL}" \
  --agree-tos \
  --non-interactive

echo "[6/6] Enabling hardened HTTPS + Security Headers + Rate Limiting NGINX config..."
sed \
  -e "s|__DOMAIN__|${HMS_DOMAIN}|g" \
  -e "s|__VM2_PRIVATE_IP__|${VM2_PRIVATE_IP}|g" \
  /opt/hms/scripts/hms-https.conf.template >"${NGINX_CONF_DST}"

nginx -t
systemctl reload nginx
systemctl enable --now certbot.timer >/dev/null 2>&1 || true

if command -v ufw >/dev/null 2>&1; then
  ufw allow 22/tcp >/dev/null 2>&1 || true
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
fi

echo "=================================================================="
echo "[OK] hms-vm1-web HTTPS is live at: https://${HMS_DOMAIN}"
bash /opt/hms/scripts/verify-public-https.sh "https://${HMS_DOMAIN}"
echo "=================================================================="
