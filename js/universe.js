/* =========================================================
   universe.js — every night diary becomes a planet.
   One universe per year. Rendered in 3D with a hand-written
   perspective projection on a 2D canvas (no libraries).
   ========================================================= */

const canvas = document.getElementById('space');
const ctx = canvas.getContext('2d');
const qs = new URLSearchParams(location.search);

let W = 0, H = 0, DPR = 1;
let year = Number(qs.get('year')) || new Date().getFullYear();
let planets = [], stars = [], nebulae = [];
let hovered = null, selected = null;
let autoSpin = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- camera: orbits around a target point ---------- */
const DEFAULT_CAM = { yaw: 0.6, pitch: 0.42, dist: 1050, tx: 0, ty: 0, tz: 0 };
const cam = { ...DEFAULT_CAM };
let camAnim = null; // smooth fly-to animation

/* ---------- seeded random so each year always looks the same ---------- */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

function dayOfYear(dateStr) {
  const d = parseYmd(dateStr);
  return Math.round((d - new Date(d.getFullYear(), 0, 1)) / 86400000);
}

/** Position of a day on the year's spiral orbit (two turns from Jan 1 to Dec 31). */
function spiralPoint(doy, seed = 0) {
  const t = doy / 365;
  const angle = t * Math.PI * 4;
  const radius = 90 + t * 430;
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle * 1.5 + seed) * 28,
    z: Math.sin(angle) * radius
  };
}

/* ---------- build the scene for the selected year ---------- */
function buildUniverse() {
  const rand = mulberry32(year * 7919);
  const yearHue = (year * 47) % 360;   // each year gets its own nebula color

  stars = Array.from({ length: 1400 }, () => {
    const u = rand() * 2 - 1, th = rand() * Math.PI * 2, r = 1800 + rand() * 2200;
    const s = Math.sqrt(1 - u * u);
    return { x: r * s * Math.cos(th), y: r * u, z: r * s * Math.sin(th), b: 0.3 + rand() * 0.7, size: rand() < 0.08 ? 2 : 1 };
  });

  nebulae = Array.from({ length: 3 }, (_, i) => ({
    x: rand(), y: rand(), r: 0.35 + rand() * 0.35,
    hue: (yearHue + i * 40) % 360, a: 0.10 + rand() * 0.08
  }));

  const entries = Object.entries(Diaries.all()).sort(([a], [b]) => a.localeCompare(b));
  const profiles = new Map();
  const usedHues = new Set();
  entries.forEach(([date, entry], index) => {
    const designId = index + 1;
    const seed = hashStr(`${date}|${entry.text}|${entry.mood}`);
    const moodIndex = inferMood(entry.text, entry.mood);
    const mood = MOODS[moodIndex] || MOODS[1];
    let hue = (mood.hue * 0.62 + ((seed % 360000) / 1000) * 0.38 + 360) % 360;
    let hueKey = Math.round(hue * 1000) % 360000;
    while (usedHues.has(hueKey)) {
      hue = (hue + 0.137) % 360;
      hueKey = Math.round(hue * 1000) % 360000;
    }
    usedHues.add(hueKey);
    profiles.set(date, {
      designId, seed, hue,
      accentHue: (hue + 70 + (seed % 170)) % 360,
      surfaceStyle: (moodIndex + designId) % 6,
      surfaceRotation: ((seed % 6283) / 1000) - Math.PI,
      ring: entry.text.length > 250 || designId % 9 === 0
    });
  });

  planets = entries
    .filter(([date]) => date.startsWith(String(year)))
    .map(([date, entry]) => {
      const profile = profiles.get(date);
      const r = mulberry32(hashStr(date));
      const p = spiralPoint(dayOfYear(date), year);
      const reportedMood = MOODS[entry.mood] || MOODS[1];
      const mood = MOODS[inferMood(entry.text, entry.mood)] || MOODS[1];
      return {
        date, entry, mood, reportedMood,
        x: p.x + (r() - 0.5) * 24, y: p.y + (r() - 0.5) * 24, z: p.z + (r() - 0.5) * 24,
        radius: 6 + Math.min(entry.text.length / 60, 12),   // longer diary → bigger planet
        ...profile,
        ringTilt: (r() - 0.5) * 0.8
      };
    });

  // orbit path + month labels
  orbitPath = Array.from({ length: 121 }, (_, i) => spiralPoint((i / 120) * 365, year));
  monthMarks = Array.from({ length: 12 }, (_, m) => ({
    label: new Date(year, m, 1).toLocaleDateString('en-US', { month: 'short' }),
    ...spiralPoint(dayOfYear(ymd(new Date(year, m, 1))), year)
  }));

  document.getElementById('yearTitle').textContent = `${year} Universe`;
  document.getElementById('planetCount').textContent =
    `${planets.length} planet${planets.length === 1 ? '' : 's'} · one for every night you wrote`;
  document.getElementById('emptySpace').hidden = planets.length > 0;
  renderYearTabs();
}
let orbitPath = [], monthMarks = [];

