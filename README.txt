PROJECT: 3D Concert Stage Scaffolding Digital Twin Explainer
REPO:    https://github.com/swipswaps/stage-twin-scaffolding-explainer
PAGES:   https://swipswaps.github.io/stage-twin-scaffolding-explainer/

OVERVIEW
Dual-plane 3D digital twin for a 12m x 8m x 8m 4-tower Layher/truss roof grid.
Static GitHub Pages frontend (React 18.3.1, Vite 6.0.7, Three.js 0.170.0) +
auto-detected local Docker backend (FastAPI, SQLite WAL + FTS5, optional
sqlite-vec, PyNiteFEA, pymvr).

DUAL-PLANE OPERATION
1. Static GitHub Pages Mode: client-side analytical truss solver +
   localStorage checkpoint persistence.
2. Connected Docker Backend Mode:
     docker compose up --build --wait
   FastAPI on 127.0.0.1:8000, Nginx SPA on 127.0.0.1:8081. The backend has a
   healthcheck; spa-preview depends_on backend: condition: service_healthy.
   From HTTPS Pages, Mixed Content blocks http://127.0.0.1:8000. Allow
   insecure localhost content or run "npm run dev" locally.

SCRIPTS
  scripts/bootstrap_gh_pages.sh  Idempotent POST/PUT Pages provisioning
  scripts/backup_db.sh           WAL checkpoint + online backup + integrity_check
  scripts/verify_repo.sh         Gated syntax, DB, README, shell-rule audit
  scripts/start_stack.sh         Docker up --wait + health poll + xdg-open

REFERENCES
  GDTF/MVR: https://gdtf-share.com/
  python-mvr: https://github.com/open-stage/python-mvr
  PyNiteFEA: https://github.com/JWock82/Pynite
  sqlite-vec: https://github.com/asg017/sqlite-vec
  Three.js: https://threejs.org/docs/
  SQLite WAL: https://www.sqlite.org/wal.html
  SQLite FTS5: https://www.sqlite.org/fts5.html
  FastAPI CORS: https://fastapi.tiangolo.com/tutorial/cors/
  Pages REST API: https://docs.github.com/en/rest/pages/pages
  Bathe (2014) Finite Element Procedures, ISBN 978-0-9790049-5-7
