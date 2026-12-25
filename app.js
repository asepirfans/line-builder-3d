import * as T from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { RoomEnvironment } from './lib/RoomEnvironment.js';
import * as M from './model.js';
import { itemMesh, railMesh, railBom, build, exact, clean, expand, patch, PROMPT, REFINE } from './parts.js';
import * as C from './cad.js';
import { PRESETS } from './presets.js';
import { zip, dxf } from './export.js';

const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const KEY = 'line-builder-v1';
let doc, models = {}, unit = 'm', sel = null, active = '', tab = 'lib', past = [], future = [], step = 10, stock = 6000;
const f = v => M.fmt(v, unit), n = v => M.num(v, unit);
const line = () => doc.lines.find(l => l.id === active) || doc.lines[0];
const find = id => { for (const l of doc.lines) { const i = l.items.find(i => i.id === id); if (i) return { i, l, list: l.items }; } const i = doc.free.find(i => i.id === id); return i && { i, l: null, list: doc.free }; };
const hostOf = i => i.mode === 'top' && find(i.host)?.i;
const isHost = i => i.mode !== 'top' && (M.CATALOG[i.type]?.host);

const mkJig = (k, o = {}) => { const p = M.JIGS[k]; return mkItem('jig', { name: p.n, L: p.d[0], W: p.d[1], H: p.d[2], jig: { ...p.j }, ...o }); };
// ---------- dokumen contoh
const mkLine = (o = {}) => ({ id: M.uid(), name: 'Line A', x: -2500, z: 0, rot: 0, len: 5000, w: 600, h: 850, rail: 'roller', speed: 12, items: [], ...o });
function mkItem(type, o = {}) { const c = M.CATALOG[type]; return { id: M.uid(), type, name: c.n, mode: c.mode, L: c.d[0], W: c.d[1], H: c.d[2], ct: c.ct || 0, flip: c.flip || 0, gap: c.gap || 0, at: 0, side: 1, x: 0, z: 0, rot: 0, ...o }; }
const TPL = {
  kosong: () => ({ room: { w: 12000, d: 8000 }, lines: [mkLine()], free: [] }),
  dasar() { const d = TPL.kosong(), l = d.lines[0], t = mkItem('mejajig', { bare: 1 }); l.items.push(t, mkItem('operator', { at: 750 })); d.free.push(mkJig('pcb', { host: t.id, x: -770 }), mkJig('tutup', { host: t.id, x: -320 }), mkJig('poros', { host: t.id, x: 140 }), mkItem('rak', { x: 0, z: -2300 }), mkItem('pallet', { x: 3700, z: 0 })); return d; },
  packing() {
    const l = mkLine({ x: -6000, len: 12000, name: 'Line packing', rail: 'belt' }), k = mkItem('mejakerja', { at: 9000 });
    l.items.push(mkItem('mejajig', { at: 500 }), mkItem('robot', { at: 3400 }), mkItem('vision', { at: 5400 }), mkItem('oven', { at: 6500, ct: 32 }), k, mkItem('operator', { at: 1200 }), mkItem('operator', { at: 9500 }), mkItem('operator', { at: 11300 }));
    return { room: { w: 18000, d: 9000 }, lines: [l], free: [mkItem('monitor', { host: l.items[0].id, x: -700, z: -260 }), mkItem('printer', { host: k.id, x: 520, z: 100 }), mkItem('pallet', { x: 7300, z: 0 }), mkItem('pallet', { x: -7300, z: 1300 }), mkItem('rak', { x: -3500, z: -2600 }), mkItem('rak', { x: -1500, z: -2600 }), mkItem('panel', { x: 1500, z: -2700 })] };
  },
  remote() { // line tes remote: 4 jig di satu meja, conveyor lanjut ke packing
    usePreset('jigremote'); const l = mkLine({ x: -3500, len: 7000, name: 'Line tes remote', rail: 'belt', w: 400 }), t = mkItem('mejajig', { bare: 1, at: 1000, name: 'Meja tes' }), k = mkItem('mejakerja', { at: 4500, name: 'Meja packing' }); l.items.push(t, k, mkItem('operator', { at: 1400 }), mkItem('operator', { at: 2300 }), mkItem('operator', { at: 5000 }));
    const p = PRESETS.jigremote; return { room: { w: 12000, d: 8000 }, lines: [l], free: [-750, -250, 250, 750].map((x, i) => ({ ...mkItem('kotak'), type: 'foto', model: 'jigremote', mode: 'top', name: `Jig tes remote ${i + 1}`, L: p.L, W: p.W, H: p.H, host: t.id, x, z: 150 })).concat(mkItem('printer', { host: k.id, x: 520, z: 100 }), mkItem('pallet', { x: 4600, z: 0 })) };
  },
  el() {
    const a = mkLine({ x: -4000, z: -1500, len: 6000 }), b = mkLine({ name: 'Line B', x: 2300, z: 4800, rot: 90, len: 6000 });
    a.items.push(mkItem('mejajig', { at: 1000 }), mkItem('press', { at: 4000 }), mkItem('operator', { at: 1700 }));
    b.items.push(mkItem('vision', { at: 1500 }), mkItem('mejakerja', { at: 3400 }), mkItem('operator', { at: 3900 }));
    return { room: { w: 14000, d: 12000 }, lines: [a, b], free: [mkItem('panel', { x: -3500, z: -3500 }), mkItem('pallet', { x: 4000, z: 4000, rot: 90 })] };
  },
};

// ---------- 3D
const cv = $('#cv'), gl = new T.WebGLRenderer({ canvas: cv, antialias: true });
gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap; gl.toneMapping = T.ACESFilmicToneMapping; gl.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new T.Scene(), cam = new T.PerspectiveCamera(35, 1, .05, 400), ctl = new OrbitControls(cam, cv), world = new T.Group(), draft = new T.Group(), prods = new T.Group();
world.scale.setScalar(.001); draft.scale.setScalar(.001); prods.scale.setScalar(.001); scene.add(world, draft, prods);
scene.environment = new T.PMREMGenerator(gl).fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .55;
const sun = new T.DirectionalLight('#fff4e6', 2.3); sun.position.set(-6, 14, 9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; scene.add(sun, sun.target);
ctl.enableDamping = false; ctl.maxPolarAngle = Math.PI / 2 - .02;
let dirty = true, view = '3d'; const redraw = () => { dirty = true; }; ctl.addEventListener('change', redraw); addEventListener('redraw', redraw);
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; };
const cache = new Map(); let labels = [], meshes = [];

const flat = (w, d, c, y) => { const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshStandardMaterial({ color: c, roughness: .9 })); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; return m; };
function strokes(pts, c) { const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3)); return new T.LineSegments(g, new T.LineBasicMaterial({ color: c })); }
let extras = [];
function bodyFor(i, l) {
  const wh = l ? l.h : 850, k = JSON.stringify([i.type, i.model, i.L, i.W, i.H, wh, i.jig, i.bare, i.jig && i.name]); let c = cache.get(i.id);
  if (!c || c.k !== k) cache.set(i.id, c = { k, g: itemMesh(i, models[i.model], wh) });
  c.g.rotation.y = i.flip ? Math.PI : 0; return c.g;
}
function outline(L, H, W) { const o = strokes([], '#ff4f00'); o.geometry = new T.EdgesGeometry(new T.BoxGeometry(L + 16, H + 16, W + 16)); o.position.y = H / 2; o.material.depthTest = false; o.renderOrder = 9; return o; }
function draw() {
  for (const e of extras) { e.geometry?.dispose(); e.material?.dispose(); } extras = []; world.clear(); labels = []; meshes = [];
  const dark = isDark(), ink = dark ? '#f0f1f2' : '#0c0d0e', R = doc.room, ex = o => (extras.push(o), o);
  scene.background = new T.Color(dark ? '#141517' : '#e9eaec');
  world.add(ex(flat(R.w, R.d, dark ? '#3a3d41' : '#c6c9cc', -1)));
  const g1 = []; for (let x = -Math.floor(R.w / 2000) * 1000; x <= R.w / 2; x += 1000) g1.push([x, 1, -R.d / 2], [x, 1, R.d / 2]); for (let z = -Math.floor(R.d / 2000) * 1000; z <= R.d / 2; z += 1000) g1.push([-R.w / 2, 1, z], [R.w / 2, 1, z]);
  world.add(ex(strokes(g1, dark ? '#4c5055' : '#adb1b5')));
  const place = (o, ref, H, L, W) => { o.userData.ref = ref; meshes.push(o); if (sel && (ref.id ? sel.id === ref.id : sel.rail === ref.rail && sel.line === ref.line)) o.add(ex(outline(L, H, W))); return o; };
  const itemG = (i, l) => { const g = new T.Group(); g.add(bodyFor(i, l)); place(g, { id: i.id }, i.H, i.L, i.W); for (const t of doc.free) if (t.mode === 'top' && t.host === i.id) { const q = itemG(t, l); q.position.set(t.x, i.H, t.z); q.rotation.y = t.rot * Math.PI / 180; g.add(q); } return g; };
  for (const l of doc.lines) {
    const G = new T.Group(); G.position.set(l.x, 0, l.z); G.rotation.y = l.rot * Math.PI / 180; world.add(G);
    let front = l.w / 2, back = l.w / 2;
    for (const s of M.segments(l)) {
      const L = s.e - s.s, o = s.rail ? place(new T.Group().add(railMesh(L, l)), { rail: s.k, line: l.id }, l.h, L, l.w) : itemG(s.item, l);
      o.position.x = (s.s + s.e) / 2; G.add(o); if (s.item) { front = Math.max(front, s.item.W / 2); back = Math.max(back, s.item.W / 2); }
    }
    for (const i of l.items) if (i.mode === 'side') { const o = itemG(i, l), z = M.sideZ(l, i); o.position.set(i.at + i.L / 2, 0, z); G.add(o); if (z > 0) front = Math.max(front, z + i.W / 2); else back = Math.max(back, i.W / 2 - z); }
    // garis lantai kuning
    const p = 350, w = 60, y0 = front + 900, y1 = -back - p, X0 = -p, X1 = l.len + p;
    for (const [cx, cz, a, b] of [[l.len / 2, y0, X1 - X0, w], [l.len / 2, y1, X1 - X0, w]]) { const m = ex(flat(a, b, '#f0b400', 2)); m.position.set(cx, 2, cz); G.add(m); }
    // garis dimensi
    const z = front + 260, zt = z + 330, y = 6, pts = [], lab = (a, b, z, t, cls) => labels.push({ G, a: new T.Vector3(a, y, z), b: new T.Vector3(b, y, z), t, cls });
    for (const s of M.segments(l)) { pts.push([s.s, y, z], [s.e, y, z], [s.s, y, z - 80], [s.s, y, z + 80], [s.e, y, z - 80], [s.e, y, z + 80]); lab(s.s, s.e, z, f(s.e - s.s), s.rail ? '' : 'i'); }
    pts.push([0, y, zt], [l.len, y, zt], [0, y, zt - 80], [0, y, zt + 80], [l.len, y, zt - 80], [l.len, y, zt + 80]); lab(0, l.len, zt, f(l.len), 't');
    G.add(ex(strokes(pts, ink)));
  }
  for (const i of doc.free) if (i.mode !== 'top') { const o = itemG(i); o.position.set(i.x, 0, i.z); o.rotation.y = i.rot * Math.PI / 180; world.add(o); }
  const r = Math.max(R.w, R.d) / 1700; Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 60 }); sun.shadow.camera.updateProjectionMatrix(); sun.position.set(-r * .45, r * 1.3 + 4, r * .8);
  $('#lab').innerHTML = labels.map(q => `<b class="${q.cls}">${esc(q.t)}</b>`).join(''); labels.forEach((q, k) => { q.el = $('#lab').children[k]; q.w = q.el.offsetWidth; });
  redraw();
}
const v1 = new T.Vector3(), v2 = new T.Vector3();
function putLabels() {
  const W = cv.clientWidth, H = cv.clientHeight, used = [];
  for (const q of [...labels].reverse()) {
    q.G.updateWorldMatrix(true, false); v1.copy(q.a).applyMatrix4(q.G.matrixWorld).project(cam); v2.copy(q.b).applyMatrix4(q.G.matrixWorld).project(cam);
    const x = (v1.x + v2.x + 2) / 4 * W, y = (2 - v1.y - v2.y) / 4 * H, len = Math.hypot((v1.x - v2.x) * W, (v1.y - v2.y) * H) / 2;
    const hit = used.some(u => Math.abs(u[0] - x) < (u[2] + q.w) / 2 + 2 && Math.abs(u[1] - y) < 23), ok = v1.z < 1 && v2.z < 1 && !hit && (q.cls === 't' || len > q.w * .7);
    q.el.style.visibility = ok ? '' : 'hidden'; if (ok) { used.push([x, y, q.w]); q.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; }
  }
}
let looking = false; // mode lihat dekat: tarikan memutar kamera, barang tidak ikut bergeser
function focus(id) { // kamera mendekat dari atas supaya tidak terhalang operator
  world.updateMatrixWorld(true); // barang bisa baru saja ditambah dan belum sempat digambar
  const o = meshes.find(m => m.userData.ref.id === id); if (!o) return; const i = find(id).i, w = new T.Vector3(), b = new T.Box3().setFromObject(o); o.getWorldPosition(w);
  if (isHost(i)) { b.min.y = w.y + i.H / 1000 - .05; b.max.y = b.min.y + .3; } setView('3d', b, new T.Vector3(-.3, .85, 1).normalize()); looking = true; toast('Geser buat muter kamera. Klik Pas layar buat balik.'); }
