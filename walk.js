import * as THREE from "./lib/three.module.min.js";
import { Reflector } from "./lib/Reflector.js";

const stage = document.getElementById("stage");
const canvas = document.getElementById("view");
const loading = document.getElementById("loading");
const $ = id => document.getElementById(id);

// размеры из модели (метры): x — вправо, y — от входной двери к окнам
const W = 5.6, KW = 2.5, YB = 2.0, YT = 7.3, BX0 = 3.85, WX1 = 1.6;
const EYE = 1.55, SIT = 1.1, R = 0.17, CELL = 0.06;
const SPOTS = {
  corridor: { title: "Коридор", x: 2.85, y: 0.9, look: [2.4, 4.0] },
  kitchen:  { title: "Кухня",   x: 1.25, y: YB + 2.9, look: [0.5, YB + 0.4] },
  hall:     { title: "Зал",     x: KW + 0.6, y: YB + 0.6, look: [KW + 1.7, YT] },
  bath:     { title: "Ванная",  x: BX0 + 0.45, y: 0.75, look: [W, 1.25] }
};
const ROOM = (x, y) => y > YB ? (x < KW ? "Кухня" : "Зал") : x >= BX0 ? "Ванная" : x >= WX1 ? "Коридор" : "Гардеробная";

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe7f2);
const camera = new THREE.PerspectiveCamera(70, 1, 0.03, 60);
camera.rotation.order = "YXZ";

const player = { x: SPOTS.corridor.x, y: SPOTS.corridor.y, yaw: 0, pitch: 0, eye: EYE, eyeTo: EYE };
const yawTo = (dx, dy) => Math.atan2(-dx, dy);
player.yaw = yawTo(SPOTS.corridor.look[0] - player.x, SPOTS.corridor.look[1] - player.y);

/* ---------- загрузка квартиры ---------- */
let colliders = [], grid, gw, gh;
const floorMeshes = [];

async function load() {
  const [info, bin] = await Promise.all([
    fetch("walk/geo.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch("walk/geo.bin").then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
  ]);
  const arr = ([off, n]) => new Float32Array(bin, off, n);
  const geom = e => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(arr(e.pos), 3));
    if (e.uv) g.setAttribute("uv", new THREE.BufferAttribute(arr(e.uv), 2));
    if (e.nor) g.setAttribute("normal", new THREE.BufferAttribute(arr(e.nor), 3));
    return g;
  };
  const loader = new THREE.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  let done = 0;
  await Promise.all(["kitchen", "hall", "corr", "bath"].map(async z => {
    const t = await loader.loadAsync("walk/" + z + ".jpg");
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, aniso);
    const m = new THREE.Mesh(geom(info[z]), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
    scene.add(m);
    floorMeshes.push(m);
    loading.textContent = `Загружаю квартиру… ${++done} из 4`;
  }));

  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x6b5d4e, 2.2));
  const dir = new THREE.DirectionalLight(0xffffff, 0.8);
  dir.position.set(1, 3, 1);
  scene.add(dir);

  const col = c => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
  for (const e of info.extra) {
    let mat;
    if (e.kind === "emit") {
      const c = col(e.color);
      if (["led", "glow", "spotm", "shade"].includes(e.name)) c.setRGB(1, 0.95, 0.87, THREE.SRGBColorSpace);
      mat = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
    } else if (e.name === "mirror") {
      continue;
    } else if (e.name === "vase") {
      mat = new THREE.MeshStandardMaterial({ color: 0xdff0ee, roughness: 0.05, transparent: true, opacity: 0.35 });
    } else {
      const metal = e.name === "steel";
      mat = new THREE.MeshStandardMaterial({ color: col(e.color), roughness: metal ? 0.35 : 0.5, metalness: metal ? 0.35 : 0 });
    }
    scene.add(new THREE.Mesh(geom(e), mat));
  }

  // настоящее зеркало в ванной
  const mirror = new Reflector(new THREE.PlaneGeometry(0.5, 0.79), { textureWidth: 512, textureHeight: 800, color: 0xbbbbbb });
  mirror.position.set(W - 0.054, 1.495, -0.92);
  mirror.rotation.y = -Math.PI / 2;
  scene.add(mirror);

  colliders = info.colliders;
  buildGrid();
  drawMap();
  loading.hidden = true;
}

