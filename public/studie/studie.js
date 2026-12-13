// 3D-studie av skjutbullret runt en skjutplats (prototyp).
// Terräng och skog ur Lantmäteriets laserdata (api/ruta.php), hus ur OpenStreetMap (api/hus.php),
// ljudnivåer med samma modell som resten av sajten (assets/modell.js, BM.profil + BM.lm).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = id => document.getElementById(id);
const GPSSK = [57.671506, 11.943388];
const GRATIS_HALVSIDA = 2500;                 // samma gratisområde som api/lib/config.php
const NIVAER = [55, 65, 70];
const BAND = [                                 // färg per nivåband (från lägsta)
  { min: 70, f: '#D7301F', namn: 'över 70 dBA' },
  { min: 65, f: '#F08A24', namn: '65–70 dBA' },
  { min: 55, f: '#F5CF3A', namn: '55–65 dBA' },
];
const BOSTAD = new Set(['house', 'residential', 'detached', 'apartments', 'semidetached_house', 'terrace', 'farm', 'bungalow', 'cabin', 'dormitory']);
const EJ_BOSTAD = new Set(['garage', 'garages', 'shed', 'carport', 'roof', 'hut', 'barn', 'greenhouse', 'industrial', 'warehouse', 'service', 'transformer_tower', 'storage_tank', 'stable', 'farm_auxiliary', 'boathouse']);
const HK = 1.5, HM = 1.5, MARK = 'A', MIN_D = 50;

const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const alfa = (brg, rikt) => Math.abs(((brg - rikt + 540) % 360) - 180);
const kompass = b => ['norr', 'nordnordost', 'nordost', 'ostnordost', 'öster', 'ostsydost', 'sydost', 'sydsydost', 'söder', 'sydsydväst', 'sydväst', 'västsydväst', 'väster', 'västnordväst', 'nordväst', 'nordnordväst'][Math.round(((b % 360) + 360) % 360 / 22.5) % 16];
const fmt = (x, d = 0) => x.toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
const paus = () => new Promise(r => setTimeout(r, 0));
function parseLL(s) { const m = String(s).replace(/[()°]/g, ' ').match(/(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)/); if (!m) return null; const v = [+m[1].replace(',', '.'), +m[2].replace(',', '.')]; return Math.abs(v[0]) <= 90 && Math.abs(v[1]) <= 180 ? v : null; }
const band = L => BAND.find(b => L >= b.min) || null;

// ---------- Inställningar från adressen ----------
const q = new URLSearchParams(location.search);
const P = {
  plats: parseLL(q.get('p') || '') || GPSSK,
  vapen: Math.min(VAPEN.length - 1, Math.max(0, parseInt(q.get('v') ?? '24', 10) || 0)),
  rikt: ((parseInt(q.get('rikt') ?? '350', 10) || 0) % 360 + 360) % 360,
  hs: [500, 1000, 1500].includes(+q.get('r')) ? +q.get('r') : 1000,
  kor: q.get('kor') === '1',
};
const nara = (a, b, m) => Math.abs(a[0] - b[0]) * 111320 < m && Math.abs(a[1] - b[1]) * 111320 * Math.cos(rad(a[0])) < m;
const gratis = nara(P.plats, GPSSK, GRATIS_HALVSIDA);
const platsNamn = nara(P.plats, GPSSK, 300) ? 'GPSSK:s skjutbana, Göteborg' : `Skjutplats ${fmt(P.plats[0], 5)}, ${fmt(P.plats[1], 5)}`;

function visa(vy) { for (const v of ['vy-form', 'vy-steg', 'vy-res']) $(v).hidden = v !== vy; window.scrollTo(0, 0); }

// ---------- Formuläret ----------
function visaForm() {
  $('f-plats').value = `${P.plats[0].toFixed(6)}, ${P.plats[1].toFixed(6)}`;
  $('f-vapen').innerHTML = VAPEN.map((v, i) => `<option value="${i}">${v[0]}</option>`).join('');
  $('f-vapen').value = P.vapen; $('f-rikt').value = P.rikt; $('f-r').value = P.hs;
  $('form').onsubmit = e => {
    e.preventDefault();
    const p = parseLL($('f-plats').value);
    if (!p) { $('f-plats').classList.add('bad'); $('f-plats').focus(); return false; }
    const u = new URLSearchParams({ p: `${p[0].toFixed(6)},${p[1].toFixed(6)}`, v: $('f-vapen').value, rikt: String(Math.round(+$('f-rikt').value || 0)), r: $('f-r').value, kor: '1' });
    location.search = u.toString();
    return false;
  };
  visa('vy-form');
}