function setView(v, box, look) {
  looking = false; view = v; document.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (!box) { box = new T.Box3(); for (const p of M.footprints(doc)) { box.expandByPoint(v1.set(p.x0 / 1000, 0, p.z0 / 1000)); box.expandByPoint(v1.set(p.x1 / 1000, 1.5, p.z1 / 1000 + .7)); } }
  const c = box.getCenter(new T.Vector3()), s = box.getSize(new T.Vector3()), a = cam.aspect;
  cam.fov = v === '3d' ? 35 : 3; const t = Math.tan(cam.fov * Math.PI / 360);
  const dir = look || (v === 'top' ? new T.Vector3(0, 1, .0001) : v === 'front' ? new T.Vector3(0, .0001, 1) : new T.Vector3(-.42, .62, 1).normalize());
  // jarak supaya semua sudut kotak masuk frame
  const q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(dir, new T.Vector3(), new T.Vector3(0, 1, 0))).invert(); let d = 0;
  for (let k = 0; k < 8; k++) { v2.set(k & 1 ? s.x / 2 : -s.x / 2, k & 2 ? s.y / 2 : -s.y / 2, k & 4 ? s.z / 2 : -s.z / 2).applyQuaternion(q); d = Math.max(d, v2.z + Math.max(Math.abs(v2.x) / a, Math.abs(v2.y) * (v === 'top' ? 1.3 : 1.12)) / t * 1.08); }
  cam.near = v === '3d' ? .05 : d / 10; cam.far = v === '3d' ? 400 : d + 200; cam.updateProjectionMatrix();
  ctl.enableRotate = v === '3d'; ctl.mouseButtons.LEFT = v === '3d' ? T.MOUSE.ROTATE : T.MOUSE.PAN; ctl.touches.ONE = v === '3d' ? T.TOUCH.ROTATE : T.TOUCH.PAN;
  ctl.target.copy(c); cam.position.copy(c).addScaledVector(dir, d); ctl.update(); redraw();
}
let sized = false;
const rs = new ResizeObserver(() => { const w = cv.parentElement.clientWidth, h = cv.parentElement.clientHeight; if (!w || !h) return; gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (!sized && doc) { sized = true; setView('3d'); } redraw(); });

// ---------- simulasi aliran (5x waktu nyata)
let playing = 0;
function simFrame(now) {
  const t = (now - playing) / 1000 * 5; prods.clear();
  for (const l of doc.lines) {
    const q = M.timing(l), G = new T.Group(); G.position.set(l.x, 0, l.z); G.rotation.y = l.rot * Math.PI / 180; prods.add(G);
    for (let k = Math.max(0, Math.ceil((t - q.lead) / q.takt)); k * q.takt <= t && G.children.length < 80; k++) {
      const a = t - k * q.takt, j = q.pts.findIndex(p => p[0] >= a); if (j < 1) continue; const [t0, x0] = q.pts[j - 1], [t1, x1] = q.pts[j], x = x0 + (x1 - x0) * (a - t0) / (t1 - t0);
      const s = M.segments(l)[j - 1]; if (s.item && (s.item.model || s.item.type === 'kotak' || s.item.bare)) continue;
      const w = Math.min(260, l.w * .5), m = build([{ s: 'box', p: [0, 80, 0], d: [w, 160, w * .8], c: '#cda06a', m: 'matte', rd: 5 }, { s: 'box', p: [0, 161, 0], d: [w, 3, 40], c: '#e6cfa6', m: 'plastic' }]);
      m.position.set(x, l.h + (s.item?.type === 'mejajig' ? 50 : 4), 0); G.add(m);
    }
  }
  redraw();
}
function simInfo() {
  const l = line(), q = M.timing(l), b = $('#simbox'); b.hidden = !playing; if (!playing) return;
  b.textContent = `${l.name}: ${Math.floor(q.perHour)} pcs/jam, lead time ${Math.round(q.lead)} dtk. ${q.worst ? `Bottleneck ${q.worst.name} (${q.worst.ct} dtk).` : ''} Tampil 5× waktu nyata.`;
}
gl.setAnimationLoop(now => { if (playing) simFrame(now); if (dirty) { dirty = false; gl.render(scene, cam); putLabels(); } });

// ---------- perubahan data
let tt; function toast(msg, act, fn) { const t = $('#toast'), b = t.querySelector('button'); t.firstChild.textContent = msg; b.hidden = !act; b.textContent = act || ''; b.onclick = () => { t.style.display = 'none'; fn(); }; t.style.display = 'flex'; clearTimeout(tt); tt = setTimeout(() => t.style.display = 'none', act ? 9000 : 4500); }
let full = false;
function save() { try { localStorage.setItem(KEY, JSON.stringify({ doc, models, unit })); full = false; } catch { if (!full) toast('Penyimpanan browser penuh. Simpan proyek sebagai JSON supaya aman.'); full = true; } }
function tidy() { // meja mengikuti tinggi rel; barang di atas meja selalu duduk di meja atau turun ke lantai
  for (const l of doc.lines) for (const i of l.items) if (i.mode === 'inline' && M.CATALOG[i.type]?.flush) i.H = l.h;
  for (const i of doc.free) if (i.mode === 'top') { const h = hostOf(i); if (!h) { i.mode = 'free'; const p = spot(i); i.x = p[0]; i.z = p[1]; continue; } M.edgeSnap(h, i); }
}
// fn boleh mengembalikan pesan error: perubahan dibatalkan utuh
function act(fn, soft) {
  const prev = JSON.stringify(doc), e = fn();
  if (e && !soft) { doc = JSON.parse(prev); toast(e); refresh(); return false; }
  if (e) toast(e); tidy(); if (JSON.stringify(doc) !== prev) { past.push(prev); if (past.length > 100) past.shift(); future = []; } refresh(); return true;
}
function refresh() { if (sel?.id && !find(sel.id)) sel = null; if (sel && sel.rail !== undefined && !M.segments(doc.lines.find(l => l.id === sel.line) || line()).some(s => s.k === sel.rail)) sel = null; if (!doc.lines.some(l => l.id === active)) active = doc.lines[0].id; draw(); ruler(); panel(); simInfo(); save(); $('#undo').disabled = !past.length; $('#redo').disabled = !future.length; }
function time(a, b) { if (!a.length) return; b.push(JSON.stringify(doc)); doc = JSON.parse(a.pop()); refresh(); }
function select(s, go) { sel = s; if (s?.line) active = s.line; else if (s?.id) { const q = find(s.id), h = q?.l || (hostOf(q.i) && find(q.i.host).l); if (h) active = h.id; } if (s && go) tab = 'prop'; draw(); ruler(); panel(); if (go) $('#body').scrollTop = 0; simInfo(); }

const hits = (r, skip) => M.footprints(doc).some(q => q.id !== skip && Math.min(r.x1, q.x1) > Math.max(r.x0, q.x0) && Math.min(r.z1, q.z1) > Math.max(r.z0, q.z0));
function spot(i) { const R = doc.room, l = line(), c = M.toWorld(l, l.len / 2, 0); let best = [0, 0], bd = 1e9; const q = i.rot % 180, w = q ? i.W : i.L, d = q ? i.L : i.W;
  for (let x = -R.w / 2 + w / 2 + 100; x <= R.w / 2 - w / 2; x += 250) for (let z = -R.d / 2 + d / 2 + 100; z <= R.d / 2 - d / 2; z += 250) { const dd = Math.hypot(x - c[0], z - c[1] - 1); if (dd < bd && !hits({ x0: x - w / 2 - 100, x1: x + w / 2 + 100, z0: z - d / 2 - 100, z1: z + d / 2 + 100 }, i.id)) { bd = dd; best = [Math.round(x), Math.round(z)]; } }
  return best; }
function putMode(i, mode, side) { // pindahkan barang ke tempat lain; kembalikan error kalau tidak muat
  const old = find(i.id), l = old?.l || line(); let at = null, h = null;
  if (mode === 'inline' || mode === 'side') { at = M.fit(l, mode === 'inline' ? 'inline' : side, i.L, i.mode === 'inline' || i.mode === 'side' ? i.at : 0, i.id); if (at === null) return `${i.name} butuh ${f(i.L)}, ruang kosong terpanjang ${f(M.biggest(l, mode === 'inline' ? 'inline' : side, i.id))}.`; }
  let ts = null;
  if (mode === 'top') { const s0 = sel?.id && sel.id !== i.id && find(sel.id)?.i, s = s0 && (hostOf(s0) || s0), hs = [...new Set([hostOf(i), s, ...l.items.filter(q => i.jig && q.type === 'mejajig'), ...l.items, ...doc.free])].filter(q => q && q.id !== i.id && isHost(q)); if (!hs.length) return 'Belum ada meja. Tambah meja dulu.';
    for (h of hs) if (ts = M.topSpot(doc, h, i)) break; if (!ts) return `Nggak ada meja yang masih muat ${dims(i.L, i.W, i.H)}.`; }
  if (old) old.list.splice(old.list.indexOf(i), 1);
  i.mode = mode; i.side = side || i.side; if (at !== null) i.at = at;
  if (mode === 'top') { i.host = h.id; [i.x, i.z] = ts; if (h.type === 'mejajig' && (i.jig || i.model)) h.bare = 1; }
  if (mode === 'free') [i.x, i.z] = spot(i);
  (mode === 'inline' || mode === 'side' ? l.items : doc.free).push(i); return '';
}
function add(i) {
  const l = line();
  if (i.mode === 'inline') {
    const r = sel?.rail !== undefined && sel.line === l.id && M.segments(l).find(s => s.k === sel.rail), at = M.fit(l, 'inline', i.L, r ? r.s : 0);
    if (at === null) { const g = M.gaps(l, 'inline').find(g => g[1] === l.len), need = i.L - (g ? g[1] - g[0] : 0); return toast(`${i.name} butuh ${f(i.L)}, sisa rel terpanjang ${f(M.biggest(l, 'inline'))}.`, `Panjangkan line ${f(need)}`, () => act(() => { const e = M.setLineLen(l, l.len + need, f); if (e) return e; i.at = l.len - i.L; l.items.push(i); sel = { id: i.id }; })); }
    i.at = at; return act(() => { l.items.push(i); sel = { id: i.id }; });
  }
  act(() => { let e = putMode(i, i.mode, i.side); if (e && i.model) e = putMode(i, 'free'); if (!e) sel = { id: i.id }; return e; });
}
function del() { if (!sel?.id) return; act(() => { const q = find(sel.id); q.list.splice(q.list.indexOf(q.i), 1); sel = null; }); }
function dup() { if (!sel?.id) return; const q = find(sel.id).i, c = { ...structuredClone(q), id: M.uid() }; if (c.mode === 'top') act(() => { const p = M.topSpot(doc, find(c.host).i, c); if (!p) return 'Mejanya udah penuh.'; [c.x, c.z] = p; doc.free.push(c); sel = { id: c.id }; }); else add(c); }

