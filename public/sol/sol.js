// Solstudie i 3D (prototyp): sol och skuggor över ett hus och dess omgivning, hela året.
// Terräng, träd och hushöjder ur Lantmäteriets laserdata (api/ruta.php), husens form ur OpenStreetMap (api/hus.php),
// adress via api/adress.php. Solens läge: sun.js (NOAA). All beräkning sker i webbläsaren.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rad, deg, paus, vanta, parseLL, hamtaRuta, lokalFran, hamtaHus, demoHus, matHus, hamtaVagar, demoVagar } from '../studie/data.js';
import { solbana, klarHimmel } from './sun.js';

const $ = id => document.getElementById(id);
const fmt = (x, d = 0) => x.toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const MANAD = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const DAGAR = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const vaderstreck = b => ['norr', 'nordost', 'öster', 'sydost', 'söder', 'sydväst', 'väster', 'nordväst'][Math.round(((b % 360) + 360) % 360 / 45) % 8];
const vaderstreck16 = b => ['norr', 'nordnordost', 'nordost', 'ostnordost', 'öster', 'ostsydost', 'sydost', 'sydsydost', 'söder', 'sydsydväst', 'sydväst', 'västsydväst', 'väster', 'västnordväst', 'nordväst', 'nordnordväst'][Math.round(((b % 360) + 360) % 360 / 22.5) % 16];

const HS = 300;          // hämtat område: 600 × 600 m (horisonten räknas ut till kanten)
const STEG = 2;          // laserrutnätets upplösning (m)
const ANAL = 100;        // soltimmar räknas i 200 × 200 m runt huset
const NA = 72;           // horisont i 72 riktningar (5°)
const TSTEG = 10;        // minuter mellan solens lägen
const TAKLUTNING = 27;   // antagen taklutning för sadeltak (grader)
const AR = new Date().getFullYear();
const NARA = 25;         // "nära huset": bästa solläget söks inom 25 m från husets mitt

// ---------- Adressen ----------
const q = new URLSearchParams(location.search);
const P = { plats: parseLL(q.get('p') || ''), namn: q.get('a') || '', kor: q.get('kor') === '1' };

function visa(vy) { for (const v of ['vy-form', 'vy-steg', 'vy-res']) $(v).hidden = v !== vy; window.scrollTo(0, 0); }

function visaForm() {
  visa('vy-form');
  const ga = (p, namn) => { location.search = new URLSearchParams({ p: `${p[0].toFixed(6)},${p[1].toFixed(6)}`, a: namn, kor: '1' }).toString(); };
  $('form').onsubmit = async e => {
    e.preventDefault();
    const txt = $('f-adress').value.trim(), ll = parseLL(txt);
    if (ll) return ga(ll, `${fmt(ll[0], 5)}, ${fmt(ll[1], 5)}`);
    if (txt.length < 3) { $('f-adress').classList.add('bad'); return; }
    $('f-sok').disabled = true; $('f-traffar').innerHTML = '<p class="hint">Söker …</p>';
    try {
      const r = await fetch(`../api/adress.php?q=${encodeURIComponent(txt)}`), d = await r.json();
      if (!r.ok) throw new Error(d.error?.message || 'Adressöket svarar inte');
      if (!d.traffar.length) { $('f-traffar').innerHTML = '<p class="hint">Hittade ingen adress. Prova med ort eller postnummer.</p>'; return; }
      if (d.traffar.length === 1) return ga([d.traffar[0].lat, d.traffar[0].lon], d.traffar[0].namn);
      $('f-traffar').innerHTML = '';
      for (const t of d.traffar) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t.namn; b.onclick = () => ga([t.lat, t.lon], t.namn); $('f-traffar').append(b); }
    } catch (err) { $('f-traffar').innerHTML = `<p class="hint">${err.message}. Du kan också klistra in koordinater.</p>`; }
    finally { $('f-sok').disabled = false; }
  };
}

// ---------- Steglistan ----------
const STEGLISTA = [
  'Slår upp adressen',
  'Hämtar höjddata och laserdata',
  'Läser laserskanningen',
  'Hämtar husen och vägarna',
  'Bygger husen ur laserdatan',
  'Mäter träden',
  'Räknar horisonten runt varje punkt',
  'Räknar solens gång, timme för timme',
  'Bygger 3D-modellen',
  'Färdigställer studien',
];
let stegNu = -1;
function steg(i, extra) {
  stegNu = i;
  $('steg').innerHTML = STEGLISTA.map((t, k) => `<li class="${k < i ? 'klar' : k === i ? 'aktiv' : ''}">${k === i && extra ? `<span>${t}<small>${extra}</small></span>` : t}</li>`).join('');
}
function stegFel(msg) {
  const li = $('steg').children[stegNu];
  if (li) { li.className = 'fel'; li.innerHTML = `<span>${STEGLISTA[stegNu]}<small>${msg}</small></span>`; }
  $('steg-not').innerHTML = `Något gick fel. <a href="./">Försök igen</a>`;
}

// ---------- Husens form: väggar och tak ----------
// Sadeltak om fotavtrycket är nästan en rektangel, annars platt tak. Nocken längs långsidan.
function husForm(h) {
  const pts = h.poly.slice(0, -1);
  let best = 0, th = 0;
  for (let i = 0; i < pts.length; i++) { const [a, b] = [pts[i], pts[(i + 1) % pts.length]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; th = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
  const u = [Math.cos(th), Math.sin(th)], v = [-u[1], u[0]];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, y] of pts) { const pu = x * u[0] + y * u[1], pv = x * v[0] + y * v[1]; u0 = Math.min(u0, pu); u1 = Math.max(u1, pu); v0 = Math.min(v0, pv); v1 = Math.max(v1, pv); }
  if (u1 - u0 < v1 - v0) { [u0, u1, v0, v1] = [v0, v1, -u1, -u0]; const t = [...u]; u[0] = v[0]; u[1] = v[1]; v[0] = -t[0]; v[1] = -t[1]; }
  const rektA = (u1 - u0) * (v1 - v0), bredd = v1 - v0;
  const sadel = pts.length <= 8 && h.A / rektA > 0.82 && bredd >= 4 && bredd <= 16 && h.hojd >= 3.5;
  const resning = sadel ? bredd / 2 * Math.tan(rad(TAKLUTNING)) : 0;
  const vagg = sadel ? Math.max(2.3, h.hojd - resning) : h.hojd;
  return { u, v, u0, u1, v0, v1, sadel, resning, vagg, nock: vagg + resning };
}