/* ---------- стены и поиск пути ---------- */
function blocked(x, y) {
  if (x < R || x > W - R || y < R || y > YT - R) return true;
  for (const [x0, y0, x1, y1] of colliders) {
    const dx = x - Math.max(x0, Math.min(x, x1));
    const dy = y - Math.max(y0, Math.min(y, y1));
    if (dx * dx + dy * dy < R * R) return true;
  }
  return false;
}
function buildGrid() {
  gw = Math.ceil(W / CELL); gh = Math.ceil(YT / CELL);
  grid = new Uint8Array(gw * gh);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) grid[j * gw + i] = blocked((i + 0.5) * CELL, (j + 0.5) * CELL) ? 1 : 0;
}
// поиск в ширину: путь до цели или до самой близкой к ней достижимой точки
function findPath(tx, ty) {
  const si = Math.floor(player.x / CELL), sj = Math.floor(player.y / CELL);
  const start = sj * gw + si;
  const prev = new Int32Array(gw * gh).fill(-1);
  prev[start] = start;
  const queue = [start];
  let best = start, bestD = Infinity;
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q], i = c % gw, j = (c / gw) | 0;
    const d = Math.hypot((i + 0.5) * CELL - tx, (j + 0.5) * CELL - ty);
    if (d < bestD) { bestD = d; best = c; }
    if (d < CELL) break;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= gw || b >= gh) continue;
      const n = b * gw + a;
      if (prev[n] >= 0 || grid[n] || (di && dj && (grid[j * gw + a] || grid[b * gw + i]))) continue;
      prev[n] = c;
      queue.push(n);
    }
  }
  const path = [];
  for (let c = best; c !== start; c = prev[c]) path.push([(c % gw + 0.5) * CELL, (((c / gw) | 0) + 0.5) * CELL]);
  path.reverse();
  // спрямляем путь, где нет препятствий
  const clear = (a, b) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.03);
    for (let k = 1; k <= n; k++) if (blocked(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)) return false;
    return true;
  };
  const out = [];
  let from = [player.x, player.y];
  for (let k = 0; k < path.length;) {
    let far = k;
    while (far + 1 < path.length && clear(from, path[far + 1])) far++;
    out.push(path[far]);
    from = path[far];
    k = far + 1;
  }
  return out;
}

/* ---------- метка на полу ---------- */
const marker = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.13, 32), new THREE.MeshBasicMaterial({ color: 0x8a6f52, transparent: true, opacity: 0.9 }));
marker.rotation.x = -Math.PI / 2;
marker.visible = false;
scene.add(marker);

/* ---------- управление ---------- */
const keys = new Set();
const stick = { x: 0, y: 0, id: null };
let route = [], routeLook = null, auto = null;

function stopAll() {
  route = []; routeLook = null; marker.visible = false;
  if (auto) { auto = null; $("auto").classList.remove("on"); }
}

const CODES = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
addEventListener("keydown", e => {
  if (!$("tour").classList.contains("on") || !CODES.includes(e.code)) return;
  e.preventDefault(); stopAll(); keys.add(e.code);
});
addEventListener("keyup", e => keys.delete(e.code));
addEventListener("blur", () => keys.clear());

