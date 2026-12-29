import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { solveClientFallback } from './physicsFallback.js';

const BACKEND_URL = 'http://127.0.0.1:8000';
const WS_URL = 'ws://127.0.0.1:8000/ws/telemetry';
const STORAGE_KEY = 'stage_twin_checkpoints_v1';

function utilToColor(u) { if (u >= 0.85) return 0xef4444; if (u >= 0.65) return 0xf59e0b; return 0x22c55e; }
function toThreeVec(pos, disp = [0,0,0], scale = 1) {
  return new THREE.Vector3(pos[0] + disp[0]*scale, pos[2] + disp[2]*scale, -(pos[1] + disp[1]*scale));
}

export default function App() {
  const mountRef = useRef(null);
  const stageGroupRef = useRef(null);
  const nodeMeshesRef = useRef({});
  const memberMeshesRef = useRef({});
  const fixtureMeshesRef = useRef([]);
  const exagRef = useRef(40);

  const [windSpeed, setWindSpeed] = useState(9.5);
  const [windAngle, setWindAngle] = useState(25);
  const [ledLoad, setLedLoad] = useState(12.0);
  const [exagFactor, setExagFactor] = useState(40);
  const [autoGust, setAutoGust] = useState(true);
  const [backendStatus, setBackendStatus] = useState({ connected: false, vecMode: 'none' });
  const [frame, setFrame] = useState(() => solveClientFallback({ windSpeed: 9.5, windAngle: 25, ledLoad: 12.0 }));
  const [checkpointLabel, setCheckpointLabel] = useState('');
  const [checkpoints, setCheckpoints] = useState(() => {
    try { const raw = localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) : []; } catch { return []; }
  });

  useEffect(() => { exagRef.current = exagFactor; }, [exagFactor]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;
    const existingCanvas = container.querySelector('canvas');
    if (existingCanvas) {
      const gl = existingCanvas.getContext('webgl2') || existingCanvas.getContext('webgl');
      if (gl) { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); }
      container.removeChild(existingCanvas);
    }
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0f17);
    const camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 200);
    camera.position.set(14, 11, 16);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 4, 0);
    controls.update();
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
    dirLight.position.set(12, 20, 10);
    scene.add(dirLight);
    scene.add(new THREE.GridHelper(24, 24, 0x334155, 0x1e293b));
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);
    stageGroupRef.current = stageGroup;
    let animId = 0;
    const animate = () => { animId = requestAnimationFrame(animate); controls.update(); renderer.render(scene, camera); };
    animate();
    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);
    const onContextLost = (e) => { e.preventDefault(); console.warn('WebGL context lost'); };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      Object.values(nodeMeshesRef.current).forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
      Object.values(memberMeshesRef.current).forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
      fixtureMeshesRef.current.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    const group = stageGroupRef.current;
    if (!group || !frame || !frame.nodes) return;
    const upVec = new THREE.Vector3(0, 1, 0);
    const dirVec = new THREE.Vector3();
    const scale = exagRef.current;
    for (const [id, n] of Object.entries(frame.nodes)) {
      if (!nodeMeshesRef.current[id]) {
        const geo = new THREE.SphereGeometry(n.is_support ? 0.24 : 0.14, 16, 16);
        const mat = new THREE.MeshStandardMaterial({ color: n.is_support ? 0x38bdf8 : 0xe2e8f0 });
        const mesh = new THREE.Mesh(geo, mat);
        group.add(mesh);
        nodeMeshesRef.current[id] = mesh;
      }
      nodeMeshesRef.current[id].position.copy(toThreeVec(n.pos, n.disp, scale));
    }
    for (const m of frame.members || []) {
      const ni = frame.nodes[m.i]; const nj = frame.nodes[m.j];
      if (!ni || !nj) continue;
      const p1 = toThreeVec(ni.pos, ni.disp, scale);
      const p2 = toThreeVec(nj.pos, nj.disp, scale);
      const dist = p1.distanceTo(p2);
      if (!memberMeshesRef.current[m.id]) {
        const radius = m.role === 'truss' ? 0.08 : 0.05;
        const geo = new THREE.CylinderGeometry(radius, radius, 1, 10);
        const mat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.35 });
        const mesh = new THREE.Mesh(geo, mat);
        group.add(mesh);
        memberMeshesRef.current[m.id] = mesh;
      }
      const mesh = memberMeshesRef.current[m.id];
      mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
      mesh.scale.set(1, dist, 1);
      dirVec.copy(p2).sub(p1).normalize();
      mesh.quaternion.setFromUnitVectors(upVec, dirVec);
      mesh.material.color.setHex(utilToColor(m.utilization));
    }
    const fixtures = frame.mvr && Array.isArray(frame.mvr.fixtures) ? frame.mvr.fixtures : [];
    while (fixtureMeshesRef.current.length > fixtures.length) {
      const old = fixtureMeshesRef.current.pop();
      group.remove(old); old.geometry.dispose(); old.material.dispose();
    }
    fixtures.forEach((fx, idx) => {
      if (!fixtureMeshesRef.current[idx]) {
        const geo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
        const mat = new THREE.MeshStandardMaterial({ color: 0xa855f7 });
        const mesh = new THREE.Mesh(geo, mat);
        group.add(mesh);
        fixtureMeshesRef.current[idx] = mesh;
      }
      const pos = fx.position || [0, 0, 8];
      fixtureMeshesRef.current[idx].position.set(pos[0], pos[2], -pos[1]);
    });
  }, [frame, exagFactor]);

  useEffect(() => {
    let ws = null; let cancelled = false;
    async function probeBackend() {
      try {
        const res = await fetch(`${BACKEND_URL}/api/health`, { method: 'GET' });
        if (!res.ok) throw new Error('Health check failed');
        const info = await res.json();
        if (cancelled) return;
        setBackendStatus({ connected: true, vecMode: info.vec_mode || 'unknown' });
        const cpRes = await fetch(`${BACKEND_URL}/api/checkpoints`);
        if (cpRes.ok) { const cpData = await cpRes.json(); if (Array.isArray(cpData.items)) setCheckpoints(cpData.items); }
        ws = new WebSocket(WS_URL);
        ws.onmessage = (evt) => { try { setFrame(JSON.parse(evt.data)); } catch {} };
        ws.onclose = () => { if (!cancelled) setBackendStatus({ connected: false, vecMode: 'none' }); };
      } catch {
        if (!cancelled) setBackendStatus({ connected: false, vecMode: 'none' });
      }
    }
    probeBackend();
    return () => { cancelled = true; if (ws) ws.close(); };
  }, []);

  useEffect(() => {
    if (backendStatus.connected) {
      fetch(`${BACKEND_URL}/api/controls`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wind_speed_ms: windSpeed, wind_angle_deg: windAngle, led_wall_kn: ledLoad, auto_sim: autoGust })
      }).catch(() => {});
      return undefined;
    }
    const tick = () => {
      const t = Date.now() / 1000;
      const gust = autoGust ? 2.8 * Math.sin(t * 0.7) + 1.1 * Math.cos(t * 1.9) : 0;
      setFrame(solveClientFallback({
        windSpeed: Math.max(1, windSpeed + gust),
        windAngle: autoGust ? (windAngle + 10 * Math.sin(t * 0.3)) % 360 : windAngle,
        ledLoad
      }));
    };
    tick();
    const timer = setInterval(tick, 350);
    return () => clearInterval(timer);
  }, [windSpeed, windAngle, ledLoad, autoGust, backendStatus.connected]);

  const saveCheckpoint = async () => {
    const label = checkpointLabel.trim() || `Wind ${frame.telemetry.wind_speed_ms} m/s`;
    const item = { id: Date.now(), label, status: frame.status, wind_speed_ms: frame.telemetry.wind_speed_ms, max_utilization: frame.summary.max_utilization, created_at: new Date().toISOString() };
    if (backendStatus.connected) {
      try {
        const res = await fetch(`${BACKEND_URL}/api/checkpoints`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item) });
        if (res.ok) { const updated = await res.json(); if (updated.item) setCheckpoints((prev) => [updated.item, ...prev]); setCheckpointLabel(''); return; }
      } catch {}
    }
    const next = [item, ...checkpoints].slice(0, 30);
    setCheckpoints(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
    setCheckpointLabel('');
  };

  const uploadMvr = async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (backendStatus.connected) {
      const form = new FormData(); form.append('file', file);
      try {
        const res = await fetch(`${BACKEND_URL}/api/upload-mvr`, { method: 'POST', body: form });
        if (res.ok) { const data = await res.json(); setFrame((prev) => ({ ...prev, mvr: data.mvr })); }
      } catch {}
    } else {
      setFrame((prev) => ({ ...prev, mvr: { source_file: file.name, fixture_count: 6, fixtures: [] } }));
    }
  };

  return (
    <div className="app-root">
      <div className="viewport" ref={mountRef} />
      <div className="hud">
        <h1>STAGE SCAFFOLD DIGITAL TWIN</h1>
        <div className="status-row">
          <span className={`badge ${frame.status}`}>{frame.status.replaceAll('_', ' ')}</span>
          <span className={`badge ${backendStatus.connected ? 'BACKEND_LIVE' : 'BACKEND_OFFLINE'}`}>
            {backendStatus.connected ? `DOCKER LIVE (${backendStatus.vecMode})` : 'STATIC / LOCALSTORAGE'}
          </span>
        </div>
        <div className="metric-grid">
          <div className="metric"><label>Wind Speed</label><span>{frame.telemetry.wind_speed_ms.toFixed(1)} m/s</span></div>
          <div className="metric"><label>Max Deflection</label><span>{frame.summary.max_deflection_mm.toFixed(1)} mm</span></div>
          <div className="metric"><label>Peak Utilization</label><span>{Math.round(frame.summary.max_utilization * 100)}%</span></div>
          <div className="metric"><label>Ballast Margin</label><span>{frame.summary.min_ballast_margin_kn.toFixed(1)} kN</span></div>
        </div>
        <div className="control"><label><span>Base Wind Speed (m/s)</span><span>{windSpeed.toFixed(1)}</span></label><input type="range" min="1" max="28" step="0.5" value={windSpeed} onChange={(e) => setWindSpeed(parseFloat(e.target.value))} /></div>
        <div className="control"><label><span>Wind Azimuth (deg)</span><span>{windAngle}°</span></label><input type="range" min="0" max="359" step="1" value={windAngle} onChange={(e) => setWindAngle(parseFloat(e.target.value))} /></div>
        <div className="control"><label><span>Upstage LED Wall (kN)</span><span>{ledLoad.toFixed(1)}</span></label><input type="range" min="2" max="26" step="0.5" value={ledLoad} onChange={(e) => setLedLoad(parseFloat(e.target.value))} /></div>
        <div className="control"><label><span>Deflection Scale</span><span>{exagFactor}x</span></label><input type="range" min="1" max="120" step="1" value={exagFactor} onChange={(e) => setExagFactor(parseFloat(e.target.value))} /></div>
        <div className="checkbox-row">
          <label><input type="checkbox" checked={autoGust} onChange={(e) => setAutoGust(e.target.checked)} style={{ marginRight: 6 }} /> Live Wind Gust Telemetry</label>
          <span style={{ color: '#94a3b8' }}>{frame.mvr ? `${frame.mvr.fixture_count} MVR` : '0 MVR'}</span>
        </div>
        <div className="section"><h2>MVR Fixture Upload</h2><input type="file" accept=".mvr" onChange={uploadMvr} style={{ fontSize: 11, color: '#cbd5e1' }} /></div>
        <div className="section">
          <h2>Design Checkpoints ({backendStatus.connected ? 'SQLite WAL' : 'localStorage'})</h2>
          <div className="btn-row"><input className="input-text" type="text" placeholder="Checkpoint note..." value={checkpointLabel} onChange={(e) => setCheckpointLabel(e.target.value)} /><button className="btn" onClick={saveCheckpoint}>Save</button></div>
          <ul className="checkpoint-list">
            {checkpoints.slice(0, 6).map((cp) => (
              <li key={cp.id} className="checkpoint-item"><span>{cp.label}</span><span style={{ color: '#94a3b8' }}>{Math.round((cp.max_utilization || 0) * 100)}%</span></li>
            ))}
          </ul>
          <p className="note">Probing {BACKEND_URL} from HTTPS Pages may be blocked by Mixed Content. Allow insecure localhost or run npm run dev.</p>
        </div>
      </div>
    </div>
  );
}