// ---------- Horisont ----------
// För en punkt: tangens för högsta vinkeln till terräng, träd eller hus i NA riktningar.
// Egna huset (id) räknas inte, så att en fasad eller ett tak inte skuggar sig själv.
function gorHorisont(g, dsm, idR) {
  const n = g.n, st = g.steg, hs = g.hs, dirs = [];
  for (let a = 0; a < NA; a++) { const az = rad(a * 360 / NA); dirs.push([Math.sin(az), Math.cos(az)]); }
  return (x, y, h0, egen, ut, o) => {
    for (let a = 0; a < NA; a++) {
      const [dx, dy] = dirs[a];
      let b = -1, d = 1.5;
      for (;;) {
        const c = Math.round((x + dx * d + hs) / st), r = Math.round((hs - y - dy * d) / st);
        if (c < 0 || r < 0 || c >= n || r >= n) break;
        const i = r * n + c;
        if (egen === 0 || idR[i] !== egen) { const t = (dsm[i] - h0) / d; if (t > b) b = t; }
        d += Math.max(1.5, d * 0.035);
      }
      ut[o + a] = b;
    }
  };
}

// Sol i en punkt vid ett solläge (förberäknat index/vikt i horisonten)
function solig(hor, o, s) {
  if (s.sz <= 0.0001) return false;
  const h = hor[o + s.a0] * (1 - s.f) + hor[o + (s.a0 + 1) % NA] * s.f;
  return s.tan > h;
}

// ---------- Huvudflödet ----------
const D = {};       // allt som studien räknat fram

