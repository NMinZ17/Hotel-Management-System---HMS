#!/usr/bin/env bash
# Repeatable, commit-pinned release deployment for hms-vm2-api with automatic rollback on failure.
# Usage:
#   sudo bash /opt/hms/scripts/deploy-vm2.sh [git_ref_or_sha] [release_version]
set -euo pipefail

REF="${1:-merge}"
RELEASE_VERSION="${2:-1.0.0}"
REPO_URL="${REPO_URL:-https://github.com/NMinZ17/Hotel-Management-System---HMS.git}"
RELEASES_DIR="/opt/hms/releases"
CURRENT_LINK="/opt/hms/current"
PREVIOUS_LINK="/opt/hms/previous"
RELEASE_ENV="/etc/hms/release.env"

mkdir -p "${RELEASES_DIR}" /etc/hms

WORK_TMP="$(mktemp -d /opt/hms/releases/.staging-XXXXXX)"
trap 'rm -rf "${WORK_TMP}"' EXIT

echo "[VM2 Deploy] Fetching ref '${REF}' from ${REPO_URL}..."
git clone --quiet "${REPO_URL}" "${WORK_TMP}"
git -C "${WORK_TMP}" checkout --quiet "${REF}"
COMMIT_SHA="$(git -C "${WORK_TMP}" rev-parse --short=12 HEAD)"
RELEASE_DIR="${RELEASES_DIR}/${COMMIT_SHA}-$(date +%Y%m%d%H%M%S)"

mv "${WORK_TMP}" "${RELEASE_DIR}"
trap - EXIT

echo "[VM2 Deploy] Building Python venv for release ${COMMIT_SHA}..."
python3 -m venv "${RELEASE_DIR}/backend/.venv"
"${RELEASE_DIR}/backend/.venv/bin/pip" install --quiet --upgrade pip
"${RELEASE_DIR}/backend/.venv/bin/pip" install --quiet -r "${RELEASE_DIR}/backend/requirements.txt"
chown -R hms:hms "${RELEASE_DIR}"

OLD_TARGET=""
if [ -L "${CURRENT_LINK}" ]; then
  OLD_TARGET="$(readlink -f "${CURRENT_LINK}")"
  ln -sfn "${OLD_TARGET}" "${PREVIOUS_LINK}"
fi

ln -sfn "${RELEASE_DIR}" "${CURRENT_LINK}"
cat >"${RELEASE_ENV}" <<EOF
HMS_COMMIT_SHA=${COMMIT_SHA}
HMS_RELEASE_VERSION=${RELEASE_VERSION}
EOF
chmod 644 "${RELEASE_ENV}"

echo "[VM2 Deploy] Restarting hms-api service..."
systemctl restart hms-api

# Health & version verification with automatic rollback on failure
HEALTH_OK=0
for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:8000/api/health >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 1
done

if [ "${HEALTH_OK}" -ne 1 ]; then
  echo "[VM2 Deploy] ERROR: New release ${COMMIT_SHA} failed /api/health! Triggering automatic rollback..." >&2
  if [ -n "${OLD_TARGET}" ] && [ -d "${OLD_TARGET}" ]; then
    ln -sfn "${OLD_TARGET}" "${CURRENT_LINK}"
    OLD_SHA="$(basename "${OLD_TARGET}" | cut -d'-' -f1)"
    echo "HMS_COMMIT_SHA=${OLD_SHA}" >"${RELEASE_ENV}"
    echo "HMS_RELEASE_VERSION=${RELEASE_VERSION}-rollback" >>"${RELEASE_ENV}"
    systemctl restart hms-api
  fi
  exit 1
fi

# Keep last 5 releases to save disk on t3.micro
ls -1dt "${RELEASES_DIR}"/*/ 2>/dev/null | tail -n +6 | xargs -r rm -rf

echo "[VM2 Deploy] SUCCESS! Active release:"
curl -fsS http://127.0.0.1:8000/api/version
echo ""
