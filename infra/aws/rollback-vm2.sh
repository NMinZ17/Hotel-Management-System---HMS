#!/usr/bin/env bash
# Fast 1-command rollback for hms-vm2-api (< 5 seconds).
# Usage:
#   sudo bash /opt/hms/scripts/rollback-vm2.sh              # rollback to /opt/hms/previous
#   sudo bash /opt/hms/scripts/rollback-vm2.sh <release_dir_name_or_sha_prefix>
set -euo pipefail

TARGET_ARG="${1:-}"
RELEASES_DIR="/opt/hms/releases"
CURRENT_LINK="/opt/hms/current"
PREVIOUS_LINK="/opt/hms/previous"
RELEASE_ENV="/etc/hms/release.env"

if [ -n "${TARGET_ARG}" ]; then
  TARGET_DIR="$(ls -1dt "${RELEASES_DIR}/${TARGET_ARG}"* 2>/dev/null | head -n 1 || true)"
else
  if [ ! -L "${PREVIOUS_LINK}" ]; then
    echo "No previous release symlink found at ${PREVIOUS_LINK}." >&2
    ls -1dt "${RELEASES_DIR}"/* 2>/dev/null || true
    exit 1
  fi
  TARGET_DIR="$(readlink -f "${PREVIOUS_LINK}")"
fi

if [ -z "${TARGET_DIR}" ] || [ ! -d "${TARGET_DIR}" ]; then
  echo "Target release directory not found: ${TARGET_ARG}" >&2
  exit 1
fi

BEFORE_SHA="$(curl -fsS http://127.0.0.1:8000/api/version 2>/dev/null || echo 'unavailable')"
echo "[VM2 Rollback] Before : ${BEFORE_SHA}"
echo "[VM2 Rollback] Target : ${TARGET_DIR}"

if [ -L "${CURRENT_LINK}" ]; then
  ln -sfn "$(readlink -f "${CURRENT_LINK}")" "${PREVIOUS_LINK}"
fi

ln -sfn "${TARGET_DIR}" "${CURRENT_LINK}"
NEW_SHA="$(basename "${TARGET_DIR}" | cut -d'-' -f1)"
cat >"${RELEASE_ENV}" <<EOF
HMS_COMMIT_SHA=${NEW_SHA}
HMS_RELEASE_VERSION=1.0.0-rollback
EOF
chmod 644 "${RELEASE_ENV}"

systemctl restart hms-api
sleep 2

AFTER_SHA="$(curl -fsS http://127.0.0.1:8000/api/version)"
echo "[VM2 Rollback] After  : ${AFTER_SHA}"
echo "[VM2 Rollback] SUCCESS!"
