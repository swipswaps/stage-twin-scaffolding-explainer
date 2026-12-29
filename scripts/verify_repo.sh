#!/usr/bin/env bash
ERRS=0
pass() { printf '[PASS] %s\n' "$1"; }
fail() { printf '[FAIL] %s\n' "$1" >&2; ERRS=$((ERRS+1)); }

for f in README.txt requirements.txt package.json vite.config.js docker-compose.yml \
         docker/nginx.conf docker/Dockerfile.backend .github/workflows/deploy.yml \
         scripts/backup_db.sh scripts/bootstrap_gh_pages.sh scripts/start_stack.sh \
         backend/db.py backend/main.py backend/fea_solver.py backend/mvr_pipeline.py \
         src/App.jsx src/main.jsx; do
  if [ -f "$f" ]; then pass "exists: $f"; else fail "missing: $f"; fi
done

if grep -q '```' README.txt; then fail "README.txt Markdown fences"; else pass "README.txt plain-text"; fi

for shf in scripts/backup_db.sh scripts/bootstrap_gh_pages.sh scripts/start_stack.sh scripts/verify_repo.sh; do
  bash -n "$shf"
  if [ "$?" -eq 0 ]; then pass "bash -n $shf"; else fail "bash -n $shf"; fi
done

for pat in 'set -e' '2>/dev/null' 'subprocess.run' 'exit 1' 'rm -rf'; do
  if grep -F "$pat" scripts/backup_db.sh scripts/bootstrap_gh_pages.sh scripts/start_stack.sh > /dev/null; then
    fail "banned '$pat' in scripts/"
  else
    pass "no '$pat' in scripts/"
  fi
done

if awk '/^numpy>=2\.4\.0,<3$/ {found=1} END {exit !found}' requirements.txt; then
  pass "requirements: numpy>=2.4.0,<3"
else
  fail "requirements: numpy pin must be >=2.4.0,<3"
fi
if awk '/^scipy>=1\.17\.0,<2$/ {found=1} END {exit !found}' requirements.txt; then
  pass "requirements: scipy>=1.17.0,<2"
else
  fail "requirements: scipy pin must be >=1.17.0,<2"
fi

if grep -q 'location /api/' docker/nginx.conf; then pass "nginx /api/ block present"; else fail "nginx /api/ missing"; fi
if grep -q 'proxy_pass http://backend:8000' docker/nginx.conf; then pass "nginx proxies to backend"; else fail "nginx not proxying"; fi
if grep -q 'depends_on' docker-compose.yml; then pass "compose depends_on present"; else fail "compose depends_on missing"; fi
if grep -q 'setup-python@v6' .github/workflows/deploy.yml; then pass "setup-python@v6"; else fail "setup-python not v6"; fi
if grep -q 'def_releases' backend/fea_solver.py; then pass "PyNite def_releases present"; else fail "def_releases missing"; fi
if grep -q 'serialize_scene' backend/mvr_pipeline.py; then pass "pymvr serialize_scene present"; else fail "pymvr serialize_scene missing"; fi
if grep -q -- '--retries' docker/Dockerfile.backend; then pass "pip --retries present"; else fail "pip --retries missing"; fi
if grep -q -- '--timeout' docker/Dockerfile.backend; then pass "pip --timeout present"; else fail "pip --timeout missing"; fi

python3 -m py_compile backend/__init__.py backend/db.py backend/mvr_pipeline.py backend/fea_solver.py backend/main.py
if [ "$?" -eq 0 ]; then pass "py_compile backend/*.py"; else fail "py_compile backend/*.py"; fi

python3 -c "
import backend.db as d
info = d.init_db()
assert 'vec_mode' in info
assert isinstance(d.search_checkpoints('OR OR (bad-query*)'), list)
print('[PASS] db init & FTS5 sanitization:', info)
"
if [ "$?" -ne 0 ]; then fail "db/FTS5 smoke test"; fi

printf 'Verify complete. Errors: %s\n' "$ERRS"
if [ "$ERRS" -ne 0 ]; then exit "$ERRS"; fi
exit 0
