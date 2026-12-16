// Fixed full-screen 3D robot: a ceramic customer service assistant with a headset and a bank card.
// Decoupled from the page: it reads scroll and pointer, and listens to window 'robot' events:
//   {mode:'eyes'|'listen'|'think'|'ask'|'lock'|'handover'|'no'|'progress'|'quote'}
//   {card:'blocked'|'active'}   {progress: 0..1, label:'30'}
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const weak = (navigator.hardwareConcurrency || 8) <= 4 && window.innerWidth < 900;

const canvas = document.getElementById('robot');
const loading = document.getElementById('robot-loading');

/* ---------- Camera states ---------- */
const STATES = [
  // intro
  { cx: 0, cz: 11.6, cy: 1.1, ly: 0.55, lx: -0.1, rx: 0.35, yaw: -0.42, hy: -0.6, hp: 0.16, hr: 0.22 },
  // demo
  { cx: -1.9, cz: 6.9, cy: 1.95, ly: 1.72, lx: -0.3, rx: 1.6, yaw: 0.35, hy: 0.25, hp: 0.04, hr: 0 },
  // inside
  { cx: 0, cz: 9.2, cy: 1.4, ly: 1.0, lx: 0, rx: 0, yaw: -0.15, hy: -0.1, hp: 0.08, hr: 0.05 },
  // tests
  { cx: 1.2, cz: 9.6, cy: 1.6, ly: 1.3, lx: -0.1, rx: 0, yaw: -0.55, hy: -0.3, hp: 0.06, hr: 0 },
  // tickets (demo mirrored)
  { cx: 1.9, cz: 6.9, cy: 1.95, ly: 1.72, lx: 0.55, rx: 1.6, yaw: -0.35, hy: -0.25, hp: 0.04, hr: 0 },
];
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- Gradient texture ---------- */
function ringTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createConicGradient(200 * Math.PI / 180, 256, 256);
  [['#3EF2B0', 0], ['#2EE6C9', 0.18], ['#4FA8FF', 0.34], ['#8B5CF6', 0.5], ['#4FA8FF', 0.66], ['#2EE6C9', 0.82], ['#3EF2B0', 1]]
    .forEach(([col, s]) => grad.addColorStop(s, col));
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function roundedRectPath(w, h, r) {
  const p = new THREE.Path();
  const x = -w / 2, y = -h / 2;
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y);
  return p;
}
function remapUV(geo) {
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  const w = b.max.x - b.min.x, h = b.max.y - b.min.y;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - b.min.x) / w, (pos.getY(i) - b.min.y) / h);
  uv.needsUpdate = true;
  return geo;
}
function frame(ow, oh, or, iw, ih, ir, depth, bevel) {
  const s = roundedRectShape(ow, oh, or);
  s.holes.push(roundedRectPath(iw, ih, ir));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 16 });
  return remapUV(g);
}

/* ---------- Face canvas ---------- */
const FACE = document.createElement('canvas');
FACE.width = FACE.height = 512;
const fx = FACE.getContext('2d');
const faceTex = new THREE.CanvasTexture(FACE);
faceTex.colorSpace = THREE.SRGBColorSpace;

const face = { mode: 'eyes', prev: null, alpha: 1, blink: 1, nextBlink: 0, blinkStart: -1, progress: 0, progressShown: 0, label: '' };

