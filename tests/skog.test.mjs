import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const SKOG = createRequire(import.meta.url)('../public/assets/skog.js');

// Oberoende kontroll: på mittmeridianen 15° är N = k0 · meridianbågen, som integreras numeriskt.
function meridianbage(latGrader) {
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), N = 200000, φ1 = latGrader * Math.PI / 180;
  let s = 0;
  for (let i = 0; i < N; i++) { const φ = (i + 0.5) * φ1 / N; s += a * (1 - e2) / (1 - e2 * Math.sin(φ) ** 2) ** 1.5 * φ1 / N; }
  return s;
}

test('SWEREF 99 TM på mittmeridianen stämmer med meridianbågen', () => {
  for (const lat of [55.3, 57.7, 63, 69]) {
    const [E, N] = SKOG.sweref(lat, 15);
    assert.ok(Math.abs(E - 500000) < 1e-6);
    assert.ok(Math.abs(N - 0.9996 * meridianbage(lat)) < 0.01, `lat ${lat}: ${N}`);
  }
});

test('SWEREF 99 TM: avstånd i planet stämmer med avstånd på ellipsoiden (skala ≈ k)', () => {
  // Göteborg ligger ca 3° väster om mittmeridianen; skalfaktorn där är ~0,9996·(1+E²/(2R²))
  const p = [57.70887, 11.97456], q = [57.70887 + 0.009, 11.97456];
  const [e0, n0] = SKOG.sweref(...p), [e1, n1] = SKOG.sweref(...q);
  assert.ok(e0 > 300000 && e0 < 340000 && n0 > 6390000 && n0 < 6410000, `${e0} ${n0}`);
  const plan = Math.hypot(e1 - e0, n1 - n0), skala = 0.9996 * (1 + (e0 - 500000) ** 2 / (2 * 6381000 ** 2));
  const ellips = 1001.4; // 0,009° latitud vid 57,7° ≈ 1001,4 m
  assert.ok(Math.abs(plan / ellips - skala) < 0.001, `${plan} ${skala}`);
});

test('Trädtoppar: glesa enstaka värden (stolpe, ledning) filtreras bort', () => {
  const raa = Array(40).fill(0); raa[20] = 25;
  assert.ok(SKOG.trädtoppar(raa).every(v => v === 0));
});

test('Trädtoppar: sammanhängande skog ger topphöjd nära 90:e percentilen', () => {
  const raa = [...Array(10).fill(0), ...Array(30).fill(0).map((_, i) => i % 3 ? 18 : 22), ...Array(10).fill(0)];
  const t = SKOG.trädtoppar(raa);
  assert.equal(t[25], 22); assert.equal(t[2], 0); assert.equal(t[47], 0);
});

test('Per station tas högsta toppen inom stationens del av linjen', () => {
  const toppar = Array(101).fill(0); toppar[33] = 15;
  const s = [0, 25, 50, 75, 100];
  assert.deepEqual(SKOG.perStation(s, toppar), [0, 15, 0, 0, 0]);
});

test('OSM: punkt i skog, i hål (inner) och utanför', () => {
  const ring = (a, b, c, d) => [{ lat: a, lon: b }, { lat: a, lon: d }, { lat: c, lon: d }, { lat: c, lon: b }, { lat: a, lon: b }];
  const j = { elements: [
    { type: 'relation', members: [
      { type: 'way', role: 'outer', geometry: ring(57.0, 12.0, 57.01, 12.02).slice(0, 3) },   // yttre ring i två delar
      { type: 'way', role: 'outer', geometry: ring(57.0, 12.0, 57.01, 12.02).slice(2) },
      { type: 'way', role: 'inner', geometry: ring(57.004, 12.008, 57.006, 12.012) } ] },
    { type: 'way', geometry: ring(57.02, 12.0, 57.03, 12.01) },
    { type: 'way', geometry: [{ lat: 57.05, lon: 12 }, { lat: 57.06, lon: 12.01 }, { lat: 57.05, lon: 12.02 }] } // ej sluten – ignoreras
  ] };
  const yt = SKOG.ytor(j);
  assert.equal(yt.length, 2);
  assert.deepEqual(SKOG.iSkog(yt, [[57.002, 12.002], [57.005, 12.01], [57.025, 12.005], [57.015, 12.005], [57.055, 12.01]]),
    [true, false, true, false, false]);
});