// ---------- tarik di 3D
const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0)), ptr = new T.Vector2(); let drag = null;
const aim = e => { const r = cv.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(ptr, cam); };
function pick(e) { aim(e); const h = ray.intersectObjects(meshes, true).find(h => !h.object.isLineSegments); if (!h) return null; let o = h.object; while (!o.userData.ref) o = o.parent; return { ref: o.userData.ref, pt: h.point }; }
const same = (a, b) => a && b && (a.id ? a.id === b.id : a.rail === b.rail && a.line === b.line);
const snap = v => Math.round(v / step) * step;
function magnet(rects, id, dx, dz) { // rapatkan sisi ke sisi benda lain kalau jaraknya < 80 mm
  let bx = 80, bz = 80, ax = 0, az = 0; for (const p of rects) for (const q of M.footprints(doc)) { if (id(q)) continue;
    const zz = Math.min(p.z1, q.z1) + dz - Math.max(p.z0, q.z0) > -200, xx = Math.min(p.x1, q.x1) + dx - Math.max(p.x0, q.x0) > -200;
    if (zz) for (const d of [q.x0 - p.x1 - dx, q.x1 - p.x0 - dx, q.x0 - p.x0 - dx, q.x1 - p.x1 - dx]) if (Math.abs(d) < bx) { bx = Math.abs(d); ax = d; }
    if (xx) for (const d of [q.z0 - p.z1 - dz, q.z1 - p.z0 - dz, q.z0 - p.z0 - dz, q.z1 - p.z1 - dz]) if (Math.abs(d) < bz) { bz = Math.abs(d); az = d; } }
  return [Math.round(dx + ax), Math.round(dz + az)]; }
cv.addEventListener('pointerdown', e => {
  if (e.button || !e.isPrimary) return; const h = pick(e); drag = { h, x: e.clientX, y: e.clientY, was: same(sel, h?.ref) };
  const can = h && (drag.was || (h.ref.id && e.pointerType === 'mouse')) && view !== 'front' && !looking; if (!can) return;
  ctl.enabled = false; cv.setPointerCapture(e.pointerId); plane.constant = -h.pt.y; drag.on = true; drag.prev = JSON.stringify(doc);
  const q = h.ref.id ? find(h.ref.id) : null, l = q ? q.l : doc.lines.find(l => l.id === h.ref.line); drag.i0 = structuredClone(q?.i || { x: l.x, z: l.z }); drag.fp = M.footprints(doc).filter(p => q ? p.id === q.i.id : p.line === l.id);
});
cv.addEventListener('pointermove', e => {
  if (!drag?.on || !e.isPrimary) return; if (!drag.go && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
  if (!drag.go) { drag.go = true; if (!drag.was) select(drag.h.ref); } drag.e = e;
  if (!drag.raf) drag.raf = requestAnimationFrame(() => { if (!drag?.on) return; drag.raf = 0; moveTo(drag.e); draw(); ruler(); });
});
function moveTo(e) {
  aim(e); const p = ray.ray.intersectPlane(plane, new T.Vector3()); if (!p) return; const dx = (p.x - drag.h.pt.x) * 1000, dz = (p.z - drag.h.pt.z) * 1000, i0 = drag.i0, ref = drag.h.ref;
  if (!ref.id) { const l = doc.lines.find(l => l.id === ref.line), [a, b] = magnet(drag.fp, q => q.line === l.id, snap(i0.x + dx) - i0.x, snap(i0.z + dz) - i0.z); l.x = i0.x + a; l.z = i0.z + b; return; }
  const { i, l } = find(ref.id);
  if (l) { const [a] = M.turn(dx, dz, (360 - l.rot) % 360); if (i.mode === 'side') { const c = M.toLine(l, p.x * 1000, p.z * 1000)[1], s = c > 0 ? 1 : -1; if (s !== i.side && Math.abs(c) > l.w / 2 && M.fit(l, s, i.L, i.at, i.id) !== null) { i.side = s; i.flip = i.flip ? 0 : 1; } } const at = M.fit(l, i.mode === 'inline' ? 'inline' : i.side, i.L, snap(i0.at + a), i.id, 60); if (at !== null) i.at = at; }
  else if (i.mode === 'top') { const h = find(i.host), r = ((h.l ? h.l.rot : h.i.rot) + (0)) % 360, [a, b] = M.turn(dx, dz, (360 - r) % 360); i.x = snap(i0.x + a); i.z = snap(i0.z + b); tidy(); }
  else { const [a, b] = magnet(drag.fp, q => q.id === i.id, snap(i0.x + dx) - i0.x, snap(i0.z + dz) - i0.z); i.x = i0.x + a; i.z = i0.z + b; }
}
function up(e) { if (!drag) return; const d = drag; drag = null; ctl.enabled = true; if (d.raf) cancelAnimationFrame(d.raf);
  if (d.go) { if (JSON.stringify(doc) !== d.prev) { past.push(d.prev); future = []; } return refresh(); }
  if (e.type === 'pointerup' && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) select(d.h?.ref || null, true); }
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
function nudge(k, big) { const q = sel?.id && find(sel.id); if (!q) return; const s = big ? 100 : step, i = q.i, d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[k]; if (!d) return;
  act(() => { if (q.l) { const at = M.fit(q.l, i.mode === 'inline' ? 'inline' : i.side, i.L, i.at + (d[0] || -d[1]), i.id); if (at !== null) i.at = at; } else { i.x += d[0]; i.z += d[1]; } }); }
addEventListener('keydown', e => {
  if (e.key === 'Escape') { $('#menu div').hidden = true; return; }
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (c && k === 'z') { e.preventDefault(); e.shiftKey ? time(future, past) : time(past, future); } else if (c && k === 'y') { e.preventDefault(); time(future, past); } else if (c && k === 'd') { e.preventDefault(); dup(); }
  else if (c) return; else if (k === 'delete' || k === 'backspace') del(); else if (k === 'r') spin(); else if (k.startsWith('arrow') && (e.target === cv || e.target.closest('#track') || e.target === document.body) && sel?.id) { e.preventDefault(); nudge(e.key, e.shiftKey); }
});
function spin() { const q = sel?.id && find(sel.id); if (q) act(() => { if (q.l) q.i.flip = q.i.flip ? 0 : 1; else q.i.rot = (q.i.rot + 90) % 360; }); }

// ---------- penggaris
function ruler() {
  const l = line(), sg = M.segments(l), r = M.railTotal(l), bad = M.check(doc, f), pc = v => v / l.len * 100 + '%';
  $('#lines').innerHTML = doc.lines.length > 1 ? doc.lines.map(q => `<button data-l="${q.id}" class="${q === l ? 'on' : ''}">${esc(q.name)}</button>`).join('') : '';
  $('#eq').innerHTML = `${esc(f(l.len))}<span>total</span>= ${esc(f(l.len - r))}<span>barang</span>+ ${esc(f(r))}<span>rel</span>`;
  $('#ok').textContent = bad.length ? `${bad.length} masalah, cek panel` : 'Pas, selisih 0 mm'; $('#ok').className = bad.length ? 'bad' : '';
  const fo = document.activeElement?.dataset?.s;
  $('#track').innerHTML = sg.map((s, k) => `<button data-s="${k}" ${s.rail ? '' : `data-i="${s.item.id}"`} class="${s.rail ? '' : 'b '}${same(sel, s.rail ? { rail: s.k, line: l.id } : { id: s.item.id }) ? 'sel' : ''}" style="left:${pc(s.s)};width:${pc(s.e - s.s)}" title="${esc((s.rail ? 'Rel ' + (s.k + 1) : s.item.name) + ' ' + f(s.e - s.s))}"><b>${esc(f(s.e - s.s))}</b>${s.rail ? 'Rel ' + (s.k + 1) : esc(s.item.name)}</button>`).join('');
  if (fo !== undefined) $(`#track [data-s="${fo}"]`)?.focus();
  const w = $('#track').clientWidth || 600, maj = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000].find(s => l.len / s * 64 < w) || 100000; let h = '';
  for (let x = 0; x <= l.len; x += maj / 10) { const m = x % maj === 0; h += `<i class="${m ? 'M' : ''}" style="left:${pc(x)}"></i>`; if (m && (l.len - x) / l.len * w > 44) h += `<span style="left:${pc(x)}">${esc(f(x))}</span>`; }
  $('#ticks').innerHTML = h;
}
let rd = null; $('#track').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; const l = line(), s = M.segments(l)[b.dataset.s]; if (s.rail) { rd = null; return select({ rail: s.k, line: l.id }, true); }
  select({ id: s.item.id }, true); rd = { x: e.clientX, at: s.item.at, id: s.item.id, prev: JSON.stringify(doc) }; $('#track').setPointerCapture(e.pointerId); });
$('#track').addEventListener('pointermove', e => { if (!rd) return; const q = find(rd.id), d = (e.clientX - rd.x) / $('#track').clientWidth * q.l.len; if (Math.abs(e.clientX - rd.x) < 3 && !rd.go) return; rd.go = 1; const at = M.fit(q.l, 'inline', q.i.L, snap(rd.at + d), rd.id, 60); if (at !== null && at !== q.i.at) { q.i.at = at; draw(); ruler(); } });
const rup = () => { if (rd?.go && JSON.stringify(doc) !== rd.prev) { past.push(rd.prev); future = []; refresh(); } rd = null; }; $('#track').addEventListener('pointerup', rup); $('#track').addEventListener('pointercancel', rup);
$('#track').addEventListener('click', e => { const b = e.detail === 0 && e.target.closest('button'); if (b) { const s = M.segments(line())[b.dataset.s]; select(s.rail ? { rail: s.k, line: line().id } : { id: s.item.id }, true); $(`#track [data-s="${b.dataset.s}"]`)?.focus(); } });
$('#lines').onclick = e => { const b = e.target.closest('button'); if (b) { active = b.dataset.l; sel = null; draw(); ruler(); panel(); simInfo(); } };