function glow() { fx.fillStyle = '#fff'; fx.strokeStyle = '#fff'; fx.shadowBlur = 18; fx.shadowColor = '#fff'; }
function eyes(sq = 1) {
  fx.beginPath(); fx.ellipse(196, 262, 30, 38 * sq, 0, 0, Math.PI * 2); fx.fill();
  fx.beginPath(); fx.ellipse(316, 252, 30, 38 * sq, 0, 0, Math.PI * 2); fx.fill();
}
const DRAW = {
  eyes(t) { eyes(face.blink); },
  listen(t) {
    eyes(face.blink);
    for (let i = 0; i < 3; i++) {
      const a = 0.25 + 0.75 * Math.max(0, Math.sin(t * 5 - i * 0.9));
      fx.globalAlpha *= 1; fx.save(); fx.globalAlpha = fx.globalAlpha * a;
      fx.beginPath(); fx.arc(220 + i * 36, 352, 9 + 4 * a, 0, Math.PI * 2); fx.fill(); fx.restore();
    }
  },
  think(t) {
    for (let i = 0; i < 3; i++) {
      const y = 256 - 22 * Math.max(0, Math.sin(t * 6 - i * 0.8));
      fx.beginPath(); fx.arc(176 + i * 80, y, 26, 0, Math.PI * 2); fx.fill();
    }
  },
  ask() { fx.font = '360px "Arial Black", Arial, sans-serif'; fx.textAlign = 'center'; fx.textBaseline = 'middle'; fx.fillText('?', 256, 276); },
  lock() {
    fx.lineWidth = 26; fx.lineCap = 'round';
    fx.beginPath(); fx.arc(256, 220, 62, Math.PI, 0); fx.lineTo(318, 260); fx.moveTo(194, 260); fx.lineTo(194, 220); fx.stroke();
    roundRect(162, 252, 188, 140, 26); fx.fill();
  },
  handover() {
    fx.lineWidth = 26; fx.lineCap = 'round';
    const r = 100;
    fx.beginPath(); fx.arc(256, 256, r, Math.PI * 1.1, Math.PI * 1.85); fx.stroke();
    fx.beginPath(); fx.arc(256, 256, r, Math.PI * 0.1, Math.PI * 0.85); fx.stroke();
    arrowHead(256 + r * Math.cos(Math.PI * 1.85), 256 + r * Math.sin(Math.PI * 1.85), Math.PI * 1.85 + Math.PI / 2);
    arrowHead(256 + r * Math.cos(Math.PI * 0.85), 256 + r * Math.sin(Math.PI * 0.85), Math.PI * 0.85 + Math.PI / 2);
  },
  no() {
    fx.lineWidth = 28;
    fx.beginPath(); fx.arc(256, 256, 120, 0, Math.PI * 2); fx.stroke();
    fx.beginPath(); fx.moveTo(171, 171); fx.lineTo(341, 341); fx.stroke();
  },
  progress() {
    fx.lineWidth = 10;
    fx.strokeRect(96, 300, 320, 52);
    fx.fillRect(108, 312, 296 * face.progressShown, 28);
    fx.font = '120px "Arial Black", Arial, sans-serif'; fx.textAlign = 'center'; fx.textBaseline = 'alphabetic';
    fx.fillText(face.label || '--', 256, 268);
  },
  quote() { fx.font = '560px "Arial Black", Arial, sans-serif'; fx.textAlign = 'center'; fx.textBaseline = 'alphabetic'; fx.fillText('“', 256, 560); },
};
function roundRect(x, y, w, h, r) {
  fx.beginPath(); fx.moveTo(x + r, y); fx.arcTo(x + w, y, x + w, y + h, r); fx.arcTo(x + w, y + h, x, y + h, r);
  fx.arcTo(x, y + h, x, y, r); fx.arcTo(x, y, x + w, y, r); fx.closePath();
}
function arrowHead(x, y, ang) {
  fx.save(); fx.translate(x, y); fx.rotate(ang);
  fx.beginPath(); fx.moveTo(0, -34); fx.lineTo(30, 6); fx.lineTo(-30, 6); fx.closePath(); fx.fill(); fx.restore();
}
function drawFace(t) {
  fx.save();
  fx.shadowBlur = 0; fx.globalAlpha = 1;
  fx.fillStyle = '#000'; fx.fillRect(0, 0, 512, 512);
  glow();
  if (face.prev && face.alpha < 1) { fx.globalAlpha = 1 - face.alpha; DRAW[face.prev](t); }
  fx.globalAlpha = face.alpha; DRAW[face.mode](t);
  fx.restore();
  faceTex.needsUpdate = true;
}
function setMode(m) {
  if (!DRAW[m] || m === face.mode) return;
  face.prev = face.mode; face.mode = m; face.alpha = reduce ? 1 : 0;
}