async function kor() {
  visa('vy-steg');
  $('steg-plats').textContent = P.namn;
  try {
    steg(0); await vanta(250);
    steg(1);
    const demoH = demoHus(HS, { mitt: true });
    const rut = await hamtaRuta(P.plats, HS, STEG, { fri: 30, hus: demoH });
    const g = rut.grid;
    steg(2); await paus();
    let tackt = 0; for (let i = 0; i < g.t.length; i++) if (g.t[i] !== -32768) tackt++;
    D.harLaser = !rut.demo && tackt > g.t.length * 0.5;
    D.demo = rut.demo;

    steg(3);
    const lokal = lokalFran(P.plats, rut.demo ? null : rut.e0, rut.demo ? null : rut.n0);
    let [husRa, vagar] = rut.demo ? [demoH, demoVagar(HS)] : await Promise.all([hamtaHus(P.plats, HS, lokal), hamtaVagar(P.plats, HS, lokal)]);
    D.vagar = vagar || [];
    D.husFel = husRa === null; if (D.husFel) husRa = [];

    steg(4, `${fmt(husRa.length)} byggnader`); await paus();
    const idR = new Int32Array(g.n * g.n);
    const hus = matHus(husRa, g, idR);
    for (const h of hus) h.form = husForm(h);
    // Objektet: huset som adresspunkten ligger i, annars närmaste inom 40 m
    let obj = hus.find(h => h.poly && pip(0, 0, h.poly)) || hus.filter(h => h.d < 40).sort((a, b) => a.d - b.d)[0] || null;
    D.obj = obj;

    steg(5); await paus();
    // Ytmodell för skuggorna: mark + det laserdatan ser ovanpå (träd och tak)
    const dsm = new Float32Array(g.n * g.n);
    for (let i = 0; i < dsm.length; i++) { const t = g.t[i]; dsm[i] = g.z[i] / 10 + (t > 0 ? t / 10 : 0); }
    // Hus utan laserhöjd (antagen höjd) läggs in i ytmodellen
    for (let i = 0; i < idR.length; i++) if (idR[i]) { const h = hus[idR[i] - 1]; if (h.hojdKalla === 'antagen') dsm[i] = Math.max(dsm[i], h.zmin + h.form.nock * 0.8); }
    const toppar = tradToppar(g);

    steg(6);
    const hor = gorHorisont(g, dsm, idR);
    // a) markpunkter i analysområdet
    const ox = obj ? obj.cx : 0, oy = obj ? obj.cy : 0;
    const m = Math.floor(2 * ANAL / STEG) + 1, mp = [];
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
      const x = ox - ANAL + c * STEG, y = oy + ANAL - r * STEG;
      const gc = Math.round(g.fc(x)), gr = Math.round(g.fr(y));
      if (gc < 0 || gr < 0 || gc >= g.n || gr >= g.n) { mp.push(null); continue; }
      const i = gr * g.n + gc;
      mp.push(idR[i] ? null : { x, y, z: g.zv(gr, gc), skog: g.t[i] !== -32768 && g.t[i] >= 20 });
    }
    // b) fasadpunkter (fönsterhöjd 1,5 m, en halvmeter ut från väggen) och c) takytor
    const fp = [], tp = [];
    for (const h of hus) {
      if (Math.abs(h.cx - ox) > ANAL + 20 || Math.abs(h.cy - oy) > ANAL + 20) continue;
      const p = h.poly, ccw = signArea(p) > 0;
      h.fasader = [];
      for (let i = 0; i < p.length - 1; i++) {
        const [xa, ya] = p[i], [xb, yb] = p[i + 1], l = Math.hypot(xb - xa, yb - ya);
        if (l < 1.5) continue;
        const nx = ccw ? (yb - ya) / l : -(yb - ya) / l, ny = ccw ? -(xb - xa) / l : (xb - xa) / l;
        const f = { hus: h, i, l, nx, ny, brg: (deg(Math.atan2(nx, ny)) + 360) % 360, pk: [] };
        const k = Math.max(1, Math.round(l / 3));
        for (let j = 0; j < k; j++) { const t = (j + 0.5) / k; f.pk.push(fp.length); fp.push({ x: xa + (xb - xa) * t + nx * 0.5, y: ya + (yb - ya) * t + ny * 0.5, z: h.zmin + 1.5, egen: h.id, nx, ny }); }
        h.fasader.push(f);
      }
      const F = h.form, mid = (F.u0 + F.u1) / 2, vm = (F.v0 + F.v1) / 2;
      const pt = (pu, pv) => [pu * F.u[0] + pv * F.v[0], pu * F.u[1] + pv * F.v[1]];
      h.tak = [];
      if (F.sadel) for (const sida of [-1, 1]) {
        const [x, y] = pt(mid, vm + sida * (F.v1 - F.v0) / 4), nrm = [F.v[0] * sida, F.v[1] * sida];
        h.tak.push({ idx: tp.length, tilt: TAKLUTNING, nx: nrm[0], ny: nrm[1], yta: (F.u1 - F.u0) * (F.v1 - F.v0) / 2 / Math.cos(rad(TAKLUTNING)), brg: (deg(Math.atan2(nrm[0], nrm[1])) + 360) % 360 });
        tp.push({ x, y, z: h.zmin + F.vagg + F.resning / 2 + 0.4, egen: h.id });
      } else {
        h.tak.push({ idx: tp.length, tilt: 0, nx: 0, ny: 1, yta: h.A, brg: 180 });
        tp.push({ x: h.cx, y: h.cy, z: h.zmin + F.vagg + 0.4, egen: h.id });
      }
    }
    const alla = [...mp.filter(Boolean).map(p => ({ ...p, z: p.z + 0.3, egen: 0 })), ...fp, ...tp];
    const H = new Float32Array(alla.length * NA);
    let t0 = performance.now();
    for (let k = 0; k < alla.length; k++) {
      const p = alla[k]; hor(p.x, p.y, p.z, p.egen, H, k * NA);
      if (performance.now() - t0 > 60) { steg(6, `${Math.round(100 * k / alla.length)} %`); await paus(); t0 = performance.now(); }
    }
    let k = 0; for (const p of mp) if (p) p.o = (k++) * NA;
    for (const p of fp) p.o = (k++) * NA;
    for (const p of tp) p.o = (k++) * NA;

    steg(7); await paus();
    // Solens bana den 21:a i varje månad, i steg om 10 minuter
    const banor = [];
    for (let man = 0; man < 12; man++) banor.push(solbana(AR, man, 21, P.plats[0], P.plats[1], TSTEG).map(s => {
      const af = ((s.az % 360) + 360) % 360 / (360 / NA), a0 = Math.floor(af) % NA;
      return { ...s, a0, f: af - Math.floor(af), tan: Math.tan(rad(s.hojd)) };
    }));
    // Soltimmar på marken och fasaderna, per månad
    const timMark = banor.map(b => { const ut = new Float32Array(mp.length).fill(NaN); mp.forEach((p, i) => { if (!p) return; let n = 0; for (const s of b) if (solig(H, p.o, s)) n++; ut[i] = n * TSTEG / 60; }); return ut; });
    const timFasad = banor.map(b => fp.map(p => { let n = 0; for (const s of b) if (s.sx * p.nx + s.sy * p.ny > 0.02 && solig(H, p.o, s)) n++; return n * TSTEG / 60; }));
    await paus();
    // Bästa solläget nära huset en klar dag i juni (öppen mark, inte under träd)
    let bast = -1;
    mp.forEach((p, i) => { if (!p || p.skog || Math.hypot(p.x - ox, p.y - oy) > NARA) return; if (bast < 0 || timMark[5][i] > timMark[5][bast]) bast = i; });
    if (bast < 0) mp.forEach((p, i) => { if (p && (bast < 0 || timMark[5][i] > timMark[5][bast])) bast = i; });
    const bp = mp[bast];
    const solserie = banor.map(b => b.map(s => solig(H, bp.o, s)));
    // Solel: årlig instrålning per takyta, kalibrerad mot ca 960 kWh/m² på horisontell yta (Göteborg, SMHI-nivå)
    let ref = 0; banor.forEach((b, man) => { for (const s of b) { const { dni, dhi } = klarHimmel(s.hojd); ref += (dni * Math.max(0, s.sz) + dhi) * DAGAR[man] * TSTEG / 60 / 1000; } });
    const K = 960 / ref;
    for (const h of hus) for (const t of h.tak || []) {
      const p = tp[t.idx], ct = Math.cos(rad(t.tilt)), st = Math.sin(rad(t.tilt));
      let e = 0;
      banor.forEach((b, man) => { for (const s of b) { if (s.sz <= 0) continue; const { dni, dhi } = klarHimmel(s.hojd); const inf = s.sz * ct + (s.sx * t.nx + s.sy * t.ny) * st; e += ((inf > 0 && solig(H, p.o, s) ? dni * inf : 0) + dhi * (1 + ct) / 2) * DAGAR[man] * TSTEG / 60 / 1000; } });
      t.kwhm2 = e * K;
    }
    Object.assign(D, { g, hus, mp, m, fp, tp, H, banor, timMark, timFasad, bast, bp, solserie, toppar, ox, oy, dsm });

    steg(8); await paus();
    visa('vy-res');
    byggScen();
    steg(9);
    visaSammanfattning();
    sattFlik('verk');
  } catch (e) {
    console.error(e);
    visa('vy-steg'); stegFel(e.message || String(e));
  }
}

const pip = (x, y, p) => { let inne = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inne = !inne; } return inne; };
const signArea = p => { let a = 0; for (let i = 0; i < p.length - 1; i++) a += p[i][0] * p[i + 1][1] - p[i + 1][0] * p[i][1]; return a / 2; };

function tradToppar(g) {
  const toppar = [], n = g.n, st = g.steg, R = Math.max(1, Math.round(3 / st));
  for (let r = R; r < n - R; r++) for (let c = R; c < n - R; c++) {
    const i = r * n + c, v = g.t[i];
    if (v === -32768 || v < 30 || g.hus[i]) continue;
    let max = true;
    for (let dr = -R; dr <= R && max; dr++) for (let dc = -R; dc <= R; dc++) { const w = g.t[i + dr * n + dc]; if ((dr || dc) && (w > v || (w === v && (dr < 0 || (dr === 0 && dc < 0))))) { max = false; break; } }
    if (max) toppar.push([c * st - g.hs, g.hs - r * st, v / 10]);
  }
  return toppar;
}

