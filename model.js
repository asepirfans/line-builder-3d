// Inti presisi. Semua ukuran disimpan sebagai BILANGAN BULAT milimeter,
// jadi penjumlahan segmen selalu sama persis dengan panjang line (tanpa galat desimal).

export const CATALOG = {
  mejajig:  { n: 'Meja jig',            d: [2000, 800, 850],  mode: 'inline', flush: 1, host: 1, ct: 30 },
  mejakerja:{ n: 'Meja kerja + lampu',  d: [1500, 750, 850],  mode: 'inline', flush: 1, host: 1, ct: 35 },
  turntable:{ n: 'Meja putar',          d: [800, 800, 850],   mode: 'inline', flush: 1, ct: 6 },
  robot:    { n: 'Stasiun robot arm',   d: [1200, 1000, 1900],mode: 'inline', ct: 18 },
  press:    { n: 'Mesin press',         d: [1000, 1000, 2100],mode: 'inline', ct: 22 },
  vision:   { n: 'Kamera inspeksi',     d: [800, 800, 1700],  mode: 'inline', ct: 8 },
  oven:     { n: 'Oven tunnel',         d: [2000, 1000, 1600],mode: 'inline', ct: 40 },
  printer:  { n: 'Printer label',       d: [280, 460, 380],   mode: 'top' },
  monitor:  { n: 'Monitor HMI',         d: [420, 200, 480],   mode: 'top' },
  operator: { n: 'Operator',            d: [500, 400, 1700],  mode: 'side', flip: 1, gap: 150 },
  rak:      { n: 'Rak material',        d: [1800, 600, 1900], mode: 'free' },
  pallet:   { n: 'Pallet + kardus',     d: [1200, 1000, 1150],mode: 'free' },
  panel:    { n: 'Panel listrik',       d: [800, 400, 1800],  mode: 'free' },
  kotak:    { n: 'Kotak custom',        d: [1000, 800, 850],  mode: 'inline', host: 1, ct: 20 },
};
// Jig custom: satu bentuk parametrik, preset cuma titik awal.
CATALOG.jig = { n: 'Jig', d: [400, 350, 110], mode: 'top' };
export const SHAPES = { kotak: 'Kotak', bulat: 'Bulat', hex: 'Segi enam', v: 'V-block (poros)', rata: 'Plat rata + pin' };
export const JIGS = {
  pcb:   { n: 'Jig PCB',         d: [400, 340, 110], j: { shape: 'kotak', nx: 2, nz: 2, px: 120, pz: 90, gap: 1, clamp: 2, pins: 1, lid: 0, rotary: 0, prod: 1, c: '#1f5fa8', pc: '#1f8a4c' } },
  tutup: { n: 'Jig tutup botol', d: [420, 300, 60],  j: { shape: 'bulat', nx: 4, nz: 3, px: 62, pz: 62, gap: 1, clamp: 0, pins: 0, lid: 0, rotary: 0, prod: 1, c: '#e8eaec', pc: '#e02b20' } },
  poros: { n: 'Jig poros',       d: [420, 320, 130], j: { shape: 'v', nx: 1, nz: 3, px: 340, pz: 40, gap: 0, clamp: 0, pins: 0, lid: 0, rotary: 0, prod: 1, c: '#59616a', pc: '#d4d8dc' } },
  baut:  { n: 'Jig baut',        d: [380, 260, 70],  j: { shape: 'hex', nx: 5, nz: 3, px: 46, pz: 46, gap: 1, clamp: 0, pins: 1, lid: 0, rotary: 0, prod: 1, c: '#f5b800', pc: '#8b9299' } },
  tes:   { n: 'Jig tes ICT',     d: [380, 360, 320], j: { shape: 'kotak', nx: 1, nz: 1, px: 240, pz: 180, gap: 1, clamp: 0, pins: 1, lid: 1, rotary: 0, prod: 1, c: '#2b2e32', pc: '#1f8a4c' } },
  las:   { n: 'Jig las',         d: [500, 400, 160], j: { shape: 'rata', nx: 1, nz: 1, px: 300, pz: 200, gap: 0, clamp: 4, pins: 1, lid: 0, rotary: 0, prod: 1, c: '#59616a', pc: '#c9ced3' } },
  putar: { n: 'Jig putar',       d: [360, 360, 180], j: { shape: 'bulat', nx: 2, nz: 2, px: 110, pz: 110, gap: 1, clamp: 0, pins: 1, lid: 0, rotary: 1, prod: 1, c: '#ff4f00', pc: '#e8eaec' } },
};
// Ruang sarang di dalam jig: tepi untuk klem kiri-kanan, strip depan untuk nama.
export function jigSpace(i) {
  const j = i.jig, m = j.clamp ? 60 : 10, w = i.L - 2 * m, d = i.W - 44;
  const maxX = Math.floor(w / j.nx - 8 - 2 * j.gap), maxZ = Math.floor(d / j.nz - 8 - 2 * j.gap), round = j.shape === 'bulat' || j.shape === 'hex';
  const minH = j.shape === 'v' ? Math.ceil((1.21 * j.pz + 4) / .8 / (j.rotary ? .7 : 1)) : 0; // poros harus muat setinggi jig
  return { m, w, d, minH, cw: w / j.nx, cd: d / j.nz, maxX, maxZ, ok: i.H >= minH && j.px <= maxX && (round ? j.px : j.pz) <= maxZ, round };
}
export const okJig = j => j && SHAPES[j.shape] && ['nx', 'nz'].every(k => Number.isInteger(j[k]) && j[k] >= 1 && j[k] <= 12) && ['px', 'pz', 'gap'].every(k => Number.isInteger(j[k]) && j[k] >= 0 && j[k] <= 5000) && [0, 1, 2, 4].includes(j.clamp) && ['c', 'pc'].every(k => /^#[0-9a-f]{6}$/i.test(j[k]));
// Barang di atas meja: ukuran tapak sesudah diputar, dan tempat kosong pertama
export const tapak = i => i.rot % 180 ? [i.W, i.L] : [i.L, i.W];
export const tops = (doc, id) => doc.free.filter(q => q.mode === 'top' && q.host === id).sort((a, b) => a.x - b.x);
export function topSpot(doc, h, i) {
  const [w, d] = tapak(i), X = (h.L - w) / 2, Z = (h.W - d) / 2, kin = tops(doc, h.id).filter(q => q.id !== i.id); if (X < 0 || Z < 0) return null;
  const free = (x, z) => !kin.some(q => { const [a, b] = tapak(q); return Math.abs(q.x - x) < (a + w) / 2 + 10 && Math.abs(q.z - z) < (b + d) / 2 + 10; });
  for (const z of [0, Z, -Z]) for (let k = 0; k <= 2 * X; k += 10) { const x = Math.trunc(i.type === 'jig' ? -X + k : X - k), zz = Math.trunc(z); if (free(x, zz)) return [x, zz]; }
  return null;
}
// Tepi kiri dan depan barang selalu jatuh di milimeter bulat (titik tengahnya boleh setengah mm)
export function edgeSnap(h, i) { const [w, d] = tapak(i), a = (h.L - w) / 2, b = (h.W - d) / 2, q = (v, m) => m < 0 ? 0 : Math.max(0, Math.min(2 * m, Math.round(v + m))) - m; i.x = q(i.x, a); i.z = q(i.z, b); }
export function spread(doc, h) { // bagi rata, jarak antar barang sama (selisih pembulatan maksimal 1 mm)
  const t = tops(doc, h.id), sum = t.reduce((s, i) => s + tapak(i)[0], 0), gap = (h.L - sum) / (t.length + 1);
  if (gap < 0) return 'Total panjang barang melebihi panjang meja.';
  let x = -h.L / 2; for (const i of t) { const w = tapak(i)[0]; x += gap; i.x = x + w / 2; i.z = 0; x += w; } return '';
}
export const RAILS = { roller: 'Roller conveyor', belt: 'Belt conveyor', slide: 'Rel linear + slider' };
export const uid = () => Math.random().toString(36).slice(2, 9);

export const inl = l => l.items.filter(i => i.mode === 'inline').sort((a, b) => a.at - b.at);

// Isi line = barang inline + rel yang mengisi SEMUA celah. Total selalu = l.len.
export function segments(l) {
  const out = []; let x = 0, k = 0;
  for (const i of inl(l)) {
    if (i.at > x) out.push({ rail: true, k: k++, s: x, e: i.at });
    out.push({ item: i, s: i.at, e: i.at + i.L }); x = i.at + i.L;
  }
  if (x < l.len) out.push({ rail: true, k, s: x, e: l.len });
  return out;
}
export const railTotal = l => segments(l).reduce((t, s) => t + (s.rail ? s.e - s.s : 0), 0);

// Celah kosong di jalur tertentu: 'inline', atau sisi 1 / -1
export function gaps(l, lane, skip) {
  const xs = l.items.filter(i => i.id !== skip && (lane === 'inline' ? i.mode === 'inline' : i.mode === 'side' && i.side === lane)).sort((a, b) => a.at - b.at);
  const g = []; let x = 0;
  for (const i of xs) { if (i.at > x) g.push([x, i.at]); x = Math.max(x, i.at + i.L); }
  if (x < l.len) g.push([x, l.len]);
  return g;
}
// Posisi valid terdekat: tidak tumpang tindih, tidak keluar line, nempel kalau sudah dekat.
export function fit(l, lane, len, want, skip, mag = 0) {
  let best = null;
  for (const [s, e] of gaps(l, lane, skip)) {
    if (e - s < len) continue;
    let at = Math.min(Math.max(Math.round(want), s), e - len);
    if (at - s <= mag) at = s; else if (e - len - at <= mag) at = e - len;
    const dist = Math.abs(at - want);
    if (!best || dist < best.dist) best = { at, dist };
  }
  return best && best.at;
}
export const biggest = (l, lane, skip) => Math.max(0, ...gaps(l, lane, skip).map(g => g[1] - g[0]));
const lane = i => i.mode === 'inline' ? 'inline' : i.side;

// Semua operasi balik string error, atau '' kalau berhasil.
export function setLen(l, i, v, f) {
  if (!(v >= 10)) return 'Minimal 10 mm.';
  if (i.mode === 'inline' || i.mode === 'side') {
    const at = fit(l, lane(i), v, i.at, i.id);
    if (at === null) return `Nggak muat. Ruang kosong terpanjang di sini ${f(biggest(l, lane(i), i.id))}.`;
    i.at = at;
  }
  i.L = v; return '';
}
export function setAt(l, i, v, f) {
  const at = fit(l, lane(i), i.L, v, i.id);
  if (at === null) return 'Nggak ada ruang.';
  i.at = at; return at === v ? '' : `Posisi ${f(v)} kepakai atau keluar line, jadi ditaruh di ${f(at)}.`;
}
export function setLineLen(l, v, f) {
  const min = Math.max(100, ...['inline', 1, -1].map(n => l.items.filter(i => ['inline', 'side'].includes(i.mode) && lane(i) === n).reduce((t, i) => t + i.L, 0)));
  if (!(v >= min)) return `Minimal ${f(min)}, karena segitu total barang di line.`;
  if (v > 200000) return 'Maksimal 200 m per line.';
  l.len = v;
  for (const n of ['inline', 1, -1]) { // geser dari ujung kanan supaya semua tetap di dalam line
    let lim = v;
    for (const i of l.items.filter(i => ['inline', 'side'].includes(i.mode) && lane(i) === n).sort((a, b) => b.at - a.at)) {
      i.at = Math.min(i.at, lim - i.L); lim = i.at;
    }
  }
  return '';
}
// Ubah panjang satu potong rel: line ikut memanjang/memendek, barang setelahnya ikut geser.
export function setRail(l, seg, v) {
  if (!(v >= 0)) return 'Panjang nggak valid.';
  const d = v - (seg.e - seg.s);
  if (l.len + d > 200000) return 'Maksimal 200 m per line.';
  const moved = l.items.filter(i => i.mode === 'inline' && i.at >= seg.e);
  const len = l.len + d;
  for (const n of [1, -1]) if (l.items.filter(i => i.mode === 'side' && i.side === n).reduce((t, i) => t + i.L, 0) > len) return 'Barang samping jadi nggak muat.';
  moved.forEach(i => i.at += d);
  return setLineLen(l, len, String);
}

// ---- posisi dunia (mm, putaran kelipatan 90 derajat jadi tetap eksak)
export const turn = (x, z, r) => r === 90 ? [z, -x] : r === 180 ? [-x, -z] : r === 270 ? [-z, x] : [x, z];
export const toWorld = (l, x, z) => { const [a, b] = turn(x, z, l.rot); return [l.x + a, l.z + b]; };
export const toLine = (l, x, z) => turn(x - l.x, z - l.z, (360 - l.rot) % 360);
// Barang samping nempel persis ke tepi bagian line yang ada di sebelahnya
export function sideZ(l, i) {
  let half = 0;
  for (const s of segments(l)) if (s.s < i.at + i.L && s.e > i.at) half = Math.max(half, (s.rail ? l.w : s.item.W) / 2);
  return i.side * (half + (i.gap || 0) + i.W / 2);
}
const rect = (l, cx, cz, w, d) => { const [x, z] = toWorld(l, cx, cz); const q = l.rot % 180; return { x0: x - (q ? d : w) / 2, x1: x + (q ? d : w) / 2, z0: z - (q ? w : d) / 2, z1: z + (q ? w : d) / 2 }; };
export function footprints(doc) {
  const out = [];
  for (const l of doc.lines) {
    for (const s of segments(l)) out.push({ n: s.rail ? `Rel ${s.k + 1} (${l.name})` : s.item.name, id: s.item?.id, line: l.id, rail: s.rail, ...rect(l, (s.s + s.e) / 2, 0, s.e - s.s, s.rail ? l.w : s.item.W) });
    for (const i of l.items) if (i.mode === 'side') out.push({ n: i.name, id: i.id, line: l.id, ...rect(l, i.at + i.L / 2, sideZ(l, i), i.L, i.W) });
  }
  for (const i of doc.free) if (i.mode !== 'top') out.push({ n: i.name, id: i.id, ...rect({ x: i.x, z: i.z, rot: i.rot || 0 }, 0, 0, i.L, i.W) });
  return out;
}
export function check(doc, f) {
  const bad = [];
  for (const l of doc.lines) {
    const sg = segments(l), sum = sg.reduce((t, s) => t + s.e - s.s, 0);
    if (sum !== l.len) bad.push(`${l.name}: total segmen beda ${sum - l.len} mm.`);
    for (const s of sg) if (s.rail && s.e - s.s < 100) bad.push(`${l.name}: rel ${s.k + 1} cuma ${s.e - s.s} mm, terlalu pendek buat dipasang. Rapatkan barangnya.`);
  }
  const fp = footprints(doc), R = doc.room;
  for (let a = 0; a < fp.length; a++) {
    const p = fp[a];
    if (p.x0 < -R.w / 2 || p.x1 > R.w / 2 || p.z0 < -R.d / 2 || p.z1 > R.d / 2) bad.push(`${p.n} keluar dari area lantai.`);
    for (let b = a + 1; b < fp.length; b++) {
      const q = fp[b], ox = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0), oz = Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0);
      if (ox > 0 && oz > 0) bad.push(`${p.n} dan ${q.n} tabrakan ${f(Math.ceil(Math.min(ox, oz)))}.`);
    }
  }
  for (const h of [...doc.lines.flatMap(l => l.items), ...doc.free]) {
    const t = tops(doc, h.id);
    if (h.type === 'jig' && !jigSpace(h).ok) bad.push(`${h.name}: produk nggak muat di sarangnya.`);
    t.forEach((p, a) => { const [w, d] = tapak(p); if (w > h.L || d > h.W) bad.push(`${p.name} lebih besar dari ${h.name}.`);
      for (const q of t.slice(a + 1)) { const [w2, d2] = tapak(q), o = Math.min((w + w2) / 2 - Math.abs(p.x - q.x), (d + d2) / 2 - Math.abs(p.z - q.z)); if (o > 0) bad.push(`${p.name} dan ${q.name} numpuk ${f(Math.ceil(o))} di meja.`); } });
  }
  return [...new Set(bad)];
}

