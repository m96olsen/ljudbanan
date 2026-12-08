(() => {
'use strict';
const $ = id => document.getElementById(id);
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d + 0).toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtSign = (v, d = 1) => { const r = Math.round(v * 10 ** d) / 10 ** d + 0; return (r > 0 ? '+' : '') + fmt(r, d); };
const fmtM = v => Math.round(v).toLocaleString('sv-SE');
const NIVA_FARG = [['#F2C14E', '#9A6B00'], ['#E8843A', '#9C4A12'], ['#C8432B', '#7E2416'], ['#8E2A55', '#5C1638'], ['#5A3D99', '#382460']];

// ---------- Tillstånd ----------
const S = { tab: 'punkt', skjut: null, mott: null, rikt: 350, vapen: 0, mark: 'A', terr: 'demo',
  hk: 1.5, hm: 1.5, skog: [], skogKalla: 'auto', tradH: 18, radie: 2000, nivaer: [55, 65, 70], steg: 5 };
const pick = { mode: null };

function lasHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const ll = k => { const v = (p.get(k) || '').split(',').map(Number); return v.length === 2 && v.every(isFinite) ? v : null; };
  if (p.has('r')) S.rikt = +p.get('r') || 0; if (p.has('v')) S.vapen = Math.min(VAPEN.length - 1, +p.get('v') || 0);
  if (p.has('g')) S.mark = p.get('g'); if (p.has('t')) S.terr = p.get('t');
  if (p.has('rad')) S.radie = Math.min(2000, Math.max(500, Math.round((+p.get('rad') || 2000) / 500) * 500)); if (p.has('n')) S.nivaer = p.get('n').split(',').map(Number).filter(isFinite);
  if (p.has('f')) S.skog = p.get('f').split(';').map(x => x.split(',').map(Number)).filter(x => x.length === 3 && x.every(isFinite)).map(([a, b, c]) => ({ fran: a, till: b, hojd: c }));
  S.skogKalla = p.get('sk') || (p.has('f') ? 'egen' : 'auto');
  if (!['auto', 'egen', 'ingen'].includes(S.skogKalla)) S.skogKalla = 'auto';
  if (p.has('th')) S.tradH = Math.min(40, Math.max(2, +p.get('th') || 18));
  if (p.get('tab')) S.tab = p.get('tab');
  if (!['demo', 'platt'].includes(S.terr)) S.terr = 'demo';
  if (!'ABCDEF'.includes(S.mark) || S.mark.length !== 1) S.mark = 'A';
}
function skrivHash() {
  const p = new URLSearchParams({ tab: S.tab, r: S.rikt, v: S.vapen, g: S.mark, t: S.terr, sk: S.skogKalla, th: S.tradH, rad: S.radie, n: S.nivaer.join(',') });
  if (S.skjut) p.set('s', S.skjut.map(v => v.toFixed(5)).join(',')); if (S.mott) p.set('m', S.mott.map(v => v.toFixed(5)).join(','));
  if (S.skogKalla === 'egen' && S.skog.length) p.set('f', S.skog.map(f => [f.fran, f.till, f.hojd].join(',')).join(';'));
  history.replaceState(null, '', '#' + p.toString());
}

// ---------- Geometri ----------
const R_JORD = 6371008.8, rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
function avstand(a, b) { const dl = rad(b[0] - a[0]), dn = rad(b[1] - a[1]); const x = Math.sin(dl / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dn / 2) ** 2; return 2 * R_JORD * Math.asin(Math.sqrt(x)); }
function bäring(a, b) { const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0])); const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1])); return (deg(Math.atan2(y, x)) + 360) % 360; }
function dest(a, brg, d) { const δ = d / R_JORD, θ = rad(brg), φ1 = rad(a[0]), λ1 = rad(a[1]); const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ)); const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2)); return [deg(φ2), deg(λ2)]; }
const alfa = (brg, rikt) => Math.abs(((brg - rikt + 540) % 360) - 180);
const kompass = b => ['N', 'NNO', 'NO', 'ONO', 'Ö', 'OSO', 'SO', 'SSO', 'S', 'SSV', 'SV', 'VSV', 'V', 'VNV', 'NV', 'NNV'][Math.round(b / 22.5) % 16];
function parseLL(s) { const m = String(s).replace(/[()°]/g, ' ').match(/(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)/); if (!m) return null; const v = [+m[1].replace(',', '.'), +m[2].replace(',', '.')]; return Math.abs(v[0]) <= 90 && Math.abs(v[1]) <= 180 ? v : null; }

