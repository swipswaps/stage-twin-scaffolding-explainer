import asyncio, math, time
from contextlibs.abstract import asynccontextmanager
from pathlib import Path
from typing import Any, Dict

from fastapi import FastAPI, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from backend.db import init_db, insert_checkpoint, list_checkpoints, search_checkpoints
from backend.fea_solver import solve_stage_twin
from backend.mvr_pipeline import generate_sample_mvr, parse_mvr_stage

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
SAMPLE_MVR = DATA_DIR / "sample_stage.mvr"

twin_controls: Dict[str, Any] = {
    "auto_sim": True, "wind_speed_ms": 9.5, "wind_angle_deg": 25.0,
    "pa_load_kn": 6.5, "led_wall_kn": 12.0, "center_rig_kn": 8.5,
}
active_mvr_meta: Dict[str, Any] = {}
db_status: Dict[str, str] = {"vec_mode": "uninitialized", "vec_error": ""}

@asynccontextmanager
async def lifespan(app: FastAPI):
    global active_mvr_meta, db_status
    db_status = init_db()
    generate_sample_mvr(SAMPLE_MVR)
    active_mvr_meta = parse_mvr_stage(SAMPLE_MVR)
    yield

app = FastAPI(title="3D Concert Stage Scaffolding Digital Twin", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://swipswaps.github.io",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:8081",
        "http://localhost:8081",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "vec_mode": db_status.get("vec_mode", "unknown"),
        "vec_error": db_status.get("vec_error", ""),
        "mvr_fixtures": active_mvr_meta.get("fixture_count", 0),
    }

@app.post("/api/controls")
def update_controls(payload: Dict[str, Any]) -> Dict[str, Any]:
    for key in ["auto_sim", "wind_speed_ms", "wind_angle_deg", "pa_load_kn", "led_wall_kn", "center_rig_kn"]:
        if key in payload:
            twin_controls[key] = payload[key]
    return {"ok": True, "controls": twin_controls}

@app.get("/api/checkpoints")
def get_checkpoints() -> Dict[str, Any]:
    return {"items": list_checkpoints()}

@app.post("/api/checkpoints")
def create_checkpoint(payload: Dict[str, Any]) -> Dict[str, Any]:
    saved = insert_checkpoint(payload)
    return {"ok": True, "item": saved}

@app.get("/api/search")
def search(q: str = "") -> Dict[str, Any]:
    return {"items": search_checkpoints(q)}

@app.post("/api/upload-mvr")
async def upload_mvr(file: UploadFile = File(...)) -> Dict[str, Any]:
    global active_mvr_meta
    safe_name = Path(file.filename or "upload.mvr").name
    if not safe_name.lower().endswith(".mvr"):
        raise HTTPException(status_code=400, detail="File must have .mvr extension")
    dest = DATA_DIR / f"uploaded_{safe_name}"
    dest.write_bytes(await file.read())
    active_mvr_meta = parse_mvr_stage(dest)
    return {"ok": True, "mvr": active_mvr_meta}

@app.websocket("/ws/telemetry")
async def telemetry_ws(websocket: WebSocket) -> None:
    await websocket.accept()
    t0 = time.time()
    try:
        while True:
            t = time.time() - t0
            if twin_controls["auto_sim"]:
                gust = 3.2 * math.sin(t * 0.7) + 1.4 * math.cos(t * 1.9)
                wind = max(1.0, float(twin_controls["wind_speed_ms"]) + gust)
                angle = (float(twin_controls["wind_angle_deg"]) + 12.0 * math.sin(t * 0.3)) % 360
                dynamic_rig = float(twin_controls["center_rig_kn"]) + 0.8 * math.sin(t * 2.4)
            else:
                wind = float(twin_controls["wind_speed_ms"])
                angle = float(twin_controls["wind_angle_deg"])
                dynamic_rig = float(twin_controls["center_rig_kn"])
            frame = solve_stage_twin(
                wind_speed_ms=wind, wind_angle_deg=angle,
                pa_load_kn=float(twin_controls["pa_load_kn"]),
                led_wall_kn=float(twin_controls["led_wall_kn"]),
                center_rig_kn=dynamic_rig,
            )
            frame["mvr"] = active_mvr_meta
            await websocket.send_json(frame)
            try:
                await asyncio.wait_for(websocket.receive_text(), timeout=0.01)
            except asyncio.TimeoutError:
                pass
            await asyncio.sleep(0.25)
    except WebSocketDisconnect:
        pass
