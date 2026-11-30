// Naturvårdsverkets beräkningsmodell 7/1984 – samma formler och tabeller som Excel-arket (bilaga 4, tabell 2 och 3)
const BM = (() => {
  const VINKLAR = [0, 45, 90, 135, 180];
  const DL2 = { G1: [[22.9, 9.36], [33.5, 11.05]], G2: [[25.8, 10.22], [42.5, 12.86]], G3: [[27.7, 10.83], [47.1, 13.94]],
                G4: [[30.6, 11.76], [55.0, 15.67]], G5: [[34.1, 12.81], [54.0, 16.15]] };
  const TAB2 = { G1: [[0, 'D']], G2: [[0, 'C'], [1000, 'D']], G3: [[0, 'B'], [500, 'C'], [1750, 'D']],
                 G4: [[0, 'A'], [250, 'B'], [1000, 'C']], G5: [[0, 'A'], [500, 'B'], [1500, 'C']] };
  const TAB3 = { G1: [[0, 'A']], G2: [[0, 'A']], G3: [[0, 'B'], [250, 'A']], G4: [[0, 'B'], [500, 'A']],
                 G5: [[0, 'C'], [250, 'B'], [750, 'A']] };
  const SKARM = { A: [-0.9, -21.8, -4.8, -375, -19.1, -2.0], B: [-2.2, -45.6, -4.8, -275, -18.2, -2.2],
                  C: [-2.9, -58.1, -4.7, -200, -17.3, -2.4], D: [-4.4, -88.3, -4.7, -90, -16.1, -2.6] };
  const VEG = { A: 0.045, B: 0.050, C: 0.055 };
  const LM_MJUK = { G1: [-3.4, 1.27e-3], G2: [-0.9, 1.10e-3], G3: [-0.4, 1.03e-3], G4: [0, 5.0e-4], G5: [0, 3.33e-4] };
  const tabell = (t, g, d) => { let k = t[g][0][1]; for (const [f, c] of t[g]) if (d >= f) k = c; return k; };
  function l1(v, alfa) {
    const a = Math.min(180, Math.max(0, Math.abs(alfa)));
    for (let i = 0; i < 4; i++) if (a <= VINKLAR[i + 1]) return v[i] + (a - VINKLAR[i]) / 45 * (v[i + 1] - v[i]);
    return v[4];
  }
  function dl2(g, d) { const [a, b] = DL2[g][d <= 500 ? 0 : 1]; return a - b * Math.log(Math.max(d, 1)); }
  function dlSkarm(g, d, h, he) {
    if (he === 0 || h <= 0) return 0;
    const f = (Math.sign(h + he) * (h + he) ** 2 - h ** 2) / (32 * h);
    const [a, b, c, dd, e, gg] = SKARM[tabell(TAB2, g, d)];
    if (f < -0.05) return 0;
    if (f < -0.01) return a + b * Math.log(Math.max(f + 1, 0.001));
    if (f < 0.01) return c + dd * f;
    if (f < 3.2) return e + gg * Math.log(Math.max(f, 0.001));
    return -20;
  }
  function dlMark(g, d, he, sit) {
    const k = he === 0 ? 1 : Math.min(1, Math.max(0, 1.1 * Math.exp(-0.3 * Math.abs(he))));
    let lm = 0, lh = 0;
    if (d >= 120) { const [a, b] = LM_MJUK[g]; lm = a - d * b; lh = Math.max(0, 3 * (1 - 30 * (4 + Math.max(he, 0)) / d)); }
    return { A: k * lm, B: k * lm / 2 + 1, C: 2, D: lh + 2, E: lh + k * lm / 2 + 1, F: lh + k * lm }[sit] ?? 0;
  }
  function dlVeg(g, d, l) { return l <= 0 ? 0 : -VEG[tabell(TAB3, g, d)] * Math.min(l, 200); }
  function lm(v, g, alfa, d, h = 0, he = 0, ltot = 0, mark = 'A') {
    const L1 = l1(v, alfa), D2 = dl2(g, d), S = dlSkarm(g, d, h, he), M = dlMark(g, d, he, mark), V = dlVeg(g, d, ltot);
    const tak = S + V < -20;
    const D3 = Math.max(S + V, -20) + M;
    return { L1, D2, S, M, V, D3, tak, LM: L1 + D2 + D3, kurvaSkarm: tabell(TAB2, g, d), kurvaVeg: tabell(TAB3, g, d) };
  }
  // Skärm och skog längs en profil (s = avstånd, z = markhöjd, topp = trädtopp eller null), mottagare i sista punkten
  function profil(s, z, topp, hk, hm) {
    const n = s.length - 1, d = s[n], Zk = z[0] + hk, Zm = z[n] + hm;
    const sikt = s.map(x => Zk + (Zm - Zk) * x / d), hb = s.map(x => x * (d - x) / (16 * d));
    let he = 0, h = 0, d1 = 0, idx = -1, best = -Infinity;
    for (let i = 1; i < n; i++) {
      const over = z[i] - sikt[i];
      if (over > 0 && over - hb[i] > best) { best = over - hb[i]; idx = i; }
    }
    if (idx >= 0) { he = best; h = hb[idx]; d1 = s[idx]; }
    const d2 = d - d1;
    const bana = s.map((x, i) => (he > 0 && d1 > 0 && d2 > 0) ? sikt[i] + x * (d - x) * (h + he) / (d1 * d2) : sikt[i] + hb[i]);
    let ltot = 0;
    if (topp) for (let i = 1; i <= n; i++) {
      const a = topp[i] != null && topp[i] >= bana[i] + 1, b = topp[i - 1] != null && topp[i - 1] >= bana[i - 1] + 1;
      if (a && b) ltot += s[i] - s[i - 1];
    }
    return { d, he, h, d1, d2, idx, sikt, bana, ltot };
  }
  return { l1, dl2, dlSkarm, dlMark, dlVeg, lm, profil };
})();
if (typeof module !== 'undefined') module.exports = BM;