// ---------- Höjddata ----------
const hojdCache = new Map();
async function hojder(pts, onProg) {
  if (S.terr === 'platt') return pts.map(() => 0);
  const key = p => p[0].toFixed(5) + ',' + p[1].toFixed(5);
  const saknas = [...new Set(pts.map(key).filter(k => !hojdCache.has(k)))];
  const paus = ms => new Promise(res => setTimeout(res, ms));
  if (!saknas.length) return pts.map(p => hojdCache.get(key(p)));
  // 1:a hand: egen mellanstation (cache + takt på servern). 2:a hand: Open-Meteo direkt.
  let klar = false;
  if (location.protocol.startsWith('http')) {
    try {
      const coords = saknas.map(k => k.split(',').map(Number));
      const r = await fetch('api/hojd.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ points: coords }) });
      if (r.status !== 404) {
        const j = await r.json().catch(() => null);
        if (!r.ok || !j || !j.elevation) throw new Error('höjdtjänsten svarade ' + r.status);
        saknas.forEach((k, n) => hojdCache.set(k, j.elevation[n]));
        onProg && onProg(saknas.length, saknas.length);
        klar = true;
      }
    } catch (e) {
      if (!/Failed to fetch|NetworkError|Load failed|aborted/i.test(e.message || '')) throw e;  // riktigt fel: visa det. nätfel: fall till direkt
    }
  }
  if (!klar) {
    for (let i = 0; i < saknas.length; i += 100) {
      const del = saknas.slice(i, i + 100), la = del.map(k => k.split(',')[0]), lo = del.map(k => k.split(',')[1]);
      const url = `https://api.open-meteo.com/v1/elevation?latitude=${la.join(',')}&longitude=${lo.join(',')}`;
      let j = null;
      for (let försök = 0; försök < 4; försök++) {
        const r = await fetch(url);
        if (r.ok) { j = await r.json(); break; }
        if (r.status === 429 && försök < 3) { await paus(800 * (försök + 1)); continue; }
        throw new Error('höjdtjänsten svarade ' + r.status);
      }
      if (!j || !j.elevation) throw new Error('oväntat svar från höjdtjänsten');
      del.forEach((k, n) => hojdCache.set(k, j.elevation[n]));
      onProg && onProg(Math.min(i + 100, saknas.length), saknas.length);
      if (i + 100 < saknas.length) await paus(150);
    }
  }
  return pts.map(p => hojdCache.get(key(p)));
}

// ---------- Karta ----------
const VY_DEF = { c: [57.671506, 11.943388], z: 14 };
let vy = VY_DEF; try { const sp = JSON.parse(localStorage.getItem('ljudbanan_vy') || 'null'); if (sp && sp.c) vy = sp; } catch (e) {}
const map = L.map('karta', { zoomControl: true }).setView(vy.c, vy.z);
map.on('moveend', () => { try { localStorage.setItem('ljudbanan_vy', JSON.stringify({ c: [map.getCenter().lat, map.getCenter().lng], z: map.getZoom() })); } catch (e) {} });
const harPunkt = () => S.skjut && S.mott;
const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bidragsgivare';
const baslager = {
  'OpenStreetMap': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSM_ATTR }),
  'Topografisk': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Karta © Esri med dataleverantörer' }),
  'Flygfoto': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Bilder © Esri, Maxar, Earthstar Geographics' })
};
const lokalFil = location.protocol === 'file:';
let kartNot = lokalFil ? 'OpenStreetMap-kartan kräver att sidan visas via en webbserver (se README) – visar Esris topografiska karta.' : '';
(lokalFil ? baslager['Topografisk'] : baslager['OpenStreetMap']).addTo(map);
let osmFel = 0;
baslager['OpenStreetMap'].on('tileerror', () => {
  if (++osmFel === 4 && map.hasLayer(baslager['OpenStreetMap'])) {
    map.removeLayer(baslager['OpenStreetMap']); baslager['Topografisk'].addTo(map);
    kartNot = 'OpenStreetMap blockerade kartan – visar Esris topografiska karta i stället.'; uppdateraHint();
  }
});
L.control.layers(baslager, null, { position: 'topright', collapsed: false }).addTo(map);
const ikon = (c, b) => L.divIcon({ className: '', html: `<div class="mk" style="background:${c};border-color:${b}"></div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
const mSkjut = L.marker(VY_DEF.c, { draggable: true, icon: ikon('#111111', '#FFD400'), title: 'Skjutplats', keyboard: true }).bindTooltip('Skjutplats', { direction: 'right', offset: [12, 0] });
const mMott = L.marker(VY_DEF.c, { draggable: true, icon: ikon('#FFD400', '#111111'), title: 'Beräkningspunkt', keyboard: true }).bindTooltip('Beräkningspunkt', { direction: 'right', offset: [12, 0] });
const linje = L.polyline([], { color: '#111111', weight: 3, dashArray: '8 6' });
const avstLbl = L.tooltip({ permanent: true, direction: 'center', className: 'lbl-map' });
const riktLinje = L.polyline([], { color: '#111111', weight: 4 });
const riktSpets = L.polygon([], { color: '#111111', fillColor: '#111111', fillOpacity: 1, weight: 1 });
const skarmMk = L.circleMarker([0, 0], { radius: 7, color: '#fff', weight: 2, fillColor: '#FFD400', fillOpacity: 1, color: '#111111', weight: 3 });
const lagerKarta = L.layerGroup();
let legend = null;

function ritaGeometri() {
  if (!S.skjut) { [mSkjut, mMott, linje, riktLinje, riktSpets, avstLbl].forEach(l => l.remove()); $('alfa-hint').textContent = '0 = norr, 90 = öster, 180 = söder, 270 = väster'; return; }
  mSkjut.setLatLng(S.skjut).addTo(map);
  const visaMott = S.tab === 'punkt' && S.mott;
  mSkjut.setTooltipContent('Skjutplats');
  [mMott, linje].forEach(l => visaMott ? l.addTo(map) : l.remove());
  if (visaMott) {
    mMott.setLatLng(S.mott); linje.setLatLngs([S.skjut, S.mott]);
    const d = avstand(S.skjut, S.mott);
    avstLbl.setLatLng([(S.skjut[0] + S.mott[0]) / 2, (S.skjut[1] + S.mott[1]) / 2]).setContent(fmtM(d) + ' m').addTo(map);
  } else avstLbl.remove();
  const d = S.mott ? avstand(S.skjut, S.mott) : 0;
  const len = visaMott ? Math.max(120, Math.min(600, d * 0.45)) : S.radie * 0.22;
  const spets = dest(S.skjut, S.rikt, len);
  riktLinje.setLatLngs([S.skjut, spets]).addTo(map);
  const v1 = dest(spets, S.rikt + 150, len * 0.12), v2 = dest(spets, S.rikt - 150, len * 0.12);
  riktSpets.setLatLngs([spets, v1, v2]).addTo(map);
  $('alfa-hint').textContent = visaMott ? `Vinkel mellan skjutriktningen och beräkningspunkten: α = ${Math.round(alfa(bäring(S.skjut, S.mott), S.rikt))}°` : '0 = norr, 90 = öster, 180 = söder, 270 = väster';
}
function setPick(mode) {
  pick.mode = pick.mode === mode ? null : mode;
  [['skjut', 'pick-skjut'], ['mott', 'pick-mott'], ['rikt', 'pick-rikt']].forEach(([m, id]) => { $(id).classList.toggle('on', pick.mode === m); $(id).setAttribute('aria-pressed', pick.mode === m); });
  map.getContainer().style.cursor = pick.mode ? 'crosshair' : '';
  uppdateraHint();
}
function uppdateraHint() {
  const t = { skjut: 'Klicka i kartan där skjutplatsen ska ligga.', mott: 'Klicka i kartan där beräkningspunkten ska ligga.', rikt: 'Klicka i kartan åt det håll man skjuter.' }[pick.mode];
  $('maphint').textContent = (t || (S.tab === 'punkt' ? 'Klicka i kartan för att flytta beräkningspunkten. Dra markörerna för att justera.' : 'Klicka i kartan för att flytta skjutplatsen. Dra markören för att justera.')) + (kartNot ? ' ' + kartNot : '');
}
map.on('click', e => {
  const p = [e.latlng.lat, e.latlng.lng];
  let mode = pick.mode || (!S.skjut ? 'skjut' : S.tab === 'punkt' ? 'mott' : 'skjut');
  if (mode === 'mott' && !S.skjut) mode = 'skjut';
  if (mode === 'rikt') { if (!S.skjut) return; S.rikt = Math.round(bäring(S.skjut, p)); }
  else S[mode] = p;
  if (pick.mode) setPick(null);
  synkaFalt(); ritaGeometri(); andrat();
});
mSkjut.on('drag', e => { S.skjut = [e.latlng.lat, e.latlng.lng]; synkaFalt(); ritaGeometri(); }).on('dragend', andrat);
mMott.on('drag', e => { S.mott = [e.latlng.lat, e.latlng.lng]; synkaFalt(); ritaGeometri(); }).on('dragend', andrat);

// ---------- Formulär ----------
VAPEN.forEach(([n, g], i) => { const o = document.createElement('option'); o.value = i; o.textContent = n; $('in-vapen').appendChild(o); });
[[0, 'N 0°'], [90, 'Ö 90°'], [180, 'S 180°'], [270, 'V 270°']].forEach(([v, t]) => {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.dataset.v = v;
  b.onclick = () => { S.rikt = v; synkaFalt(); andrat(); }; $('rikt-seg').appendChild(b);
});
function synkaFalt() {
  if (document.activeElement !== $('in-skjut')) $('in-skjut').value = S.skjut ? S.skjut.map(v => v.toFixed(5)).join(', ') : '';
  if (document.activeElement !== $('in-mott')) $('in-mott').value = S.mott ? S.mott.map(v => v.toFixed(5)).join(', ') : '';
  if (document.activeElement !== $('in-rikt')) $('in-rikt').value = S.rikt;
  [...$('rikt-seg').children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === S.rikt));
  $('in-vapen').value = S.vapen; $('in-mark').value = S.mark; $('in-hk').value = S.hk; $('in-hm').value = S.hm; $('in-radie').value = S.radie;
  $('in-steg').value = S.steg;
  document.querySelector(`input[name=terr][value=${S.terr}]`).checked = true;
  document.querySelector(`input[name=skogk][value=${S.skogKalla}]`).checked = true; visaSkogVal(); $('in-tradh').value = S.tradH;
  const [, g, v] = VAPEN[S.vapen];
  $('vapen-hint').textContent = `Vapengrupp ${g} · L₁ = ${v.join(' / ')} dBA vid 0/45/90/135/180°`;
  ritaChips(); ritaSkog(); ritaGeometri();
}
const llFalt = (id, key) => $(id).addEventListener('input', () => { const v = parseLL($(id).value); $(id).classList.toggle('bad', !v); if (v) { S[key] = v; ritaGeometri(); andrat(); } });
llFalt('in-skjut', 'skjut'); llFalt('in-mott', 'mott');
$('in-skjut').addEventListener('change', () => { if (S.skjut) map.panTo(S.skjut); });
$('in-mott').addEventListener('change', () => { if (harPunkt()) map.fitBounds([S.skjut, S.mott], { padding: [60, 60] }); });
$('in-rikt').addEventListener('input', () => { const v = +$('in-rikt').value; if (isFinite(v)) { S.rikt = ((Math.round(v) % 360) + 360) % 360; [...$('rikt-seg').children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === S.rikt)); ritaGeometri(); andrat(); } });
$('in-vapen').addEventListener('change', () => { S.vapen = +$('in-vapen').value; synkaFalt(); andrat(); });
$('in-mark').addEventListener('change', () => { S.mark = $('in-mark').value; andrat(); });
$('in-hk').addEventListener('input', () => { S.hk = Math.max(0, +$('in-hk').value || 0); andrat(); });
$('in-hm').addEventListener('input', () => { S.hm = Math.max(0, +$('in-hm').value || 0); andrat(); });
$('in-radie').addEventListener('change', () => { S.radie = +$('in-radie').value; ritaGeometri(); skrivHash(); });
$('in-steg').addEventListener('change', () => { S.steg = +$('in-steg').value; });
document.querySelectorAll('input[name=terr]').forEach(r => r.addEventListener('change', () => { S.terr = r.value; andrat(); }));
document.querySelectorAll('input[name=skogk]').forEach(r => r.addEventListener('change', () => { S.skogKalla = r.value; visaSkogVal(); andrat(); }));
$('in-tradh').addEventListener('input', () => { const v = +$('in-tradh').value; if (v >= 2 && v <= 40) { S.tradH = v; andrat(); } });
function visaSkogVal() {
  $('skog-egen').hidden = S.skogKalla !== 'egen' || S.tab !== 'punkt';
  $('skog-auto').hidden = S.skogKalla !== 'auto';
  $('skog-karta-hint').hidden = !(S.skogKalla === 'egen' && S.tab === 'karta');
}
$('pick-skjut').onclick = () => setPick('skjut'); $('pick-mott').onclick = () => setPick('mott'); $('pick-rikt').onclick = () => setPick('rikt');

function ritaChips() {
  const c = $('chips'); c.innerHTML = '';
  [...S.nivaer].sort((a, b) => a - b).forEach(n => {
    const s = document.createElement('span'); s.className = 'chip'; s.textContent = n + ' dBA';
    const b = document.createElement('button'); b.type = 'button'; b.textContent = '×'; b.setAttribute('aria-label', `Ta bort ${n} dBA`);
    b.onclick = () => { S.nivaer = S.nivaer.filter(x => x !== n); ritaChips(); skrivHash(); }; s.appendChild(b); c.appendChild(s);
  });
}
$('add-niv').onclick = () => { const v = Math.round(+$('in-niv').value); if (v >= 40 && v <= 100 && !S.nivaer.includes(v) && S.nivaer.length < 5) { S.nivaer.push(v); $('in-niv').value = ''; ritaChips(); skrivHash(); } };
$('in-niv').addEventListener('keydown', e => { if (e.key === 'Enter') $('add-niv').click(); });

function ritaSkog() {
  const tb = $('skog-rows'); tb.innerHTML = '';
  S.skog.forEach((f, i) => {
    const tr = document.createElement('tr');
    ['fran', 'till', 'hojd'].forEach((k, j) => {
      const td = document.createElement('td'), inp = document.createElement('input');
      inp.type = 'number'; inp.min = 0; inp.value = f[k]; inp.setAttribute('aria-label', ['Från', 'Till', 'Trädhöjd'][j] + ' för skogsparti ' + (i + 1));
      inp.oninput = () => { f[k] = Math.max(0, +inp.value || 0); andrat(); }; td.appendChild(inp); tr.appendChild(td);
    });
    const td = document.createElement('td'), b = document.createElement('button');
    b.type = 'button'; b.className = 'btn'; b.style.height = '36px'; b.textContent = '×'; b.setAttribute('aria-label', 'Ta bort skogsparti ' + (i + 1));
    b.onclick = () => { S.skog.splice(i, 1); ritaSkog(); andrat(); }; td.appendChild(b); tr.appendChild(td); tb.appendChild(tr);
  });
}
$('add-skog').onclick = () => { if (!harPunkt()) return; const d = avstand(S.skjut, S.mott); S.skog.push({ fran: Math.round(d * 0.2), till: Math.round(d * 0.45), hojd: 18 }); ritaSkog(); andrat(); };

// ---------- Flikar ----------
function visaFlik(t) {
  S.tab = t; skrivHash();
  ['punkt', 'karta', 'om'].forEach(x => $('tab-' + x).setAttribute('aria-selected', x === t));
  const om = t === 'om';
  $('panel').classList.toggle('hidden', om); $('content').classList.toggle('hidden', om); $('om').classList.toggle('hidden', !om);
  $('sec-mott').hidden = t !== 'punkt'; visaSkogVal();
  $('sec-karta').hidden = t !== 'karta';
  $('res-punkt').classList.toggle('hidden', t !== 'punkt'); $('res-karta').classList.toggle('hidden', t !== 'karta');
  $('btn-berakna').textContent = t === 'karta' ? 'Rita spridningskartan' : 'Beräkna ljudnivån';
  $('rubrik').textContent = { punkt: 'Hur högt smäller det hos grannen?', karta: 'Hur långt hörs skjutbanan?', om: 'Så räknar Ljudbanan' }[t];
  $('ingress').textContent = { punkt: 'Räkna ut bullret från en skjutbana enligt Naturvårdsverkets modell – välj punkter direkt i kartan.', karta: 'Rita ut var ljudnivåerna når runt skjutplatsen – i alla riktningar.', om: 'Naturvårdsverkets beräkningsmodell för buller från finkalibriga vapen, meddelande 7/1984.' }[t];
  $('band').classList.toggle('hidden', om);
  if (t === 'karta') { lagerKarta.addTo(map); legend && legend.addTo(map); skarmMk.remove(); if (S.skjut) map.setView(S.skjut, S.radie > 1500 ? 13 : 14); }
  else { lagerKarta.remove(); legend && legend.remove(); }
  if (!om) { setTimeout(() => map.invalidateSize(), 50); ritaGeometri(); uppdateraHint(); }
  if (t === 'punkt' && harPunkt()) { map.fitBounds([S.skjut, S.mott], { padding: [60, 60], maxZoom: 16 }); berakna(); }
  else if (t === 'punkt') $('res-punkt').innerHTML = '<div class="note">Välj skjutplats och beräkningspunkt i kartan – klicka först där man skjuter, sedan där du vill veta ljudnivån.</div>';
}
['punkt', 'karta', 'om'].forEach(x => $('tab-' + x).onclick = () => visaFlik(x));
$('band-om').onclick = () => { visaFlik('om'); window.scrollTo({ top: 0, behavior: 'smooth' }); };

// ---------- Punktberäkning ----------
let timer = null, kör = 0;
function andrat() { skrivHash(); if (S.tab === 'punkt') markeraInaktuell(); }
function markeraInaktuell() {
  if (S.tab !== 'punkt' || !$('res-punkt').innerHTML.trim()) return;
  const b = $('btn-berakna'); b.textContent = 'Uppdatera ljudnivån'; b.classList.add('dirty');
}
$('btn-berakna').onclick = () => S.tab === 'karta' ? beraknaKarta() : berakna();

// Trädtoppar (m ö.h.) per punkt: laserdata där området är bearbetat, annars OSM med antagen höjd.
async function tradtoppar(pts, z, osmRuta, timeout) {
  const laser = await SKOG.laserTrad(pts);
  const tackt = laser ? laser.filter(v => v !== null).length : 0;
  let iskog = null, fel = '';
  if (tackt < pts.length) {
    try { iskog = SKOG.iSkog(await SKOG.osmSkog(osmRuta, timeout), pts); } catch (e) { fel = e.message || 'okänt fel'; }
  }
  const topp = pts.map((_, i) => laser && laser[i] !== null ? (laser[i] >= 2 ? z[i] + laser[i] : null) : (iskog && iskog[i] ? z[i] + S.tradH : null));
  const kalla = tackt === pts.length ? 'laser' : tackt > 0 ? 'blandat' : iskog ? 'osm' : null;
  return { topp: topp.some(v => v !== null) ? topp : null, kalla, fel: kalla ? '' : fel };
}
const kallaTxt = k => k === 'laser' ? 'trädhöjd ur laserdata'
  : k === 'blandat' ? `trädhöjd ur laserdata, utanför bearbetat område OpenStreetMap med antagen höjd ${fmt(S.tradH, 0)} m`
  : `skog enligt OpenStreetMap, antagen trädhöjd ${fmt(S.tradH, 0)} m`;

async function berakna() {
  { const b = $('btn-berakna'); b.classList.remove('dirty'); if (S.tab === 'punkt') b.textContent = 'Beräkna ljudnivån'; }
  if (!harPunkt()) { $('res-punkt').innerHTML = '<div class="note">Välj skjutplats och beräkningspunkt i kartan – klicka först där man skjuter, sedan där du vill veta ljudnivån.</div>'; skarmMk.remove(); return; }
  const id = ++kör, d = avstand(S.skjut, S.mott);
  if (d < 5) { $('res-punkt').innerHTML = '<div class="note">Skjutplats och beräkningspunkt ligger på samma ställe. Flytta beräkningspunkten.</div>'; skarmMk.remove(); return; }
  const [namn, g, v] = VAPEN[S.vapen];
  const n = Math.min(100, Math.max(25, Math.ceil(d / 8)));
  const s = [...Array(n + 1)].map((_, i) => d * i / n);
  const pts = s.map(x => [S.skjut[0] + (S.mott[0] - S.skjut[0]) * x / d, S.skjut[1] + (S.mott[1] - S.skjut[1]) * x / d]);
  let z, fel = '';
  try { z = await hojder(pts); } catch (e) { fel = e.message; z = pts.map(() => 0); }
  if (id !== kör) return;
  const a = alfa(bäring(S.skjut, S.mott), S.rikt);
  const egenTopp = () => (S.skogKalla === 'egen' && S.skog.length)
    ? s.map((x, i) => { const f = S.skog.filter(f => x >= Math.min(f.fran, f.till) && x <= Math.max(f.fran, f.till)); return f.length ? z[i] + Math.max(...f.map(f => f.hojd)) : null; })
    : null;
  const rita = (topp, skogFel, kalla, pending) => {
    if (id !== kör) return;
    const p = BM.profil(s, z, topp, S.hk, S.hm);
    const r = BM.lm(v, g, a, d, p.h, p.he, p.ltot, S.mark);
    if (p.idx > 0) skarmMk.setLatLng(pts[p.idx]).bindTooltip(`Terrängskärm, hₑ = ${fmt(p.he)} m`).addTo(map); else skarmMk.remove();
    visaPunkt({ d, a, r, p, s, z, topp, namn, g, fel, skogFel, auto: S.skogKalla === 'auto', kalla, pending });
  };
  // Steg 1: visa ljudnivån direkt, utan att vänta på skogen
  rita(egenTopp(), '', null, S.skogKalla === 'auto');
  if (S.skogKalla !== 'auto') return;
  // Steg 2: hämta skog (kort tidsgräns) och uppdatera
  const tr = await tradtoppar(pts, z, SKOG.ruta(pts), 25000);
  if (id !== kör) return;
  rita(tr.topp, tr.fel, tr.kalla, false);
}

function visaPunkt({ d, a, r, p, s, z, topp, namn, g, fel, skogFel, auto, kalla, pending }) {
  const vegTxt = pending ? 'Hämtar skog …' : p.ltot > 0 ? `Effektivt skogsdjup ${fmtM(p.ltot)} m (kurva ${r.kurvaVeg})${auto && kalla ? `, ${kallaTxt(kalla)}` : ''}${r.tak ? ' – skärm + skog begränsas till −20 dBA' : ''}`
    : topp ? 'Skogen når inte 1 m över ljudbanan'
    : auto && kalla ? `Ingen skog längs linjen enligt ${kalla === 'osm' ? 'OpenStreetMap' : 'laserdata'}`
    : S.skogKalla === 'ingen' ? 'Skog räknas inte med' : 'Ingen skog angiven';
  const steg = [['Höjd', fel ? 'fel' : 'klar'], ['Beräkning', 'klar'], ['Skog', pending ? 'vantar' : skogFel ? 'fel' : 'klar']];
  const stegTxt = { klar: 'klart', vantar: 'pågår', fel: 'ej klart' };
  const stegHtml = `<div class="steg" role="img" aria-label="${steg.map(([n, st]) => n + ' ' + stegTxt[st]).join(', ')}">${steg.map(([n, st]) => `<i class="${st}" title="${n} – ${stegTxt[st]}"></i>`).join('')}<span>${pending ? 'Hämtar skog …' : 'Klart'}</span></div>`;
  const LM = Math.round(r.LM), utanfor = d < 50 || d > 3000;
  const rader = [
    ['L₁', `Utgångsvärde, ${namn}, α = ${Math.round(a)}°`, fmt(r.L1)],
    ['ΔL₂', `Avståndsdämpning, ${fmtM(d)} m (vapengrupp ${g})`, fmtSign(r.D2)],
    ['ΔL skärm', p.idx > 0 && r.S !== 0 ? `Terrängskärm ${fmtM(p.d1)} m från skytten, hₑ = ${fmt(p.he)} m (kurva ${r.kurvaSkarm})` : 'Ingen skärm bryter ljudbanan', fmtSign(r.S)],
    ['ΔL mark', `Marksituation ${S.mark}`, fmtSign(r.M)],
    ['ΔL veg', vegTxt, fmtSign(r.V)],
  ];
  const tr = rader.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td>${b}</td><td class="v">${c}</td></tr>`).join('');
  $('res-punkt').innerHTML = `
  ${fel ? `<div class="note err" role="alert">Höjddata kunde inte hämtas (${fel}). Beräknat med plan mark.</div>` : ''}
  ${skogFel ? `<div class="note">Skogen kunde inte hämtas från OpenStreetMap just nu (${skogFel}). Ljudnivån ovan är beräknad utan skog. Välj ”Egna skogspartier” för att ange skogen själv.</div>` : ''}
  ${utanfor ? `<div class="note">Avståndet ${fmtM(d)} m ligger utanför modellens giltighetsområde 50–3000 m. Resultatet är inte tillförlitligt.</div>` : ''}
  <div class="cards">
   <section class="card" style="flex:1 1 240px;display:flex;flex-direction:column;gap:10px" aria-live="polite">
    <h2>Beräknad ljudnivå hos punkten</h2>
    <div class="big"><b>${LM}</b><span>dBA-I</span></div>
    ${stegHtml}
    <p class="small" style="font-size:14px">Maximal ljudnivå per skott vid medvind. Osäkerhet ±5 dBA.</p>
    <div class="row" style="flex-wrap:wrap;margin-top:auto"><button class="btn" type="button" id="dela">Kopiera länk</button><button class="btn" type="button" onclick="window.print()">Skriv ut</button></div>
   </section>
   <section class="card" style="flex:2 1 420px;min-width:0;padding:14px 10px">
    <h2 style="margin:4px 10px 6px">Så räknades det</h2>
    <div style="overflow-x:auto"><table class="res"><tbody>${tr}
     <tr class="sum"><th scope="row">L<sub>M</sub></th><td>L₁ + ΔL₂ + ΔL₃ = ${fmt(r.L1)} ${fmtSign(r.D2).replace('−', '− ')} ${fmtSign(r.D3).replace('+', '+ ').replace('−', '− ')}</td><td class="v">${LM}</td></tr>
    </tbody></table></div>
   </section>
  </div>
  <section class="card" style="display:flex;flex-direction:column;gap:12px">
   <div class="row" style="justify-content:space-between;flex-wrap:wrap"><h2>Ljudbana och markprofil</h2>
    <div class="legend"><span><i style="border-top:2px solid #7A5C33"></i>Mark</span><span><i style="border-top:2px dashed #56605A"></i>Siktlinje</span><span><i style="border-top:3px solid #E4572E"></i>Ljudbana</span>${topp ? `<span><i style="border-top:6px solid #9CC59A"></i>Trädtoppar${auto ? (kalla === 'laser' ? ' (laserdata)' : kalla === 'blandat' ? ' (laser/OSM)' : ' (OSM, antagen höjd)') : ''}</span>` : ''}</div></div>
   ${profilSvg(s, z, p, topp)}
   ${S.terr === 'demo' && !fel ? `<p class="small">Demo-höjddata (90 m rutor) är en ytmodell där skog och byggnader delvis ingår i höjden. Skog kan därför räknas som terrängskärm, och små kullar jämnas ut.${topp ? ' Eftersom trädhöjden läggs ovanpå kan skogens dämpning bli något överskattad.' : ''} Den riktiga versionen använder Lantmäteriets markhöjdmodell (1 m, bar mark).</p>` : ''}
   ${topp && auto && kalla !== 'osm' ? '<p class="small">Trädhöjd ur Lantmäteriets laserdata (Laserdata skog): 90:e percentilen av trädtopparna i 6 m-fönster, bara där skogen är sammanhängande. Visar skogen vid skanningstillfället – senare avverkning syns inte.</p>' : ''}
   ${topp && auto && kalla !== 'laser' ? `<p class="small">Skogsytor: © OpenStreetMap-bidragsgivare. OpenStreetMap visar var skogen finns men inte hur hög den är – trädhöjden ${fmt(S.tradH, 0)} m är antagen och kan ändras under ”Mark, terräng och skog”. Kalhyggen kan vara markerade som skog.</p>` : ''}
  </section>`;
  $('dela').onclick = async e => { try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Länk kopierad'; } catch { e.target.textContent = 'Kopiera adressfältet'; } setTimeout(() => e.target.textContent = 'Kopiera länk', 2000); };
}

function profilSvg(s, z, p, topp) {
  const W = 880, H = 260, x0 = 52, y0 = 14, d = p.d;
  const vals = [...z, ...p.sikt, ...p.bana, ...(topp || []).filter(v => v != null)];
  let lo = Math.floor(Math.min(...z) - 2), hi = Math.ceil(Math.max(...vals) + 2); if (hi - lo < 10) hi = lo + 10;
  const X = v => x0 + v / d * (W - x0 - 16), Y = v => y0 + (hi - v) / (hi - lo) * (H - y0 - 32);
  const pl = arr => arr.map((v, i) => v == null ? null : `${X(s[i]).toFixed(1)},${Y(v).toFixed(1)}`);
  const linje = arr => { const out = []; let cur = []; pl(arr).forEach(q => { if (q) cur.push(q); else if (cur.length) { out.push(cur); cur = []; } }); if (cur.length) out.push(cur); return out; };
  const steg = (hi - lo) > 40 ? 10 : 5, yt = [];
  for (let v = Math.ceil(lo / steg) * steg; v <= hi; v += steg) yt.push(`<line x1="${x0}" x2="${W - 16}" y1="${Y(v)}" y2="${Y(v)}" stroke="#E6E9E4"/><text x="${x0 - 8}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#56605A" font-family="Inter,sans-serif">${v}</text>`);
  const xs = d > 1500 ? 500 : d > 600 ? 200 : d > 250 ? 50 : 25, xt = [];
  for (let v = 0; v <= d + 1; v += xs) xt.push(`<text x="${X(v)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#56605A" font-family="Inter,sans-serif">${v} m</text>`);
  const yta = `M${X(0)},${Y(lo)} L${pl(z).join(' L')} L${X(d)},${Y(lo)}Z`;
  const trad = topp ? linje(topp).map(seg => `<polyline points="${seg.join(' ')}" fill="none" stroke="#9CC59A" stroke-width="5" stroke-linejoin="round"/>`).join('') : '';
  const sk = p.idx > 0 ? `<path d="M${X(s[p.idx])},${Y(z[p.idx]) - 5}l-7,-13h14z" fill="#111111"/><text x="${X(s[p.idx])}" y="${Y(z[p.idx]) - 22}" text-anchor="middle" font-size="12" font-weight="600" fill="#111111" font-family="Archivo,sans-serif">Skärm hₑ = ${fmt(p.he)} m</text>` : '';
  return `<svg role="img" aria-label="Markprofil ${fmtM(d)} m från skjutplats till beräkningspunkt med siktlinje och ljudbana${p.idx > 0 ? ', terrängskärm ' + fmtM(p.d1) + ' m från skytten' : ''}" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">
   ${yt.join('')}<path d="${yta}" fill="#E7E1D4"/>${trad}<polyline points="${pl(z).join(' ')}" fill="none" stroke="#7A5C33" stroke-width="2"/>
   <polyline points="${pl(p.sikt).join(' ')}" fill="none" stroke="#56605A" stroke-width="1.5" stroke-dasharray="5 4"/>
   <polyline points="${pl(p.bana).join(' ')}" fill="none" stroke="#E4572E" stroke-width="3"/>${sk}
   <circle cx="${X(0)}" cy="${Y(p.sikt[0])}" r="6" fill="#111111" stroke="#FFD400" stroke-width="3"/><circle cx="${X(d)}" cy="${Y(p.sikt[p.sikt.length - 1])}" r="6" fill="#FFD400" stroke="#111111" stroke-width="3"/>${xt.join('')}</svg>`;
}

// ---------- Spridningskarta ----------
// ---------- Spridningskarta med Buller3-metoden (områden med förberäknad mark- och trädhöjd) ----------
// Strålar med vinkelsteg, markprofil var 2:a meter, en beräkningspunkt var 10:e meter från 50 m,
// konturer genom alla punkter (så att terrängskuggor syns som hål och öar).
async function hamtaStralar(R, vs) {
  if (!location.protocol.startsWith('http')) return null;
  try {
    const r = await fetch(`api/stralar.php?lat=${S.skjut[0].toFixed(6)}&lon=${S.skjut[1].toFixed(6)}&radie=${R}&vinkelsteg=${vs}`);
    if (!r.ok) return null;
    const j = await r.json();
    if (!j.tackt) return null;
    const dek = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Int16Array(u.buffer); };
    return { nv: j.nv, ns: j.ns, vs: j.vinkelsteg, ps: j.profilsteg, z: dek(j.z), t: dek(j.t) };
  } catch (e) { return null; }
}

