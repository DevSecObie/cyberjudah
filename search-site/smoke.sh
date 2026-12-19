#!/usr/bin/env bash
# Checks a deployed copy of the search site: the page, its headers and /api/search.
# /api/search may answer 503 when the search server is down; the page then uses Pagefind.
set -euo pipefail
BASE="${1:?usage: smoke.sh <base url>}"
page=$(curl -fsS "$BASE/")
grep -q "Search CyberJudah" <<<"$page" || { echo "page text missing"; exit 1; }
curl -fsSI "$BASE/" | grep -qi "^content-security-policy:" || { echo "CSP header missing"; exit 1; }
curl -fsS -o /dev/null "$BASE/app.js"
code=$(curl -s -o /tmp/smoke.json -w '%{http_code}' "$BASE/api/search?q=Genesis")
case "$code" in
  200) grep -q '"kind":"verse"' /tmp/smoke.json || { echo "no Scripture results"; exit 1; } ;;
  503) echo "search server not reachable; the page will use the Pagefind backup" ;;
  *) echo "/api/search answered $code"; exit 1 ;;
esac
echo "ok: $BASE"