// ---------- panel
const inp = (id, lab, v, dis) => `<label>${lab}<input id="${id}" value="${esc(v)}" autocomplete="off" ${dis ? 'disabled' : ''}></label>`;
const opt = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}" ${k == v ? 'selected' : ''}>${esc(t)}</option>`).join('');
const thumbs = {}; let photos = [], job = null, form = { name: '', L: '', W: '', H: '', note: '' }, ai = null, aiState = 'wait';
function shot(key, g) { // gambar mini untuk katalog
  if (thumbs[key]) return thumbs[key]; const s = new T.Scene(); s.environment = scene.environment; s.add(g); const L = new T.DirectionalLight('#fff', 2.2); L.position.set(-2, 4, 3); s.add(L);
  const b = new T.Box3().setFromObject(g), c = b.getCenter(new T.Vector3()), r = b.getSize(new T.Vector3()).length() / 2, k = new T.PerspectiveCamera(28, 4 / 3, r / 50, r * 20); k.position.copy(c).add(new T.Vector3(-.5, .45, 1).normalize().multiplyScalar(r * 3.7)); k.lookAt(c);
  const rt = new T.WebGLRenderTarget(240, 180, { samples: 4 }); rt.texture.colorSpace = T.SRGBColorSpace; gl.setRenderTarget(rt); gl.setClearColor(0, 0); gl.clear(); gl.render(s, k);
  const px = new Uint8Array(240 * 180 * 4); gl.readRenderTargetPixels(rt, 0, 0, 240, 180, px); gl.setRenderTarget(null); rt.dispose();
  const c2 = document.createElement('canvas'); c2.width = 240; c2.height = 180; const x = c2.getContext('2d'), im = x.createImageData(240, 180); const enc = v => 255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);
  for (let y = 0; y < 180; y++) for (let q = 0; q < 240; q++) { const a = ((179 - y) * 240 + q) * 4, d = (y * 240 + q) * 4, al = px[a + 3]; for (let j = 0; j < 3; j++) im.data[d + j] = enc(px[a + j] / 255); im.data[d + 3] = al; }
  x.putImageData(im, 0, 0); return thumbs[key] = c2.toDataURL(); }
const dims = (L, W, H) => `${n(L)} × ${n(W)} × ${n(H)} ${unit}`;
const jigLib = () => `<div class="lib">${Object.entries(PRESETS).map(([k, m]) => `<button data-preset="${k}"><img alt="" src="${shot('p' + k, exact(build(m.parts), m.L, m.W, m.H))}"><span>${esc(m.name)}<br><small>${esc(dims(m.L, m.W, m.H))}</small></span></button>`).join('')}${Object.entries(M.JIGS).map(([k, p]) => `<button data-jig="${k}"><img alt="" src="${shot('j' + k, itemMesh(mkJig(k), null, 850))}"><span>${esc(p.n)}<br><small>${esc(dims(...p.d))}</small></span></button>`).join('')}</div>`;
function tableMap(h, on) { // denah meja dari atas, sesuai skala. Bawah = sisi depan
  const t = M.tops(doc, h.id), fs = h.L / 27; return `<svg class="map" viewBox="${-h.L / 2 - 8} ${-h.W / 2 - 8} ${h.L + 16} ${h.W + 16}" role="img" aria-label="Denah ${esc(h.name)}"><rect class="tb" x="${-h.L / 2}" y="${-h.W / 2}" width="${h.L}" height="${h.W}"/>${t.map(i => { const [w, d] = M.tapak(i); return `<g data-sel="${i.id}" class="${i.id === on ? 'on' : ''}"><rect x="${i.x - w / 2}" y="${i.z - d / 2}" width="${w}" height="${d}"/><text x="${i.x}" y="${i.z}" font-size="${Math.min(fs, w / (n(w) + n(d)).length / .62)}">${n(w)}×${n(d)}</text></g>`; }).join('')}</svg>`; }
function jigForm(i) { const j = i.jig, s = M.jigSpace(i), ck = (id, t, v) => `<label class="ck"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}>${t}</label>`;
  return `<h2>Bentuk jig</h2><div class="g g2"><label>Bentuk sarang<select id="jshape">${opt(M.SHAPES, j.shape)}</select></label><label>Klem<select id="jclamp">${opt({ 0: 'Tanpa klem', 1: '1 di kiri', 2: 'Kiri + kanan', 4: '4 sudut' }, j.clamp)}</select></label>${inp('jnx', 'Jumlah ke samping', j.nx)}${inp('jnz', 'Jumlah ke belakang', j.nz)}${inp('jpx', `${s.round ? j.shape === 'hex' ? 'Lebar kunci produk' : 'Diameter produk' : 'Panjang produk'} (${unit})`, n(j.px))}${s.round ? '' : inp('jpz', `${j.shape === 'v' ? 'Diameter poros' : 'Lebar produk'} (${unit})`, n(j.pz))}${['v', 'rata'].includes(j.shape) ? '' : inp('jgap', `Celah sarang (${unit})`, n(j.gap))}</div>
<p class="dim">Isi ${j.nx * j.nz} produk per jig. Ukuran produk maksimal di jig ini ${s.round ? f(Math.max(0, Math.min(s.maxX, s.maxZ))) : `${n(Math.max(0, s.maxX))} × ${f(Math.max(0, s.maxZ))}`}.</p>
<div class="cks">${ck('jpins', 'Pin lokasi', j.pins)}${ck('jlid', 'Tutup tes', j.lid)}${ck('jrotary', 'Dudukan putar', j.rotary)}${ck('jprod', 'Tampilkan produk', j.prod)}</div>
<div class="g g2"><label>Warna jig<input type="color" id="jc" value="${j.c}"></label><label>Warna produk<input type="color" id="jpc" value="${j.pc}"></label></div>`; }
// ---------- layout dari gambar CAD
let mode = 'obj', shots = [], plan = null, cadNote = '';
const KIND = () => ({ rel: 'Rel / conveyor', ...Object.fromEntries(Object.entries(M.CATALOG).map(([k, c]) => [k, c.n])), ruang: 'Batas ruangan', skip: 'Abaikan' });
function planMap() { const e = C.extent(plan.rects), w = e.x1 - e.x0, d = e.z1 - e.z0, p = Math.max(w, d) * .02, fs = Math.max(w, d) / 32;
  return `<svg class="map plan" viewBox="${e.x0 - p} ${e.z0 - p} ${w + 2 * p} ${d + 2 * p}" role="img" aria-label="Denah hasil baca">${plan.rects.map((r, k) => r.kind === 'skip' ? '' : `<g class="${r.kind}" data-row="${k}"><rect x="${r.x0}" y="${r.z0}" width="${r.x1 - r.x0}" height="${r.z1 - r.z0}" style="stroke-width:${p / 8}"/>${r.kind === 'ruang' ? '' : `<text x="${(r.x0 + r.x1) / 2}" y="${(r.z0 + r.z1) / 2}" font-size="${fs}">${k + 1}</text>`}</g>`).join('')}</svg>`; }
function cadPanel() {
  if (plan) { const e = C.extent(plan.rects), est = plan.rects.filter(r => r.est && r.kind !== 'skip').length;
    return `<h2>Cek hasil baca</h2><p class="dim">${esc(plan.file ? 'Ukuran diambil langsung dari koordinat gambar.' : 'Dibaca AI dari screenshot. Cocokkan dulu sama gambar aslinya.')}</p>${planMap()}
${plan.memo ? `<div class="warn">${esc(plan.memo)}</div>` : ''}<div class="g">${plan.dxf ? `<label>Satuan di gambar<select id="cunit">${opt({ 1: 'mm', 10: 'cm', 1000: 'meter', 25.4: 'inci', 304.8: 'kaki' }, plan.k)}</select></label>` : ''}${inp('cw', `Lebar total kiri ke kanan (${unit})`, n(e.x1 - e.x0), !!plan.dxf)}</div>
<p class="dim">${plan.dxf ? 'Kalau lebar totalnya aneh, ganti satuannya.' : 'Kalau lebar total diganti, semua benda ikut diskala.'}${est ? ` ${est} benda bertanda ~ ${plan.dxf ? 'jenisnya masih tebakan.' : 'ukurannya perkiraan dari skala, bukan dari angka di gambar.'}` : ''}</p>
${plan.rects.some(r => r.kind === 'rel') ? '' : '<div class="warn">Nggak ada rel di gambar ini. Pilih satu benda sebagai Rel, atau sambungkan mesin yang berjajar secara otomatis.<div class="row" style="margin:10px 0 0"><button data-do="autorel">Bikin rel otomatis</button></div></div>'}${est > 3 && plan.dxf ? '<div class="row"><button data-do="skipest">Abaikan semua yang ~</button></div>' : ''}<div class="rows">${plan.rects.map((r, k) => `<div data-k="${k}"><b>${k + 1}</b><span>${esc(r.name || KIND()[r.kind])}<br><small>${r.est ? '~ ' : ''}${esc(`${n(r.x1 - r.x0)} × ${n(r.z1 - r.z0)} ${unit}`)}</small></span><select id="ck${k}" aria-label="Jenis benda ${k + 1}">${opt(KIND(), r.kind)}</select></div>`).join('')}</div>
<div class="row" style="margin-top:14px"><button data-do="cadx">Ulang</button><button class="go" data-do="cadok">Jadikan 3D</button></div>`; }
  return `<h2>Layout CAD jadi 3D</h2><p class="dim">Dari ZWCAD, AutoCAD, atau sejenisnya. Paling presisi pakai file aslinya.</p>
<label id="drop">${shots.length ? 'Tambah screenshot perbesaran' : 'Pilih, tarik, atau tempel file di sini'}<br><span class="dim">File .dwg, .dxf, atau screenshot JPG / PNG (maksimal 4)</span><input id="cf" type="file" accept=".dxf,.dwg,image/jpeg,image/png,image/webp" multiple></label>
<div class="th">${shots.map((p, k) => `<button data-rms="${k}" aria-label="Hapus screenshot ${k + 1}"><img alt="Screenshot ${k + 1}" src="${p.url}"></button>`).join('')}</div>
<div class="g"><label>Catatan (opsional)<textarea id="cnote" rows="2" placeholder="Misal: panjang conveyor 12 m, satuan mm">${esc(cadNote)}</textarea></label>
${job ? `<button id="stop">Berhenti</button><p id="prog" role="status">${esc(job.msg)}</p>` : `<button id="cadgo" class="go" ${shots.length && ai ? '' : 'disabled'}>Baca screenshot</button>`}</div>
<h2>Biar hasilnya pas</h2><p><b>DWG / DXF:</b> masukin langsung file dari ZWCAD. Ukurannya diambil apa adanya, tanpa AI. Nama blok, layer, atau teks kayak "conveyor", "meja jig", "robot" dipakai buat ngenalin bendanya. Garis di layer conveyor otomatis dirakit jadi rel.</p>
<p><b>Screenshot:</b> pastikan angka dimensinya kebaca. Gambar pertama layout utuh, sisanya perbesaran. ${aiState === 'no' ? 'Fitur AI nggak tersedia di tampilan ini, buka lewat claude.ai dengan akun lu.' : 'Dibaca Claude pakai kuota akun lu.'}</p>
<h2>Contoh line open source</h2><div class="g">${Object.entries(SAMPLE).map(([k, t]) => `<button class="li" data-sample="${k}"><span>${t}</span><small>DXF</small></button>`).join('')}</div><p class="dim">Diolah dari <a href="https://github.com/kaisalhasan01/factory-layout-generator">factory-layout-generator</a> (Kais Alhasan, lisensi MIT). Pembaca DWG: <a href="https://github.com/node-projects/acad-ts">acad-ts</a> (MIT).</p>`;
}
function setPlan(p) { plan = p; tab = 'foto'; mode = 'cad'; panel(); $('#body').scrollTop = 0; }
async function cadText(file) { // DWG dan DXF biner diterjemahkan dulu ke DXF teks (acad-ts, MIT)
  const buf = await file.arrayBuffer(), h = new TextDecoder('latin1').decode(buf.slice(0, 22)), dwg = /^AC1\d/.test(h); if (!dwg && !h.startsWith('AutoCAD Binary DXF')) return new TextDecoder().decode(buf);
  const A = await import('./lib/acad-ts.js'), no = () => {}, d = dwg ? A.DwgReader.readFromStream(buf, no) : new A.DxfReader(new Uint8Array(buf), no).read();
  for (let n = Math.max(8e6, file.size * 12); ; n *= 4) try { const out = new Uint8Array(n); new A.DxfWriter(out, d, false).write(); let e = n; while (e && !out[e - 1]) e--; return new TextDecoder().decode(out.subarray(0, e)); } catch (e) { if (n > 2e8) throw e; } }