// ---------- 3D ----------
let rend, scen, kam, kontroll, sol, himmel, hemi, etiketter = [], markor, heatMesh, vaggGeo, takGeo, vaggKarta = [], takKarta = [];
const S = { flik: 'verk', man: 5, min: 19 * 60 };
const Y = zz => zz - D.z0;

function rendera() {
  rend.render(scen, kam);
  const w = rend.domElement.clientWidth, h = rend.domElement.clientHeight, v = new THREE.Vector3();
  for (const e of etiketter) {
    v.copy(e.pos).project(kam);
    const syns = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
    e.el.style.display = syns ? '' : 'none';
    if (syns) { e.el.style.left = `${(v.x + 1) / 2 * w}px`; e.el.style.top = `${(1 - v.y) / 2 * h}px`; }
  }
  // Kompass och skalstock
  const dx = kontroll.target.x - kam.position.x, dn = -(kontroll.target.z - kam.position.z);
  $('nal').setAttribute('transform', `rotate(${-deg(Math.atan2(dx, dn))} 20 20)`);
  const dist = kam.position.distanceTo(kontroll.target), mpp = 2 * dist * Math.tan(rad(kam.fov / 2)) / h;
  const mal = 80 * mpp, nice = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(x => x >= mal * 0.6) || 500;
  $('sol-skala').querySelector('i').style.width = `${nice / mpp}px`; $('sol-skala').querySelector('span').textContent = `${nice} m`;
}
let ritar = false;
const rita = () => { if (!ritar) { ritar = true; requestAnimationFrame(loop); } };
function loop() { const a = kontroll.update(); rendera(); if (a) requestAnimationFrame(loop); else ritar = false; }