function visaLegend(nivaer, R) {
  if (legend) legend.remove();
  legend = L.control({ position: 'topleft' });
  legend.onAdd = () => { const d = L.DomUtil.create('div', 'lgd'); d.innerHTML = `<b>Maximal ljudnivå per skott</b><br>${nivaer.map((n, i) => ({ n, i })).reverse().map(({ n, i }) => `<i style="background:${NIVA_FARG[i % 5][0]}66;border-color:${NIVA_FARG[i % 5][1]}"></i>≥ ${n} dBA`).join('<br>')}<br><span style="color:#56605A">- - - Beräkningsgräns ${fmtM(R)} m</span>`; return d; };
  legend.addTo(map);
}

const hexRgb = h => { const x = parseInt(h.slice(1), 16); return [(x >> 16) & 255, (x >> 8) & 255, x & 255]; };

// Rastrerar ljudnivån till en bild över kartan: fyllda nivåband + konturlinjer (marching squares).
function ritaFinLager(Lm, nv, nr, dist, vs, nivaer, R) {
  const lat0 = S.skjut[0], lon0 = S.skjut[1], ky = 111320, kx = 111320 * Math.cos(rad(lat0));
  const dlat = R * 1.02 / ky, dlon = R * 1.02 / kx;
  const W = Math.min(900, Math.max(450, Math.round(R / 2.5))), H = W;
  const val = new Float32Array(W * H), dq = dist[1] - dist[0];
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const dy = (dlat - (py + 0.5) / H * 2 * dlat) * ky, dx = (-dlon + (px + 0.5) / W * 2 * dlon) * kx, d = Math.hypot(dx, dy);
    let v = NaN;
    if (d < dist[0]) v = 999;                                  // innanför 50 m: högsta bandet, som i Buller3
    else if (d <= R) {
      let b = deg(Math.atan2(dx, dy)); if (b < 0) b += 360;
      const fk = b / vs, k0 = Math.floor(fk) % nv, k1 = (k0 + 1) % nv, wk = fk - Math.floor(fk);
      const fq = (d - dist[0]) / dq, q0 = Math.min(nr - 1, Math.floor(fq)), q1 = Math.min(nr - 1, q0 + 1), wq = Math.min(1, fq - q0);
      const a0 = Lm[k0 * nr + q0] + (Lm[k0 * nr + q1] - Lm[k0 * nr + q0]) * wq;
      const a1 = Lm[k1 * nr + q0] + (Lm[k1 * nr + q1] - Lm[k1 * nr + q0]) * wq;
      v = a0 + (a1 - a0) * wk;
    }
    val[py * W + px] = v;
  }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const cx = cv.getContext('2d'), img = cx.createImageData(W, H);
  const fyll = nivaer.map((n, i) => hexRgb(NIVA_FARG[i % NIVA_FARG.length][0]));
  for (let i = 0; i < W * H; i++) {
    const v = val[i]; if (!(v === v)) continue;
    let b = -1; for (let k = nivaer.length - 1; k >= 0; k--) if (v >= nivaer[k]) { b = k; break; }
    if (b < 0) continue;
    const [r, g, bl] = fyll[b]; img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = bl; img.data[i * 4 + 3] = Math.round(255 * (0.22 + 0.08 * b));
  }
  cx.putImageData(img, 0, 0);
  cx.lineWidth = Math.max(2, W / 380); cx.lineCap = 'round';
  nivaer.forEach((n, i) => {
    cx.strokeStyle = NIVA_FARG[i % NIVA_FARG.length][1]; cx.beginPath();
    const ip = (p, q) => (p === p && q === q && q !== p) ? Math.min(1, Math.max(0, (n - p) / (q - p))) : 0.5;
    const seg = (p, q) => { cx.moveTo(p[0], p[1]); cx.lineTo(q[0], q[1]); };
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const a = val[y * W + x], b = val[y * W + x + 1], c = val[(y + 1) * W + x + 1], d = val[(y + 1) * W + x];
      const kod = (a >= n ? 8 : 0) | (b >= n ? 4 : 0) | (c >= n ? 2 : 0) | (d >= n ? 1 : 0);
      if (kod === 0 || kod === 15) continue;
      const T = [x + ip(a, b) + 0.5, y + 0.5], Rr = [x + 1.5, y + ip(b, c) + 0.5], Bo = [x + ip(d, c) + 0.5, y + 1.5], Le = [x + 0.5, y + ip(a, d) + 0.5];
      switch (kod) {
        case 1: case 14: seg(Le, Bo); break; case 2: case 13: seg(Bo, Rr); break;
        case 3: case 12: seg(Le, Rr); break; case 4: case 11: seg(T, Rr); break;
        case 6: case 9: seg(T, Bo); break; case 7: case 8: seg(Le, T); break;
        case 5: seg(Le, T); seg(Bo, Rr); break; case 10: seg(T, Rr); seg(Le, Bo); break;
      }
    }
    cx.stroke();
  });
  return L.imageOverlay(cv.toDataURL(), [[lat0 - dlat, lon0 - dlon], [lat0 + dlat, lon0 + dlon]], { interactive: false });
}

