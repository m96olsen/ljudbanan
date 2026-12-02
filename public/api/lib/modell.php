<?php
// Naturvårdsverkets beräkningsmodell 7/1984 – PHP-port av public/assets/modell.js.
// Ska ge exakt samma resultat som JavaScript-versionen (se tests/parity_check.php).
// Rena funktioner, ingen utdata om filen anropas direkt.
declare(strict_types=1);

final class BM
{
    private const VINKLAR = [0, 45, 90, 135, 180];
    private const DL2 = [
        'G1' => [[22.9, 9.36], [33.5, 11.05]], 'G2' => [[25.8, 10.22], [42.5, 12.86]],
        'G3' => [[27.7, 10.83], [47.1, 13.94]], 'G4' => [[30.6, 11.76], [55.0, 15.67]],
        'G5' => [[34.1, 12.81], [54.0, 16.15]],
    ];
    private const TAB2 = [
        'G1' => [[0, 'D']], 'G2' => [[0, 'C'], [1000, 'D']], 'G3' => [[0, 'B'], [500, 'C'], [1750, 'D']],
        'G4' => [[0, 'A'], [250, 'B'], [1000, 'C']], 'G5' => [[0, 'A'], [500, 'B'], [1500, 'C']],
    ];
    private const TAB3 = [
        'G1' => [[0, 'A']], 'G2' => [[0, 'A']], 'G3' => [[0, 'B'], [250, 'A']],
        'G4' => [[0, 'B'], [500, 'A']], 'G5' => [[0, 'C'], [250, 'B'], [750, 'A']],
    ];
    private const SKARM = [
        'A' => [-0.9, -21.8, -4.8, -375, -19.1, -2.0], 'B' => [-2.2, -45.6, -4.8, -275, -18.2, -2.2],
        'C' => [-2.9, -58.1, -4.7, -200, -17.3, -2.4], 'D' => [-4.4, -88.3, -4.7, -90, -16.1, -2.6],
    ];
    private const VEG = ['A' => 0.045, 'B' => 0.050, 'C' => 0.055];
    private const LM_MJUK = ['G1' => [-3.4, 1.27e-3], 'G2' => [-0.9, 1.10e-3], 'G3' => [-0.4, 1.03e-3], 'G4' => [0, 5.0e-4], 'G5' => [0, 3.33e-4]];
    private static function sign(float $x): float { return $x > 0 ? 1.0 : ($x < 0 ? -1.0 : 0.0); }

    private static function tabell(array $t, string $g, float $d): string
    {
        $k = $t[$g][0][1];
        foreach ($t[$g] as [$f, $c]) if ($d >= $f) $k = $c;
        return $k;
    }

    public static function l1(array $v, float $alfa): float
    {
        $a = min(180.0, max(0.0, abs($alfa)));
        for ($i = 0; $i < 4; $i++) if ($a <= self::VINKLAR[$i + 1]) return $v[$i] + ($a - self::VINKLAR[$i]) / 45 * ($v[$i + 1] - $v[$i]);
        return $v[4];
    }

    public static function dl2(string $g, float $d): float
    {
        [$a, $b] = self::DL2[$g][$d <= 500 ? 0 : 1];
        return $a - $b * log(max($d, 1.0));
    }

    public static function dlSkarm(string $g, float $d, float $h, float $he): float
    {
        if ($he === 0.0 || $h <= 0) return 0.0;
        $f = (self::sign($h + $he) * ($h + $he) ** 2 - $h ** 2) / (32 * $h);
        [$a, $b, $c, $dd, $e, $gg] = self::SKARM[self::tabell(self::TAB2, $g, $d)];
        if ($f < -0.05) return 0.0;
        if ($f < -0.01) return $a + $b * log(max($f + 1, 0.001));
        if ($f < 0.01) return $c + $dd * $f;
        if ($f < 3.2) return $e + $gg * log(max($f, 0.001));
        return -20.0;
    }