function renderYearTabs() {
  const tabs = document.getElementById('yearTabs');
  tabs.replaceChildren(...Diaries.years().map(y => el('button', {
    class: 'year-tab' + (y === year ? ' active' : ''), role: 'tab', 'aria-selected': String(y === year),
    onclick: () => { year = y; selected = null; closePanel(); Object.assign(cam, DEFAULT_CAM); buildUniverse(); }
  }, y)));
}

/* ---------- 3D math ---------- */
function project(x, y, z) {
  const px = x - cam.tx, py = y - cam.ty, pz = z - cam.tz;
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const x1 = px * cy - pz * sy;          // rotate around Y (yaw)
  const z1 = px * sy + pz * cy;
  const y2 = py * cp - z1 * sp;          // rotate around X (pitch)
  const z2 = py * sp + z1 * cp;
  const depth = z2 + cam.dist;           // camera sits `dist` behind the target
  if (depth < 10) return null;           // behind the camera
  const f = (H * 0.95) / depth;          // perspective: far things get smaller
  return { sx: W / 2 + x1 * f, sy: H / 2 - y2 * f, f, depth };
}
// camera axes in world space (used for panning and flying)
function camRight() { return { x: Math.cos(cam.yaw), y: 0, z: -Math.sin(cam.yaw) }; }
function camUp() {
  const sp = Math.sin(cam.pitch);
  return { x: -sp * Math.sin(cam.yaw), y: Math.cos(cam.pitch), z: -sp * Math.cos(cam.yaw) };
}
function camForwardFlat() { return { x: Math.sin(cam.yaw), y: 0, z: Math.cos(cam.yaw) }; }

/* ---------- drawing ---------- */
function drawBackground() {
  ctx.fillStyle = '#05060f';
  ctx.fillRect(0, 0, W, H);
  for (const n of nebulae) {
    const cx = (n.x + cam.yaw * 0.05) % 1 * W, cy = n.y * H, r = n.r * Math.max(W, H);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `hsla(${n.hue}, 80%, 55%, ${n.a})`);
    g.addColorStop(1, 'hsla(0,0%,0%,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  for (const s of stars) {
    const p = project(s.x, s.y, s.z);
    if (!p) continue;
    ctx.fillStyle = `rgba(255,255,255,${s.b})`;
    ctx.fillRect(p.sx, p.sy, s.size, s.size);
  }
}