/* ---------- Scene ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (e) {
  if (loading) loading.textContent = '';
  throw e;
}
renderer.setPixelRatio(weak ? 1 : Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = !weak;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.9;

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

scene.add(new THREE.HemisphereLight(0xf7f3ff, 0xd8d2e0, 0.7));
const key = new THREE.DirectionalLight(0xfff7f0, 1.7);
key.position.set(-3, 5, 4);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.radius = 6;
key.shadow.bias = -0.0005;
Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 20 });
scene.add(key);
const rim = new THREE.DirectionalLight(0xf0f4ff, 1.2); rim.position.set(4, 2, -4); scene.add(rim);
const fill = new THREE.PointLight(0x8B5CF6, 1.8, 6); fill.position.set(-3.2, 1.2, 0.6); scene.add(fill);
const fill2 = new THREE.PointLight(0x3EF2B0, 0.9, 5); fill2.position.set(2.6, 0.4, 1.4); scene.add(fill2);

/* ---------- Materials ---------- */
const M = {
  shell: new THREE.MeshPhysicalMaterial({ color: 0xefedf2, roughness: 0.38, clearcoat: 0.45, clearcoatRoughness: 0.3 }),
  light: new THREE.MeshPhysicalMaterial({ color: 0xf9f8fb, roughness: 0.34, clearcoat: 0.45, clearcoatRoughness: 0.3 }),
  joint: new THREE.MeshStandardMaterial({ color: 0x1b1820, roughness: 0.55, metalness: 0.3 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x100c14, roughness: 0.6, metalness: 0.2 }),
  pedestal: new THREE.MeshStandardMaterial({ color: 0x2A0E2E, roughness: 0.9 }),
};
const ringTex = ringTexture();
M.ring = new THREE.MeshPhysicalMaterial({ map: ringTex, emissive: 0xffffff, emissiveMap: ringTex, emissiveIntensity: 0.22, roughness: 0.5, clearcoat: 0.35 });
M.card = M.ring.clone();
M.screen = new THREE.MeshPhysicalMaterial({ color: 0x050407, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0xffffff, emissiveMap: faceTex, emissiveIntensity: 1.6 });

function mesh(geo, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}
const RB = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 4, r);
const sphere = r => new THREE.SphereGeometry(r, 24, 16);
const cyl = (r, h) => new THREE.CylinderGeometry(r, r, h, 24);
function rod(a, b, r, mat, parent) {
  const v = new THREE.Vector3().subVectors(b, a);
  const m = mesh(cyl(r, v.length()), mat, 0, 0, 0, parent);
  m.position.copy(a).addScaledVector(v, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize());
  return m;
}

const robot = new THREE.Group();
scene.add(robot);
const body = new THREE.Group();
robot.add(body);

// Pedestal
const ped = mesh(new THREE.BoxGeometry(1.7, 1.6, 1.7), M.pedestal, 0, -2.22, 0, robot);
ped.castShadow = false;

// Legs
const legs = [];
[-1, 1].forEach(side => {
  const g = new THREE.Group(); g.position.set(side * 0.3, -0.66, 0); body.add(g);
  mesh(sphere(0.15), M.joint, 0, 0, 0, g);
  mesh(RB(0.34, 0.46, 0.38, 0.1), M.shell, 0, -0.32, 0, g);
  mesh(sphere(0.1), M.joint, 0, -0.6, 0, g);
  mesh(RB(0.38, 0.14, 0.52, 0.06), M.light, 0, -0.7, 0.06, g);
  legs.push(g);
});

// Torso
mesh(RB(0.9, 0.22, 0.7, 0.08), M.joint, 0, -0.56, 0, body);
mesh(RB(1.22, 1.12, 0.92, 0.24), M.shell, 0, 0.0, 0, body);
mesh(RB(0.78, 0.58, 0.12, 0.06), M.light, 0, 0.06, 0.44, body);
[[0x3EF2B0, -0.16], [0x4FA8FF, 0], [0x8B5CF6, 0.16]].forEach(([c, x]) => {
  mesh(sphere(0.035), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2 }), x, -0.1, 0.51, body);
});
[-1, 1].forEach(s => mesh(RB(0.045, 0.32, 0.04, 0.015), M.dark, s * 0.47, 0.06, 0.45, body));

// Neck
mesh(cyl(0.16, 0.28), M.joint, 0, 0.64, 0, body);

// Arms
const arms = [];
[-1, 1].forEach(side => {
  const sh = new THREE.Group(); sh.position.set(side * 0.74, 0.34, 0); sh.rotation.z = side * 0.16; body.add(sh);
  mesh(sphere(0.16), M.joint, 0, 0, 0, sh);
  mesh(RB(0.3, 0.46, 0.3, 0.1), M.shell, 0, -0.3, 0, sh);
  mesh(sphere(0.12), M.joint, 0, -0.58, 0, sh);
  const fa = new THREE.Group(); fa.position.set(0, -0.58, 0); fa.rotation.x = -0.35; sh.add(fa);
  mesh(RB(0.27, 0.4, 0.27, 0.09), M.shell, 0, -0.24, 0, fa);
  mesh(RB(0.3, 0.22, 0.32, 0.08), M.light, 0, -0.52, 0.02, fa);
  mesh(RB(0.08, 0.14, 0.1, 0.035), M.light, side * -0.17, -0.48, 0.1, fa);
  arms.push({ sh, fa, side });
});