async function kartaFin(data, namn, g, v, R, prog) {
  const skog = S.skogKalla === 'auto';
  const { nv, ns, vs, ps } = data;
  const s = new Float64Array(ns); for (let i = 0; i < ns; i++) s[i] = i * ps;
  const jStart = Math.round(50 / ps), jSteg = Math.round(10 / ps);
  const nr = Math.floor((ns - 1 - jStart) / jSteg) + 1;
  const dist = new Float64Array(nr); for (let q = 0; q < nr; q++) dist[q] = (jStart + q * jSteg) * ps;
  const Lm = new Float32Array(nv * nr), z = new Float64Array(ns), topp = new Float64Array(ns);
  let harSkog = false, harLaser = false;
  for (let k = 0; k < nv; k++) {
    if (k % 4 === 0) { prog(`Beräknar ljudnivåer … ${Math.round(100 * k / nv)} %`, 0.2 + 0.7 * k / nv); await new Promise(r => setTimeout(r)); }
    const a = alfa(k * vs, S.rikt);
    for (let i = 0; i < ns; i++) {
      z[i] = data.z[k * ns + i] / 10;
      const tv = data.t[k * ns + i], th = tv === -32768 ? 0 : tv / 10;
      if (tv !== -32768) harLaser = true;
      topp[i] = skog && th >= 2 ? z[i] + th : NaN;
      if (skog && th >= 2) harSkog = true;
    }
    for (let q = 0; q < nr; q++) {
      const j = jStart + q * jSteg;
      const p = BM.profil(s.subarray(0, j + 1), z.subarray(0, j + 1), skog ? topp.subarray(0, j + 1) : null, S.hk, S.hm);
      Lm[k * nr + q] = BM.lm(v, g, a, s[j], p.h, p.he, p.ltot, S.mark).LM;
    }
  }
  prog('Ritar kartan …', 0.93); await new Promise(r => setTimeout(r));
  const nivaer = [...S.nivaer].sort((a, b) => a - b);
  const resultat = nivaer.map(n => {
    let max = 0, brg = 0, nar = false;
    for (let k = 0; k < nv; k++) for (let q = nr - 1; q >= 0; q--) if (Lm[k * nr + q] >= n) {
      if (dist[q] > max) { max = dist[q]; brg = k * vs; }
      if (q === nr - 1) nar = true;
      break;
    }
    return { max, brg, nar };
  });
  lagerKarta.clearLayers();
  ritaFinLager(Lm, nv, nr, dist, vs, nivaer, R).addTo(lagerKarta);
  L.circle(S.skjut, { radius: R, color: '#56605A', weight: 1.5, dashArray: '6 6', fill: false, interactive: false }).addTo(lagerKarta);
  visaLegend(nivaer, R);
  map.fitBounds(L.latLng(S.skjut).toBounds(R * 2.15));
  const tr = nivaer.map((n, i) => ({ n, r: resultat[i] })).reverse().map(({ n, r }) => `<tr><th scope="row">${n} dBA</th><td class="v" style="text-align:left">${r.max ? fmtM(r.max) + ' m' : '–'}</td><td>${r.max ? kompass(r.brg) + ' (' + r.brg + '°)' : 'Nås inte utanför 50 m'}${r.nar ? ' · <b style="color:#A3271B">når beräkningsgränsen – öka radien</b>' : ''}</td></tr>`).join('');
  const skogTxt = !skog ? 'Skog ingår inte.' : harSkog ? 'Skog ingår med trädhöjd ur Lantmäteriets laserdata.' : harLaser ? 'Ingen skog ≥ 2 m längs strålarna enligt laserdata.' : 'Laserdata saknas här, så skog ingår inte.';
  $('res-karta').innerHTML = `
   <section class="card" style="padding:14px 10px">
    <div class="row" style="justify-content:space-between;margin:4px 10px 6px"><h2>Så långt når nivåerna</h2><span class="hint">${namn} · skjutriktning ${S.rikt}° · mark ${S.mark}${skog && harSkog ? ' · skog laser' : skog ? '' : ' · utan skog'}</span></div>
    <div style="overflow-x:auto"><table class="res"><thead><tr><th scope="col" style="font-family:var(--sans);font-weight:600;color:var(--muted)">Nivå</th><th scope="col" style="font-family:var(--sans);font-weight:600;color:var(--muted)">Når som längst</th><th scope="col" style="font-family:var(--sans);font-weight:600;color:var(--muted)">Riktning</th></tr></thead><tbody>${tr}</tbody></table></div>
   </section>
   <div class="note">Kartan visar för varje punkt nivån vid medvind mot just den punkten – alltså värsta fallet åt alla håll. Beräknad med Lantmäteriets markhöjd: strålar var ${vs}°, en beräkningspunkt var 10:e meter från 50 m och markprofil var 2:a meter. ${skogTxt} Där terrängen skuggar syns hål i kurvorna, och där den öppnar sig igen kan öar uppstå längre bort.</div>`;
}

