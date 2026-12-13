import test from 'node:test';
import assert from 'node:assert/strict';
import { solLage, lokalTillUTC, solbana } from '../public/sol/sun.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (±${tol})`);

test('sommartid och vintertid', () => {
  assert.equal(new Date(lokalTillUTC(2026, 5, 21, 19 * 60)).toISOString(), '2026-06-21T17:00:00.000Z');
  assert.equal(new Date(lokalTillUTC(2026, 11, 21, 12 * 60)).toISOString(), '2026-12-21T11:00:00.000Z');
  assert.equal(new Date(lokalTillUTC(2026, 2, 29, 3 * 60)).toISOString(), '2026-03-29T01:00:00.000Z'); // dagen sommartid börjar
});

test('solens läge i Göteborg', () => {
  // Midsommar 19:00 i Säve: ca 22° över horisonten i väster
  const a = solLage(lokalTillUTC(2026, 5, 21, 19 * 60), 57.78, 11.87);
  near(a.hojd, 21.6, 0.5); near(a.az, 280, 1);
  // Vintersolståndet mitt på dagen: ca 9° (90 − 57,7 − 23,4 + refraktion)
  const b = solbana(2026, 11, 21, 57.7089, 11.9746, 1).reduce((m, s) => s.hojd > m.hojd ? s : m);
  near(b.hojd, 9.0, 0.3); near(b.az, 180, 1.5);
});

test('soluppgång och nedgång midsommar i Göteborg', () => {
  const bana = solbana(2026, 5, 21, 57.7089, 11.9746, 1);
  const upp = bana.find(s => s.hojd > -0.27).min, ned = bana.findLast(s => s.hojd > -0.27).min;
  near(upp, 4 * 60 + 14, 4); near(ned, 22 * 60 + 15, 4);
});