let drag = null;
const ray = new THREE.Raycaster();
canvas.addEventListener("pointerdown", e => {
  if (drag) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false };
});
canvas.addEventListener("pointermove", e => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY;
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 8) drag.moved = true;
  if (!drag.moved) return;
  if (auto) stopAll();
  routeLook = null;
  const k = 2.6 / stage.clientHeight;
  player.yaw += dx * k;
  player.pitch = Math.max(-1.2, Math.min(1.35, player.pitch + dy * k));
});
canvas.addEventListener("pointerup", e => {
  if (!drag || e.pointerId !== drag.id) return;
  const tap = !drag.moved && performance.now() - drag.t < 500;
  drag = null;
  if (!tap || !grid) return;
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
  const hit = ray.intersectObjects(floorMeshes)[0];
  if (!hit) return;
  stopAll();
  route = findPath(hit.point.x, -hit.point.z);
  if (route.length) {
    const end = route[route.length - 1];
    marker.position.set(end[0], 0.012, -end[1]);
    marker.visible = true;
  }
});
canvas.addEventListener("pointercancel", () => drag = null);

// джойстик
const pad = $("stick"), knob = $("knob");
function stickMove(e) {
  const r = pad.getBoundingClientRect(), max = r.width / 2;
  let x = e.clientX - r.left - max, y = e.clientY - r.top - max;
  const d = Math.hypot(x, y);
  if (d > max) { x *= max / d; y *= max / d; }
  stick.x = x / max; stick.y = y / max;
  knob.style.transform = `translate(${x * 0.65}px, ${y * 0.65}px)`;
}
pad.addEventListener("pointerdown", e => { e.preventDefault(); stopAll(); stick.id = e.pointerId; pad.setPointerCapture(e.pointerId); stickMove(e); });
pad.addEventListener("pointermove", e => { if (e.pointerId === stick.id) stickMove(e); });
for (const ev of ["pointerup", "pointercancel"])
  pad.addEventListener(ev, () => { stick.id = null; stick.x = stick.y = 0; knob.style.transform = ""; });

function goTo(key) {
  const s = SPOTS[key];
  route = findPath(s.x, s.y);
  routeLook = s.look;
  marker.visible = false;
}
for (const [key, s] of Object.entries(SPOTS)) {
  const b = document.createElement("button");
  b.textContent = s.title;
  b.onclick = () => { if (!grid) return; stopAll(); goTo(key); };
  $("rooms").appendChild(b);
}

$("sit").onclick = () => {
  player.eyeTo = player.eyeTo === EYE ? SIT : EYE;
  $("sit").textContent = player.eyeTo === EYE ? "Присесть" : "Встать";
};
$("up").onclick = () => { stopAll(); player.pitch = player.pitch > 0.6 ? 0 : 0.95; };
$("auto").onclick = () => {
  if (auto) { stopAll(); return; }
  if (!grid) return;
  stopAll();
  auto = { list: ["kitchen", "hall", "bath", "corridor"], i: 0, wait: 0, t: 0, yaw: 0 };
  $("auto").classList.add("on");
  goTo(auto.list[0]);
};
$("full").onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (stage.requestFullscreen) stage.requestFullscreen();
  else stage.classList.toggle("max"); // iPhone
};

/* ---------- карта ---------- */
const map = $("map"), mc = map.getContext("2d");
const MS = map.width / (W + 0.2);
const mapBase = document.createElement("canvas");
const mx = x => (x + 0.1) * MS, my = y => map.height - (y + 0.1) * MS;
function drawMap() {
  mapBase.width = map.width; mapBase.height = map.height;
  const c = mapBase.getContext("2d");
  c.fillStyle = "rgba(255,255,255,.9)";
  c.fillRect(0, 0, map.width, map.height);
  c.fillStyle = "#8d8072";
  for (const [x0, y0, x1, y1] of colliders)
    c.fillRect(mx(x0), my(y1), Math.max(1, (x1 - x0) * MS), Math.max(1, (y1 - y0) * MS));
  c.fillStyle = "#332c24";
  c.font = `600 ${Math.round(MS * 0.34)}px system-ui, sans-serif`;
  c.textAlign = "center";
  c.fillText("Кухня", mx(1.3), my(YB + 3.6));
  c.fillText("Зал", mx(KW + 1.5), my(YB + 4.2));
  c.fillText("Ванная", mx(BX0 + 0.85), my(0.55));
}
function drawPlayer() {
  mc.clearRect(0, 0, map.width, map.height);
  mc.drawImage(mapBase, 0, 0);
  mc.save();
  mc.translate(mx(player.x), my(player.y));
  mc.rotate(-player.yaw);
  mc.fillStyle = "rgba(224,138,0,.35)";
  mc.beginPath(); mc.moveTo(0, 0); mc.arc(0, 0, MS * 0.9, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); mc.fill();
  mc.fillStyle = "#e08a00";
  mc.beginPath(); mc.arc(0, 0, MS * 0.16, 0, Math.PI * 2); mc.fill();
  mc.restore();
}

