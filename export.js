// Penulis file: ZIP (tanpa kompresi) dan DXF R12 (satuan mm)
import { segments, toWorld, sideZ, footprints, tops, tapak } from './model.js';
const tab = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = tab[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
export function zip(files) {
  const out = [], dir = []; let off = 0;
  for (const [name, data] of files) {
    const n = new TextEncoder().encode(name), b = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data), c = crc(b);
    const head = (sig, extra) => { const h = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)); let p = 0; h.setUint32(0, sig, true); p = 4; if (extra) { h.setUint16(4, 20, true); p = 6; } h.setUint16(p, 20, true); h.setUint16(p + 2, 0x800, true); h.setUint16(p + 8, 0x21, true); h.setUint32(p + 10, c, true); h.setUint32(p + 14, b.length, true); h.setUint32(p + 18, b.length, true); h.setUint16(p + 22, n.length, true); if (extra) h.setUint32(42, off, true); return new Uint8Array(h.buffer); };
    const h = head(0x04034b50); dir.push(head(0x02014b50, 1), n); out.push(h, n, b); off += h.length + n.length + b.length;
  }
  const size = dir.reduce((t, d) => t + d.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...out, ...dir, new Uint8Array(e.buffer)]);
}
export function dxf(doc) {
  const o = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  const txt = s => String(s).replace(/[^\x20-\x7e]/g, '?');
  const line = (a, b, c, d, lay) => o.push('0', 'LINE', '8', lay, '10', a, '20', -b, '30', 0, '11', c, '21', -d, '31', 0);
  const text = (x, z, s, lay, h = 80, r = 0) => o.push('0', 'TEXT', '8', lay, '10', x, '20', -z, '30', 0, '40', h, '1', txt(s), '50', r);
  const rect = (x0, z0, x1, z1, lay) => { o.push('0', 'POLYLINE', '8', lay, '66', 1, '70', 1); for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) o.push('0', 'VERTEX', '8', lay, '10', x, '20', -z); o.push('0', 'SEQEND', '8', lay); };
  rect(-doc.room.w / 2, -doc.room.d / 2, doc.room.w / 2, doc.room.d / 2, 'RUANG');
  for (const f of footprints(doc)) { rect(f.x0, f.z0, f.x1, f.z1, f.rail ? 'REL' : 'BARANG'); if (!f.rail) text(f.x0 + 20, f.z1 - 20, f.n, 'TEKS', Math.min(60, (f.x1 - f.x0) / 12)); }
  const onTop = (h, l) => { for (const t of tops(doc, h.id)) { const [w, d] = tapak(t), q = l.rot % 180, [x, z] = toWorld(l, l.cx + t.x, l.cz + t.z), a = (q ? d : w) / 2, b = (q ? w : d) / 2; rect(x - a, z - b, x + a, z + b, 'JIG'); text(x - a + 5, z, t.name, 'TEKS', Math.min(25, a / 6)); } };
  for (const l of doc.lines) for (const i of l.items) onTop(i, { ...l, cx: i.at + i.L / 2, cz: i.mode === 'side' ? sideZ(l, i) : 0 });
  for (const i of doc.free) if (i.mode !== 'top') onTop(i, { x: i.x, z: i.z, rot: i.rot, cx: 0, cz: 0 });
  for (const l of doc.lines) {
    const z = Math.max(l.w / 2, ...segments(l).map(s => s.item ? s.item.W / 2 : 0), ...l.items.filter(i => i.mode === 'side' && i.side > 0).map(i => sideZ(l, i) + i.W / 2)) + 300;
    const p = (x, q) => toWorld(l, x, q), L = (a, b) => line(...a, ...b, 'DIMENSI');
    for (const s of segments(l)) { L(p(s.s, z), p(s.e, z)); L(p(s.s, z - 60), p(s.s, z + 60)); L(p(s.e, z - 60), p(s.e, z + 60)); text(...p(s.s + 40, z + 130), s.e - s.s, 'DIMENSI', 80, l.rot); }
    L(p(0, z + 300), p(l.len, z + 300)); text(...p(l.len / 2, z + 430), l.len, 'DIMENSI', 100, l.rot);
  }
  o.push('0', 'ENDSEC', '0', 'EOF'); return o.join('\n');
}