function byggScen() {
  const { g, hus, toppar, obj = D.obj, ox, oy } = D;
  D.z0 = g.markZ(ox, oy);
  const box = $('vy3d');
  rend = new THREE.WebGLRenderer({ antialias: true });
  rend.setPixelRatio(Math.min(2, devicePixelRatio));
  rend.setSize(box.clientWidth, box.clientHeight);
  rend.outputColorSpace = THREE.SRGBColorSpace;
  rend.shadowMap.enabled = true; rend.shadowMap.type = THREE.PCFSoftShadowMap;
  box.prepend(rend.domElement);
  scen = new THREE.Scene();
  himmel = new THREE.Color('#A9BCC9'); scen.background = himmel; scen.fog = new THREE.Fog(himmel, 320, 700);
  kam = new THREE.PerspectiveCamera(40, box.clientWidth / box.clientHeight, 1, 2500);
  hemi = new THREE.HemisphereLight('#E8EEF4', '#5E6B55', 1.15); scen.add(hemi);
  sol = new THREE.DirectionalLight('#FFF3DF', 2.4);
  sol.castShadow = true;
  const sk = sol.shadow.camera; sk.left = -170; sk.right = 170; sk.top = 170; sk.bottom = -170; sk.near = 10; sk.far = 1400;
  sol.shadow.mapSize.set(rend.capabilities.maxTextureSize >= 4096 ? 4096 : 2048, rend.capabilities.maxTextureSize >= 4096 ? 4096 : 2048);
  sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.6;
  sol.target.position.set(ox, Y(g.markZ(ox, oy)), -oy); scen.add(sol, sol.target);

  // Terräng (4 m) – hela området
  const ms = 4, m = Math.floor(2 * g.hs / ms) + 1;
  const geo = new THREE.PlaneGeometry(2 * g.hs, 2 * g.hs, m - 1, m - 1); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c1 = new THREE.Color('#93A07F'), c2 = new THREE.Color('#5F7356'), c3 = new THREE.Color('#A6A7A2'), cc = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = -pos.getZ(i);
    pos.setY(i, Y(g.markZ(x, y)));
    const gc = Math.round(g.fc(x)), gr = Math.round(g.fr(y)), j = gr * g.n + gc, t = g.t[j];
    cc.copy(g.hus[j] ? c3 : t !== -32768 && t >= 20 ? c2 : c1).offsetHSL(0, 0, (Math.sin(x * 0.37) * Math.cos(y * 0.29)) * 0.02);
    col.set([cc.r, cc.g, cc.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const mark = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })); mark.receiveShadow = true; scen.add(mark);

  ritaVagar(g);

  // Soltimmar på marken (analysområdet, 2 m) – visas i fliken Soltimmar
  const hm = D.m, hg = new THREE.PlaneGeometry(2 * ANAL, 2 * ANAL, hm - 1, hm - 1); hg.rotateX(-Math.PI / 2); hg.translate(ox, 0, -oy);
  const hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) hp.setY(i, Y(g.markZ(hp.getX(i), -hp.getZ(i))) + 0.25);
  hg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(hp.count * 3), 3)); hg.computeVertexNormals();
  heatMesh = new THREE.Mesh(hg, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.88, polygonOffset: true, polygonOffsetFactor: -2 }));
  heatMesh.receiveShadow = true; heatMesh.visible = false; scen.add(heatMesh);

  // Träd: lågpolygon, kastar skugga
  const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
  const stam = new THREE.CylinderGeometry(0.06, 0.09, 1, 5).translate(0, 0.5, 0);
  const barrG = mergeGeometries([new THREE.ConeGeometry(0.3, 0.8, 7).translate(0, 0.6, 0), stam.clone().scale(1, 0.25, 1)].map(x => x.index ? x.toNonIndexed() : x));
  const lovG = mergeGeometries([new THREE.IcosahedronGeometry(0.3, 1).scale(1, 1.1, 1).translate(0, 0.62, 0), stam.clone().scale(1, 0.4, 1)].map(x => x.index ? x.toNonIndexed() : x));
  const barr = [], lov = [];
  for (const tp of toppar) (hash(tp[1], tp[0]) < 0.45 ? barr : lov).push(tp);
  const lagTrad = (lista, gg, farger) => {
    if (!lista.length) return;
    const mesh = new THREE.InstancedMesh(gg, new THREE.MeshLambertMaterial({ flatShading: true }), lista.length);
    const mtx = new THREE.Matrix4(), qq = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), upp = new THREE.Vector3(0, 1, 0);
    lista.forEach(([x, y, h], k) => {
      const hh = hash(x + 3, y), w = h * (0.5 + 0.25 * hh);
      qq.setFromAxisAngle(upp, hh * 6.28);
      mtx.compose(p.set(x, Y(g.markZ(x, y)), -y), qq, s.set(w, h, w));
      mesh.setMatrixAt(k, mtx); mesh.setColorAt(k, c.set(farger[Math.floor(hh * farger.length)]));
    });
    mesh.castShadow = true; mesh.receiveShadow = true; scen.add(mesh);
  };
  lagTrad(barr, barrG, ['#7FAE68', '#8DBB74', '#73A35E', '#98C27F']);
  lagTrad(lov, lovG, ['#ACD08C', '#BAD99B', '#9FC883', '#C6E0A6']);

  // Hus: väggar per fasad (för färgning) och tak
  const vp = [], tpos = [];
  for (const h of hus) {
    const F = h.form, z0 = Y(h.zmin) - 0.5, z1 = Y(h.zmin) + F.vagg, p = h.poly;
    for (let i = 0; i < p.length - 1; i++) {
      const [xa, ya] = p[i], [xb, yb] = p[i + 1], start = vp.length / 3;
      vp.push(xa, z0, -ya, xb, z0, -yb, xb, z1, -yb, xa, z0, -ya, xb, z1, -yb, xa, z1, -ya);
      const f = h.fasader?.find(q => q.i === i);
      vaggKarta.push({ start, antal: 6, f });
    }
    const pt = (pu, pv, z) => [pu * F.u[0] + pv * F.v[0], z, -(pu * F.u[1] + pv * F.v[1])];
    if (F.sadel) {
      const o = 0.35, u0 = F.u0 - o, u1 = F.u1 + o, v0 = F.v0 - o, v1 = F.v1 + o, vm = (F.v0 + F.v1) / 2, zt = z1 + F.resning, ze = z1 - o * Math.tan(rad(TAKLUTNING));
      const A = pt(u0, v0, ze), B = pt(u1, v0, ze), C = pt(u1, vm, zt), Dd = pt(u0, vm, zt), E = pt(u0, v1, ze), G = pt(u1, v1, ze);
      const s0 = tpos.length / 3;
      tpos.push(...A, ...B, ...C, ...A, ...C, ...Dd);           // ena sidan
      tpos.push(...E, ...Dd, ...C, ...E, ...C, ...G);           // andra sidan
      takKarta.push({ start: s0, antal: 6, t: h.tak?.[0] }, { start: s0 + 6, antal: 6, t: h.tak?.[1] });
      // gavlar (som vägg)
      const g0 = pt(F.u0, F.v0, z1), g1 = pt(F.u0, F.v1, z1), g2 = pt(F.u0, vm, zt), g3 = pt(F.u1, F.v0, z1), g4 = pt(F.u1, F.v1, z1), g5 = pt(F.u1, vm, zt);
      const st = vp.length / 3; vp.push(...g0, ...g1, ...g2, ...g4, ...g3, ...g5); vaggKarta.push({ start: st, antal: 6, f: null });
    } else {
      const sh = new THREE.Shape(p.slice(0, -1).map(([x, y]) => new THREE.Vector2(x, y)));
      const tg = new THREE.ShapeGeometry(sh); tg.rotateX(-Math.PI / 2);
      const tgn = tg.toNonIndexed(), a = tgn.attributes.position, s0 = tpos.length / 3;
      for (let i = 0; i < a.count; i++) tpos.push(a.getX(i), z1, a.getZ(i));
      takKarta.push({ start: s0, antal: a.count, t: h.tak?.[0] });
    }
  }
  vaggGeo = new THREE.BufferGeometry(); vaggGeo.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); vaggGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(vp.length), 3)); vaggGeo.computeVertexNormals();
  takGeo = new THREE.BufferGeometry(); takGeo.setAttribute('position', new THREE.Float32BufferAttribute(tpos, 3)); takGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(tpos.length), 3)); takGeo.computeVertexNormals();
  const dubbel = { vertexColors: true, side: THREE.DoubleSide };
  const vm = new THREE.Mesh(vaggGeo, new THREE.MeshLambertMaterial(dubbel)), tm = new THREE.Mesh(takGeo, new THREE.MeshLambertMaterial(dubbel));
  for (const x of [vm, tm]) { x.castShadow = true; x.receiveShadow = true; scen.add(x); }

  // Etiketter
  const lab = (html, x, y, zz, kl = '') => { const el = document.createElement('div'); el.className = 'etikett ' + kl; el.innerHTML = html; $('etiketter').append(el); etiketter.push({ el, pos: new THREE.Vector3(x, zz, -y) }); return el; };
  if (obj) lab(`Objektet<small>${P.namn.split(',')[0]}</small>`, obj.cx, obj.cy, Y(obj.zmin) + obj.form.nock + 5);
  else lab(`Adresspunkten<small>${P.namn.split(',')[0]}</small>`, 0, 0, Y(g.markZ(0, 0)) + 8);
  markor = document.createElement('div'); markor.className = 'sol-markor'; markor.title = 'Bästa solläget'; $('etiketter').append(markor);
  etiketter.push({ el: markor, pos: new THREE.Vector3(D.bp.x, Y(D.bp.z) + 0.3, -D.bp.y) });

  // Kamera snett från söder, som en fågel över tomten
  kontroll = new OrbitControls(kam, rend.domElement);
  kontroll.enableDamping = true; kontroll.maxPolarAngle = rad(86); kontroll.minDistance = 15; kontroll.maxDistance = 600;
  const mal = new THREE.Vector3(ox, Y(g.markZ(ox, oy)) + 2, -oy);
  kontroll.target.copy(mal); kam.position.set(ox + 55, mal.y + 95, -oy + 110); kontroll.update();
  kontroll.addEventListener('change', rita);
  new ResizeObserver(() => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; rend.setSize(w, h); kam.aspect = w / h; kam.updateProjectionMatrix(); rendera(); }).observe(box);

  // Kompass: vrid så att norr är uppåt
  $('sol-kompass').onclick = () => {
    const d = new THREE.Vector3().subVectors(kam.position, kontroll.target), hor = Math.hypot(d.x, d.z), start = Math.atan2(d.x, d.z), t0 = performance.now();
    let slut = 0; if (start - slut > Math.PI) slut += 2 * Math.PI; if (slut - start > Math.PI) slut -= 2 * Math.PI;
    const steg = now => { const k = Math.min(1, (now - t0) / 600), e = k * k * (3 - 2 * k), a = start + (slut - start) * e; kam.position.set(kontroll.target.x + Math.sin(a) * hor, kam.position.y, kontroll.target.z + Math.cos(a) * hor); kontroll.update(); rendera(); if (k < 1) requestAnimationFrame(steg); };
    requestAnimationFrame(steg);
  };
  $('sol-analysknapp').onclick = () => { const a = $('sol-analys'); a.hidden = !a.hidden; $('sol-analysknapp').setAttribute('aria-expanded', String(!a.hidden)); };
  $('sol-analys-stang').onclick = () => { $('sol-analys').hidden = true; $('sol-analysknapp').setAttribute('aria-expanded', 'false'); };

  // Reglagen
  $('r-tid').value = S.min; $('r-man').value = S.man;
  $('r-tid').oninput = () => { S.min = +$('r-tid').value; uppdateraSol(); };
  $('r-man').oninput = () => { S.man = +$('r-man').value; uppdateraSol(); farga(); };
  spela($('b-dygn'), () => { S.min = (S.min + 4) % 1440; $('r-tid').value = Math.round(S.min / 10) * 10; uppdateraSol(); }, 360);
  spela($('b-ar'), () => { S.man = (S.man + 1) % 12; $('r-man').value = S.man; uppdateraSol(); farga(); }, 12, 600);
  document.querySelectorAll('.sol-flikar button').forEach(b => b.onclick = () => sattFlik(b.dataset.flik));
  uppdateraSol();
}

