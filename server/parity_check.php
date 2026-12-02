<?php
require __DIR__ . '/../public/api/lib/modell.php';
$cases = json_decode(file_get_contents($argv[1]), true);
$maxabs = 0.0; $fel = 0; $n = 0;
$cmp = function($a, $b, $namn) use (&$maxabs, &$fel) {
    if (is_bool($b) || is_string($b)) { if ($a !== $b) { $fel++; echo "MISMATCH $namn: ", var_export($a,true), " vs ", var_export($b,true), "\n"; } return; }
    $diff = abs((float)$a - (float)$b); $maxabs = max($maxabs, $diff);
    if ($diff > 1e-9) { $fel++; if ($fel <= 10) echo "DIFF $namn: php=$a js=$b (|Δ|=$diff)\n"; }
};
foreach ($cases as $c) {
    $n++;
    if ($c['t'] === 'lm') {
        $i = $c['in'];
        $r = BM::lm($i['v'], $i['g'], (float)$i['alfa'], (float)$i['d'], (float)$i['h'], (float)$i['he'], (float)$i['ltot'], $i['mark']);
        foreach (['L1','D2','S','M','V','D3','LM','tak','kurvaSkarm','kurvaVeg'] as $k) $cmp($r[$k], $c['out'][$k], "lm.$k");
    } else {
        $i = $c['in'];
        $r = BM::profil($i['s'], $i['z'], $i['topp'], (float)$i['hk'], (float)$i['hm']);
        foreach (['d','he','h','d1','d2','idx','ltot'] as $k) $cmp($r[$k], $c['out'][$k], "profil.$k");
        foreach ($c['out']['bana'] as $j => $val) $cmp($r['bana'][$j], $val, "profil.bana[$j]");
        foreach ($c['out']['sikt'] as $j => $val) $cmp($r['sikt'][$j], $val, "profil.sikt[$j]");
    }
}
echo "Fall: $n  Avvikelser: $fel  Största |Δ|: ", sprintf('%.3e', $maxabs), "\n";
exit($fel ? 1 : 0);
