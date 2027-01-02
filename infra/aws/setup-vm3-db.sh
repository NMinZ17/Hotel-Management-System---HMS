#!/usr/bin/env bash
# First-time setup script for AWS EC2 hms-vm3-db (PostgreSQL + V001-V003 + fake demo data)
# Usage:
#   sudo VM2_PRIVATE_IP="172.31.x.x" HMS_DB_PASS="StrongRandomPass123!" bash setup-vm3-db.sh
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/NMinZ17/Hotel-Management-System---HMS.git}"
REPO_BRANCH="${REPO_BRANCH:-merge}"
VM2_PRIVATE_IP="${VM2_PRIVATE_IP:?Set VM2_PRIVATE_IP (private IPv4 of hms-vm2-api)}"
HMS_DB_NAME="${HMS_DB_NAME:-hms_prod}"
HMS_DB_USER="${HMS_DB_USER:-hms_app}"
HMS_DB_PASS="${HMS_DB_PASS:-$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 24)}"

echo "[1/5] Installing PostgreSQL and git..."
if command -v apt-get >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y postgresql postgresql-contrib git ufw
  PG_VER="$(ls /etc/postgresql | sort -V | tail -n 1)"
  PG_CONF="/etc/postgresql/${PG_VER}/main/postgresql.conf"
  PG_HBA="/etc/postgresql/${PG_VER}/main/pg_hba.conf"
  PG_SVC="postgresql"
elif command -v dnf >/dev/null 2>&1; then
  dnf install -y postgresql16-server postgresql16-contrib git || dnf install -y postgresql15-server postgresql15-contrib git
  if [ ! -f /var/lib/pgsql/data/PG_VERSION ]; then
    postgresql-setup --initdb
  fi
  PG_CONF="/var/lib/pgsql/data/postgresql.conf"
  PG_HBA="/var/lib/pgsql/data/pg_hba.conf"
  PG_SVC="postgresql"
else
  echo "Unsupported Linux distribution (expected Ubuntu or Amazon Linux 2023)." >&2
  exit 1
fi

systemctl enable --now "${PG_SVC}"

echo "[2/5] Cloning repository (${REPO_BRANCH}) for migrations and demo seed..."
rm -rf /opt/hms-db-src
git clone --depth 1 --branch "${REPO_BRANCH}" "${REPO_URL}" /opt/hms-db-src

echo "[3/5] Creating role '${HMS_DB_USER}' and database '${HMS_DB_NAME}'..."
sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${HMS_DB_USER}') THEN
        EXECUTE format('CREATE ROLE %I LOGIN PASSWORD %L', '${HMS_DB_USER}', '${HMS_DB_PASS}');
    ELSE
        EXECUTE format('ALTER ROLE %I WITH PASSWORD %L', '${HMS_DB_USER}', '${HMS_DB_PASS}');
    END IF;
END \$\$;
SQL

if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${HMS_DB_NAME}'" | grep -q 1; then
  sudo -u postgres createdb -O "${HMS_DB_USER}" -E UTF8 "${HMS_DB_NAME}"
fi

echo "[4/5] Applying migrations V001-V005 and fake demo seeds (01_master_seed + 02_dev_fixture)..."
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${HMS_DB_NAME}" -c "CREATE EXTENSION IF NOT EXISTS btree_gist;"
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${HMS_DB_NAME}" -f /opt/hms-db-src/database/migrations/V001__init_hms_schema.sql
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${HMS_DB_NAME}" -f /opt/hms-db-src/database/migrations/V002__hardening_constraints.sql
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${HMS_DB_NAME}" -f /opt/hms-db-src/database/migrations/V003__reservation_overview_view.sql
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${HMS_DB_NAME}" -f /opt/hms-db-src/database/migrations/V004__deposit_and_email_otp.sql
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${HMS_DB_NAME}" -f /opt/hms-db-src/database/migrations/V005__sync_vn_phone_and_reset_otp.sql
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${HMS_DB_NAME}" -f /opt/hms-db-src/database/seeds/01_master_seed.sql
sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${HMS_DB_NAME}" -f /opt/hms-db-src/database/seeds/02_dev_fixture.sql

sudo -u postgres psql -v ON_ERROR_STOP=1 -d "${HMS_DB_NAME}" <<SQL
GRANT ALL PRIVILEGES ON DATABASE ${HMS_DB_NAME} TO ${HMS_DB_USER};
GRANT USAGE, CREATE ON SCHEMA public TO ${HMS_DB_USER};
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO ${HMS_DB_USER};
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO ${HMS_DB_USER};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO ${HMS_DB_USER};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO ${HMS_DB_USER};
SQL

echo "[5/5] Restricting PostgreSQL access strictly to VM2 (${VM2_PRIVATE_IP}/32) and enabling daily backup..."
sed -i "s/^#*listen_addresses.*/listen_addresses = '*'/" "${PG_CONF}"
if ! grep -q "hms-vm2-api" "${PG_HBA}"; then
  echo "# Allow hms-vm2-api only" >> "${PG_HBA}"
  echo "host    ${HMS_DB_NAME}    ${HMS_DB_USER}    ${VM2_PRIVATE_IP}/32    scram-sha-256" >> "${PG_HBA}"
fi
systemctl restart "${PG_SVC}"

mkdir -p /var/backups/hms
chown postgres:postgres /var/backups/hms
cat >/etc/cron.d/hms-pg-backup <<CRON
0 2 * * * postgres pg_dump -Fc ${HMS_DB_NAME} > /var/backups/hms/${HMS_DB_NAME}-\$(date +\%F).dump && find /var/backups/hms -name '*.dump' -mtime +7 -delete
CRON
chmod 644 /etc/cron.d/hms-pg-backup

if command -v ufw >/dev/null 2>&1; then
  ufw allow 22/tcp >/dev/null 2>&1 || true
  ufw allow from "${VM2_PRIVATE_IP}" to any port 5432 proto tcp >/dev/null 2>&1 || true
fi

VM3_PRIVATE_IP="$(hostname -I | awk '{print $1}')"
echo "=================================================================="
echo "[OK] hms-vm3-db is ready with fake demo data!"
echo "     VM3 Private IP : ${VM3_PRIVATE_IP}"
echo "     Database       : ${HMS_DB_NAME}"
echo "     DB User        : ${HMS_DB_USER}"
echo "     Next step      : Use DATABASE_URL=postgresql://${HMS_DB_USER}:<YOUR_PASSWORD>@${VM3_PRIVATE_IP}:5432/${HMS_DB_NAME} on hms-vm2-api"
echo "=================================================================="