// ---------- Vägar ----------
// Band som följer marken: mörk asfalt med ljus kant, ljusare grus, smala sandfärgade stigar.
const VAGTYP = {
  motorway: 14, trunk: 11, primary: 8.5, secondary: 7.5, tertiary: 6.5, motorway_link: 6, trunk_link: 6, primary_link: 6, secondary_link: 6, tertiary_link: 6,
  unclassified: 5.5, residential: 5.5, living_street: 5, road: 5, service: 3.5, track: 3, pedestrian: 3,
  footway: 1.6, cycleway: 2.2, path: 1.3, bridleway: 1.6,
};
const GRUS = new Set(['gravel', 'unpaved', 'fine_gravel', 'compacted', 'dirt', 'ground', 'earth', 'grass', 'sand', 'pebblestone', 'mud', 'woodchips']);
function ritaVagar(g) {
  const lager = { kant: [], asfalt: [], grus: [], stig: [] }, grans = g.hs - 3;
  const band = (pts, w, lyft, ut) => {
    // jämna steg om högst 2 m, så att bandet följer terrängen
    const p = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [xa, ya] = pts[i], [xb, yb] = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(xb - xa, yb - ya) / 2));
      for (let k = 0; k < n; k++) p.push([xa + (xb - xa) * k / n, ya + (yb - ya) * k / n]);
    }
    p.push(pts[pts.length - 1]);
    let fore = null;
    for (let i = 0; i < p.length; i++) {
      const [x, y] = p[i], a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
      const inne = Math.abs(x) < grans && Math.abs(y) < grans;
      let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const nx = -dy * w / 2, ny = dx * w / 2;
      const L = [x + nx, y + ny], R = [x - nx, y - ny];
      const zl = Y(g.markZ(...L)) + lyft, zr = Y(g.markZ(...R)) + lyft;
      const nu = inne ? [L[0], zl, -L[1], R[0], zr, -R[1]] : null;
      if (fore && nu) ut.push(...fore.slice(0, 3), ...fore.slice(3), ...nu.slice(3), ...fore.slice(0, 3), ...nu.slice(3), ...nu.slice(0, 3));
      fore = nu;
    }
  };
  for (const v of D.vagar) {
    const w0 = VAGTYP[v.typ]; if (!w0 || v.linje.length < 2) continue;
    const w = v.bredd && v.bredd > 1 && v.bredd < 30 ? v.bredd : w0;
    const stig = w0 < 2.5 && v.typ !== 'service';
    const grus = !stig && (v.typ === 'track' || GRUS.has(v.yta));
    if (stig) band(v.linje, w, 0.22, lager.stig);
    else { band(v.linje, w + 1.4, 0.2, lager.kant); band(v.linje, w, 0.3, grus ? lager.grus : lager.asfalt); }
  }
  const farg = { kant: '#D9D5CB', asfalt: '#474C55', grus: '#B9AE98', stig: '#D8C9A6' };
  for (const [k, pos] of Object.entries(lager)) {
    if (!pos.length) continue;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: farg[k], side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: k === 'kant' ? -2 : -4, polygonOffsetUnits: k === 'kant' ? -2 : -4 }));
    mesh.receiveShadow = true; mesh.renderOrder = k === 'kant' ? 1 : 2; scen.add(mesh);
  }
}

// Spela-knapp: kör ett steg per bildruta (eller med intervall) tills ett varv är klart eller man trycker igen
function spela(knapp, gor, antal, intervall) {
  const text = knapp.textContent; let id = null;
  const stopp = () => { if (id) { intervall ? clearInterval(id) : cancelAnimationFrame(id); id = null; } knapp.textContent = text; };
  knapp.onclick = () => {
    if (id) return stopp();
    let n = 0; knapp.textContent = 'Stoppa';
    if (intervall) id = setInterval(() => { gor(); if (++n >= antal) stopp(); }, intervall);
    else { const f = () => { gor(); if (++n >= antal) stopp(); else id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); }
  };
}

