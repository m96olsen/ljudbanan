// Skog längs en linje. Används: trädhöjd ur Lantmäteriets laserdata där området är bearbetat,
// annars skogsytor från OpenStreetMap (antagen trädhöjd).
// Förberett: Skogsstyrelsens trädhöjdsraster (Laserdata skog, 1 × 1 m, decimeter) – kräver konto.
// Skogsstyrelsens öppna data: CC0. Underlag: Laserdata Nedladdning, skog © Lantmäteriet (CC BY 4.0).
const SKOG = (() => {
  const TJANST = 'https://geodata.skogsstyrelsen.se/arcgis/rest/services/Publikt/Tradhojd_3_2/ImageServer';
  const PROXY = 'api/tradhojd.php';

  // WGS84/SWEREF 99 (lat, lon i grader) → SWEREF 99 TM [E, N] med Gauss–Krügers formler (Lantmäteriet).
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), n = f / (2 - f), k0 = 0.9996, L0 = 15, FE = 500000;
  const ah = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
  const A = e2, B = (5 * e2 ** 2 - e2 ** 3) / 6, C = (104 * e2 ** 3 - 45 * e2 ** 4) / 120, D = 1237 * e2 ** 4 / 1260;
  const b = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16 + 41 * n ** 4 / 180, 13 * n * n / 48 - 3 * n ** 3 / 5 + 557 * n ** 4 / 1440,
    61 * n ** 3 / 240 - 103 * n ** 4 / 140, 49561 * n ** 4 / 161280];
  function sweref(lat, lon) {
    const φ = lat * Math.PI / 180, dλ = (lon - L0) * Math.PI / 180, s = Math.sin(φ) ** 2;
    const φs = φ - Math.sin(φ) * Math.cos(φ) * (A + B * s + C * s * s + D * s ** 3);
    const ξ = Math.atan(Math.tan(φs) / Math.cos(dλ)), η = Math.atanh(Math.cos(φs) * Math.sin(dλ));
    let x = ξ, y = η;
    for (let j = 1; j <= 4; j++) { x += b[j - 1] * Math.sin(2 * j * ξ) * Math.cosh(2 * j * η); y += b[j - 1] * Math.cos(2 * j * ξ) * Math.sinh(2 * j * η); }
    return [k0 * ah * y + FE, k0 * ah * x];
  }

  // Rå trädhöjd (m) per meter längs linjen → trädtoppshöjd. Samma princip som i laserskripten:
  // 90:e percentilen i ett 7 m fönster, och bara där minst 30 % av fönstret har träd (≥ 2 m).
  // Det filtrerar bort enstaka träd, stolpar och ledningar.
  function trädtoppar(raa, fonster = 3, minTrad = 2, minAndel = 0.3) {
    return raa.map((_, k) => {
      const v = raa.slice(Math.max(0, k - fonster), k + fonster + 1);
      if (v.filter(x => x >= minTrad).length / v.length < minAndel) return 0;
      const sort = [...v].sort((p, q) => p - q);
      return sort[Math.min(sort.length - 1, Math.floor(0.9 * (sort.length - 1) + 0.5))];
    });
  }

  // Trädtoppshöjd per profilstation s[i]: högsta toppvärdet inom stationens del av linjen.
  function perStation(s, toppar, steg = 1) {
    return s.map((x, i) => {
      const fran = i ? (s[i - 1] + x) / 2 : 0, till = i < s.length - 1 ? (x + s[i + 1]) / 2 : x;
      let m = 0;
      for (let k = Math.max(0, Math.floor(fran / steg)); k <= Math.min(toppar.length - 1, Math.ceil(till / steg)); k++) m = Math.max(m, toppar[k]);
      return m;
    });
  }

  const cache = new Map();
  // Hämtar rå trädhöjd (m) i punkterna (SWEREF 99 TM). Värde 0 = inga träd eller inga laserreturer.
  async function hamta(xy, onProg) {
    const key = p => Math.round(p[0]) + ',' + Math.round(p[1]);
    const saknas = [...new Set(xy.map(key).filter(k => !cache.has(k)))];
    const delar = []; for (let i = 0; i < saknas.length; i += 400) delar.push(saknas.slice(i, i + 400));
    let klara = 0;
    const kor = async del => {
      const pts = del.map(k => k.split(',').map(Number));
      const body = new URLSearchParams({
        geometry: JSON.stringify({ points: pts, spatialReference: { wkid: 3006 } }),
        geometryType: 'esriGeometryMultipoint', returnFirstValueOnly: 'true', interpolation: 'RSP_NearestNeighbor', f: 'json'
      });
      // Via ljudbanan.se:s proxy (Skogsstyrelsen tillåter inte direktanrop från webbläsare), annars direkt.
      let r = null;
      if (location.protocol.startsWith('http')) { try { r = await fetch(PROXY, { method: 'POST', body }); } catch { r = null; } if (r && r.status === 404) r = null; }
      if (!r) r = await fetch(TJANST + '/getSamples', { method: 'POST', body });
      let j; try { j = await r.json(); } catch { throw new Error('Skogsstyrelsen svarade ' + r.status); }
      if (!r.ok && !j.error) throw new Error('Skogsstyrelsen svarade ' + r.status);
      if (j.error) throw new Error('Skogsstyrelsen: ' + (j.error.message || 'fel'));
      if (!Array.isArray(j.samples)) throw new Error('oväntat svar från Skogsstyrelsen');
      del.forEach(k => cache.set(k, 0));
      j.samples.forEach(sm => {
        const i = sm.locationId != null ? sm.locationId : null, v = parseFloat(String(sm.value).split(' ')[0]);
        const k = i != null && del[i] ? del[i] : key([sm.location.x, sm.location.y]);
        cache.set(k, isFinite(v) && v > 0 ? v / 10 : 0);
      });
      klara += del.length; onProg && onProg(klara, saknas.length);
    };
    for (let i = 0; i < delar.length; i += 4) await Promise.all(delar.slice(i, i + 4).map(kor));
    return xy.map(p => cache.get(key(p)) || 0);
  }

  // Trädtoppshöjd över mark per profilstation längs linjen a → b (lat, lon), d meter lång.
  async function langsLinje(a, b, d, s, onProg) {
    const [e0, n0] = sweref(a[0], a[1]), [e1, n1] = sweref(b[0], b[1]);
    const m = Math.ceil(d), xy = [...Array(m + 1)].map((_, k) => [e0 + (e1 - e0) * k / m, n0 + (n1 - n0) * k / m]);
    const raa = await hamta(xy, onProg);
    return perStation(s, trädtoppar(raa), d / m);
  }

  // ---------- OpenStreetMap: skogsytor (landuse=forest, natural=wood) via Overpass ----------
  // Ger var skogen finns, inte hur hög den är. © OpenStreetMap-bidragsgivare, ODbL.
  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const PROXY_SKOG = 'api/skog.php?bbox=';
  const osmCache = new Map();

  // Overpass-svar → ytor med omslutande ruta och kantsegment [lat1, lon1, lat2, lon2].
  // Multipolygoner behöver inte sättas ihop till ringar: jämn/udda-regeln över alla
  // yttre och inre kanter ger rätt svar, och hål (inner) räknas automatiskt bort.
  function ytor(j) {
    const out = [];
    for (const el of (j && j.elements) || []) {
      let ringar;
      if (el.type === 'way') {
        const g = el.geometry || [];
        if (g.length < 4 || g[0].lat !== g[g.length - 1].lat || g[0].lon !== g[g.length - 1].lon) continue;
        ringar = [g];
      } else if (el.type === 'relation') {
        ringar = (el.members || []).filter(m => m.type === 'way' && Array.isArray(m.geometry) && m.role !== 'subarea').map(m => m.geometry);
      } else continue;
      const seg = [], bb = [90, 180, -90, -180];
      for (const g of ringar) for (let i = 0; i < g.length; i++) {
        const q = g[i]; if (!q) continue;
        bb[0] = Math.min(bb[0], q.lat); bb[1] = Math.min(bb[1], q.lon); bb[2] = Math.max(bb[2], q.lat); bb[3] = Math.max(bb[3], q.lon);
        if (i && g[i - 1]) seg.push([g[i - 1].lat, g[i - 1].lon, q.lat, q.lon]);
      }
      if (seg.length >= 3) out.push({ bb, seg });
    }
    return out;
  }
  function inne(seg, y, x) {
    let c = false;
    for (const [y1, x1, y2, x2] of seg) if ((y1 > y) !== (y2 > y) && x < x1 + (y - y1) * (x2 - x1) / (y2 - y1)) c = !c;
    return c;
  }
  // true för varje punkt [lat, lon] som ligger i skog
  const iSkog = (yt, pts) => pts.map(([la, lo]) => yt.some(f => la >= f.bb[0] && la <= f.bb[2] && lo >= f.bb[1] && lo <= f.bb[3] && inne(f.seg, la, lo)));

  // Hämtar skogsytor inom rutan [syd, väst, nord, öst]. Båda Overpass-servrarna frågas
  // parallellt och snabbaste svaret vinner; var och en avbryts efter en tidsgräns så att
  // sidan aldrig hänger sig om en server är trög eller nere.
  async function osmSkog(bbox, timeout = 30000) {
    const k = bbox.map(v => v.toFixed(4)).join(',');
    if (osmCache.has(k)) return osmCache.get(k);
    const q = `[out:json][timeout:25];(way["landuse"="forest"](${k});way["natural"="wood"](${k});relation["landuse"="forest"](${k});relation["natural"="wood"](${k}););out geom qt;`;
    const tolka = async r => { if (!r.ok) throw new Error('OpenStreetMap svarade ' + r.status); return ytor(await r.json()); };
    const medTid = (p, ac) => { const tid = setTimeout(() => ac.abort(), timeout); return p.finally(() => clearTimeout(tid)); };
    // 1:a hand: egen mellanstation (cache + flera servrar). 2:a hand: Overpass direkt.
    const viaProxy = () => {
      const ac = new AbortController();
      return medTid((async () => {
        const r = await fetch(PROXY_SKOG + encodeURIComponent(bbox.join(',')), { signal: ac.signal });
        if (r.status === 404) throw new Error('ingen proxy');
        return tolka(r);
      })(), ac);
    };
    const direkt = url => { const ac = new AbortController(); return medTid(fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), signal: ac.signal }).then(tolka), ac); };
    let yt, sista = 'OpenStreetMap svarade inte';
    try {
      if (location.protocol.startsWith('http')) yt = await viaProxy();
      else throw new Error('ingen proxy');
    } catch (e1) {
      if (e1.message && e1.message !== 'ingen proxy') sista = e1.name === 'AbortError' ? 'tidsgränsen nåddes' : e1.message;
      try { yt = await Promise.any(OVERPASS.map(direkt)); }
      catch (e2) { const f = e2 && e2.errors && e2.errors[0]; throw new Error(f ? (f.name === 'AbortError' ? 'tidsgränsen nåddes' : f.message) : sista); }
    }
    osmCache.set(k, yt); return yt;
  }
  const ruta = (pts, marg = 0.0005) => [Math.min(...pts.map(p => p[0])) - marg, Math.min(...pts.map(p => p[1])) - marg, Math.max(...pts.map(p => p[0])) + marg, Math.max(...pts.map(p => p[1])) + marg];

  // ---------- Trädhöjd ur Lantmäteriets laserdata (förberäknade områden på servern) ----------
  // Returnerar trädhöjd över mark (m) per punkt: null = utanför bearbetade områden, 0 = ingen skog.
  // Returnerar null om servern inte svarar (då används OpenStreetMap).
  async function laserTrad(pts, timeout = 20000) {
    if (!location.protocol.startsWith('http')) return null;
    const ac = new AbortController(), tid = setTimeout(() => ac.abort(), timeout);
    try {
      const r = await fetch('api/trad.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ points: pts }), signal: ac.signal });
      if (!r.ok) return null;
      const j = await r.json();
      return Array.isArray(j.trad) && j.trad.length === pts.length ? j.trad : null;
    } catch (e) { return null; } finally { clearTimeout(tid); }
  }

  return { TJANST, sweref, trädtoppar, perStation, hamta, langsLinje, ytor, iSkog, osmSkog, ruta, laserTrad };
})();
if (typeof module !== 'undefined') module.exports = SKOG;
