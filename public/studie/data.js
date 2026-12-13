// Gemensamt för 3D-studierna (/studie/ och /sol/): laserrutnät, hus ur OpenStreetMap och demodata.
// Kräver att ../assets/skog.js är laddad (SKOG.sweref).

export const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
export const BOSTAD = new Set(['house', 'residential', 'detached', 'apartments', 'semidetached_house', 'terrace', 'farm', 'bungalow', 'cabin', 'dormitory']);
export const EJ_BOSTAD = new Set(['garage', 'garages', 'shed', 'carport', 'roof', 'hut', 'barn', 'greenhouse', 'industrial', 'warehouse', 'service', 'transformer_tower', 'storage_tank', 'stable', 'farm_auxiliary', 'boathouse']);
export const vanta = ms => new Promise(r => setTimeout(r, ms));
export const paus = () => new Promise(r => setTimeout(r, 0));
export function parseLL(s) { const m = String(s).replace(/[()°]/g, ' ').match(/(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)/); if (!m) return null; const v = [+m[1].replace(',', '.'), +m[2].replace(',', '.')]; return Math.abs(v[0]) <= 90 && Math.abs(v[1]) <= 180 ? v : null; }
const b64i16 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Int16Array(u.buffer); };

// Kvadratiskt rutnät i lokala meter runt en punkt (x öster, y norr). z/t i decimeter, t = trädhöjd över mark
// (även hustak syns som "trädhöjd" i laserdatan), -32768 där laserdata saknas.
export class Rutnat {
  constructor(n, steg, z, t) { this.n = n; this.steg = steg; this.hs = (n - 1) / 2 * steg; this.z = z; this.t = t; this.hus = new Uint8Array(n * n); }
  fc(x) { return (x + this.hs) / this.steg; }
  fr(y) { return (this.hs - y) / this.steg; }
  zv(r, c) { return this.z[r * this.n + c] / 10; }
  markZ(x, y) {
    const n = this.n, fc = Math.min(n - 1.0001, Math.max(0, this.fc(x))), fr = Math.min(n - 1.0001, Math.max(0, this.fr(y)));
    const c = fc | 0, r = fr | 0, dx = fc - c, dy = fr - r;
    const a = this.zv(r, c) + (this.zv(r, c + 1) - this.zv(r, c)) * dx, b = this.zv(r + 1, c) + (this.zv(r + 1, c + 1) - this.zv(r + 1, c)) * dx;
    return a + (b - a) * dy;
  }
  // trädhöjd (m) i närmaste cell; 0 om ingen skog, hus eller laserdata saknas
  tradH(x, y) {
    const c = Math.round(this.fc(x)), r = Math.round(this.fr(y));
    if (c < 0 || r < 0 || c >= this.n || r >= this.n) return 0;
    const i = r * this.n + c, v = this.t[i];
    return v === -32768 || this.hus[i] ? 0 : v / 10;
  }
}

export async function hamtaRuta(plats, hs, steg, demoOpt) {
  try {
    const r = await fetch(`../api/ruta.php?lat=${plats[0]}&lon=${plats[1]}&halvsida=${hs}&steg=${steg}`, { cache: 'no-cache' });
    if (r.ok) {
      const d = await r.json();
      if (d.tackt) return { demo: false, e0: d.e0, n0: d.n0, grid: new Rutnat(d.n, d.steg, b64i16(d.z), b64i16(d.t)) };
    }
  } catch (e) { console.warn('Laserdata kunde inte hämtas', e); }
  return { demo: true, grid: demoRuta(hs, steg, demoOpt) };
}

const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