const SAMPLE = { 'demo-line': 'Line robot, bor, X-ray', 'machining-cell': 'Sel mesin CNC + bubut' };
async function addCad(files) {
  mode = 'cad'; tab = 'foto'; const d = files.find(x => /\.(dxf|dwg)$/i.test(x.name));
  if (d) { if (d.size > 40e6) return toast('File di atas 40 MB. Hapus layer yang nggak perlu dulu.'); panel(); toast(`Baca ${d.name}…`);
    let q; try { q = C.readDxf(await cadText(d)); } catch (e) { console.error(e); return toast('File ini nggak kebaca. Coba SAVEAS ke DXF versi 2010, lalu masukin lagi.'); } if (!q.shapes) return toast('Nggak ada kotak tertutup, blok, atau garis conveyor di file ini. Jadikan benda sebagai blok, rectangle, atau polyline tertutup.');
    const rects = C.dxfRects(q, q.unit); if (!rects.length) return toast('Bendanya terlalu kecil. Cek satuan gambarnya.'); const tilt = rects.filter(r => r.tilt).length;
    return setPlan({ dxf: q, k: q.unit, file: d.name, rects, memo: [q.sure ? '' : q.odd ? 'Satuan di file kayaknya salah, jadi ditebak dari ukuran gambar. Cek lebar totalnya.' : 'Satuan nggak tercatat di file, jadi ditebak.', tilt ? `${tilt} blok miring dibaca sebagai kotak pembungkusnya.` : ''].filter(Boolean).join(' ') }); }
  plan = null; await addPhotos(files.filter(x => x.type.startsWith('image/')), shots);
}
async function readShots() {
  if (job || !ai) return; const ct = new AbortController(), my = job = { ctl: ct, msg: 'Claude lagi baca gambarnya…' }; setJob(); panel();
  try { const o = await ai.json(C.LAYOUT_PROMPT(cadNote.trim()), { images: shots.map(s => s.blob), modelTier: 'complex', cache: false, signal: ct.signal, onText: ({ text }) => { my.msg = `Kebaca ${(text.match(/"jenis"/g) || []).length} benda`; const p = $('#prog'); if (p) p.textContent = my.msg; } });
    job = null; setJob(); const rects = C.aiRects(o); if (!rects.length) throw { code: 'few' }; setPlan({ rects, memo: typeof o.catatan === 'string' ? o.catatan.slice(0, 400) : '' });
  } catch (e) { job = null; setJob(); aiFail(e, 'Layoutnya nggak kebaca. Coba screenshot yang lebih jelas, atau pakai DXF.'); }
}
function mkCad(t, o) { if (t !== 'jig') return mkItem(t, o); const i = mkJig('pcb', o), s = M.jigSpace({ ...i, jig: { ...i.jig, nx: 1, nz: 1, clamp: 0 } }); i.jig = { ...i.jig, nx: 1, nz: 1, clamp: 0, px: Math.max(4, Math.min(s.maxX, Math.round(i.L * .6))), pz: Math.max(4, Math.min(s.maxZ, Math.round(i.W * .6))) }; return i; }
function applyPlan() { const r = C.toDoc(plan.rects.map(q => ({ ...q })), mkCad, mkLine); if (r.err) return toast(r.err); act(() => { doc = r.doc; sel = null; active = doc.lines[0].id; tab = 'prop'; }); setView('3d'); $('#body').scrollTop = 0; toast(`Layout jadi 3D: ${doc.lines.length} line. ${r.notes.slice(0, 2).join(' ')} Hasil baca masih ada di tab Foto / CAD.`); }
function panel() {
  document.querySelectorAll('[data-t]').forEach(b => b.setAttribute('aria-selected', b.dataset.t === tab));
  const B = $('#body'), foc = document.activeElement?.id, st = B.scrollTop, bad = M.check(doc, f); let h = '';
  if (bad.length) h += `<div class="warn">Perlu dibenerin:<ul>${bad.slice(0, 6).map(b => `<li>${esc(b)}</li>`).join('')}</ul>${bad.length > 6 ? `dan ${bad.length - 6} lagi` : ''}</div>`;
  if (tab === 'lib') {
    const cs = Object.entries(M.CATALOG).filter(([k]) => k !== 'jig');
    h += `<h2>Tambah barang</h2><p class="dim">Klik buat naruh di ${esc(line().name)}. Rel otomatis kepotong pas.</p><div class="lib">${cs.map(([k, c]) => `<button data-add="${k}"><img alt="" src="${shot(k, itemMesh({ type: k, L: c.d[0], W: c.d[1], H: c.d[2] }, null, 850))}"><span>${esc(c.n)}<br><small>${esc(dims(...c.d))}</small></span></button>`).join('')}</div><h2>Jig custom</h2><p class="dim">Ditaruh di atas meja. Bentuk, ukuran, dan warnanya bisa diubah satu-satu.</p>${jigLib()}`;
    const ms = Object.entries(models); if (ms.length) h += `<h2>Model dari foto</h2><div class="lib">${ms.map(([k, m]) => `<div><button data-mod="${k}"><img alt="" src="${shot(k, exact(build(m.parts), m.L, m.W, m.H))}"><span>${esc(m.name)}<br><small>${esc(dims(m.L, m.W, m.H))}</small></span></button><button class="x" data-rmm="${k}" aria-label="Hapus model ${esc(m.name)}">×</button></div>`).join('')}</div>`;
  } else if (tab === 'foto') {
    h += `<div class="seg"><button data-mode="obj" class="${mode === 'obj' ? 'on' : ''}">Foto barang</button><button data-mode="cad" class="${mode === 'cad' ? 'on' : ''}">Layout CAD</button></div>`;
    if (mode === 'cad') h += cadPanel(); else h += `<h2>Foto jadi benda 3D</h2><p class="dim">Kirim foto jig, printer, atau mesin. Begitu foto masuk, 3D-nya <b>langsung dibikin otomatis</b>, terus dicek ulang sama AI.</p>
<label id="drop">${photos.length ? 'Tambah foto dari sisi lain' : 'Kirim foto di sini, langsung jadi 3D'}<br><span class="dim">Pilih, tarik, atau tempel. Bisa sampai 4 foto sekaligus dari benda yang sama</span><input id="pf" type="file" accept="image/jpeg,image/png,image/webp" multiple></label>
<div class="th">${photos.map((p, k) => `<button data-rmp="${k}" aria-label="Hapus foto ${k + 1}"><img alt="Foto ${k + 1}" src="${p.url}"></button>`).join('')}</div>
<p class="dim">Opsional, isi <b>sebelum</b> kirim foto. Kalau kosong, ukurannya ditebak dan bisa diganti belakangan.</p><div class="g g3">${inp('fL', `Lebar (${unit})`, form.L)}${inp('fW', `Dalam (${unit})`, form.W)}${inp('fH', `Tinggi (${unit})`, form.H)}</div>
<div class="g">${inp('fname', 'Nama barang (opsional)', form.name)}<label>Catatan (opsional)<textarea id="fnote" rows="2">${esc(form.note)}</textarea></label></div>
<div class="g">${job ? `<button id="stop">Berhenti</button><p id="prog" role="status">${esc(job.msg)}</p>` : `<button id="gen" class="go" ${photos.length && ai ? '' : 'disabled'}>${photos.length ? 'Bikin 3D lagi' : 'Bikin 3D dari foto'}</button>`}
<button id="flatb" ${photos.length && !job ? '' : 'disabled'}>Kotak presisi + tempel foto</button></div>
<p class="dim">${aiState === 'no' ? 'Fitur AI nggak tersedia di tampilan ini. Buka halaman ini lewat claude.ai dengan akun lu. Mode kotak + foto tetap jalan.' : 'Foto dikirim ke Claude pakai kuota akun lu, dan butuh beberapa menit. AI menebak sisi yang nggak kelihatan. Ukuran luarnya selalu dipaskan ke angka yang lu isi.'}</p>`;
  } else if (tab === 'prop') {
    const q = sel?.id && find(sel.id), l = line();
    if (q) { const i = q.i, lk = i.mode === 'inline' && M.CATALOG[i.type]?.flush;
      const t = isHost(i) ? M.tops(doc, i.id) : []; h += `<h2>${esc(i.name)}</h2>${t.length ? tableMap(i) + `<div class="g">${t.map(q => `<button class="li" data-sel="${q.id}"><span>${esc(q.name)}</span><small>${esc(dims(q.L, q.W, q.H))}</small></button>`).join('')}</div><div class="row"><button data-do="fokus">Lihat dekat</button><button data-do="rata">Bagi rata jaraknya</button></div>` : ''}<div class="g">${inp('iname', 'Nama', i.name)}</div><div class="g g3">${inp('iL', `Panjang (${unit})`, n(i.L))}${inp('iW', `Lebar (${unit})`, n(i.W))}${inp('iH', `Tinggi (${unit})`, n(i.H), lk)}</div>${lk ? '<p class="dim">Tinggi meja ikut tinggi rel supaya permukaannya rata.</p>' : ''}
<div class="g"><label>Letak<select id="imode">${opt({ inline: 'Di dalam line (memotong rel)', 's1': 'Samping depan line', 's-1': 'Samping belakang line', top: 'Di atas meja', free: 'Di lantai' }, i.mode === 'side' ? 's' + i.side : i.mode)}</select></label></div>`;
      if (q.l) h += `<div class="g g2">${inp('iat', `Jarak dari kiri (${unit})`, n(i.at))}${inp('ira', `Jarak dari kanan (${unit})`, n(q.l.len - i.at - i.L))}</div><div class="row"><button data-do="kiri">Mepet kiri</button><button data-do="tengah">Tengah</button><button data-do="kanan">Mepet kanan</button><button data-do="isi">Isi sisa</button></div>`;
      else if (i.mode === 'top') { const h0 = hostOf(i), [w, d] = M.tapak(i); h += `${tableMap(h0, i.id)}<div class="g g2">${inp('tx', `Dari tepi kiri meja (${unit})`, n(i.x + (h0.L - w) / 2))}${inp('tz', `Dari tepi depan meja (${unit})`, n((h0.W - d) / 2 - i.z))}</div>`; }
      else h += `<div class="g g2">${inp('ix', `Posisi X (${unit})`, n(i.x))}${inp('iz', `Posisi Z (${unit})`, n(i.z))}</div>`;
      if (i.mode === 'side') h += `<div class="g">${inp('igap', `Celah ke line (${unit})`, n(i.gap || 0))}</div>`;
      if (i.mode === 'inline') h += `<div class="g">${inp('ict', 'Waktu proses (detik)', String(i.ct || 0).replace('.', ','))}</div>`;
      h += `<div class="row">${t.length ? '' : '<button data-do="fokus">Lihat dekat</button>'}<button data-do="putar">${q.l ? 'Balik arah' : 'Putar 90°'}</button><button data-do="dup">Duplikat</button><button data-do="del">Hapus</button></div>`;
      if (i.jig) h += jigForm(i);
      if (isHost(i)) { h += `<h2>Tambah jig</h2>${i.type === 'mejajig' && !i.bare ? '<p class="dim">Meja ini masih pakai gambar jig bawaan. Begitu lu tambah jig sendiri, gambar bawaannya hilang.</p>' : ''}${jigLib()}<div class="row" style="margin-top:12px"><button data-do="jigfoto">Jig dari foto</button></div>`; }
      if (models[i.model]?.ai && ai) h += `<h2>Perbaiki model 3D</h2><div class="g"><label>Apa yang kurang pas?<textarea id="fix" rows="2" placeholder="Misal: layarnya harusnya di kanan atas">${esc(form.fix || '')}</textarea></label>${job ? `<button id="stop">Berhenti</button><p id="prog" role="status">${esc(job.msg)}</p>` : '<button id="fixb">Perbaiki pakai AI</button>'}</div>`;
    } else if (sel?.rail !== undefined) { const s = M.segments(l).find(s => s.k === sel.rail), b = railBom(s.e - s.s, l);
      h += `<h2>Rel ${s.k + 1}</h2><div class="g">${inp('rL', `Panjang rel (${unit})`, n(s.e - s.s))}</div><p class="dim">Dari ${f(s.s)} sampai ${f(s.e)}. ${b.rollers ? b.rollers + ' roller, ' : ''}${b.legs} kaki. Kalau diubah, total line ikut berubah dan barang setelahnya bergeser. Tarik rel ini di 3D buat mindahin seluruh line.</p>`; }
    h += `<h2>${esc(l.name)}</h2><div class="g g2">${inp('lname', 'Nama line', l.name)}${inp('llen', `Panjang total (${unit})`, n(l.len))}${inp('lw', `Lebar rel (${unit})`, n(l.w))}${inp('lh', `Tinggi rel (${unit})`, n(l.h))}<label>Jenis rel<select id="lrail">${opt(M.RAILS, l.rail)}</select></label>${inp('lsp', 'Kecepatan (m/menit)', String(l.speed).replace('.', ','))}${inp('lx', `Mulai X (${unit})`, n(l.x))}${inp('lz', `Mulai Z (${unit})`, n(l.z))}<label>Arah<select id="lrot">${opt({ 0: '0°', 90: '90°', 180: '180°', 270: '270°' }, l.rot)}</select></label><label>Langkah geser<select id="step">${opt({ 1: '1 mm', 5: '5 mm', 10: '10 mm', 50: '50 mm', 100: '100 mm' }, step)}</select></label></div>
<div class="row"><button data-do="addline">Tambah line</button><button data-do="delline" ${doc.lines.length < 2 ? 'disabled' : ''}>Hapus line ini</button></div>
<h2>Area lantai</h2><div class="g g2">${inp('rw', `Panjang area (${unit})`, n(doc.room.w))}${inp('rd', `Lebar area (${unit})`, n(doc.room.d))}</div>`;
  } else {
    const bars = M.cutPlan(doc, stock); let tr = 0, nl = 0, nr = 0;
    const rows = doc.lines.flatMap(l => M.segments(l).filter(s => s.rail).map(s => { const L = s.e - s.s, b = railBom(L, l); tr += L; nl += b.legs; nr += b.rollers; return `<tr><td>${doc.lines.length > 1 ? esc(l.name) + ', ' : ''}rel ${s.k + 1}</td><td>${n(L)}</td><td>${b.rollers || '-'}</td><td>${b.legs}</td></tr>`; }));
    h += `<h2>Daftar potong rel</h2>${rows.length ? `<table><thead><tr><th>Bagian</th><th>Panjang (${unit})</th><th>Roller</th><th>Kaki</th></tr></thead><tbody>${rows.join('')}<tr><td>Total</td><td>${n(tr)}</td><td>${nr || '-'}</td><td>${nl}</td></tr></tbody></table>
<h2>Pola potong batang</h2><div class="g">${inp('stock', `Panjang batang stok (${unit})`, n(stock))}</div><p class="dim">Tiap rel butuh 2 batang samping. Mata potong dihitung 3 mm. Perlu ${bars.length} batang.</p>${bars.slice(0, 40).map(b => `<div class="dim">Sisa ${f(b.left)}</div><div class="bar">${b.cuts.map(c => `<i style="width:${c / stock * 100}%">${n(c)}</i>`).join('')}</div>`).join('')}` : '<p>Line penuh barang, nggak ada rel yang perlu dipotong.</p>'}`;
    const all = [...doc.lines.flatMap(l => l.items), ...doc.free], c = {}; for (const i of all) { const k = i.name + '|' + dims(i.L, i.W, i.H); c[k] = (c[k] || 0) + 1; }
    h += `<h2>Daftar barang</h2><table><thead><tr><th>Barang</th><th>Ukuran</th><th>Jml</th></tr></thead><tbody>${Object.entries(c).map(([k, v]) => `<tr><td>${esc(k.split('|')[0])}</td><td>${esc(k.split('|').pop())}</td><td>${v}</td></tr>`).join('')}</tbody></table>`;
  }
  B.innerHTML = h; B.scrollTop = st; if (foc) document.getElementById(foc)?.focus();
}
// jumlah bertambah: produk yang kebesaran bikin jignya ikut membesar, bukan produknya yang diam-diam mengecil
function grow(i) { const s = M.jigSpace(i), j = i.jig, need = (p, max, n) => Math.max(0, (p - max) * n); i.L += need(j.px, s.maxX, j.nx); i.W += need(s.round ? j.px : j.pz, s.maxZ, j.nz); i.H = Math.max(i.H, s.minH); const h = hostOf(i), [w, d] = M.tapak(i); return h && (w > h.L || d > h.W) ? `Jignya jadi ${n(w)} × ${f(d)}, lebih besar dari ${h.name}.` : ''; }
function cnt(i, k, v) { if (!(Number.isInteger(v) && v >= 1 && v <= 12)) return 'Isi 1 sampai 12.'; i.jig[k] = v; return grow(i); }
function prodSize(i, k, v) { if (!(v >= 4 && v <= 5000)) return `Isi antara ${f(4)} dan ${f(5000)}.`; i.jig[k] = v; return grow(i); }
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; panel(); $('#body').scrollTop = 0; } };
$('#body').addEventListener('input', e => { const k = { fL: 'L', fW: 'W', fH: 'H', fname: 'name', fnote: 'note', fix: 'fix' }[e.target.id]; if (k) form[k] = e.target.value; if (e.target.id === 'cnote') cadNote = e.target.value; });
$('#body').addEventListener('change', e => {
  const id = e.target.id, v = e.target.value, mm = M.parse(v, unit), q = sel?.id && find(sel.id), i = q?.i, l = line(), num = parseFloat(v.replace(',', '.')), pos = (o, k, lo, hi) => { if (!(mm >= lo && mm <= hi)) return `Isi antara ${f(lo)} dan ${f(hi)}.`; o[k] = mm; };
  if (id === 'pf') return addPhotos(e.target.files); if (id === 'cf') return addCad([...e.target.files]);
  if (/^ck\d+$/.test(id)) { const r = plan.rects[+id.slice(2)]; if (v === 'ruang') plan.rects.forEach(q => { if (q.kind === 'ruang') q.kind = 'skip'; }); r.kind = v; if (plan.dxf) r.est = false; return panel(); }
  if (id === 'cunit') { plan.k = +v; plan.rects = C.dxfRects(plan.dxf, plan.k); return panel(); }
  if (id === 'cw') { const x = C.extent(plan.rects); if (mm >= 500 && mm <= 200000) plan.rects = C.scale(plan.rects, mm / (x.x1 - x.x0)); else toast(`Isi antara ${f(500)} dan ${f(200000)}.`); return panel(); }
  if (id === 'step') { step = +v; return; }
  const fn = {
    iname: () => { i.name = v.trim() || i.name; }, iL: () => M.setLen(q.l || { len: 0, items: [] }, i, mm, f), iW: () => pos(i, 'W', 10, 20000), iH: () => pos(i, 'H', 10, 10000),
    imode: () => v[0] === 's' ? putMode(i, 'side', +v.slice(1)) : putMode(i, v), ix: () => pos(i, 'x', -100000, 100000), tx: () => { const h = hostOf(i), a = h.L - M.tapak(i)[0]; if (!(mm >= 0 && mm <= a)) return `Isi antara 0 dan ${f(a)}.`; i.x = mm - a / 2; }, tz: () => { const h = hostOf(i), a = h.W - M.tapak(i)[1]; if (!(mm >= 0 && mm <= a)) return `Isi antara 0 dan ${f(a)}.`; i.z = a / 2 - mm; },
    jshape: () => { i.jig.shape = v; const s = M.jigSpace(i); if (s.round && s.maxX > 5 && s.maxZ > 5) i.jig.px = Math.min(i.jig.px, s.maxX, s.maxZ); return grow(i); }, jclamp: () => { i.jig.clamp = +v; return grow(i); }, jnx: () => cnt(i, 'nx', num), jnz: () => cnt(i, 'nz', num), jpx: () => prodSize(i, 'px', mm), jpz: () => prodSize(i, 'pz', mm), jgap: () => pos(i.jig, 'gap', 0, 50),
    jpins: () => { i.jig.pins = +e.target.checked; }, jlid: () => { i.jig.lid = +e.target.checked; if (i.jig.lid) i.H = Math.max(i.H, 250); }, jrotary: () => { i.jig.rotary = +e.target.checked; return grow(i); }, jprod: () => { i.jig.prod = +e.target.checked; }, jc: () => { i.jig.c = v; }, jpc: () => { i.jig.pc = v; }, iz: () => pos(i, 'z', -100000, 100000), igap: () => pos(i, 'gap', 0, 5000),
    ict: () => { if (!(num >= 0 && num <= 36000)) return 'Isi 0 sampai 36000 detik.'; i.ct = num; }, rL: () => M.setRail(l, M.segments(l).find(s => s.k === sel.rail), mm),
    lname: () => { l.name = v.trim() || l.name; }, llen: () => M.setLineLen(l, mm, f), lw: () => pos(l, 'w', 100, 5000), lh: () => pos(l, 'h', 300, 3000), lrail: () => { l.rail = v; }, lrot: () => { l.rot = +v; },
    lsp: () => { if (!(num >= .1 && num <= 200)) return 'Isi 0,1 sampai 200 m/menit.'; l.speed = num; }, lx: () => pos(l, 'x', -100000, 100000), lz: () => pos(l, 'z', -100000, 100000), rw: () => pos(doc.room, 'w', 2000, 200000), rd: () => pos(doc.room, 'd', 2000, 200000),
  }[id];
  if (id === 'stock') { if (mm >= 500) stock = mm; else toast('Minimal 500 mm.'); return panel(); }
  if (id === 'iat' || id === 'ira') { if (isNaN(mm)) { toast('Angkanya nggak kebaca.'); return panel(); } return act(() => M.setAt(q.l, i, id === 'iat' ? mm : q.l.len - i.L - mm, f), true); }
  if (fn) act(() => { const e = fn(); return e && isNaN(mm) && !/name$|^jn/.test(id) ? 'Angkanya nggak kebaca. Contoh: 2,5 m atau 2500 mm.' : e; });
});
$('#body').addEventListener('click', e => {
  const g = e.target.closest('[data-sel]'); if (g) return select({ id: g.dataset.sel }, true);
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, l = line(); if (d.jig) return add(mkJig(d.jig)); if (d.preset) { usePreset(d.preset); return addModel(d.preset); }
  if (d.add) return add(mkItem(d.add)); if (d.mod) return addModel(d.mod);
  if (d.rmm) { const u = [...doc.lines.flatMap(l => l.items), ...doc.free].some(i => i.model === d.rmm) || past.concat(future).some(p => p.includes(d.rmm)); if (u) return toast('Model masih dipakai di layout atau riwayat undo.'); delete models[d.rmm]; save(); return panel(); }
  if (d.rmp) { photos.splice(+d.rmp, 1); return panel(); }
  if (d.sample) return fetch(`./samples/${d.sample}.dxf`).then(r => { if (!r.ok) throw 0; return r.text(); }).then(t => addCad([new File([t], d.sample + '.dxf')])).catch(() => toast('Contohnya gagal dimuat. Coba lagi.')); if (d.mode) { mode = d.mode; return panel(); } if (d.rms) { shots.splice(+d.rms, 1); return panel(); } if (b.id === 'cadgo') return readShots();
  if (b.id === 'gen') return generate(); if (b.id === 'fixb') { if (job) return; if (!(form.fix || '').trim()) return toast('Tulis dulu apa yang mau diperbaiki.'); return refine(sel.id, form.fix.trim()); } if (b.id === 'stop') return job?.ctl.abort(); if (b.id === 'flatb') return flatModel();
  const q = sel?.id && find(sel.id), i = q?.i;
  ({ del, dup, putar: spin, fokus: () => focus(i.id), cadok: applyPlan, autorel: () => { const a = C.autoRel(plan.rects); if (!a.length) return toast('Nggak ada mesin yang berjajar dengan celah di antaranya.'); plan.rects.push(...a); panel(); toast(`${a.length} potong rel dipasang di celah antar mesin.`); }, skipest: () => { plan.rects.forEach(r => { if (r.est) { r.kind = 'skip'; r.est = false; } }); panel(); }, cadx: () => { plan = null; panel(); }, rata: () => act(() => M.spread(doc, i)), jigfoto: () => { tab = 'foto'; panel(); $('#body').scrollTop = 0; },
    kiri: () => act(() => slide(q, 0)), kanan: () => act(() => slide(q, 1)), tengah: () => act(() => slide(q, .5)),
    isi: () => act(() => { const g = room(q); i.at = g[0]; i.L = g[1] - g[0]; }),
    addline: () => act(() => { const z = Math.max(...M.footprints(doc).map(p => p.z1)) + 1500, n = mkLine({ name: 'Line ' + String.fromCharCode(65 + doc.lines.length % 26), x: l.x, z: Math.ceil(z / 100) * 100 }); doc.room.d = Math.max(doc.room.d, 2 * (n.z + 1500)); doc.lines.push(n); active = n.id; sel = null; }),
    delline: () => act(() => { doc.lines.splice(doc.lines.indexOf(l), 1); sel = null; }) })[d.do]?.();
  if (/line$/.test(d.do || '')) setView(view);
});
const room = q => M.gaps(q.l, q.i.mode === 'inline' ? 'inline' : q.i.side, q.i.id).find(g => g[0] <= q.i.at && g[1] >= q.i.at + q.i.L);
const slide = (q, t) => { const g = room(q); q.i.at = Math.round(g[0] + (g[1] - g[0] - q.i.L) * t); };

