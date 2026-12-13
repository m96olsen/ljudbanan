// Solens läge (NOAA:s förenklade algoritm, noggrann till ~0,01° för åren 1950–2050)
// och svensk lokal tid (CET/CEST). Inga beroenden – testas i tests/sol.test.mjs.

const R = Math.PI / 180;

// Solhöjd (grader, med enkel refraktion) och azimut (grader från norr, medurs) för en tidpunkt (ms UTC).
export function solLage(ms, lat, lon) {
  const jd = ms / 86400000 + 2440587.5, T = (jd - 2451545) / 36525;
  const L0 = ((280.46646 + T * (36000.76983 + T * 0.0003032)) % 360 + 360) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M * R) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * R) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * R) * 0.000289;
  const om = 125.04 - 1934.136 * T, lam = L0 + C - 0.00569 - 0.00478 * Math.sin(om * R);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60, eps = eps0 + 0.00256 * Math.cos(om * R);
  const dekl = Math.asin(Math.sin(eps * R) * Math.sin(lam * R));
  const y = Math.tan(eps * R / 2) ** 2;
  const eqt = 4 / R * (y * Math.sin(2 * L0 * R) - 2 * e * Math.sin(M * R) + 4 * e * y * Math.sin(M * R) * Math.cos(2 * L0 * R)
    - 0.5 * y * y * Math.sin(4 * L0 * R) - 1.25 * e * e * Math.sin(2 * M * R));
  const minUTC = ((ms % 86400000) + 86400000) % 86400000 / 60000;
  const tst = ((minUTC + eqt + 4 * lon) % 1440 + 1440) % 1440;
  const ha = (tst / 4 - 180) * R, la = lat * R;
  const cz = Math.min(1, Math.max(-1, Math.sin(la) * Math.sin(dekl) + Math.cos(la) * Math.cos(dekl) * Math.cos(ha)));
  const zen = Math.acos(cz);
  let az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - Math.tan(dekl) * Math.cos(la)) / R + 180;
  az = (az % 360 + 360) % 360;
  let h = 90 - zen / R;
  // Refraktion (Bennett), bara när solen är nära eller över horisonten
  if (h > -1) h += 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * R) / 60;
  return { hojd: h, az };
}

// Sista söndagen i en månad (UTC-datum)
const sistaSondag = (ar, man) => { const d = new Date(Date.UTC(ar, man + 1, 0)); return d.getUTCDate() - d.getUTCDay(); };

// Svensk lokal tid → ms UTC. Sommartid från sista söndagen i mars 01:00 UTC till sista söndagen i oktober 01:00 UTC.
export function lokalTillUTC(ar, man, dag, minut) {
  const vinter = Date.UTC(ar, man, dag, 0, minut) - 3600000;
  const start = Date.UTC(ar, 2, sistaSondag(ar, 2), 1), slut = Date.UTC(ar, 9, sistaSondag(ar, 9), 1);
  const sommar = vinter - 3600000;
  return sommar >= start && sommar < slut ? sommar : vinter;
}

// Solens bana för ett datum i steg om `steg` minuter lokal tid: [{min, hojd, az, sx, sy, sz}] där (sx, sy, sz) är
// riktningen mot solen (x öster, y norr, z upp).
export function solbana(ar, man, dag, lat, lon, steg = 10) {
  const ut = [];
  for (let m = 0; m < 1440; m += steg) {
    const { hojd, az } = solLage(lokalTillUTC(ar, man, dag, m), lat, lon);
    const h = hojd * R, a = az * R;
    ut.push({ min: m, hojd, az, sx: Math.cos(h) * Math.sin(a), sy: Math.cos(h) * Math.cos(a), sz: Math.sin(h) });
  }
  return ut;
}

// Klar himmel: direktstrålning (W/m², vinkelrätt mot solen) och diffus strålning på horisontell yta.
// Enkel modell (Meinel/Laue) – används bara relativt och kalibreras mot årsinstrålningen.
export function klarHimmel(hojdGrader) {
  if (hojdGrader <= 0) return { dni: 0, dhi: 0 };
  const am = 1 / (Math.sin(hojdGrader * R) + 0.50572 * (hojdGrader + 6.07995) ** -1.6364);
  const dni = 1361 * 0.7 ** (am ** 0.678);
  return { dni, dhi: 0.1 * dni * Math.sin(hojdGrader * R) + 20 * Math.sin(hojdGrader * R) };
}