// ---------- Steglistan ----------
const STEG = [
  'Hittar skjutplatsen',
  'Hämtar markhöjd ur Lantmäteriets laserskanning',
  'Läser trädhöjderna ur laserdatan',
  'Hämtar husen',
  'Mäter husens höjd',
  'Räknar ljudets väg till varje hus',
  'Räknar ljudnivån i hela området',
  'Bygger 3D-modellen',
  'Färdigställer studien',
];
let stegNu = -1;
function steg(i, extra) {
  stegNu = i;
  $('steg').innerHTML = STEG.map((t, k) => `<li class="${k < i ? 'klar' : k === i ? 'aktiv' : ''}">${k === i && extra ? `<span>${t}<small>${extra}</small></span>` : t}</li>`).join('');
}
function stegFel(msg) {
  const li = $('steg').children[stegNu];
  if (li) { li.className = 'fel'; li.innerHTML = `<span>${STEG[stegNu]}<small>${msg}</small></span>`; }
  $('steg-not').innerHTML = `Något gick fel. <a href="?">Försök igen</a>`;
}
const vanta = ms => new Promise(r => setTimeout(r, ms));

// ---------- Rutnät ----------
const b64i16 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Int16Array(u.buffer); };

class Rutnat {
  constructor(n, steg, z, t) { this.n = n; this.steg = steg; this.hs = (n - 1) / 2 * steg; this.z = z; this.t = t; this.hus = new Uint8Array(n * n); }
  // lokala meter (x öster, y norr) → fraktionellt index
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

async function hamtaRuta() {
  const steg = P.hs <= 500 ? 2 : P.hs <= 1000 ? 4 : 6;
  try {
    const r = await fetch(`../api/ruta.php?lat=${P.plats[0]}&lon=${P.plats[1]}&halvsida=${P.hs}&steg=${steg}`);
    if (r.ok) {
      const d = await r.json();
      if (d.tackt) return { demo: false, e0: d.e0, n0: d.n0, grid: new Rutnat(d.n, d.steg, b64i16(d.z), b64i16(d.t)) };
    }
  } catch (_) { /* faller tillbaka på demodata */ }
  return { demo: true, grid: demoRuta(steg) };
}

// Påhittad terräng när laserdata saknas (lokalt eller utanför bearbetade områden)
function demoRuta(steg) {
  const n = Math.floor(2 * P.hs / steg) + 1, hs = (n - 1) / 2 * steg, z = new Int16Array(n * n), t = new Int16Array(n * n);
  const h = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const x = c * steg - hs, y = hs - r * steg;
    const zz = 20 + 14 * Math.sin(x / 260) * Math.cos(y / 310) + 8 * Math.sin((x + y) / 140) + 3 * Math.cos(x / 55 - y / 70);
    const skog = Math.sin(x / 170 + 1) + Math.cos(y / 210) + 0.6 * Math.sin((x - y) / 90) > 0.2 && Math.hypot(x, y) > 40;
    z[r * n + c] = Math.round(zz * 10);
    t[r * n + c] = skog ? Math.round((8 + 14 * h(Math.round(x / 6), Math.round(y / 6))) * 10 * (h(c, r) > 0.25 ? 1 : 0.2)) : 0;
  }
  return new Rutnat(n, steg, z, t);
}

// ---------- Hus ----------
function lokalFran(e0, n0) {
  if (e0 == null) { // demo: enkel plan projektion
    const kx = 111320 * Math.cos(rad(P.plats[0])), ky = 111320;
    return ([la, lo]) => [(lo - P.plats[1]) * kx, (la - P.plats[0]) * ky];
  }
  return ([la, lo]) => { const [e, n] = SKOG.sweref(la, lo); return [e - e0, n - n0]; };
}

async function hamtaHus(lokal, demo) {
  if (demo) return demoHus();
  const dla = P.hs / 111320, dlo = P.hs / (111320 * Math.cos(rad(P.plats[0])));
  const bbox = [P.plats[0] - dla, P.plats[1] - dlo, P.plats[0] + dla, P.plats[1] + dlo].map(v => v.toFixed(5)).join(',');
  for (let f = 0; f < 2; f++) {
    try {
      const r = await fetch(`../api/hus.php?bbox=${bbox}`);
      if (r.ok) { const d = await r.json(); return d.hus.map(h => ({ ...h, poly: h.geo.map(lokal) })); }
    } catch (_) { }
    await vanta(1500);
  }
  return null;
}