// ---------- foto ke 3D
const small = async (file, max) => { const b = await createImageBitmap(file), k = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); return c; };
async function addPhotos(files, to = photos) { for (const x of [...files].slice(0, 4 - to.length)) try { const c = await small(x, 1400), t = await small(x, 560); to.push({ blob: await new Promise(r => c.toBlob(r, 'image/jpeg', .88)), url: t.toDataURL('image/jpeg', .78), a: c.width / c.height }); } catch { toast(`${x.name || 'Foto'} nggak bisa dibuka. Pakai JPG, PNG, atau WebP.`); } tab = 'foto'; panel(); if (to === photos && photos.length) autoGo(); }
let waitAi = false; function autoGo() { if (job) return toast('Masih ngerjain foto sebelumnya. Foto baru nunggu, klik Bikin 3D kalau udah selesai.'); if (ai) generate(); else if (aiState === 'wait') { waitAi = true; toast('Foto masuk. Nunggu AI siap…'); } }
for (const t of ['dragover', 'drop', 'dragleave']) addEventListener(t, e => { $('#drop')?.classList.toggle('over', t === 'dragover'); if (t !== 'dragleave') e.preventDefault(); if (t === 'drop' && e.dataTransfer.files.length) { const x = [...e.dataTransfer.files]; if ((tab === 'foto' && mode === 'cad') || x.some(q => /\.(dxf|dwg)$/i.test(q.name))) addCad(x); else addPhotos(x.filter(f => f.type.startsWith('image/'))); } });
addEventListener('paste', e => { const x = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/')); if (x.length) { e.preventDefault(); tab === 'foto' && mode === 'cad' ? addCad(x) : addPhotos(x); } });
function readDims() { const o = {}; for (const k of 'LWH') { if (!form[k].trim()) continue; const v = M.parse(form[k], unit); if (!(v >= 10 && v <= 20000)) { toast('Ukuran harus 10 mm sampai 20 m. Contoh: 0,45 m atau 450 mm.'); return null; } o[k] = v; } return o; }
function addModel(id) { // kecil: di atas meja. besar: di dalam line kalau muat, kalau tidak di lantai
  const m = models[id], l = line(), i = { ...mkItem('kotak'), type: 'foto', name: m.name, model: id, L: m.L, W: m.W, H: m.H }, host = [...l.items, ...doc.free].some(q => isHost(q) && Math.max(m.L, m.W) <= Math.max(q.L, q.W));
  i.mode = m.H < 700 && host ? 'top' : 'free'; add(i); }
const usePreset = k => { if (!models[k]) { const m = structuredClone(PRESETS[k]); models[k] = { ...m, parts: m.parts.map(clean).filter(Boolean) }; } };
function store(m) { const id = 'm' + M.uid(); models[id] = m; return id; }
function flatModel() { const d = readDims(); if (!d) return; const a = photos[0].a, H = d.H || Math.round((d.L || 600) / a), L = d.L || Math.round(H * a), W = d.W || Math.round(L * .7);
  addModel(store({ name: form.name.trim() || 'Barang dari foto', L, W, H, parts: [{ s: 'box', p: [0, H / 2, 0], d: [L, H, W], c: '#8d949b', m: 'matte' }, { s: 'photo', p: [0, H / 2, W / 2 + .5], d: [L, H], src: photos[0].url }] })); toast(`Kotak ${dims(L, W, H)} jadi, foto nempel di muka depan.`); }
function aiFail(e, few) {
    if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'images_unavailable'].includes(e?.code)) { ai = null; aiState = 'no'; }
    toast({ cancelled: 'Dihentikan.', few, invalid_json: few, rate_limited: 'Kuota Claude lagi penuh. Coba lagi nanti.', image_rejected: 'Fotonya ditolak. Coba foto lain.', refused: 'Claude nggak bisa memproses foto ini. Coba foto lain.', session_expired: 'Sesi habis. Login ulang dulu.' }[e?.code] || 'Gagal dibaca. Coba lagi sebentar lagi.'); panel(); if (!e?.code) console.error(e);
}
const JL = p => JSON.stringify(p);
// foto benda dari arah tertentu, buat dibandingkan AI dengan foto asli
function snapshot(parts, m, [az = 20, el = 35] = []) {
  const W = 960, H = 720, s = new T.Scene(); s.background = new T.Color('#d8dadd'); s.environment = scene.environment; s.environmentIntensity = .4; const g = exact(build(parts), m.L, m.W, m.H); s.add(g); const L = new T.DirectionalLight('#fff', 1.3); s.add(L);
  const c = new T.Vector3(0, m.H / 2, 0), R = Math.hypot(m.L, m.W, m.H) / 2, k = new T.PerspectiveCamera(35, W / H, R / 40, R * 20), a = az * Math.PI / 180, e = el * Math.PI / 180; k.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(R * 3.1).add(c); k.lookAt(c); L.position.copy(k.position).add(new T.Vector3(-R, 2 * R, 0));
  const rt = new T.WebGLRenderTarget(W, H, { samples: 4 }); gl.setRenderTarget(rt); gl.clear(); gl.render(s, k); const px = new Uint8Array(W * H * 4); gl.readRenderTargetPixels(rt, 0, 0, W, H, px); gl.setRenderTarget(null); rt.dispose(); redraw();
  const cn = document.createElement('canvas'); cn.width = W; cn.height = H; const x = cn.getContext('2d'), im = x.createImageData(W, H), lut = Uint8Array.from({ length: 256 }, (_, v) => { v /= 255; return 255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055); });
  for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) { const i = ((H - 1 - y) * W + q) * 4, d = (y * W + q) * 4; for (let j = 0; j < 3; j++) im.data[d + j] = lut[px[i + j]]; im.data[d + 3] = 255; } x.putImageData(im, 0, 0); return new Promise(r => cn.toBlob(r, 'image/jpeg', .9)); }