async function beraknaKarta() {
  if (!S.skjut) { $('res-karta').innerHTML = '<div class="note">Välj skjutplats i kartan först – klicka där man skjuter.</div>'; return; }
  if (!S.nivaer.length) { $('res-karta').innerHTML = '<div class="note">Lägg till minst en nivå att rita.</div>'; return; }
  const btn = $('btn-berakna'); btn.disabled = true; $('prog').classList.remove('hidden');
  const prog = (t, f) => { $('prog-txt').textContent = t; $('prog').firstElementChild.style.width = Math.round(f * 100) + '%'; };
  const [namn, g, v] = VAPEN[S.vapen], R = S.radie, steg = R > 1000 ? 100 : 50;
  prog('Hämtar mark- och trädhöjd …', 0.1);
  const finData = await hamtaStralar(R, S.steg);
  if (finData) {
    try { await kartaFin(finData, namn, g, v, R, prog); }
    finally { btn.disabled = false; $('prog').classList.add('hidden'); $('prog-txt').textContent = ''; }
    return;
  }
  // Reservmetoden (obearbetade områden) bygger på publika tjänster: högst 36 strålar för att inte strypas.
  const vstegR = Math.max(S.steg, 10), vinklar = []; for (let a = 0; a < 360; a += vstegR) vinklar.push(a);
  const s = []; for (let x = 0; x <= R + 1; x += steg) s.push(x);
  const pts = vinklar.flatMap(a => s.map(x => x === 0 ? S.skjut : dest(S.skjut, a, x)));
  let z, fel = '', toppAlla = null, skogKalla = null, skogFel = '';
  try { z = await hojder(pts, (k, n) => prog(`Hämtar höjddata ${k} av ${n} punkter …`, 0.7 * k / n)); }
  catch (e) { fel = e.message; z = pts.map(() => 0); }
  if (S.skogKalla === 'auto') {
    prog('Hämtar skog …', 0.72);
    const tr = await tradtoppar(pts, z, SKOG.ruta([dest(S.skjut, 0, R), dest(S.skjut, 90, R), dest(S.skjut, 180, R), dest(S.skjut, 270, R)], 0.001), 60000);
    toppAlla = tr.topp; skogKalla = tr.kalla; skogFel = tr.fel;
  }
  prog('Beräknar ljudnivåer …', 0.85); await new Promise(r => setTimeout(r));
  const nivaer = [...S.nivaer].sort((a, b) => a - b), resultat = nivaer.map(() => ({ max: 0, brg: 0, nar: false, radier: [] }));
  vinklar.forEach((ang, k) => {
    const zz = z.slice(k * s.length, (k + 1) * s.length), a = alfa(ang, S.rikt), L = [null];
    const t0 = toppAlla ? toppAlla.slice(k * s.length, (k + 1) * s.length) : null;
    const tt = t0 && t0.some(v => v !== null) ? t0 : null;
    for (let j = 1; j < s.length; j++) {
      if (s[j] < 50) { L.push(null); continue; }
      const p = BM.profil(s.slice(0, j + 1), zz.slice(0, j + 1), tt ? tt.slice(0, j + 1) : null, S.hk, S.hm);
      L.push(BM.lm(v, g, a, s[j], p.h, p.he, p.ltot, S.mark).LM);
    }
    nivaer.forEach((n, i) => {
      let r = 0;
      for (let j = s.length - 1; j >= 1; j--) if (L[j] != null && L[j] >= n) {
        r = s[j];
        if (j < s.length - 1 && L[j + 1] != null) r += steg * (L[j] - n) / (L[j] - L[j + 1]);
        else if (j === s.length - 1) resultat[i].nar = true;
        break;
      }
      resultat[i].radier.push(r);
      if (r > resultat[i].max) { resultat[i].max = r; resultat[i].brg = ang; }
    });
  });
  lagerKarta.clearLayers();
  L.circle(S.skjut, { radius: R, color: '#56605A', weight: 1.5, dashArray: '6 6', fill: false, interactive: false }).addTo(lagerKarta);
  nivaer.map((n, i) => i).reverse().forEach(i => {
    const [f, st] = NIVA_FARG[i % NIVA_FARG.length], rr = resultat[i].radier;
    if (!rr.some(x => x > 0)) return;
    const poly = vinklar.map((a, k) => rr[k] > 0 ? dest(S.skjut, a, rr[k]) : S.skjut);
    L.polygon(poly, { color: st, weight: 2.5, fillColor: f, fillOpacity: 0.28, smoothFactor: 1 }).bindTooltip(`≥ ${nivaer[i]} dBA`, { sticky: true }).addTo(lagerKarta);
  });
  visaLegend(nivaer, R);
  map.fitBounds(L.latLng(S.skjut).toBounds(R * 2.15));
  const tr = nivaer.map((n, i) => ({ n, r: resultat[i] })).reverse().map(({ n, r }) => `<tr><th scope="row">${n} dBA</th><td class="v" style="text-align:left">${r.max ? fmtM(r.max) + ' m' : '–'}</td><td>${r.max ? kompass(r.brg) + ' (' + r.brg + '°)' : 'Nås inte utanför 50 m'}${r.nar ? ' · <b style="color:#A3271B">når beräkningsgränsen – öka radien</b>' : ''}</td></tr>`).join('');
  $('res-karta').innerHTML = `
   ${fel ? `<div class="note err" role="alert">Höjddata kunde inte hämtas (${fel}). Beräknat med plan mark.</div>` : ''}
   ${skogFel ? `<div class="note err" role="alert">Skogsdata kunde inte hämtas från OpenStreetMap (${skogFel}). Kartan är ritad utan skog.</div>` : ''}
   <section class="card" style="padding:14px 10px">
    <div class="row" style="justify-content:space-between;margin:4px 10px 6px"><h2>Så långt når nivåerna</h2><span class="hint">${namn} · skjutriktning ${S.rikt}° · mark ${S.mark}${skogKalla ? (skogKalla === 'osm' ? ' · skog OSM' : ' · skog laser') : ''}</span></div>
    <div style="overflow-x:auto"><table class="res"><thead><tr><th scope="col" style="font-family:var(--sans);font-weight:600;color:var(--muted)">Nivå</th><th scope="col" style="font-family:var(--sans);font-weight:600;color:var(--muted)">Når som längst</th><th scope="col" style="font-family:var(--sans);font-weight:600;color:var(--muted)">Riktning</th></tr></thead><tbody>${tr}</tbody></table></div>
   </section>
   <div class="note">Kartan visar för varje riktning nivån vid medvind i just den riktningen – alltså värsta fallet åt alla håll. ${skogKalla ? `Skog ingår (${kallaTxt(skogKalla)}; punkterna längs strålarna ligger med ${steg} m mellanrum).` : 'Skog ingår inte.'} Kurvorna visar det längsta avståndet i varje riktning; terrängskuggor närmare skjutplatsen syns därför inte som hål.</div>`;
  btn.disabled = false; $('prog').classList.add('hidden'); $('prog-txt').textContent = '';
}

// ---------- Start ----------
lasHash(); synkaFalt(); visaFlik(['punkt', 'karta', 'om'].includes(S.tab) ? S.tab : 'punkt');
})();
