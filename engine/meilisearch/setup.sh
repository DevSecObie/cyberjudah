#!/usr/bin/env bash
# Sets up Meilisearch for CyberJudah search on an Ubuntu server, as root.
#
#   curl -fsSL https://raw.githubusercontent.com/DevSecObie/cyberjudah/<commit>/engine/meilisearch/setup.sh | bash -s -- <commit>
#
# What it does, and nothing else:
#   - installs Docker if it is missing;
#   - runs Meilisearch (pinned image) listening on 127.0.0.1:7700 only, so nothing on the
#     internet reaches it directly; a Cloudflare Tunnel is the only way in;
#   - keeps a generated master key in /opt/cyberjudah-search/.env (root only, never printed);
#   - installs index.py and an hourly timer that loads each new data build blue-green;
#   - prints a search-only key (safe to use in a web page: it can only search `library`).
# Running it again is safe: it keeps the key, the data and the timer.
set -euo pipefail

COMMIT="${1:?usage: setup.sh <commit>}"
IMAGE="getmeili/meilisearch:v1.60.1@sha256:886ac790377daf1aa13a837c59591bd763c3d4917c22e098fa86d684dfdba9e3"
DIR=/opt/cyberjudah-search
RAW="https://raw.githubusercontent.com/DevSecObie/cyberjudah/${COMMIT}/engine/meilisearch"

[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }

if command -v ss >/dev/null && ss -ltn | grep -q ':7700 ' && ! docker ps --format '{{.Names}}' 2>/dev/null | grep -qx cyberjudah-search; then
  echo "port 7700 is already used by something else; stopping without changes"; exit 1
fi

if ! command -v docker >/dev/null; then
  apt-get update -qq && apt-get install -y -qq docker.io
  systemctl enable --now docker
fi
command -v python3 >/dev/null || { apt-get update -qq && apt-get install -y -qq python3; }

install -d -m 700 "$DIR" "$DIR/data"
if [ ! -s "$DIR/.env" ]; then
  umask 077
  printf 'MEILI_MASTER_KEY=%s\n' "$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')" > "$DIR/.env"
fi
chmod 600 "$DIR/.env"

curl -fsSL "$RAW/index.py" -o "$DIR/index.py"
chmod 700 "$DIR/index.py"

docker pull -q "$IMAGE" >/dev/null
docker rm -f cyberjudah-search >/dev/null 2>&1 || true
docker run -d --name cyberjudah-search --restart unless-stopped \
  -p 127.0.0.1:7700:7700 --memory 3g \
  --env-file "$DIR/.env" -e MEILI_ENV=production -e MEILI_NO_ANALYTICS=true \
  -v "$DIR/data:/meili_data" "$IMAGE" >/dev/null

for _ in $(seq 1 60); do curl -fs http://127.0.0.1:7700/health >/dev/null && break; sleep 1; done
curl -fs http://127.0.0.1:7700/health >/dev/null || { echo "Meilisearch did not start: docker logs cyberjudah-search"; exit 1; }

cat > /etc/systemd/system/cyberjudah-search-index.service <<EOF
[Unit]
Description=Load the newest CyberJudah data build into Meilisearch (blue-green)
After=docker.service network-online.target
[Service]
Type=oneshot
EnvironmentFile=$DIR/.env
Environment=STATE_DIR=$DIR/state
ExecStart=/usr/bin/python3 -I $DIR/index.py
EOF
cat > /etc/systemd/system/cyberjudah-search-index.timer <<'EOF'
[Unit]
Description=Check hourly for a new CyberJudah data build
[Timer]
OnBootSec=5min
OnUnitActiveSec=1h
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now cyberjudah-search-index.timer >/dev/null

echo "Loading the library (about 3 minutes)..."
systemctl start cyberjudah-search-index.service
journalctl -u cyberjudah-search-index.service -n 3 --no-pager -o cat

# A key that can only search the `library` index; it is meant to be public.
set -a; . "$DIR/.env"; set +a
AUTH=(-H "Authorization: Bearer $MEILI_MASTER_KEY" -H "Content-Type: application/json")
SEARCH_KEY=$(curl -fs "${AUTH[@]}" "http://127.0.0.1:7700/keys?limit=100" | python3 -c '
import json,sys
for k in json.load(sys.stdin)["results"]:
    if k.get("name") == "cyberjudah-site-search": print(k["key"]); break')
if [ -z "$SEARCH_KEY" ]; then
  SEARCH_KEY=$(curl -fs "${AUTH[@]}" -X POST http://127.0.0.1:7700/keys \
    -d '{"name":"cyberjudah-site-search","description":"Search only, library index","actions":["search"],"indexes":["library"],"expiresAt":null}' \
    | python3 -c 'import json,sys; print(json.load(sys.stdin)["key"])')
fi
echo
echo "Done. Meilisearch is running on this server at 127.0.0.1:7700 (not open to the internet)."
echo "Search-only key (safe to share): $SEARCH_KEY"
echo "Next: connect it to search.cyberjudah.io with a Cloudflare Tunnel pointing at http://localhost:7700"
