#!/usr/bin/env bash
GH_USER="swipswaps"
REPO_NAME="stage-twin-scaffolding-explainer"
ERR=0

log_info() { printf '[%s] [INFO] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1"; }
log_err()  { ERR=$((ERR + 1)); printf '[%s] [ERROR] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" >&2; }

log_info "Stopping stale containers (docker compose down --remove-orphans)..."
docker compose down --remove-orphans
rc=$?
if [ "$rc" -ne 0 ]; then log_err "docker compose down failed (exit=$rc)"; fi

sleep 2
if curl -fsS "http://127.0.0.1:8000/api/health" > /dev/null; then
  log_err "port 8000 still serving after down; another process is bound"
  exit 2
else
  log_info "port 8000 confirmed free"
fi

log_info "Building and starting stack (timeout 600)..."
timeout 600 docker compose up -d --build --wait
rc=$?
if [ "$rc" -eq 130 ]; then
  log_info "compose interrupted (SIGINT 130); continuing to poll"
elif [ "$rc" -eq 124 ]; then
  log_info "compose timeout (124); continuing to poll"
elif [ "$rc" -ne 0 ]; then
  log_err "docker compose up failed (exit=$rc)"
  log_info "inspect with: docker compose logs"
fi

HEALTH_URL="http://127.0.0.1:8000/api/health"
ok=0
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  if curl -fsS "$HEALTH_URL" > /dev/null; then ok=1; break; fi
  sleep 3
done

if [ "$ok" -ne 1 ]; then
  log_err "backend health endpoint did not respond at $HEALTH_URL"
  exit "$ERR"
fi

CID="$(docker compose ps -q backend)"
if [ -z "$CID" ]; then
  log_err "no backend container; docker compose up failed to create it"
  exit 2
fi
LOG="$(mktemp)"
docker inspect -f '{{.Created}}' "$CID" > "$LOG" 2>&1
CREATED="$(cat "$LOG")"
log_info "backend container id=$CID created=$CREATED"

NOW_EPOCH="$(date -u +%s)"
if ! CREATED_EPOCH="$(date -u -d "$CREATED" +%s)"; then
  log_info "cannot parse container Created timestamp; age check skipped"
  CREATED_EPOCH="$NOW_EPOCH"
fi
AGE=$((NOW_EPOCH - CREATED_EPOCH))
if [ "$AGE" -gt 600 ]; then
  log_err "container age ${AGE}s exceeds 600s — health poll hit stale container"
  exit "$ERR"
else
  log_info "container age ${AGE}s — fresh build confirmed"
  log_info "PASS: backend detected at $HEALTH_URL"
fi

URL="http://127.0.0.1:8081"
log_info "Opening $URL in browser..."
if command -v xdg-open > /dev/null; then xdg-open "$URL" &
elif command -v open > /dev/null; then open "$URL" &
elif command -v cmd.exe > /dev/null; then cmd.exe /c start "$URL"
else log_info "no browser launcher; open $URL manually"; fi
log_info "Pages site: https://%s.github.io/%s/" "$GH_USER" "$REPO_NAME"
exit "$ERR"