// Påhittad terräng när laserdata saknas (lokalt eller utanför bearbetade områden)
export function demoRuta(hsIn, steg, { fri = 40, hus = [] } = {}) {
  const n = Math.floor(2 * hsIn / steg) + 1, hs = (n - 1) / 2 * steg, z = new Int16Array(n * n), t = new Int16Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const x = c * steg - hs, y = hs - r * steg;
    const zz = 20 + 14 * Math.sin(x / 260) * Math.cos(y / 310) + 8 * Math.sin((x + y) / 140) + 3 * Math.cos(x / 55 - y / 70);
    const skog = Math.sin(x / 170 + 1) + Math.cos(y / 210) + 0.6 * Math.sin((x - y) / 90) > 0.2 && Math.hypot(x, y) > fri;
    z[r * n + c] = Math.round(zz * 10);
    t[r * n + c] = skog ? Math.round((8 + 14 * hash(Math.round(x / 6), Math.round(y / 6))) * 10 * (hash(c, r) > 0.25 ? 1 : 0.2)) : 0;
  }
  // Hustaken syns i laserdatan – lägg in demohusen på samma sätt
  const g = new Rutnat(n, steg, z, t);
  for (const h of hus) {
    const xs = h.poly.map(p => p[0]), ys = h.poly.map(p => p[1]);
    for (let r = Math.max(0, Math.floor(g.fr(Math.max(...ys)))); r <= Math.min(n - 1, Math.ceil(g.fr(Math.min(...ys)))); r++)
      for (let c = Math.max(0, Math.floor(g.fc(Math.min(...xs)))); c <= Math.min(n - 1, Math.ceil(g.fc(Math.max(...xs)))); c++)
        if (iPoly(c * steg - hs, hs - r * steg, h.poly)) t[r * n + c] = Math.round(h.demoH * 10);
  }
  return g;
}

export function lokalFran(plats, e0, n0) {
  if (e0 == null) { // demo: enkel plan projektion
    const kx = 111320 * Math.cos(rad(plats[0])), ky = 111320;
    return ([la, lo]) => [(lo - plats[1]) * kx, (la - plats[0]) * ky];
  }
  return ([la, lo]) => { const [e, n] = SKOG.sweref(la, lo); return [e - e0, n - n0]; };
}

export async function hamtaHus(plats, hs, lokal) {
  const dla = hs / 111320, dlo = hs / (111320 * Math.cos(rad(plats[0])));
  const bbox = [plats[0] - dla, plats[1] - dlo, plats[0] + dla, plats[1] + dlo].map(v => v.toFixed(5)).join(',');
  for (let f = 0; f < 2; f++) {
    try {
      const r = await fetch(`../api/hus.php?bbox=${bbox}`);
      if (r.ok) { const d = await r.json(); return d.hus.map(h => ({ ...h, poly: h.geo.map(lokal) })); }
    } catch (_) { }
    await vanta(1500);
  }
  return null;
}

export async function hamtaVagar(plats, hs, lokal) {
  const dla = hs / 111320, dlo = hs / (111320 * Math.cos(rad(plats[0])));
  const bbox = [plats[0] - dla, plats[1] - dlo, plats[0] + dla, plats[1] + dlo].map(v => v.toFixed(5)).join(',');
  for (let f = 0; f < 2; f++) {
    try {
      const r = await fetch(`../api/vagar.php?bbox=${bbox}`);
      if (r.ok) { const d = await r.json(); return d.vagar.map(v => ({ ...v, linje: v.geo.map(lokal) })); }
    } catch (_) { }
    await vanta(1500);
  }
  return null;
}

// Demovägar: en genomfartsväg, en villagata och en stig
export function demoVagar(hs) {
  const linje = (f, a, b) => { const ut = []; for (let t = a; t <= b; t += 4) ut.push(f(t)); return ut; };
  return [
    { typ: 'tertiary', yta: 'asphalt', namn: 'Demovägen', linje: linje(t => [t, -40 + 25 * Math.sin(t / 90)], -hs, hs) },
    { typ: 'residential', yta: 'asphalt', linje: linje(t => [18 + 6 * Math.sin(t / 40), t], -40 + 25 * Math.sin(18 / 90), 140) },
    { typ: 'track', yta: 'gravel', linje: linje(t => [-t, 60 + 0.4 * t], 0, hs) },
    { typ: 'path', linje: linje(t => [-30 + 10 * Math.sin(t / 20), -t], 40, hs) },
  ];
}