// Bank card in the right hand (viewer's right: side 1)
const cardG = new THREE.Group();
const rightFa = arms[1].fa;
cardG.position.set(-0.08, -0.72, 0.26);
cardG.rotation.set(0.55, -0.35, 0.18);
rightFa.add(cardG);
const cardMats = [M.light, M.light, M.light, M.light, M.card, M.light];
mesh(RB(0.86, 0.54, 0.025, 0.05), cardMats, 0, 0, 0, cardG);
mesh(RB(0.14, 0.11, 0.01, 0.02), new THREE.MeshStandardMaterial({ color: 0xd8c08a, metalness: 0.8, roughness: 0.3 }), -0.26, 0.06, 0.016, cardG);
for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(0.12, 0.025, 0.006), M.dark, -0.27 + i * 0.16, -0.14, 0.016, cardG);

// Head
const head = new THREE.Group();
head.position.y = 0.78;
body.add(head);
const H = 0.71;
mesh(RB(1.5, 1.42, 1.3, 0.2), M.shell, 0, H, 0, head);
mesh(RB(1.28, 1.14, 0.9, 0.12), M.dark, 0, H, -0.32, head);
for (let i = 0; i < 26; i++) {
  const onTop = i >= 16;
  const bar = mesh(new THREE.BoxGeometry(onTop ? 0.03 : 0.18, 0.03, onTop ? 0.18 : 0.03), M.dark, 0, 0, 0, head);
  if (onTop) bar.position.set(-0.45 + (i - 16) * 0.1, H + 0.715, -0.2 + ((i % 2) * 0.12));
  else bar.position.set(-0.4 + (i % 4) * 0.27, H - 0.35 + Math.floor(i / 4) * 0.17, -0.78);
}
const ring = mesh(frame(1.5, 1.44, 0.3, 1.08, 1.02, 0.2, 0.1, 0.03), M.ring, 0, H, 0.6, head);
mesh(frame(1.08, 1.02, 0.2, 0.94, 0.88, 0.14, 0.06, 0), M.light, 0, H, 0.62, head);
const screenGeo = remapUV(new THREE.ShapeGeometry(roundedRectShape(0.9, 0.84, 0.14), 16));
mesh(screenGeo, M.screen, 0, H, 0.66, head).castShadow = false;
[-1, 1].forEach(s => {
  const e = mesh(cyl(0.22, 0.18), M.shell, s * 0.8, H, 0, head); e.rotation.z = Math.PI / 2;
  const c = mesh(cyl(0.14, 0.06), M.dark, s * 0.91, H, 0, head); c.rotation.z = Math.PI / 2;
});
// Headset: band over the skull and a boom mic from the left ear
const band = mesh(new THREE.TorusGeometry(0.9, 0.04, 12, 48, Math.PI), M.dark, 0, H + 0.02, 0, head);
band.castShadow = true;
const p0 = new THREE.Vector3(-0.93, H - 0.08, 0.08);
const p1 = new THREE.Vector3(-0.93, H - 0.3, 0.42);
const p2 = new THREE.Vector3(-0.6, H - 0.4, 0.78);
rod(p0, p1, 0.025, M.dark, head);
rod(p1, p2, 0.025, M.dark, head);
mesh(sphere(0.07), M.dark, p2.x, p2.y, p2.z, head);
mesh(sphere(0.022), new THREE.MeshStandardMaterial({ color: 0x3EF2B0, emissive: 0x3EF2B0, emissiveIntensity: 2.5 }), p2.x + 0.03, p2.y + 0.02, p2.z + 0.06, head);

/* ---------- Card state ---------- */
const cardWhite = new THREE.Color(0xffffff), cardGrey = new THREE.Color(0x9a96a0);
const card = { target: 0, v: 0 };
let nod = -1;

window.addEventListener('robot', e => {
  const d = e.detail || {};
  if (d.mode) demoMode = d.mode;
  if (d.card === 'blocked') { card.target = 1; nod = performance.now(); }
  if (d.card === 'active') card.target = 0;
  if (typeof d.progress === 'number') { face.progress = d.progress; face.label = d.label ?? face.label; }
});
let demoMode = 'listen';

/* ---------- Input ---------- */
const pointer = { x: 0, y: 0, sx: 0, sy: 0, active: true };
window.addEventListener('pointermove', e => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  pointer.active = !(e.target.closest && e.target.closest('.chat, .dw'));
}, { passive: true });

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

