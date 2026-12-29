import re, sqlite3, threading
from pathlib import Path
from typing import Any, Dict, List

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "stage_twin.db"
_LOCK = threading.Lock()
VEC_MODE = "fts5_only"
VEC_ERROR = ""

def _sanitize_fts_query(raw: str) -> str:
    tokens = re.findall(r"[A-Za-z0-9_]+", raw or "")
    return " OR ".join(f'"{t}"' for t in tokens[:12]) if tokens else ""

def get_connection() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA wal_autocheckpoint=1000;")
    conn.execute("PRAGMA busy_timeout=5000;")
    return conn

def _probe_vec() -> None:
    """Probe sqlite-vec once; record specific error class."""
    global VEC_MODE, VEC_ERROR
    with _LOCK:
        if VEC_MODE == "sqlite-vec":
            return
        try:
            import sqlite_vec  # type: ignore
        except ImportError as exc:
            VEC_MODE, VEC_ERROR = "fts5_only", f"ImportError: {exc}"
            return
        conn = get_connection()
        try:
            if not hasattr(conn, "enable_load_extension"):
                VEC_MODE, VEC_ERROR = "fts5_only", "AttributeError: enable_load_extension absent (SQLITE_OMIT_LOAD_EXTENSION)"
                return
            conn.enable_load_extension(True)
            sqlite_vec.load(conn)
            conn.enable_load_extension(False)
            conn.execute("CREATE VIRTUAL TABLE IF NOT EXISTS _vec_probe USING vec0(embedding float[4]);")
            conn.execute("DROP TABLE IF EXISTS _vec_probe;")
            VEC_MODE, VEC_ERROR = "sqlite-vec", ""
        except sqlite3.OperationalError as exc:
            VEC_MODE, VEC_ERROR = "fts5_only", f"OperationalError: {exc}"
        finally:
            conn.close()

def init_db() -> Dict[str, str]:
    _probe_vec()
    conn = get_connection()
    try:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS checkpoints (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                label TEXT NOT NULL, status TEXT NOT NULL,
                wind_speed_ms REAL NOT NULL, max_utilization REAL NOT NULL,
                created_at TEXT NOT NULL
            );
        """)
        conn.execute("""
            CREATE VIRTUAL TABLE IF NOT EXISTS checkpoints_fts
            USING fts5(label, status, content='checkpoints', content_rowid='id');
        """)
        conn.execute("""
            CREATE TRIGGER IF NOT EXISTS checkpoints_ai AFTER INSERT ON checkpoints BEGIN
                INSERT INTO checkpoints_fts(rowid, label, status)
                VALUES (new.id, new.label, new.status);
            END;
        """)
        if VEC_MODE == "sqlite-vec":
            conn.execute("CREATE VIRTUAL TABLE IF NOT EXISTS checkpoint_vectors USING vec0(embedding float[384]);")
        conn.commit()
    finally:
        conn.close()
    return {"vec_mode": VEC_MODE, "vec_error": VEC_ERROR}

def insert_checkpoint(item: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_connection()
    try:
        cur = conn.execute("INSERT INTO checkpoints (label,status,wind_speed_ms,max_utilization,created_at) VALUES (?,?,?,?,?)",
            (str(item.get("label","Checkpoint")), str(item.get("status","NOMINAL")),
             float(item.get("wind_speed_ms",0.0)), float(item.get("max_utilization",0.0)),
             str(item.get("created_at",""))))
        conn.commit()
        row = conn.execute("SELECT * FROM checkpoints WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row) if row else item
    finally:
        conn.close()

def list_checkpoints(limit: int = 50) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        return [dict(r) for r in conn.execute("SELECT * FROM checkpoints ORDER BY id DESC LIMIT ?", (limit,)).fetchall()]
    finally:
        conn.close()

def search_checkpoints(query: str) -> List[Dict[str, Any]]:
    fts_q = _sanitize_fts_query(query)
    if not fts_q:
        return []
    conn = get_connection()
    try:
        return [dict(r) for r in conn.execute(
            "SELECT c.* FROM checkpoints c JOIN checkpoints_fts f ON c.id=f.rowid WHERE checkpoints_fts MATCH ? ORDER BY c.id DESC LIMIT 25",
            (fts_q,)).fetchall()]
    finally:
        conn.close()
