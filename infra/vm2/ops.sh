#!/usr/bin/env bash
# VM2 Backend Operations Script (start / stop / restart / status / health / rollback)
# Owner: Nguyen Nhat Minh (HMS-W5-MINH, Issue #18)
# Usage: sudo ./infra/vm2/ops.sh {start|stop|restart|status|health|rollback <git-ref>}

set -euo pipefail

SERVICE_NAME="hms-api"
REPO_DIR="${HMS_REPO_DIR:-/opt/hms}"
BACKEND_DIR="${REPO_DIR}/backend"
API_BASE="${HMS_API_BASE:-http://127.0.0.1:8000}"

cmd="${1:-status}"

check_health() {
  echo "[HMS-VM2] Probing ${API_BASE}/api/health and ${API_BASE}/api/v1/health ..."
  curl -fsS "${API_BASE}/api/health"
  echo ""
  curl -fsS "${API_BASE}/api/v1/health"
  echo ""
  echo "[HMS-VM2] Probing ${API_BASE}/api/rooms?limit=1 (verifies VM2 -> VM3 PostgreSQL) ..."
  curl -fsS "${API_BASE}/api/rooms?limit=1"
  echo ""
}

case "${cmd}" in
  start)
    systemctl start "${SERVICE_NAME}"
    systemctl is-active "${SERVICE_NAME}"
    ;;
  stop)
    systemctl stop "${SERVICE_NAME}"
    ;;
  restart)
    systemctl restart "${SERVICE_NAME}"
    sleep 1
    check_health
    ;;
  status)
    systemctl status "${SERVICE_NAME}" --no-pager
    ;;
  health)
    check_health
    ;;
  rollback)
    target_ref="${2:-}"
    if [[ -z "${target_ref}" ]]; then
      echo "Usage: $0 rollback <commit-or-tag>" >&2
      exit 1
    fi
    echo "[HMS-VM2] Rolling back code in ${REPO_DIR} to ${target_ref} ..."
    git -C "${REPO_DIR}" fetch --all --tags
    git -C "${REPO_DIR}" checkout "${target_ref}"
    "${BACKEND_DIR}/.venv/bin/pip" install -r "${BACKEND_DIR}/requirements.txt" --quiet
    systemctl restart "${SERVICE_NAME}"
    sleep 1
    check_health
    echo "[HMS-VM2] Rollback active at commit: $(git -C "${REPO_DIR}" rev-parse --short HEAD)"
    ;;
  *)
    echo "Usage: $0 {start|stop|restart|status|health|rollback <commit-or-tag>}" >&2
    exit 1
    ;;
esac