function demoHus() {
  const ut = [], h = k => { const s = Math.sin(k * 91.7) * 1e4; return s - Math.floor(s); };
  for (let k = 0; k < 70; k++) {
    const a = h(k) * 2 * Math.PI, d = 120 + h(k + 100) * (P.hs - 150), cx = Math.sin(a) * d, cy = Math.cos(a) * d;
    const w = 9 + h(k + 7) * 8, l = 7 + h(k + 9) * 5, v = h(k + 3) * Math.PI;
    const p = [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]].map(([x, y]) => [cx + x * Math.cos(v) - y * Math.sin(v), cy + x * Math.sin(v) + y * Math.cos(v)]);
    ut.push({ id: k, typ: h(k + 5) > 0.3 ? 'house' : 'shed', vaningar: null, hojd: null, poly: [...p, p[0]] });
  }
  return ut;
}

function iPoly(x, y, p) {
  let inne = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inne = !inne;
  }
  return inne;
}

// Husens höjd ur laserdatan: taket syns som "trädhöjd" i rutnätet. Markerar också husens celler
// så att de inte räknas som skog (känd begränsning i områdesexporten).
function matHus(hus, g) {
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
    const tak = [], c0 = Math.floor(g.fc(x0 - g.steg)), c1 = Math.ceil(g.fc(x1 + g.steg)), r0 = Math.floor(g.fr(y1 + g.steg)), r1 = Math.ceil(g.fr(y0 - g.steg));
    let zmin = Infinity;
    for (let r = Math.max(0, r0); r <= Math.min(g.n - 1, r1); r++) for (let c = Math.max(0, c0); c <= Math.min(g.n - 1, c1); c++) {
      const x = c * g.steg - g.hs, y = g.hs - r * g.steg;
      // cellen räknas till huset om den ligger inne eller inom en cell från väggen
      let nara = iPoly(x, y, p);
      if (!nara) for (const [dx, dy] of [[g.steg, 0], [-g.steg, 0], [0, g.steg], [0, -g.steg]]) if (iPoly(x + dx, y + dy, p)) { nara = true; break; }
      if (!nara) continue;
      g.hus[r * g.n + c] = 1;
      if (iPoly(x, y, p)) { const v = g.t[r * g.n + c]; if (v !== -32768 && v > 15) tak.push(v / 10); zmin = Math.min(zmin, g.zv(r, c)); }
    }
    if (!isFinite(zmin)) zmin = g.markZ(cx, cy);
    tak.sort((a, b) => a - b);
    let hojd = tak.length >= 2 ? tak[Math.floor(tak.length * 0.75)] : null, kalla = 'laser';
    if (hojd == null) { kalla = 'antagen'; hojd = h.hojd ?? (h.vaningar ? h.vaningar * 3 + 1.5 : EJ_BOSTAD.has(h.typ) ? 3 : 5.5); }
    hojd = Math.min(30, Math.max(2.5, hojd));
    const d = Math.hypot(cx, cy), brg = (deg(Math.atan2(cx, cy)) + 360) % 360;
    ut.push({ ...h, cx, cy, A: Math.abs(A), zmin, hojd, hojdKalla: kalla, d, brg, bostad: BOSTAD.has(h.typ) || (h.typ === 'yes' && Math.abs(A) > 40 && Math.abs(A) < 600) });
  }
  return ut;
}

// ---------- Ljudnivåer ----------
function nivaTill(g, x, y, v, gk, ds, buf) {
  const d = Math.hypot(x, y);
  const n = Math.max(2, Math.ceil(d / ds)), { s, z, t } = buf;
  for (let i = 0; i <= n; i++) {
    const f = i / n, xx = x * f, yy = y * f;
    s[i] = d * f; z[i] = g.markZ(xx, yy);
    const th = i > 0 && i < n ? g.tradH(xx, yy) : 0;
    t[i] = th >= 2 ? z[i] + th : NaN;
  }
  const p = BM.profil(s.subarray(0, n + 1), z.subarray(0, n + 1), t.subarray(0, n + 1), HK, HM);
  const brg = (deg(Math.atan2(x, y)) + 360) % 360;
  const r = BM.lm(v, gk, alfa(brg, P.rikt), d, p.h, p.he, p.ltot, MARK);
  return { LM: r.LM, he: p.he, ltot: p.ltot, d, brg };
}
const nyBuf = () => ({ s: new Float64Array(4000), z: new Float64Array(4000), t: new Float64Array(4000) });