    public static function dlMark(string $g, float $d, float $he, string $sit): float
    {
        $k = $he === 0.0 ? 1.0 : min(1.0, max(0.0, 1.1 * exp(-0.3 * abs($he))));
        $lm = 0.0; $lh = 0.0;
        if ($d >= 120) { [$a, $b] = self::LM_MJUK[$g]; $lm = $a - $d * $b; $lh = max(0.0, 3 * (1 - 30 * (4 + max($he, 0.0)) / $d)); }
        $m = ['A' => $k * $lm, 'B' => $k * $lm / 2 + 1, 'C' => 2, 'D' => $lh + 2, 'E' => $lh + $k * $lm / 2 + 1, 'F' => $lh + $k * $lm];
        return $m[$sit] ?? 0.0;
    }

    public static function dlVeg(string $g, float $d, float $l): float
    {
        return $l <= 0 ? 0.0 : -self::VEG[self::tabell(self::TAB3, $g, $d)] * min($l, 200.0);
    }

    public static function lm(array $v, string $g, float $alfa, float $d, float $h = 0.0, float $he = 0.0, float $ltot = 0.0, string $mark = 'A'): array
    {
        $L1 = self::l1($v, $alfa); $D2 = self::dl2($g, $d);
        $S = self::dlSkarm($g, $d, $h, $he); $M = self::dlMark($g, $d, $he, $mark); $V = self::dlVeg($g, $d, $ltot);
        $tak = $S + $V < -20;
        $D3 = max($S + $V, -20.0) + $M;
        return ['L1' => $L1, 'D2' => $D2, 'S' => $S, 'M' => $M, 'V' => $V, 'D3' => $D3, 'tak' => $tak,
                'LM' => $L1 + $D2 + $D3, 'kurvaSkarm' => self::tabell(self::TAB2, $g, $d), 'kurvaVeg' => self::tabell(self::TAB3, $g, $d)];
    }

    // s = avstånd[], z = markhöjd[], topp = trädtopp[]|null (null-poster tillåtna), hk/hm = käll-/mottagarhöjd
    public static function profil(array $s, array $z, ?array $topp, float $hk, float $hm): array
    {
        $n = count($s) - 1; $d = $s[$n]; $Zk = $z[0] + $hk; $Zm = $z[$n] + $hm;
        $sikt = []; $hb = [];
        foreach ($s as $x) { $sikt[] = $Zk + ($Zm - $Zk) * $x / $d; $hb[] = $x * ($d - $x) / (16 * $d); }
        $he = 0.0; $h = 0.0; $d1 = 0.0; $idx = -1; $best = -INF;
        for ($i = 1; $i < $n; $i++) {
            $over = $z[$i] - $sikt[$i];
            if ($over > 0 && $over - $hb[$i] > $best) { $best = $over - $hb[$i]; $idx = $i; }
        }
        if ($idx >= 0) { $he = $best; $h = $hb[$idx]; $d1 = $s[$idx]; }
        $d2 = $d - $d1;
        $bana = [];
        foreach ($s as $i => $x) $bana[] = ($he > 0 && $d1 > 0 && $d2 > 0) ? $sikt[$i] + $x * ($d - $x) * ($h + $he) / ($d1 * $d2) : $sikt[$i] + $hb[$i];
        $ltot = 0.0;
        if ($topp !== null) for ($i = 1; $i <= $n; $i++) {
            $a = $topp[$i] !== null && $topp[$i] >= $bana[$i] + 1;
            $b = $topp[$i - 1] !== null && $topp[$i - 1] >= $bana[$i - 1] + 1;
            if ($a && $b) $ltot += $s[$i] - $s[$i - 1];
        }
        return ['d' => $d, 'he' => $he, 'h' => $h, 'd1' => $d1, 'd2' => $d2, 'idx' => $idx, 'sikt' => $sikt, 'bana' => $bana, 'ltot' => $ltot];
    }
}