function uppdateraSol() {
  const { banor, solserie } = D, b = banor[S.man], i = Math.min(b.length - 1, Math.round(S.min / TSTEG)), s = b[i];
  // Ljuset
  const dir = new THREE.Vector3(s.sx, s.sz, -s.sy).normalize();
  sol.position.copy(sol.target.position).addScaledVector(dir, 600);
  const dag = THREE.MathUtils.smoothstep(s.hojd, -4, 6);
  sol.intensity = 2.6 * THREE.MathUtils.smoothstep(s.hojd, -0.5, 8);
  sol.color.set('#FFF3DF').lerp(new THREE.Color('#FFB46B'), 1 - THREE.MathUtils.smoothstep(s.hojd, 2, 18));
  hemi.intensity = 0.35 + 0.85 * dag;
  himmel.set('#2E3A55').lerp(new THREE.Color('#A9BCC9'), dag);
  if (s.hojd > -4 && s.hojd < 8) himmel.lerp(new THREE.Color('#E8B48A'), 0.25 * (1 - Math.abs(s.hojd - 2) / 6));
  scen.fog.color.copy(himmel);
  // Texterna
  $('sol-datum').textContent = `21 ${MANAD[S.man]} ${hhmm(S.min)}`;
  $('sol-lage').textContent = s.hojd > 0 ? `solhöjd ${fmt(s.hojd)}°, solen i ${vaderstreck(s.az)} (${fmt(s.az)}°)` : 'solen är under horisonten';
  // Solbandet på tidsreglaget: gult när bästa solläget har direkt sol
  const ser = solserie[S.man], st = [];
  for (let k = 0; k < ser.length; k++) {
    const p0 = (k / ser.length * 100).toFixed(2), p1 = ((k + 1) / ser.length * 100).toFixed(2);
    st.push(`${ser[k] ? '#F2C94C' : '#1B2233'} ${p0}%`, `${ser[k] ? '#F2C94C' : '#1B2233'} ${p1}%`);
  }
  $('r-tid').style.setProperty('--band', `linear-gradient(90deg,${st.join(',')})`);
  rita();
}

// ---------- Flikar och färgning ----------
const FORKL = {
  verk: 'Huset och omgivningen som laserskanningen ser dem. <b>Dra i tid och månad</b> så flyttar solen och skuggorna.',
  tim: 'Marken färgas efter hur många timmar <b>direkt sol</b> den får en klar dag den 21:a i vald månad. Den gula ringen är bästa solläget nära huset.',
  fasad: 'Varje fasad färgas efter timmar direkt sol en klar dag den 21:a i vald månad, mätt i fönsterhöjd.',
  solel: 'Taken färgas efter uppskattad instrålning per år. Takformen är uppskattad ur husets form och höjd.',
};
const SKALA_TIM = [[0, '#2D3561'], [3, '#5A4E9A'], [6, '#A0569B'], [9, '#D9647A'], [12, '#F18F52'], [15, '#F9C74F'], [18, '#FFF1A8']];
const SKALA_EL = [[600, '#3B4A7A'], [750, '#7D5AA0'], [850, '#D9647A'], [950, '#F18F52'], [1050, '#F9C74F'], [1150, '#FFF1A8']];
const skalaFarg = (sk, v, c) => { if (!(v >= sk[0][0])) return c.set(sk[0][1]); for (let i = 1; i < sk.length; i++) if (v <= sk[i][0]) { const [a, ca] = sk[i - 1], [b, cb] = sk[i]; return c.set(ca).lerp(new THREE.Color(cb), (v - a) / (b - a)); } return c.set(sk[sk.length - 1][1]); };
const gradient = sk => `linear-gradient(90deg,${sk.map(([v, c], i) => `${c} ${(i / (sk.length - 1) * 100).toFixed(0)}%`).join(',')})`;