async function nivaKarta(g, v, gk, prog) {
  const ms = g.steg * (g.steg <= 2 ? 4 : 2);         // ca 8–12 m mellan beräkningspunkterna
  const m = Math.floor(2 * g.hs / ms) + 1, L = new Float32Array(m * m), buf = nyBuf();
  let t0 = performance.now();
  for (let r = 0; r < m; r++) {
    for (let c = 0; c < m; c++) {
      const x = c * ms - g.hs, y = g.hs - r * ms, d = Math.hypot(x, y);
      L[r * m + c] = d < MIN_D ? NaN : nivaTill(g, x, y, v, gk, 4, buf).LM;
    }
    if (performance.now() - t0 > 60) { prog(Math.round(100 * r / m)); await paus(); t0 = performance.now(); }
  }
  return { m, ms, L };
}

// ---------- 3D ----------
let rend, scen, kam, kontroll, etiketter = [], hemVy;
function rendera() {
  rend.render(scen, kam);
  const w = rend.domElement.clientWidth, h = rend.domElement.clientHeight, v = new THREE.Vector3();
  for (const e of etiketter) {
    v.copy(e.pos).project(kam);
    const syns = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
    e.el.style.display = syns ? '' : 'none';
    if (syns) { e.el.style.left = `${(v.x + 1) / 2 * w}px`; e.el.style.top = `${(1 - v.y) / 2 * h}px`; }
  }
}

