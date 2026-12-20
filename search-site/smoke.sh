#!/usr/bin/env bash
# Checks a deployed copy of the search site: the page, its headers and /api/search.
# /api/search may answer 503 when the search server is down; the page then uses Pagefind.
set -euo pipefail
BASE="${1:?usage: smoke.sh <base url>}"
page=$(curl -fsS "$BASE/")
grep -q "CyberJudah" <<<"$page" || { echo "page text missing"; exit 1; }
curl -fsSI "$BASE/" | grep -qi "^content-security-policy:" || { echo "CSP header missing"; exit 1; }
curl -fsS -o /dev/null "$BASE/app.js"
curl -fsS -o /dev/null "$BASE/pages.js"
# Every result has a page here: a page path is answered with the page shell, not a 404.
curl -fsS -H "Sec-Fetch-Mode: navigate" -H "Accept: text/html" "$BASE/people/moses" | grep -q 'id="page"' || { echo "page paths not served"; exit 1; }
# A chapter is the app's own Bible reader, served here and marked as the site's.
curl -fsS --compressed -H "Accept: text/html" "$BASE/bible/kjv/genesis/49" | grep -q 'name="cyberjudah-site"' || { echo "Bible reader not served"; exit 1; }
code=$(curl -s -o /tmp/smoke.json -w '%{http_code}' "$BASE/api/search?q=Genesis")
case "$code" in
  200) grep -q '"kind":"verse"' /tmp/smoke.json || { echo "no Scripture results"; exit 1; } ;;
  503) echo "search server not reachable; the page will use the Pagefind backup" ;;
  *) echo "/api/search answered $code"; exit 1 ;;
esac
echo "ok: $BASE"