function sattFlik(f) {
  S.flik = f;
  document.querySelectorAll('.sol-flikar button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.flik === f)));
  $('sol-forkl').innerHTML = FORKL[f];
  const L = $('sol-legend');
  if (f === 'tim' || f === 'fasad') L.innerHTML = `<span>Timmar direkt sol, 21 ${MANAD[S.man]}</span><i class="skala" style="background:${gradient(SKALA_TIM)}"></i><span class="tal"><span>0</span><span>9</span><span>18</span></span>`;
  else if (f === 'solel') L.innerHTML = `<span>kWh per m² och år</span><i class="skala" style="background:${gradient(SKALA_EL)}"></i><span class="tal"><span>600</span><span>900</span><span>1150</span></span>`;
  else L.innerHTML = '';
  farga();
}

function farga() {
  const c = new THREE.Color(), vit = new THREE.Color('#F2F1EC'), takGra = new THREE.Color('#A9ADB3'), gavel = new THREE.Color('#E9E8E2');
  // Marken
  heatMesh.visible = S.flik === 'tim';
  if (heatMesh.visible) {
    const col = heatMesh.geometry.attributes.color, tim = D.timMark[S.man], grund = new THREE.Color('#93A07F');
    for (let i = 0; i < col.count; i++) { const v = tim[i]; if (isNaN(v)) c.copy(grund); else skalaFarg(SKALA_TIM, v, c); col.setXYZ(i, c.r, c.g, c.b); }
    col.needsUpdate = true;
    if (S.flik === 'tim') $('sol-legend').querySelector('span').textContent = `Timmar direkt sol, 21 ${MANAD[S.man]}`;
  }
  // Väggarna
  const vc = vaggGeo.attributes.color, tf = D.timFasad[S.man];
  for (const { start, antal, f } of vaggKarta) {
    if (S.flik === 'fasad' && f) { const v = f.pk.reduce((s, k) => s + tf[k], 0) / f.pk.length; skalaFarg(SKALA_TIM, v, c); }
    else c.copy(f === null && S.flik !== 'fasad' ? gavel : vit);
    for (let k = 0; k < antal; k++) vc.setXYZ(start + k, c.r, c.g, c.b);
  }
  vc.needsUpdate = true;
  if (S.flik === 'fasad') $('sol-legend').querySelector('span').textContent = `Timmar direkt sol, 21 ${MANAD[S.man]}`;
  // Taken
  const tc = takGeo.attributes.color;
  for (const { start, antal, t } of takKarta) {
    if (S.flik === 'solel' && t?.kwhm2 != null) skalaFarg(SKALA_EL, t.kwhm2, c); else c.copy(takGra);
    for (let k = 0; k < antal; k++) tc.setXYZ(start + k, c.r, c.g, c.b);
  }
  tc.needsUpdate = true;
  analys();
  rita();
}

// ---------- Analysen (sidopanelen) och sammanfattningen ----------
function fasadSammanf(h, man) {
  const tf = D.timFasad[man], per = {};
  for (const f of h.fasader || []) {
    const v = vaderstreck(f.brg), t = f.pk.reduce((s, k) => s + tf[k], 0) / f.pk.length;
    if (!per[v] || per[v].l < f.l) per[v] = { t, l: f.l, brg: f.brg };
  }
  return Object.entries(per).sort((a, b) => a[1].brg - b[1].brg);
}
function solel(h) {
  if (!h?.tak) return null;
  const ytor = h.tak.map(t => ({ ...t, kwp: t.yta * 0.7 * 0.21 }));
  const bra = ytor.filter(t => t.kwhm2 >= 750);
  const kwp = bra.reduce((s, t) => s + t.kwp, 0), kwh = bra.reduce((s, t) => s + t.kwp * t.kwhm2 * 0.85, 0);
  return { ytor, kwp, kwh };
}
function sistaSol(man) {
  const ser = D.solserie[man]; let sista = -1, forsta = -1;
  for (let k = 0; k < ser.length; k++) if (ser[k]) { if (forsta < 0) forsta = k; sista = k; }
  return sista < 0 ? null : { forsta: forsta * TSTEG, sista: (sista + 1) * TSTEG };
}
const timBast = man => D.timMark[man][D.bast];

function analys() {
  const h = D.obj, rader = [5, 2, 11].map(man => `<tr><td>21 ${MANAD[man]}</td><td class="v">${fmt(timBast(man), 1)} h</td></tr>`).join('');
  let html = `<h3>Bästa solläget nära huset</h3><table>${rader}</table>`;
  if (h) {
    html += `<h3>Fasaderna, 21 ${MANAD[S.man]}</h3><table>${fasadSammanf(h, S.man).map(([v, x]) => `<tr><td>Mot ${v}</td><td class="v">${fmt(x.t, 1)} h</td></tr>`).join('')}</table>`;
    const e = solel(h);
    if (e) html += `<h3>Solel på taket</h3><table>${e.ytor.map(t => `<tr><td>${t.tilt ? `Takfall mot ${vaderstreck(t.brg)}` : 'Platt tak'}</td><td class="v">${fmt(Math.round(t.kwhm2 / 10) * 10)} kWh/m²</td></tr>`).join('')}</table>
      <p class="hint">${e.kwp > 0 ? `Ca ${fmt(e.kwp, 1)} kWp på de soligaste takytorna ger runt ${fmt(Math.round(e.kwh / 100) * 100)} kWh per år.` : 'Taket har för lite sol för solceller.'}</p>`;
    html += `<h3>Huset</h3><p class="hint">Höjd ca ${fmt(h.form.nock, 1)} m (${h.hojdKalla === 'laser' ? 'ur laserdatan' : 'antagen'}), ${h.form.sadel ? (() => { const b = (deg(Math.atan2(h.form.u[0], h.form.u[1])) + 360) % 180; return `sadeltak, nocken går ${vaderstreck(b)}–${vaderstreck(b + 180)}`; })() : 'platt tak'}.</p>`;
  }
  $('sol-analys-in').innerHTML = html;
}

function visaSammanfattning() {
  const h = D.obj, juni = sistaSol(5), mars = sistaSol(2);
  $('sol-adress').textContent = P.namn;
  $('res-kalla').textContent = D.demo ? 'Demoterräng – laserdata saknas här än' : D.harLaser ? 'Byggd ur Lantmäteriets laserskanning' : 'Byggd ur Lantmäteriets höjddata';
  $('res-rubrik').textContent = P.namn;
  $('res-big').textContent = `${fmt(timBast(5), 1)} timmar sol`;
  $('res-big-sub').textContent = 'på bästa solläget nära huset en klar dag i juni';
  $('res-text').innerHTML = juni ? `Den sista direkta solen lämnar punkten <b>${hhmm(juni.sista)}</b> i juni${mars ? ` och <b>${hhmm(mars.sista)}</b> i mars` : ', och i mars når solen den inte alls'}. ${timBast(11) >= 0.1 ? `I december får den ${fmt(timBast(11), 1)} timmar.` : 'I december når solen den inte alls.'}` : 'Punkten får ingen direkt sol en klar dag i juni.';
  if (h) {
    const jun = Object.fromEntries(fasadSammanf(h, 5)), mar = Object.fromEntries(fasadSammanf(h, 2));
    $('res-fasad').innerHTML = `<h2 class="st-h2">Fasaderna</h2><table class="res"><tr><th>Fasad</th><th style="text-align:right">Juni</th><th style="text-align:right">Mars</th></tr>${Object.keys(jun).map(v => `<tr><td>Mot ${v}</td><td class="v">${fmt(jun[v].t, 1)} h</td><td class="v">${fmt(mar[v]?.t ?? 0, 1)} h</td></tr>`).join('')}</table>`;
    const e = solel(h);
    if (e) $('res-solel').innerHTML = `<h2 class="st-h2">Solel</h2><p class="st-text">${e.kwp > 0 ? `Solceller på de soligaste takytorna (ca ${fmt(e.kwp, 1)} kWp) kan ge runt <b>${fmt(Math.round(e.kwh / 100) * 100)} kWh per år</b>.` : 'Taket får för lite sol för att solceller ska löna sig.'}</p>`;
  } else $('res-fasad').innerHTML = '<p class="hint">Hittade inget hus vid adresspunkten, så fasader och tak räknas inte.</p>';
  $('res-not').innerHTML = `${D.demo ? '<p class="demo">Här finns ingen bearbetad laserdata än, så terrängen, träden och husen är påhittade. Siffrorna visar bara hur studien ser ut.</p>' : ''}${D.husFel ? '<p class="demo">Husen kunde inte hämtas just nu. Försök igen om en stund.</p>' : ''}
    Räknat för en <b>klar dag</b> den 21:a i varje månad. Träd räknas som täta, även lövträd på vintern. Husens form och vägarna kommer från OpenStreetMap, husens höjd ur laserdatan; takformen är uppskattad.
    Solelen är en grov uppskattning, kalibrerad mot ett normalår i Göteborg. Studien ersätter inte en solstudie från en sakkunnig.`;
  $('res-kallor').innerHTML = 'Terräng: Markhöjdmodell Nedladdning. Träd och hushöjder: Laserdata Nedladdning, skog. © Lantmäteriet, CC BY 4.0. Data har bearbetats. Husens form och adresser: © OpenStreetMap-bidragsgivare (ODbL). Solens läge: NOAA:s solberäkning.';
}

if (P.kor && P.plats) kor(); else visaForm();
