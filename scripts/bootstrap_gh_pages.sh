#!/usr/bin/env bash
GH_USER="swipswaps"
REPO_NAME="stage-twin-scaffolding-explainer"
REPO="${GH_USER}/${REPO_NAME}"
LOG="$(mktemp)"

printf '[INFO] Checking Pages state for %s...\n' "$REPO"
if gh api "repos/${REPO}/pages" > "$LOG" 2>&1; then
  printf '[INFO] Pages exists; updating build_type=workflow...\n'
  gh api --method PUT "repos/${REPO}/pages" -f "build_type=workflow" > "$LOG" 2>&1
  rc=$?
else
  printf '[INFO] Pages not yet enabled; attempting PUT after creation...\n'
  gh api --method PUT "repos/${REPO}/pages" -f "build_type=workflow" > "$LOG" 2>&1
  rc=$?
fi

if [ "$rc" -ne 0 ]; then
  printf '[ERROR] gh api Pages failed (exit=%s)\n' "$rc" >&2
  printf '[INFO] First workflow run will enable Pages via configure-pages@v6 enablement:true\n' >&2
  cat "$LOG" >&2
  exit "$rc"
fi
printf '[PASS] Pages configured: https://%s.github.io/%s/\n' "$GH_USER" "$REPO_NAME"
exit 0
