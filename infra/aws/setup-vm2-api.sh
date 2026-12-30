#!/usr/bin/env bash
# First-time setup script for AWS EC2 hms-vm2-api (FastAPI + systemd + atomic releases)
# Usage:
#   sudo DATABASE_URL="postgresql://hms_app:PASS@172.31.x.x:5432/hms_prod" \
#        HMS_DOMAIN="hms-nminz.duckdns.org" \
#        VM1_PRIVATE_IP="172.31.x.x" \
#        DEMO_ACCOUNT_PASS="DemoHms2026!" \
#        bash setup-vm2-api.sh
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/NMinZ17/Hotel-Management-System---HMS.git}"
REPO_BRANCH="${REPO_BRANCH:-merge}"
DATABASE_URL="${DATABASE_URL:?Set DATABASE_URL pointing to hms-vm3-db private IP}"
HMS_DOMAIN="${HMS_DOMAIN:?Set HMS_DOMAIN (e.g. hms-nminz.duckdns.org)}"
VM1_PRIVATE_IP="${VM1_PRIVATE_IP:-}"
HMS_PUBLIC_READONLY="${HMS_PUBLIC_READONLY:-false}"
DEMO_ACCOUNT_PASS="${DEMO_ACCOUNT_PASS:-DemoHms2026!}"
AUTH_SECRET="${AUTH_SECRET:-$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')}"

echo "[1/5] Installing Python 3, venv, git and curl..."
if command -v apt-get >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y python3 python3-venv python3-pip git curl ufw
elif command -v dnf >/dev/null 2>&1; then
  dnf install -y python3 python3-pip git curl
fi

echo "[2/5] Creating dedicated 'hms' system user and release directories..."
id -u hms >/dev/null 2>&1 || useradd --system --home /opt/hms --shell /usr/sbin/nologin hms
mkdir -p /opt/hms/releases /opt/hms/scripts /etc/hms /var/log/hms
chown -R hms:hms /opt/hms /var/log/hms

echo "[3/5] Writing /etc/hms/backend.env (chmod 600)..."
cat >/etc/hms/backend.env <<ENV
DATABASE_URL=${DATABASE_URL}
CORS_ORIGINS=https://${HMS_DOMAIN}
AUTH_SECRET=${AUTH_SECRET}
TOKEN_TTL_SECONDS=28800
HMS_ENV=production
HMS_PUBLIC_READONLY=${HMS_PUBLIC_READONLY}
HMS_RATE_LIMIT_LOGIN_PER_MIN=10
ENV
chown root:hms /etc/hms/backend.env
chmod 640 /etc/hms/backend.env

echo "[4/5] Deploying initial release and installing systemd service..."
TMP_INIT="/tmp/hms-init-repo"
rm -rf "${TMP_INIT}"
git clone --depth 1 --branch "${REPO_BRANCH}" "${REPO_URL}" "${TMP_INIT}"
cp "${TMP_INIT}/infra/aws/hms-api-aws.service" /etc/systemd/system/hms-api.service
cp "${TMP_INIT}/infra/aws/deploy-vm2.sh" /opt/hms/scripts/deploy-vm2.sh
cp "${TMP_INIT}/infra/aws/rollback-vm2.sh" /opt/hms/scripts/rollback-vm2.sh
chmod 755 /opt/hms/scripts/deploy-vm2.sh /opt/hms/scripts/rollback-vm2.sh
rm -rf "${TMP_INIT}"

systemctl daemon-reload
systemctl enable hms-api

REPO_URL="${REPO_URL}" bash /opt/hms/scripts/deploy-vm2.sh "${REPO_BRANCH}"

echo "[5/5] Activating fake demo accounts (@hms.example) with scrypt hashes..."
set -a
# shellcheck source=/dev/null
source /etc/hms/backend.env
set +a
/opt/hms/current/backend/.venv/bin/python /opt/hms/current/backend/scripts/seed_demo_accounts.py --password "${DEMO_ACCOUNT_PASS}"

if [ -n "${VM1_PRIVATE_IP}" ] && command -v ufw >/dev/null 2>&1; then
  ufw allow 22/tcp >/dev/null 2>&1 || true
  ufw allow from "${VM1_PRIVATE_IP}" to any port 8000 proto tcp >/dev/null 2>&1 || true
fi

echo "=================================================================="
echo "[OK] hms-vm2-api is running!"
curl -fsS http://127.0.0.1:8000/api/version
echo ""
echo "=================================================================="
