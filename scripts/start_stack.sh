#!/usr/bin/env bash
GH_USER="swipswaps"
REPO_NAME="stage-twin-scaffolding-explainer"

printf '[INFO] Starting Docker stack (timeout 180 docker compose up -d --build --wait)...\n'
timeout 180 docker compose up -d --build --wait
rc=$?

if [ "$rc" -eq 130 ]; then
  printf '[INFO] docker compose interrupted (SIGINT, 130); continuing to health poll\n'
elif [ "$rc" -eq 124 ]; then
  printf '[INFO] docker compose timeout (124); continuing to health poll\n'
elif [ "$rc" -ne 0 ]; then
  printf '[ERROR] docker compose up failed (exit=%s)\n' "$rc" >&2
  printf '[INFO] Inspect logs: docker compose logs\n' >&2
  exit "$rc"
fi

HEALTH_URL="http://127.0.0.1:8000/api/health"
ok=0
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  if curl -fsS "$HEALTH_URL" > /dev/null; then ok=1; break; fi
  sleep 2
done
if [ "$ok" -ne 1 ]; then
  printf '[ERROR] Backend health endpoint did not respond at %s\n' "$HEALTH_URL" >&2
  exit 2
fi
printf '[PASS] Backend detected at %s\n' "$HEALTH_URL"

URL="http://127.0.0.1:8081"
printf '[INFO] Opening %s in browser...\n' "$URL"
if command -v xdg-open > /dev/null; then
  xdg-open "$URL" &
elif command -v open > /dev/null; then
  open "$URL" &
elif command -v cmd.exe > /dev/null; then
  cmd.exe /c start "$URL"
else
  printf '[INFO] No browser launcher found; open %s manually.\n' "$URL"
fi
printf '[INFO] Pages site: https://%s.github.io/%s/\n' "$GH_USER" "$REPO_NAME"
exit 0
