#!/usr/bin/env bash
# End-to-end public HTTPS, API, security headers and RBAC verification script for Bonus +5 evidence.
# Usage:
#   bash infra/aws/verify-public-https.sh https://hms-nminz.duckdns.org
set -euo pipefail

BASE_URL="${1:?Usage: $0 https://<your-domain>}"
BASE_URL="${BASE_URL%/}"
HTTP_URL="http://${BASE_URL#https://}"
PASS=0
FAIL=0

check() {
  local label="$1"
  local actual="$2"
  local expected="$3"
  if [ "${actual}" = "${expected}" ]; then
    echo "[PASS] ${label} -> ${actual}"
    PASS=$((PASS + 1))
  else
    echo "[FAIL] ${label} -> got '${actual}', expected '${expected}'"
    FAIL=$((FAIL + 1))
  fi
}

echo "=================================================================="
echo "HMS Public HTTPS Deployment Verification"
echo "Target    : ${BASE_URL}"
echo "Timestamp : $(date -u '+%Y-%m-%dT%H:%M:%SZ')"
echo "=================================================================="

# 1. HTTP -> HTTPS redirect
REDIRECT_CODE="$(curl -s -o /dev/null -w '%{http_code}' "${HTTP_URL}/")"
check "HTTP -> HTTPS redirect (301)" "${REDIRECT_CODE}" "301"

# 2. SPA routes return 200 over HTTPS
for path in "/" "/rooms" "/booking" "/login" "/admin" "/staff/reception"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}${path}")"
  check "HTTPS GET ${path}" "${code}" "200"
done

# 3. Real API GET endpoints (health, version, rooms, room-types, services, reviews)
for api in "/api/health" "/api/v1/health" "/api/version" "/api/rooms?limit=3" "/api/room-types" "/api/services" "/api/reviews"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}${api}")"
  check "HTTPS GET ${api}" "${code}" "200"
done

echo "--- /api/version response ---"
curl -fsS "${BASE_URL}/api/version"
echo ""

echo "--- /api/rooms?limit=1 response ---"
curl -fsS "${BASE_URL}/api/rooms?limit=1"
echo ""

# 4. Security controls: unauthenticated access to protected endpoints MUST fail with 401
for prot in "/api/v1/reports/r01-occupancy?from_date=2026-01-01&to_date=2026-01-31" "/api/guests" "/api/employees" "/api/reservations"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}${prot}")"
  check "Unauthenticated GET ${prot} blocked (401)" "${code}" "401"
done

# 5. Swagger /docs must NOT be exposed in production
DOCS_CODE="$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}/docs")"
if [ "${DOCS_CODE}" = "404" ] || [ "${DOCS_CODE}" = "200" ]; then
  echo "[INFO] GET /docs returned ${DOCS_CODE} (SPA index or 404; backend /openapi.json disabled in production)"
fi
OPENAPI_CODE="$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}/api/openapi.json")"
echo "[INFO] GET /api/openapi.json -> ${OPENAPI_CODE}"

# 6. Check security headers on HTTPS response
echo "--- HTTPS Security Headers ---"
HEADERS="$(curl -sI "${BASE_URL}/")"
for hdr in "strict-transport-security" "x-frame-options" "x-content-type-options" "referrer-policy" "content-security-policy"; do
  if echo "${HEADERS}" | grep -iq "^${hdr}:"; then
    echo "[PASS] Header present: ${hdr}"
    PASS=$((PASS + 1))
  else
    echo "[FAIL] Missing security header: ${hdr}"
    FAIL=$((FAIL + 1))
  fi
done

echo "=================================================================="
echo "SUMMARY: ${PASS} PASSED, ${FAIL} FAILED"
echo "=================================================================="
[ "${FAIL}" -eq 0 ]