function drawOrbit() {
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(160,170,255,0.18)';
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  let started = false;
  for (const pt of orbitPath) {
    const p = project(pt.x, pt.y, pt.z);
    if (!p) { started = false; continue; }
    if (!started) { ctx.moveTo(p.sx, p.sy); started = true; } else ctx.lineTo(p.sx, p.sy);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(190,195,255,0.45)';
  for (const m of monthMarks) {
    const p = project(m.x, m.y, m.z);
    if (p) ctx.fillText(m.label, p.sx + 4, p.sy - 4);
  }
}

function drawSun() {
  const p = project(0, 0, 0);
  if (!p) return null;
  const R = 26 * p.f;
  const glow = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, R * 4);
  glow.addColorStop(0, 'rgba(255,220,150,0.55)');
  glow.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(p.sx, p.sy, R * 4, 0, Math.PI * 2); ctx.fill();
  const body = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, R);
  body.addColorStop(0, '#fff8e1'); body.addColorStop(0.6, '#ffd36b'); body.addColorStop(1, '#ff9f43');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(p.sx, p.sy, R, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,240,210,0.8)';
  ctx.font = `600 ${Math.max(10, 13 * p.f * 1.4)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(String(year), p.sx, p.sy + R + 18);
  ctx.textAlign = 'start';
  return p;
}

function drawSurface(pl, R, sx, sy) {
  if (R < 1) return;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(pl.surfaceRotation);
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.clip();

  const rand = mulberry32(pl.seed);
  const accent = `hsla(${pl.accentHue}, 82%, 78%, 0.4)`;
  const shadow = `hsla(${pl.accentHue}, 75%, 18%, 0.35)`;
  ctx.lineWidth = Math.max(0.45, R * 0.055);

  if (pl.surfaceStyle === 0) {
    for (let i = 0; i < 3; i++) {
      const x = (rand() - 0.5) * R * 1.15;
      const y = (rand() - 0.5) * R * 1.15;
      const rx = R * (0.18 + rand() * 0.19);
      const ry = R * (0.12 + rand() * 0.12);
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.stroke();
    }
  } else if (pl.surfaceStyle === 1) {
    ctx.strokeStyle = accent;
    for (let i = -2; i <= 2; i++) {
      const y = i * R * 0.34;
      ctx.beginPath();
      ctx.moveTo(-R, y);
      ctx.quadraticCurveTo(0, y - R * 0.24, R, y + R * 0.12);
      ctx.stroke();
    }
  } else if (pl.surfaceStyle === 2) {
    const count = 2 + pl.designId % 4;
    for (let i = 0; i < count; i++) {
      const x = (rand() - 0.5) * R * 1.25;
      const y = (rand() - 0.5) * R * 1.25;
      const radius = R * (0.07 + rand() * 0.11);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = shadow;
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.stroke();
    }
  } else if (pl.surfaceStyle === 3) {
    ctx.strokeStyle = accent;
    for (let i = 0; i < 4; i++) {
      const angle = rand() * Math.PI * 2;
      const x = Math.cos(angle) * R * 0.14;
      const y = Math.sin(angle) * R * 0.14;
      ctx.beginPath();
      ctx.arc(x, y, R * (0.25 + i * 0.12), angle, angle + Math.PI * 1.15);
      ctx.stroke();
    }
  } else if (pl.surfaceStyle === 4) {
    for (let i = 0; i < 12; i++) {
      const x = (rand() - 0.5) * R * 1.7;
      const y = (rand() - 0.5) * R * 1.7;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.35, R * (0.018 + rand() * 0.035)), 0, Math.PI * 2);
      ctx.fillStyle = i % 3 === 0 ? accent : 'rgba(255,255,255,0.48)';
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = accent;
    for (let i = 0; i < 3; i++) {
      const y = (i - 1) * R * 0.48;
      ctx.beginPath();
      ctx.moveTo(-R, y + R * 0.12);
      ctx.bezierCurveTo(-R * 0.28, y - R * 0.45, R * 0.12, y + R * 0.45, R, y - R * 0.1);
      ctx.stroke();
    }
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(R * 0.3, -R * 0.25, R * 0.2, R * 0.12, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.rotate(-pl.surfaceRotation);
  const fontSize = Math.max(2.4, Math.min(9, R * 0.36));
  const dateLabel = `${pl.date.slice(5, 7)}/${pl.date.slice(8, 10)}`;
  ctx.font = `700 ${fontSize}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(0.6, fontSize * 0.28);
  ctx.strokeStyle = 'rgba(5,8,22,0.88)';
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.strokeText(dateLabel, 0, 0, R * 1.65);
  ctx.fillText(dateLabel, 0, 0, R * 1.65);
  ctx.restore();
  ctx.restore();
}