function setJob(msg) { if (msg && job) job.msg = msg; const b = $('#jobbar'); b.hidden = !job; if (job) b.firstElementChild.textContent = job.msg; const p = $('#prog'); if (p && job) p.textContent = job.msg; }
const lines = () => { let seen = 0; const out = []; return { out, eat(text, end) { const ls = text.split('\n'); for (const n = end ? ls.length : ls.length - 1; seen < n; seen++) { const t = ls[seen].trim().replace(/,$/, ''); if (t[0] === '{') try { out.push(JSON.parse(t)); } catch {} } return out; } }; };
const dimText = d => [['L', 'lebar (x)'], ['W', 'dalam (z)'], ['H', 'tinggi (y)']].map(([k, t]) => d[k] ? `${t} = ${d[k]} mm` : `${t} belum diketahui, perkirakan dari foto`).join('; ');
async function generate() {
  if (job || !ai || !photos.length) return; const d = readDims(); if (!d) return; const mine = photos.slice(), imgs = mine.map(p => p.blob), src = mine[0].url, ct = new AbortController(); job = { ctl: ct, msg: 'Claude lagi ngamatin fotonya…' }; setJob(); panel();
  const L = lines(); let last = 0, parts = [], meta = {};
  const split = () => { meta = L.out.find(q => !q.s && q.name !== undefined) || {}; parts = expand(L.out); };
  const size = () => { // ukuran yang diisi menang; sisanya ikut skala tebakan AI
    const b = new T.Box3().setFromObject(build(parts), true).getSize(new T.Vector3()), r = { L: +meta.L > 0 ? +meta.L : b.x, W: +meta.W > 0 ? +meta.W : b.z, H: +meta.H > 0 ? +meta.H : b.y }, kn = [...'LWH'].filter(k => d[k]), sc = kn.length ? kn.reduce((t, k) => t + d[k] / r[k], 0) / kn.length : 1, o = {}; for (const k of 'LWH') o[k] = Math.max(10, Math.min(20000, Math.round(d[k] || r[k] * sc))); return o; };
  const show = () => { if (!parts.length) return; const s = size(), l = line(), g = exact(build(parts), s.L, s.W, s.H), z = Math.max(...M.footprints(doc).map(p => p.z1)) + 900 + s.W / 2, [cx] = M.toWorld(l, l.len / 2, 0); draft.clear(); g.position.set(cx, 0, z); draft.add(g);
    const r = Math.max(s.L, s.W, s.H) / 1000 * .6; setView('3d', new T.Box3(new T.Vector3(cx / 1000 - r, 0, z / 1000 - r), new T.Vector3(cx / 1000 + r, s.H / 1000, z / 1000 + r))); };
  let id, item;
  try {
    const { text } = await ai(PROMPT(dimText(d), [form.name && 'Nama: ' + form.name, form.note].filter(Boolean).join('. ')), { images: imgs, modelTier: 'complex', cache: false, signal: ct.signal, onText: ({ text }) => { L.eat(text); if (Date.now() - last > 900) { last = Date.now(); split(); setJob(`Merakit ${meta.name || 'model'}: ${parts.length} bagian`); show(); } } });
    L.eat(text, true); split(); if (parts.length < 3) throw { code: 'few' };
    const raw = L.out.filter(q => q !== meta), view = Array.isArray(meta.view) ? [Math.max(-80, Math.min(80, +meta.view[0] || 0)), Math.max(5, Math.min(80, +meta.view[1] || 30))] : [20, 35];
    id = store({ name: form.name.trim() || String(meta.name || 'Barang dari foto').slice(0, 40), ...size(), parts, raw, view, src, ai: 1 }); draft.clear(); photos = photos.filter(p => !mine.includes(p)); form = { name: '', L: '', W: '', H: '', note: '' }; tab = 'prop'; addModel(id); $('#body').scrollTop = 0; item = sel?.id; if (item) focus(item);
  } catch (e) { job = null; setJob(); draft.clear(); setView('3d'); return aiFail(e, 'Bendanya nggak kebaca jelas. Coba foto yang lebih terang dan dekat.'); }
  if (item) await refine(item, '', imgs, true); else { job = null; setJob(); panel(); }
}
// putaran kedua: AI melihat hasil rendernya sendiri di sebelah foto, lalu mengirim perbaikan saja
async function refine(itemId, note, imgs, auto) {
  const i = find(itemId)?.i, m = i && models[i.model]; if (!m || !ai) { job = null; return setJob(); } const ct = auto ? job.ctl : new AbortController(); if (!auto) job = { ctl: ct, msg: '' }; setJob(auto ? 'Modelnya udah jadi. Lagi dicocokin lagi sama foto…' : 'Lagi diperbaiki…'); panel();
  try {
    if (!imgs) imgs = m.src ? [new Blob([Uint8Array.from(atob(m.src.split(',')[1]), c => c.charCodeAt(0))], { type: 'image/jpeg' })] : []; const raw = m.raw || m.parts, L = lines(), shotNow = await snapshot(m.parts, i, m.view);
    const { text } = await ai(REFINE(raw, `lebar ${i.L}, dalam ${i.W}, tinggi ${i.H} mm`, note, imgs.length > 0), { images: [...imgs.slice(0, 3), shotNow], modelTier: 'complex', cache: false, signal: ct.signal, onText: ({ text }) => { L.eat(text); setJob(`Memperbaiki detail: ${L.out.length} perubahan`); } });
    L.eat(text, true); const next = patch(raw, L.out), changed = L.out.some(e => e.s || e.g || e.hapus?.length); job = null; setJob(); const q = find(itemId);
    if (!next || !changed || !q) { panel(); return toast(!q ? 'Barangnya udah dihapus, jadi nggak dilanjut.' : changed ? 'Perbaikannya malah ngerusak model, jadi nggak dipakai.' : 'Udah dicek, modelnya cocok sama foto.'); }
    const parts = expand(next), nid = store({ ...m, parts, raw: next }); act(() => { q.i.model = nid; form.fix = ''; }); toast(`Beres: ${parts.length} bagian, ${L.out.length} perbaikan. Ukuran ${dims(q.i.L, q.i.W, q.i.H)}, cek di panel.`);
  } catch (e) { job = null; setJob(); if (auto && e?.code === 'cancelled') { panel(); return toast('Pengecekan dihentikan. Model yang udah jadi tetap dipakai.'); } aiFail(e, 'Perbaikannya nggak kebaca. Model yang ada tetap dipakai.'); }
}