// Demohus: ringar av villor med garage, plus ett hus mitt i (objektet)
export function demoHus(hs, { mitt = false } = {}) {
  const ut = [], h = k => hash(k, k * 0.37 + 1);
  const rekt = (cx, cy, w, l, v) => { const p = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([x, y]) => [cx + x * Math.cos(v) - y * Math.sin(v), cy + x * Math.sin(v) + y * Math.cos(v)]); return [...p, p[0]]; };
  if (mitt) ut.push({ id: 'mitt', typ: 'house', poly: rekt(0, 0, 14, 9, 0.3), demoH: 6.5 });
  const antal = Math.round(70 * Math.min(1, hs / 1000) + 20);
  for (let k = 0; k < antal; k++) {
    const a = h(k) * 2 * Math.PI, d = (mitt ? 30 : 120) + h(k + 100) * (hs - (mitt ? 40 : 150)), cx = Math.sin(a) * d, cy = Math.cos(a) * d;
    const bostad = h(k + 5) > 0.3, w = bostad ? 10 + h(k + 7) * 6 : 6 + h(k + 7) * 3, l = bostad ? 7 + h(k + 9) * 4 : 5 + h(k + 9) * 2;
    if (mitt && ut.some(o => Math.hypot(o.cx0 - cx, o.cy0 - cy) < 22)) continue;
    ut.push({ id: k, typ: bostad ? 'house' : 'shed', poly: rekt(cx, cy, w, l, h(k + 3) * Math.PI), demoH: bostad ? 5.5 + h(k + 11) * 2 : 3, cx0: cx, cy0: cy });
  }
  return ut;
}

export function iPoly(x, y, p) {
  let inne = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inne = !inne;
  }
  return inne;
}

// Husens höjd ur laserdatan: taket syns som "trädhöjd" i rutnätet. Markerar husens celler i g.hus
// så att de inte räknas som skog, och (om idRaster ges) vilket hus cellen tillhör (index+1).
export function matHus(hus, g, idRaster) {
  const ut = [];
  for (const h of hus) {
    const p = h.poly; if (p.length < 4) continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, ax = 0, ay = 0, A = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const [xa, ya] = p[i], [xb, yb] = p[i + 1], k = xa * yb - xb * ya;
      A += k; ax += (xa + xb) * k; ay += (ya + yb) * k;
      x0 = Math.min(x0, xa); x1 = Math.max(x1, xa); y0 = Math.min(y0, ya); y1 = Math.max(y1, ya);
    }
    A /= 2; if (Math.abs(A) < 8) continue;
    const cx = ax / (6 * A), cy = ay / (6 * A);
    if (Math.abs(cx) > g.hs - 5 || Math.abs(cy) > g.hs - 5) continue;
    const id = ut.length + 1;
    const tak = [], c0 = Math.floor(g.fc(x0 - g.steg)), c1 = Math.ceil(g.fc(x1 + g.steg)), r0 = Math.floor(g.fr(y1 + g.steg)), r1 = Math.ceil(g.fr(y0 - g.steg));
    let zmin = Infinity;
    for (let r = Math.max(0, r0); r <= Math.min(g.n - 1, r1); r++) for (let c = Math.max(0, c0); c <= Math.min(g.n - 1, c1); c++) {
      const x = c * g.steg - g.hs, y = g.hs - r * g.steg, inne = iPoly(x, y, p);
      // cellen räknas till huset om den ligger inne eller inom en cell från väggen
      let nara = inne;
      if (!nara) for (const [dx, dy] of [[g.steg, 0], [-g.steg, 0], [0, g.steg], [0, -g.steg]]) if (iPoly(x + dx, y + dy, p)) { nara = true; break; }
      if (!nara) continue;
      g.hus[r * g.n + c] = 1;
      if (idRaster && !idRaster[r * g.n + c]) idRaster[r * g.n + c] = id;
      if (inne) { const v = g.t[r * g.n + c]; if (v !== -32768 && v > 15) tak.push(v / 10); zmin = Math.min(zmin, g.zv(r, c)); }
    }
    if (!isFinite(zmin)) zmin = g.markZ(cx, cy);
    tak.sort((a, b) => a - b);
    let hojd = tak.length >= 2 ? tak[Math.floor(tak.length * 0.75)] : null, kalla = 'laser';
    if (hojd == null) { kalla = 'antagen'; hojd = h.hojd ?? (h.vaningar ? h.vaningar * 3 + 1.5 : EJ_BOSTAD.has(h.typ) ? 3 : 5.5); }
    hojd = Math.min(30, Math.max(2.5, hojd));
    const d = Math.hypot(cx, cy), brg = (deg(Math.atan2(cx, cy)) + 360) % 360;
    ut.push({ ...h, id, cx, cy, A: Math.abs(A), zmin, hojd, hojdKalla: kalla, d, brg, bostad: BOSTAD.has(h.typ) || (h.typ === 'yes' && Math.abs(A) > 40 && Math.abs(A) < 600) });
  }
  return ut;
}