// ---- satuan
const U = { mm: 1, cm: 10, m: 1000 };
export function parse(str, unit) {
  const m = String(str).trim().toLowerCase().replace(/\s+/g, '').match(/^(-?\d*[.,]?\d+|-?\d+[.,])(mm|cm|m)?$/);
  if (!m) return NaN;
  return Math.round(parseFloat(m[1].replace(',', '.')) * U[m[2] || unit]);
}
export const num = (mm, unit) => String(+(mm / U[unit]).toFixed(4)).replace('.', ',');
export const fmt = (mm, unit) => num(mm, unit) + ' ' + unit;

// ---- daftar potong: rel dipotong dari batang stok (first-fit decreasing)
export function cutPlan(doc, stock = 6000, kerf = 3) {
  const pcs = [];
  for (const l of doc.lines) for (const s of segments(l)) if (s.rail) {
    for (let side = 0; side < 2; side++) for (let left = s.e - s.s; left > 0; left -= stock) pcs.push(Math.min(left, stock));
  }
  const bars = [];
  for (const p of pcs.sort((a, b) => b - a)) {
    const b = bars.find(b => b.left >= p + kerf);
    if (b) { b.cuts.push(p); b.left -= p + kerf; } else bars.push({ cuts: [p], left: stock - p });
  }
  return bars;
}

// ---- hitungan waktu
export function timing(l) {
  const v = l.speed * 1000 / 60, pts = [[0, 0]]; let t = 0, worst = null;
  for (const s of segments(l)) {
    const dt = s.rail || !s.item.ct ? (s.e - s.s) / v : s.item.ct;
    if (!s.rail && s.item.ct && (!worst || s.item.ct > worst.ct)) worst = s.item;
    pts.push([t += dt, s.e]);
  }
  const takt = Math.max(worst?.ct || 0, 600 / v); // jarak antar produk minimal 600 mm
  return { pts, lead: t, takt, worst, perHour: 3600 / takt };
}