/* ---------- Loop ---------- */
let sp = window.scrollY / window.innerHeight;
let first = true;
const clock = new THREE.Clock();

function sectionMode(p) {
  const i = Math.round(p);
  return [face.mode === 'eyes' ? 'eyes' : 'eyes', demoMode, 'eyes', 'progress', 'quote'][Math.max(0, Math.min(4, i))];
}

function tick() {
  requestAnimationFrame(tick);
  if (document.hidden) return;
  const t = clock.getElapsedTime();
  const now = performance.now();
  const small = window.innerWidth < 900;

  // Scroll state
  const target = Math.max(0, Math.min(4, window.scrollY / window.innerHeight));
  sp = reduce ? Math.round(target) : sp + (target - sp) * 0.08;
  const i0 = Math.floor(sp), i1 = Math.min(4, i0 + 1), k = ease(sp - i0);
  const A = STATES[i0], B = STATES[i1];
  const S = {};
  for (const key of Object.keys(A)) S[key] = lerp(A[key], B[key], k);
  if (small) { S.cz = Math.max(S.cz * 1.25, 12.5); S.rx = 0; S.lx = 0; S.cx *= 0.4; S.ly = Math.min(S.ly, 1.1); }

  // Pointer
  if (!reduce && pointer.active) { pointer.sx += (pointer.x - pointer.sx) * 0.06; pointer.sy += (pointer.y - pointer.sy) * 0.06; }
  else { pointer.sx += (0 - pointer.sx) * 0.06; pointer.sy += (0 - pointer.sy) * 0.06; }
  const px = reduce ? 0 : pointer.sx, py = reduce ? 0 : pointer.sy;

  camera.position.set(S.cx + px * 0.25, S.cy - py * 0.1, S.cz);
  camera.lookAt(S.lx, S.ly, 0);
  robot.position.x = S.rx;
  body.rotation.y = S.yaw + px * 0.12;

  // Head
  let nodP = 0;
  if (nod > 0) {
    const nk = (now - nod) / 500;
    if (nk >= 1) nod = -1; else nodP = Math.sin(nk * Math.PI) * 0.12;
  }
  const idle = reduce ? 0 : 1;
  head.rotation.y = S.hy + px * 0.45;
  head.rotation.x = S.hp + py * 0.18 + Math.sin(t * 0.9) * 0.02 * idle + nodP;
  head.rotation.z = S.hr + Math.sin(t * 0.7) * 0.02 * idle;
  body.position.y = Math.sin(t * 1.4) * 0.02 * idle;
  arms.forEach(a => {
    a.sh.rotation.x = Math.sin(t * 1.4 + a.side) * 0.05 * idle;
    a.fa.rotation.x = -0.35 + Math.sin(t * 1.4 + a.side) * 0.06 * idle;
  });

  // Card colour
  card.v += (card.target - card.v) * (reduce ? 1 : 0.06);
  M.card.color.copy(cardWhite).lerp(cardGrey, card.v);
  M.card.emissiveIntensity = 0.22 * (1 - card.v * 0.8);

  // Face
  setMode(sectionMode(sp));
  let redraw = first;
  if (face.alpha < 1) { face.alpha = Math.min(1, face.alpha + 0.05); redraw = true; }
  if (!reduce && (face.mode === 'eyes' || face.mode === 'listen')) {
    if (!face.nextBlink) face.nextBlink = t + 2.5 + Math.random() * 3;
    if (t >= face.nextBlink && face.blinkStart < 0) face.blinkStart = t;
    if (face.blinkStart >= 0) {
      const bk = (t - face.blinkStart) / 0.18;
      face.blink = bk >= 1 ? 1 : 1 - 0.9 * Math.sin(bk * Math.PI);
      if (bk >= 1) { face.blinkStart = -1; face.nextBlink = t + 2.5 + Math.random() * 3; }
      redraw = true;
    }
  }
  if (face.mode === 'listen' || face.mode === 'think') redraw = true;
  if (face.mode === 'progress') {
    const d = face.progress - face.progressShown;
    if (Math.abs(d) > 0.001) { face.progressShown += reduce ? d : d * 0.15; redraw = true; }
  }
  if (redraw) drawFace(t);

  renderer.render(scene, camera);
  if (first) {
    first = false;
    canvas.classList.add('ready');
    if (loading) loading.classList.add('done');
  }
}
drawFace(0);
requestAnimationFrame(tick);