function byggScen(g, hus, nk, z0, topp) {
  const box = $('vy3d');
  rend = new THREE.WebGLRenderer({ antialias: true });
  rend.setPixelRatio(Math.min(2, devicePixelRatio));
  rend.setSize(box.clientWidth, box.clientHeight);
  rend.outputColorSpace = THREE.SRGBColorSpace;
  box.prepend(rend.domElement);
  scen = new THREE.Scene();
  const himmel = new THREE.Color('#A9BCC9');
  scen.background = himmel;
  scen.fog = new THREE.Fog(himmel, g.hs * 1.3, g.hs * 3.2);
  kam = new THREE.PerspectiveCamera(38, box.clientWidth / box.clientHeight, 2, g.hs * 8);
  scen.add(new THREE.HemisphereLight('#EEF3F7', '#6E7A62', 1.6));
  const sol = new THREE.DirectionalLight('#FFF6E8', 1.5); sol.position.set(-0.5, 1, 0.7); scen.add(sol);

  // Världen: x öster, y upp, z söder (lokala meter → three: X=x, Y=höjd, Z=-y)
  const Y = zz => zz - z0;

  // Terräng – samma rutnät som nivåkartan
  const { m, ms, L } = nk;
  const geo = new THREE.PlaneGeometry(2 * g.hs, 2 * g.hs, m - 1, m - 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const grund = new THREE.Color('#8C9A7E'), skogC = new THREE.Color('#6F8763'), blandC = new THREE.Color(), bandC = BAND.map(b => new THREE.Color(b.f));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = -pos.getZ(i);
    pos.setY(i, Y(g.markZ(x, y)));
    const th = g.tradH(x, y);
    blandC.copy(th >= 2 ? skogC : grund);
    const r = Math.round((g.hs - y) / ms), c = Math.round((x + g.hs) / ms), l = L[r * m + c];
    const bi = isNaN(l) ? 0 : BAND.findIndex(b => l >= b.min);
    if (bi >= 0) blandC.lerp(bandC[bi], 0.5);
    col.set([blandC.r, blandC.g, blandC.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  scen.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })));

  // Träd: lokala toppar i trädhöjden, lågpolygon som i Soltvilling-stilen
  const toppar = [], n = g.n, st = g.steg, rad2 = Math.max(1, Math.round(6 / st));
  for (let r = rad2; r < n - rad2; r += 1) for (let c = rad2; c < n - rad2; c += 1) {
    const i = r * n + c, v = g.t[i];
    if (v === -32768 || v < 30 || g.hus[i]) continue;
    let max = true;
    for (let dr = -rad2; dr <= rad2 && max; dr++) for (let dc = -rad2; dc <= rad2; dc++) if ((dr || dc) && g.t[i + dr * n + dc] > v) { max = false; break; }
    if (max) toppar.push([c * st - g.hs, g.hs - r * st, v / 10]);
  }
  const MAXT = 30000, gall = toppar.length > MAXT ? MAXT / toppar.length : 1;
  const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
  const barr = [], lov = [];
  for (const tp of toppar) { const hh = hash(tp[0], tp[1]); if (hh > gall) continue; (hash(tp[1], tp[0]) < 0.45 ? barr : lov).push(tp); }
  const stam = new THREE.CylinderGeometry(0.18, 0.25, 1, 5).translate(0, 0.5, 0);
  const barrG = mergeGeometries([new THREE.ConeGeometry(0.32, 0.78, 7).translate(0, 0.61, 0), stam.clone().scale(1, 0.25, 1)].map(x => x.toNonIndexed()));
  const lovG = mergeGeometries([new THREE.IcosahedronGeometry(0.3, 0).scale(1, 1.15, 1).translate(0, 0.64, 0), stam.clone().scale(1, 0.4, 1)].map(x => x.toNonIndexed()));
  const lagTrad = (lista, gg, farger) => {
    if (!lista.length) return;
    const mesh = new THREE.InstancedMesh(gg, new THREE.MeshLambertMaterial({ flatShading: true }), lista.length);
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    lista.forEach(([x, y, h], k) => {
      const hh = hash(x + 3, y), w = h * (0.55 + 0.25 * hh);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hh * 6.28);
      mtx.compose(p.set(x, Y(g.markZ(x, y)), -y), q, s.set(w, h, w));
      mesh.setMatrixAt(k, mtx); mesh.setColorAt(k, c.set(farger[Math.floor(hh * farger.length)]));
    });
    scen.add(mesh);
  };
  lagTrad(barr, barrG, ['#7FA86A', '#8DB677', '#74A062', '#97BD80']);
  lagTrad(lov, lovG, ['#A9CB8C', '#B7D39B', '#9CC283', '#C3DBA6']);

  // Hus: strängpressade fotavtryck, färgade efter ljudnivå
  const husMat = BAND.map(b => new THREE.MeshLambertMaterial({ color: new THREE.Color('#F4F3EE').lerp(new THREE.Color(b.f), 0.75) }));
  const vitMat = new THREE.MeshLambertMaterial({ color: '#F1F1ED' });
  const kantMat = new THREE.LineBasicMaterial({ color: '#9A9CA0' });
  for (const h of hus) {
    const sh = new THREE.Shape(h.poly.slice(0, -1).map(([x, y]) => new THREE.Vector2(x, y)));
    const gg = new THREE.ExtrudeGeometry(sh, { depth: h.hojd + 1, bevelEnabled: false });
    gg.rotateX(-Math.PI / 2); gg.translate(0, Y(h.zmin) - 1, 0);
    const bi = h.LM == null ? -1 : BAND.findIndex(b => h.LM >= b.min);
    scen.add(new THREE.Mesh(gg, bi >= 0 ? husMat[bi] : vitMat));
    const kant = new THREE.LineSegments(new THREE.EdgesGeometry(gg, 30), kantMat); scen.add(kant);
  }

  // Skjutplatsen: gul pelare och pil i skjutriktningen
  const zs = Y(g.markZ(0, 0)), gul = new THREE.MeshLambertMaterial({ color: '#FFD400' });
  const pelare = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 14, 16), gul); pelare.position.set(0, zs + 7, 0); scen.add(pelare);
  const pil = new THREE.Shape([[-3, 0], [3, 0], [3, 34], [9, 34], [0, 52], [-9, 34], [-3, 34]].map(([a, b]) => new THREE.Vector2(a, b)));
  const pilG = new THREE.ShapeGeometry(pil); pilG.rotateX(-Math.PI / 2);
  const pilM = new THREE.Mesh(pilG, new THREE.MeshBasicMaterial({ color: '#111', transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
  pilM.rotation.y = -rad(P.rikt); pilM.position.set(0, zs + 1.2, 0); scen.add(pilM);

  // Etiketter
  const lab = (html, x, y, zz, kl = '') => { const el = document.createElement('div'); el.className = 'etikett ' + kl; el.innerHTML = html; $('etiketter').append(el); etiketter.push({ el, pos: new THREE.Vector3(x, zz, -y) }); };
  lab(`Skjutplatsen<small>${VAPEN[P.vapen][0].split(/ [–-] /)[0]}</small>`, 0, 0, zs + 18, 'gul');
  if (topp) lab(`Mest utsatt<small>${topp.LMtxt} · ${fmt(topp.d)} m</small>`, topp.cx, topp.cy, Y(topp.zmin) + topp.hojd + 6);

  // Kamera: snett från motsatt sida, så att både skjutplatsen och mest utsatta huset syns
  kontroll = new OrbitControls(kam, rend.domElement);
  kontroll.enableDamping = true; kontroll.maxPolarAngle = rad(84); kontroll.minDistance = 30; kontroll.maxDistance = g.hs * 3.5;
  const mx = topp ? topp.cx / 2 : 0, my = topp ? topp.cy / 2 : 0, spann = Math.max(320, topp ? topp.d * 1.5 : 500);
  const mal = new THREE.Vector3(mx, Y(g.markZ(mx, my)), -my);
  const vinkel = topp ? Math.atan2(topp.cx, topp.cy) + Math.PI / 2 : rad(P.rikt + 180), avst = spann * 1.25;
  hemVy = { mal, pos: new THREE.Vector3(mx + Math.sin(vinkel) * avst, mal.y + avst * 0.8, -(my + Math.cos(vinkel) * avst)) };
  const hem = () => { kontroll.target.copy(hemVy.mal); kam.position.copy(hemVy.pos); kontroll.update(); rendera(); };
  hem(); $('b-hem').onclick = hem;
  let ritar = false;
  const loop = () => { const andrat = kontroll.update(); rendera(); if (andrat) requestAnimationFrame(loop); else ritar = false; };
  kontroll.addEventListener('change', () => { if (!ritar) { ritar = true; requestAnimationFrame(loop); } });
  new ResizeObserver(() => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; rend.setSize(w, h); kam.aspect = w / h; kam.updateProjectionMatrix(); rendera(); }).observe(box);
}

// ---------- Huvudflödet ----------
async function kor() {
  visa('vy-steg');
  $('steg-plats').textContent = platsNamn;
  const [namn, gk, v] = VAPEN[P.vapen];
  try {
    steg(0); await vanta(300);
    steg(1);
    const rut = await hamtaRuta();
    const g = rut.grid;
    steg(2); await vanta(150);
    let tackt = 0; for (let i = 0; i < g.t.length; i++) if (g.t[i] !== -32768) tackt++;
    const harLaser = tackt > g.t.length * 0.5;
    steg(3);
    const lokal = lokalFran(rut.demo ? null : rut.e0, rut.demo ? null : rut.n0);
    let husRa = await hamtaHus(lokal, rut.demo);
    const husFel = husRa === null; if (husFel) husRa = [];
    steg(4, `${fmt(husRa.length)} byggnader`); await paus();
    const hus = matHus(husRa, g);
    steg(5);
    const buf = nyBuf();
    for (const h of hus) if (h.d >= MIN_D) {
      // Mottagarpunkt: husets hörn/vägg närmast skjutplatsen (mest utsatta fasaden)
      let bx = h.cx, by = h.cy, bd = h.d;
      for (const [x, y] of h.poly) { const d = Math.hypot(x, y); if (d < bd) { bd = d; bx = x; by = y; } }
      const k = 1 - Math.min(2, bd * 0.02) / bd;           // ett par meter utanför väggen
      const r = nivaTill(g, bx * k, by * k, v, gk, 2, buf);
      Object.assign(h, { LM: r.LM, he: r.he, ltot: r.ltot, dm: r.d });
    }
    steg(6);
    const nk = await nivaKarta(g, v, gk, p => steg(6, `${p} %`));
    steg(7); await paus();
    const z0 = g.markZ(0, 0);
    const bed = hus.filter(h => h.LM != null), bost = bed.filter(h => h.bostad);
    const urval = (bost.length ? bost : bed).sort((a, b) => b.LM - a.LM);
    const topp = urval[0] || null;
    if (topp) topp.LMtxt = gratis ? `${fmt(topp.LM)} dBA` : 'xx dBA';
    steg(8); await paus();
    visa('vy-res');
    byggScen(g, hus, nk, z0, topp);
    visaResultat({ g, hus: bed, bost, topp, demo: rut.demo, harLaser, husFel, namn });
  } catch (e) {
    console.error(e);
    visa('vy-steg'); stegFel(e.message || String(e));
  }
}

function visaResultat({ g, hus, bost, topp, demo, harLaser, husFel, namn }) {
  const dolj = s => gratis ? s : `<span class="dold">${s}</span>`;
  $('res-rubrik').textContent = platsNamn;
  $('res-kalla').textContent = demo ? 'Demoterräng – laserdata saknas här' : harLaser ? 'Byggd ur Lantmäteriets laserskanning' : 'Byggd ur Lantmäteriets markhöjdmodell';
  $('legend').innerHTML = BAND.slice().reverse().map(b => `<span><i style="background:${b.f}"></i>${b.namn}</span>`).join('');
  const omr = `${fmt(2 * g.hs / 1000)} × ${fmt(2 * g.hs / 1000)} km`;
  if (topp) {
    $('res-big').innerHTML = dolj(`${fmt(topp.LM)} dBA`);
    $('res-big-sub').textContent = `vid ${topp.bostad ? 'mest utsatta bostaden' : 'mest utsatta byggnaden'}, ${fmt(topp.dm)} m ${kompass(topp.brg)} om skjutplatsen, i medvind`;
  } else {
    $('res-big').textContent = '–';
    $('res-big-sub').textContent = husFel ? 'Husen kunde inte hämtas just nu – försök igen om en stund.' : `Inga byggnader längre bort än ${MIN_D} m i området.`;
  }
  const ant = n => hus.filter(h => h.LM >= n).length, antB = n => bost.filter(h => h.LM >= n).length;
  const ord = (k, en, fl) => `${fmt(k)} ${k === 1 ? en : fl}`;
  $('res-text').innerHTML = topp ? `Med <b>${namn}</b> och skjutriktning <b>${P.rikt}°</b> får ${dolj(ord(antB(65), 'bostad', 'bostäder'))} över <b>65 dBA</b> och ${dolj(ord(antB(55), 'bostad', 'bostäder'))} över <b>55 dBA</b> inom ${omr}.`
    + (ant(55) > antB(55) ? ` Räknas alla byggnader blir det ${dolj(fmt(ant(55)))} över 55 dBA.` : '') : '';
  $('las-upp').innerHTML = gratis
    ? `<span><b>Gratis inom GPSSK-området.</b> Andra platser: lås upp detaljerna för ett 5 × 5 km-område med Swish.</span><button class="btn" type="button" disabled>Kommer snart</button>`
    : `<span><b>Förhandsvisning.</b> Lås upp nivåerna för ett 5 × 5 km-område: rapport och permanent länk.</span><button class="btn" type="button" disabled>Lås upp</button>`;
  const rader = (bost.length ? bost : hus).slice().sort((a, b) => b.LM - a.LM).slice(0, 6);
  $('res-tab').innerHTML = `<tr><th>Byggnad</th><th>Avstånd</th><th>Skärm / skog</th><th style="text-align:right">Nivå</th></tr>` + rader.map(h =>
    `<tr><td>${h.namn || (h.bostad ? 'Bostad' : 'Byggnad')} <span class="hint">${kompass(h.brg)}</span></td><td>${fmt(h.dm)} m</td><td>${h.he > 0 ? `skärm ${fmt(h.he, 1)} m` : 'fri sikt'}${h.ltot > 0 ? ` · ${fmt(h.ltot)} m skog` : ''}</td><td class="v">${dolj(fmt(h.LM) + ' dBA')}</td></tr>`).join('');
  $('res-not').innerHTML = `${demo ? '<p class="demo">Här finns ingen bearbetad laserdata än, så terrängen, skogen och husen är påhittade. Siffrorna visar bara hur studien ser ut.</p>' : ''}
   Beräknat enligt Naturvårdsverkets modell 7/1984 för det kraftigaste skottet (A-vägd maxnivå) i <b>medvind</b>, med skärmning från terrängen och dämpning genom skog.
   Osäkerheten är cirka <b>±5 dBA</b>. Husen skärmar inte ljudet i beräkningen. Studien ersätter inte en bullerutredning.`;
  $('res-kallor').innerHTML = `Terräng: Markhöjdmodell Nedladdning. Skog och husens höjd: Laserdata Nedladdning, skog. © Lantmäteriet, CC BY 4.0. Data har bearbetats. Husens form: © OpenStreetMap-bidragsgivare (ODbL).`;
  $('b-ny').onclick = () => { location.search = ''; };
  $('b-karta').href = `../`;
}

if (P.kor) kor(); else visaForm();