function drawPlanet(pl, sun) {
  const { sx, sy, f } = pl.proj;
  const R = Math.max(1.5, pl.radius * f);
  pl.screenR = R;

  // light comes from the sun → highlight on the sun-facing side
  let lx = -0.35, ly = -0.35;
  if (sun) {
    const dx = sun.sx - sx, dy = sun.sy - sy, len = Math.hypot(dx, dy) || 1;
    lx = (dx / len) * 0.45; ly = (dy / len) * 0.45;
  }
  const ringRx = R * 2, ringRy = R * 0.55;
  const drawRingHalf = (start, end) => {
    ctx.save();
    ctx.translate(sx, sy); ctx.rotate(pl.ringTilt);
    ctx.strokeStyle = `hsla(${pl.accentHue}, 60%, 80%, 0.7)`;
    ctx.lineWidth = Math.max(1, R * 0.18);
    ctx.beginPath(); ctx.ellipse(0, 0, ringRx, ringRy, 0, start, end); ctx.stroke();
    ctx.restore();
  };

  if (pl.ring) drawRingHalf(Math.PI, Math.PI * 2);   // back half of the ring

  if (pl === hovered || pl === selected) {
    ctx.shadowColor = `hsla(${pl.hue}, 90%, 70%, 0.9)`;
    ctx.shadowBlur = 24;
  }
  const g = ctx.createRadialGradient(sx + lx * R, sy + ly * R, R * 0.1, sx, sy, R * 1.05);
  g.addColorStop(0, `hsl(${pl.hue}, 80%, 82%)`);
  g.addColorStop(0.5, `hsl(${pl.hue}, 65%, 58%)`);
  g.addColorStop(1, `hsl(${pl.hue}, 60%, 18%)`);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  drawSurface(pl, R, sx, sy);

  if (pl.ring) drawRingHalf(0, Math.PI);             // front half of the ring

  if (pl === selected) {
    ctx.strokeStyle = `hsla(${pl.accentHue}, 90%, 88%, 0.9)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(sx, sy, R + 6, 0, Math.PI * 2); ctx.stroke();
  }
}

function frame() {
  // camera animation (fly to a planet)
  if (camAnim) {
    camAnim.t = Math.min(1, camAnim.t + 0.04);
    const e = 1 - Math.pow(1 - camAnim.t, 3);
    for (const k of ['tx', 'ty', 'tz', 'dist', 'pitch']) cam[k] = camAnim.from[k] + (camAnim.to[k] - camAnim.from[k]) * e;
    if (camAnim.t >= 1) camAnim = null;
  }
  if (autoSpin && !drag) cam.yaw += 0.0012;
  flyWithKeys();

  drawBackground();
  drawOrbit();

  // painter's algorithm: draw far objects first
  for (const pl of planets) pl.proj = project(pl.x, pl.y, pl.z);
  const sunProj = project(0, 0, 0);
  const items = planets.filter(p => p.proj).map(p => ({ kind: 'planet', p, depth: p.proj.depth }));
  if (sunProj) items.push({ kind: 'sun', depth: sunProj.depth });
  items.sort((a, b) => b.depth - a.depth);
  for (const it of items) {
    if (it.kind === 'sun') drawSun();
    else drawPlanet(it.p, sunProj);
  }
  requestAnimationFrame(frame);
}

/* ---------- interaction ---------- */
let drag = null;                     // { x, y, mode, moved }
const pointers = new Map();          // for pinch-zoom on touch
let pinchDist = 0;

canvas.addEventListener('contextmenu', e => e.preventDefault());

canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
  drag = { x: e.clientX, y: e.clientY, mode: (e.button === 2 || e.shiftKey) ? 'pan' : 'rotate', moved: 0 };
});

canvas.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (drag && pointers.size === 2) {                 // pinch zoom
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist) zoom(pinchDist / d);
    pinchDist = d;
    drag.moved += 10;
    return;
  }
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    camAnim = null;
    if (drag.mode === 'rotate') {
      cam.yaw += dx * 0.005;
      cam.pitch = Math.max(-1.45, Math.min(1.45, cam.pitch + dy * 0.005));
    } else {
      const k = cam.dist / (H * 0.95);               // move the same amount as the mouse on screen
      const r = camRight(), u = camUp();
      cam.tx -= (r.x * dx - u.x * dy) * k;
      cam.ty -= (r.y * dx - u.y * dy) * k;
      cam.tz -= (r.z * dx - u.z * dy) * k;
    }
    hideTooltip();
    return;
  }
  updateHover(e.clientX, e.clientY);
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (drag && drag.moved < 5) {                      // it was a click, not a drag
    updateHover(e.clientX, e.clientY);
    if (hovered) selectPlanet(hovered, true);
  }
  if (pointers.size === 0) drag = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => { if (!drag) { hovered = null; hideTooltip(); } });

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  camAnim = null;
  zoom(1 + e.deltaY * 0.0012);
}, { passive: false });

function zoom(factor) {
  cam.dist = Math.max(60, Math.min(3200, cam.dist * factor));
}

function updateHover(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const mx = clientX - rect.left, my = clientY - rect.top;
  let best = null;
  for (const pl of planets) {
    if (!pl.proj) continue;
    const d = Math.hypot(pl.proj.sx - mx, pl.proj.sy - my);
    if (d <= (pl.screenR || 4) + 5 && (!best || pl.proj.depth < best.proj.depth)) best = pl;
  }
  hovered = best;
  canvas.style.cursor = best ? 'pointer' : 'grab';
  if (best) showTooltip(best, mx, my); else hideTooltip();
}

const tooltip = document.getElementById('tooltip');
function showTooltip(pl, x, y) {
  tooltip.textContent = `${pl.mood.emoji} ${prettyDate(pl.date, { weekday: 'short', month: 'short', day: 'numeric' })}`;
  tooltip.style.left = `${x + 14}px`;
  tooltip.style.top = `${y + 14}px`;
  tooltip.hidden = false;
}
function hideTooltip() { tooltip.hidden = true; }

/* keyboard flying: WASD / arrows move, Q/E down/up */
const keys = new Set();
window.addEventListener('keydown', e => {
  if (e.target.closest('textarea, input')) return;
  keys.add(e.key.toLowerCase());
  if (e.key.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
function flyWithKeys() {
  if (!keys.size) return;
  const speed = cam.dist * 0.012;
  const f = camForwardFlat(), r = camRight();
  let mx = 0, mz = 0, my = 0;
  if (keys.has('w') || keys.has('arrowup')) { mx += f.x; mz += f.z; }
  if (keys.has('s') || keys.has('arrowdown')) { mx -= f.x; mz -= f.z; }
  if (keys.has('d') || keys.has('arrowright')) { mx += r.x; mz += r.z; }
  if (keys.has('a') || keys.has('arrowleft')) { mx -= r.x; mz -= r.z; }
  if (keys.has('e')) my += 1;
  if (keys.has('q')) my -= 1;
  if (mx || my || mz) {
    camAnim = null;
    cam.tx += mx * speed; cam.ty += my * speed; cam.tz += mz * speed;
  }
}

/* ---------- planet detail panel ---------- */
function selectPlanet(pl, fly) {
  selected = pl;
  if (fly) camAnim = { t: 0, from: { ...cam }, to: { ...cam, tx: pl.x, ty: pl.y, tz: pl.z, dist: 260 } };
  document.getElementById('panelDate').textContent = prettyDate(pl.date);
  document.getElementById('panelMood').textContent =
    `Planet mood: ${pl.mood.emoji} ${pl.mood.name} · You checked: ${pl.reportedMood.emoji} ${pl.reportedMood.name} · ${pl.entry.text.length} characters`;
  document.getElementById('panelText').textContent = pl.entry.text;
  document.getElementById('panelPlanet').style.background =
    `radial-gradient(circle at 35% 30%, hsl(${pl.accentHue},85%,90%), hsl(${pl.hue},70%,58%) 48%, hsl(${pl.hue},65%,18%))`;
  document.getElementById('panelOpenDay').onclick = e => {
    e.preventDefault();
    const url = `day.html?date=${pl.date}`;
    if (!window.open(url, `orbit-day-${pl.date}`, 'width=780,height=880')) location.href = url;
  };
  document.getElementById('diaryPanel').hidden = false;
}
function closePanel() {
  selected = null;
  document.getElementById('diaryPanel').hidden = true;
}
document.getElementById('closePanel').onclick = closePanel;

document.getElementById('resetView').onclick = () => {
  closePanel();
  camAnim = { t: 0, from: { ...cam }, to: { ...DEFAULT_CAM, yaw: cam.yaw } };
};
const spinBtn = document.getElementById('toggleSpin');
function paintSpin() {
  spinBtn.textContent = `Auto-rotate: ${autoSpin ? 'on' : 'off'}`;
  spinBtn.setAttribute('aria-pressed', String(autoSpin));
}
spinBtn.onclick = () => { autoSpin = !autoSpin; paintSpin(); };

/* ---------- resize (sharp on retina screens) ---------- */
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = W * DPR; canvas.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);

/* ---------- start ---------- */
resize();
buildUniverse();
paintSpin();
DiaryUI.init(date => {
  if (date.startsWith(String(year))) {
    buildUniverse();
    const born = planets.find(p => p.date === date);
    if (born) selectPlanet(born, true);
  }
});
window.addEventListener('storage', buildUniverse);

const focus = qs.get('focus');
if (focus) {
  const pl = planets.find(p => p.date === focus);
  if (pl) selectPlanet(pl, true);
}
requestAnimationFrame(frame);