/* ---------- кадр ---------- */
function move(dx, dy) {
  // двигаемся по осям отдельно, чтобы скользить вдоль стен
  if (!blocked(player.x + dx, player.y)) player.x += dx;
  if (!blocked(player.x, player.y + dy)) player.y += dy;
}
const turn = (to, k) => {
  const d = Math.atan2(Math.sin(to - player.yaw), Math.cos(to - player.yaw));
  player.yaw += d * Math.min(1, k);
  return Math.abs(d);
};

function update(dt) {
  const f = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) - stick.y;
  const s = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
  // стрелки и джойстик вбок поворачивают, A и D — шаг в сторону
  let t = (keys.has("ArrowLeft") ? 1 : 0) - (keys.has("ArrowRight") ? 1 : 0);
  if (Math.abs(stick.x) > 0.2) t -= stick.x * 0.9;
  player.yaw += t * 1.9 * dt;
  const v = 1.35 * dt / Math.max(1, Math.hypot(f, s));
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  if (f || s) move((-sin * f + cos * s) * v, (cos * f + sin * s) * v);

  if (route.length) {
    const [tx, ty] = route[0];
    const dx = tx - player.x, dy = ty - player.y, d = Math.hypot(dx, dy);
    const step = 1.15 * dt;
    if (!drag && d > 0.15) turn(yawTo(dx, dy), 4 * dt);
    player.pitch += (0 - player.pitch) * Math.min(1, 3 * dt);
    if (d <= step) { player.x = tx; player.y = ty; route.shift(); if (!route.length) marker.visible = false; }
    else { player.x += dx / d * step; player.y += dy / d * step; }
  } else if (routeLook) {
    if (turn(yawTo(routeLook[0] - player.x, routeLook[1] - player.y), 4 * dt) < 0.02) {
      routeLook = null;
      if (auto) { auto.wait = 7; auto.t = 0; auto.yaw = player.yaw; }
    }
  } else if (auto) {
    // осматриваемся в комнате: по сторонам и на потолок
    auto.t += dt; auto.wait -= dt;
    player.yaw = auto.yaw + Math.sin(auto.t / 7 * Math.PI * 2) * 0.7;
    player.pitch = Math.max(0, Math.sin((auto.t - 3.5) / 3.5 * Math.PI)) * 0.75;
    if (auto.wait <= 0) { auto.i = (auto.i + 1) % auto.list.length; goTo(auto.list[auto.i]); }
  }
  player.eye += (player.eyeTo - player.eye) * Math.min(1, 6 * dt);
}

let sw = 0, sh = 0;
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h || (w === sw && h === sh)) return;
  sw = w; sh = h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 82 : 68; // на узком экране телефона обзор шире по вертикали
  camera.updateProjectionMatrix();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if ($("tour").classList.contains("on") && grid) {
    resize();
    update(dt);
    camera.position.set(player.x, player.eye, -player.y);
    camera.rotation.set(player.pitch, player.yaw, 0);
    renderer.render(scene, camera);
    drawPlayer();
    $("where").textContent = ROOM(player.x, player.y);
  }
  requestAnimationFrame(frame);
}

window.tour = { player, findPath, blocked, SPOTS, goTo };
load().catch(err => { loading.textContent = "Не удалось загрузить квартиру. Обновите страницу."; console.error(err); });
requestAnimationFrame(frame);
