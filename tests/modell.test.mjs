// Kontrollerar modellen mot räkneexemplen i Naturvårdsverkets meddelande 7/1984.
// Kör:  node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const BM = createRequire(import.meta.url)('../public/assets/modell.js');

// Älgstudsare 7,62 mm – 308 Winchester, vapengrupp G2 (modellens exempel)
const W = [127, 126, 120, 113, 107];
const nara = (v, mal, tol = 0.05) => assert.ok(Math.abs(v - mal) <= tol, `${v.toFixed(2)} ≠ ${mal}`);

test('Exempel 1: 135°, 300 m, äng', () => nara(BM.lm(W, 'G2', 135, 300).LM, 79.3));
test('Exempel 2: 90°, 300 m, 50 m skog', () => nara(BM.lm(W, 'G2', 90, 300, 0, 0, 50).LM, 84.0));
test('Exempel 3: 45°, 300 m, jordvall och skog', () => nara(BM.lm(W, 'G2', 45, 300, 265 * 35 / (16 * 300), 8.1, 50).LM, 73.4));

test('Skärm och skog begränsas till −20 dBA', () => {
  const r = BM.lm(W, 'G2', 90, 300, 2, 20, 200);
  assert.ok(r.tak); nara(r.D3 - r.M, -20, 1e-9);
});
test('Utgångsvärdet interpoleras linjärt mellan vinklarna', () => {
  nara(BM.l1(W, 67.5), 123); nara(BM.l1(W, 180), 107); nara(BM.l1(W, -45), 126);
});
test('Kurvval enligt tabell 2 och 3', () => {
  assert.equal(BM.lm(W, 'G3', 0, 400).kurvaSkarm, 'B');
  assert.equal(BM.lm(W, 'G3', 0, 600).kurvaSkarm, 'C');
  assert.equal(BM.lm(W, 'G5', 0, 800).kurvaVeg, 'A');
});
test('Hård mark (Lh) blir aldrig negativ', () => assert.ok(BM.dlMark('G2', 150, 12, 'D') >= 2));
test('Profil: kulle mitt på linjen ger terrängskärm', () => {
  const s = [], z = [];
  for (let x = 0; x <= 300; x += 5) { s.push(x); z.push(50 + (x >= 200 && x <= 210 ? 10 : 0)); }
  const p = BM.profil(s, z, null, 1.5, 1.5);
  assert.ok(p.he > 4 && p.he < 5); assert.equal(p.d1, 210);
});
test('Profil: plan mark ger ingen skärm', () => {
  const s = [...Array(31)].map((_, i) => i * 10), z = s.map(() => 40);
  assert.equal(BM.profil(s, z, null, 1.5, 1.5).idx, -1);
});
