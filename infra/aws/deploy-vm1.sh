#!/usr/bin/env bash
# Repeatable, commit-pinned Frontend build & deploy for hms-vm1-web.
# Usage:
#   sudo bash /opt/hms/scripts/deploy-vm1.sh [git_ref_or_sha]
set -euo pipefail

REF="${1:-merge}"
REPO_URL="${REPO_URL:-https://github.com/NMinZ17/Hotel-Management-System---HMS.git}"
RELEASES_DIR="/opt/hms/web-releases"
CURRENT_LINK="/var/www/hms/current"
PREVIOUS_LINK="/var/www/hms/previous"

mkdir -p "${RELEASES_DIR}" /var/www/hms

WORK_TMP="$(mktemp -d /tmp/hms-web-build-XXXXXX)"
trap 'rm -rf "${WORK_TMP}"' EXIT

echo "[VM1 Deploy] Cloning ref '${REF}' from ${REPO_URL}..."
git clone --quiet "${REPO_URL}" "${WORK_TMP}"
git -C "${WORK_TMP}" checkout --quiet "${REF}"
COMMIT_SHA="$(git -C "${WORK_TMP}" rev-parse --short=12 HEAD)"
RELEASE_DIR="${RELEASES_DIR}/${COMMIT_SHA}-$(date +%Y%m%d%H%M%S)"

echo "[VM1 Deploy] Installing npm dependencies and building Vite production bundle..."
npm --prefix "${WORK_TMP}/frontend" ci --no-audit --no-fund || npm --prefix "${WORK_TMP}/frontend" install --no-audit --no-fund
npm --prefix "${WORK_TMP}/frontend" run build

if [ ! -f "${WORK_TMP}/frontend/dist/index.html" ]; then
  echo "[VM1 Deploy] ERROR: dist/index.html missing after build!" >&2
  exit 1
fi

mkdir -p "${RELEASE_DIR}"
cp -R "${WORK_TMP}/frontend/dist/." "${RELEASE_DIR}/"
echo "${COMMIT_SHA}" >"${RELEASE_DIR}/.release-sha"

if [ -L "${CURRENT_LINK}" ]; then
  ln -sfn "$(readlink -f "${CURRENT_LINK}")" "${PREVIOUS_LINK}"
fi
ln -sfn "${RELEASE_DIR}" "${CURRENT_LINK}"

nginx -t && systemctl reload nginx

# Keep last 5 frontend releases
ls -1dt "${RELEASES_DIR}"/*/ 2>/dev/null | tail -n +6 | xargs -r rm -rf

echo "[VM1 Deploy] SUCCESS! Published frontend commit ${COMMIT_SHA} -> ${CURRENT_LINK}"