// ---------- file
let dl = null;
async function put(filename, data) {
  if (!window.claude) { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = filename; a.click(); return; }
  if (!dl) return toast('Simpan file nggak tersedia di tampilan ini.');
  try { await dl.save({ filename, data }); toast(`${filename} disimpan.`); } catch (e) { if (e.code !== 'declined') toast(e.code === 'host_unavailable' ? 'Aplikasi ini belum bisa nyimpan file. Buka lewat browser.' : 'File gagal disimpan. Coba lagi.'); } }
function csv() { const q = s => `"${String(s).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`, r = [['Line', 'Bagian', 'Mulai (mm)', 'Selesai (mm)', 'Panjang (mm)', 'Lebar (mm)', 'Tinggi (mm)', 'Roller', 'Kaki']];
  for (const l of doc.lines) for (const s of M.segments(l)) { const b = s.rail && railBom(s.e - s.s, l); r.push([q(l.name), q(s.rail ? 'Rel ' + (s.k + 1) : s.item.name), s.s, s.e, s.e - s.s, s.rail ? l.w : s.item.W, s.rail ? l.h : s.item.H, b ? b.rollers : '', b ? b.legs : '']); } return '\ufeff' + r.map(x => x.join(';')).join('\r\n'); }
async function glb() { const { GLTFExporter } = await import('./lib/GLTFExporter.js'); sel = null; draw(); const root = new T.Group(); world.updateMatrixWorld(true); const m = new T.Matrix4();
  world.traverse(o => { if (!o.isMesh) return; for (let k = 0; k < (o.count || 1); k++) { const c = new T.Mesh(o.geometry, o.material); m.copy(o.matrixWorld); if (o.isInstancedMesh) { const q = new T.Matrix4(); o.getMatrixAt(k, q); m.multiply(q); } m.decompose(c.position, c.quaternion, c.scale); root.add(c); } });
  const b = await new GLTFExporter().parseAsync(root, { binary: true }); refresh(); return b; }
const X = { json: () => put('layout-line.json', JSON.stringify({ doc, models, unit }, null, 1)), csv: () => put('daftar-potong.csv', csv()), png: () => { gl.render(scene, cam); cv.toBlob(b => put('layout-line.png', b)); }, zip: async () => put('layout-cad.zip', zip([['layout.glb', await glb()], ['layout-mm.dxf', dxf(doc)], ['daftar-potong.csv', csv()]])), open: () => $('#openf').click() };
$('#mb').onclick = () => { const d = $('#menu div'); d.hidden = !d.hidden; $('#mb').setAttribute('aria-expanded', !d.hidden); };
addEventListener('pointerdown', e => { if (!e.target.closest('#menu')) $('#menu div').hidden = true; });
$('#menu div').onclick = e => { const x = e.target.dataset.x; if (x) { $('#menu div').hidden = true; Promise.resolve(X[x]()).catch(e => { console.error(e); toast('Gagal bikin file.'); }); } };
function load(o) { // periksa bentuk data sebelum dipakai
  const I = Number.isInteger, okI = i => i && typeof i.id === 'string' && /^\w+$/.test(i.id) && [i.L, i.W, i.H].every(v => I(v) && v > 0) && [i.at, i.x * 2, i.z * 2].every(I) && ['inline', 'side', 'top', 'free'].includes(i.mode) && [0, 90, 180, 270].includes(i.rot) && (i.type !== 'jig' || M.okJig(i.jig));
  const d = o?.doc; if (!d || !I(d.room?.w) || !I(d.room?.d) || !Array.isArray(d.free) || !d.free.every(okI) || !d.lines?.length || !d.lines.every(l => /^\w+$/.test(l.id) && [l.x * 2, l.z * 2, l.len, l.w, l.h].every(I) && l.speed > 0 && l.items.every(okI) && M.segments(l).reduce((t, s) => t + (s.e > s.s ? s.e - s.s : NaN), 0) === l.len)) return false;
  const ms = {}; for (const [k, m] of Object.entries(o.models || {})) if (/^\w+$/.test(k) && [m.L, m.W, m.H].every(v => v > 0) && Array.isArray(m.parts)) { const im = s => /^data:image\/jpeg;base64,[\w+/=]+$/.test(s); ms[k] = { ...m, src: im(m.src) ? m.src : undefined, ai: im(m.src) ? m.ai : 0, raw: Array.isArray(m.raw) ? m.raw.filter(q => q && typeof q === 'object').slice(0, 400) : undefined, parts: m.parts.map(p => p.s === 'photo' && im(p.src) ? p : clean(p)).filter(Boolean) }; if (!ms[k].parts.length) delete ms[k]; }
  doc = d; models = ms; if (['m', 'cm', 'mm'].includes(o.unit)) unit = o.unit; $('#unit').value = unit; return true; }
$('#openf').onchange = async e => { const x = e.target.files[0]; e.target.value = ''; if (!x) return; const prev = JSON.stringify(doc), keep = models; try { if (!load(JSON.parse(await x.text()))) throw 0; models = { ...keep, ...models }; past.push(prev); future = []; sel = null; refresh(); setView('3d'); toast('Proyek kebuka.'); } catch { toast('File ini bukan proyek line builder yang valid.'); } };

// ---------- mulai
$('#jobbar button').onclick = () => job?.ctl.abort();
$('#undo').onclick = () => time(past, future); $('#redo').onclick = () => time(future, past);
$('#unit').onchange = e => { unit = e.target.value; for (const k of 'LWH') form[k] = ''; refresh(); };
$('#tpl').onchange = e => { const t = TPL[e.target.value]; e.target.value = ''; if (t) { act(() => { doc = t(); sel = null; active = doc.lines[0].id; }); setView('3d'); toast('Contoh dimuat. Layout tadi bisa dibalikin lewat Urungkan.'); } };
$('#new').onclick = () => { $('#nlen').value = f(5000); $('#nw').value = f(600); $('#nh2').value = f(850); $('#nrail').innerHTML = opt(M.RAILS, 'roller'); $('#nerr').textContent = ''; $('#nd').showModal(); $('#nlen').select(); };
$('#ncad').onclick = () => { $('#nd').close(); tab = 'foto'; mode = 'cad'; panel(); $('#body').scrollTop = 0; };
$('#nx').onclick = () => $('#nd').close();
$('#nf').onsubmit = e => {
  e.preventDefault(); const v = {};
  for (const [id, k, t, lo, hi] of [['nlen', 'len', 'Panjang line', 100, 200000], ['nw', 'w', 'Lebar rel', 100, 5000], ['nh2', 'h', 'Tinggi rel', 300, 3000]]) { v[k] = M.parse($('#' + id).value, unit); if (!(v[k] >= lo && v[k] <= hi)) { $('#nerr').textContent = `${t} harus antara ${f(lo)} dan ${f(hi)}.`; return $('#' + id).focus(); } }
  $('#nd').close(); if (playing) $('#play').click();
  act(() => { const l = mkLine({ ...v, x: -Math.round(v.len / 2), rail: $('#nrail').value }); doc = { room: { w: v.len + 5000, d: Math.max(8000, v.w + 6000) }, lines: [l], free: [] }; sel = null; active = l.id; tab = 'lib'; });
  $('#body').scrollTop = 0; setView('3d'); toast(`Line kosong ${f(v.len)} siap. Pilih barang buat mulai.`);
};
document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => setView(b.dataset.v)); $('#fitb').onclick = () => setView(view);
$('#play').onclick = () => { playing = playing ? 0 : performance.now(); prods.clear(); $('#play').textContent = playing ? 'Berhenti' : 'Jalankan'; $('#play').classList.toggle('on', !!playing); simInfo(); redraw(); };
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => draw()); const mo = new MutationObserver(() => draw());
function start(h = {}) {
  let o = h.doc ? h : null; if (!o) try { o = JSON.parse(localStorage.getItem(KEY)); } catch {}
  let ok = false; try { ok = o && load(o); } catch {} if (!ok) { doc = TPL.dasar(); tidy(); }
  if (h.form) form = { ...form, ...h.form }; active = doc.lines[0].id; $('#boot').remove(); refresh(); rs.observe($('#stage')); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  new ResizeObserver(ruler).observe($('#track'));
}
window.claude?.hot?.snapshot?.(() => ({ doc, models, unit, form })); window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
(async () => { const c = window.claude; if (!c?.use) { aiState = 'no'; return tab === 'foto' && panel(); } c.use('downloads').then(d => dl = d); const s = await c.use('sample'), lim = s && await s.limits().catch(() => null); if (lim?.images) { ai = s; aiState = 'ok'; } else aiState = 'no'; if (waitAi && ai) { waitAi = false; generate(); } if (tab === 'foto' || tab === 'prop') panel(); })();
if (!window.claude) window.__t = { M, get doc() { return doc; }, dxf, C, mkCad, mkLine, TPL, act, find, T, itemMesh, railMesh, glb };
