#!/usr/bin/env bash
# Fast 1-command Frontend rollback for hms-vm1-web (< 2 seconds).
# Usage:
#   sudo bash /opt/hms/scripts/rollback-vm1.sh
#   sudo bash /opt/hms/scripts/rollback-vm1.sh <release_sha_prefix>
set -euo pipefail

TARGET_ARG="${1:-}"
RELEASES_DIR="/opt/hms/web-releases"
CURRENT_LINK="/var/www/hms/current"
PREVIOUS_LINK="/var/www/hms/previous"

if [ -n "${TARGET_ARG}" ]; then
  TARGET_DIR="$(ls -1dt "${RELEASES_DIR}/${TARGET_ARG}"* 2>/dev/null | head -n 1 || true)"
else
  if [ ! -L "${PREVIOUS_LINK}" ]; then
    echo "No previous web release found at ${PREVIOUS_LINK}." >&2
    ls -1dt "${RELEASES_DIR}"/* 2>/dev/null || true
    exit 1
  fi
  TARGET_DIR="$(readlink -f "${PREVIOUS_LINK}")"
fi

if [ -z "${TARGET_DIR}" ] || [ ! -d "${TARGET_DIR}" ]; then
  echo "Target web release directory not found: ${TARGET_ARG}" >&2
  exit 1
fi

BEFORE="$(readlink -f "${CURRENT_LINK}" 2>/dev/null || echo 'none')"
echo "[VM1 Rollback] Before : ${BEFORE}"
echo "[VM1 Rollback] Target : ${TARGET_DIR}"

if [ -L "${CURRENT_LINK}" ]; then
  ln -sfn "${BEFORE}" "${PREVIOUS_LINK}"
fi
ln -sfn "${TARGET_DIR}" "${CURRENT_LINK}"

nginx -t && systemctl reload nginx
echo "[VM1 Rollback] SUCCESS! Active web release: $(readlink -f "${CURRENT_LINK}")"
